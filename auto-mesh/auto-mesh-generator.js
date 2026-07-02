/**
 * 🎨 Auto-Mesh Generator for POD Mockups
 *
 * 这个算法模块解决了两个核心痛点：
 * 1. 【自动对齐】：根据位移/明暗图的图像梯度，自动把网格线往褶皱深处“吸附”变形，减少手动拖拽工作量。
 * 2. 【细腻平滑】：用户操作 4x4 或 6x6 的控制网格，算法通过 Catmull-Rom 样条插值自动细分出 30x30 的超高精度网格，防止撕裂。
 */

export class AutoMeshGenerator {
  /**
   * 步骤 1: 根据 4 个角点，通过双线性插值生成初始的平整网格
   * @param {Object} corners - 四角坐标 { tl, tr, br, bl }
   * @param {number} rows - 控制网格行数（例如 6）
   * @param {number} cols - 控制网格列数（例如 6）
   * @returns {Array<Array<Object>>} 2D 顶点网格数组，每个点包含 {x, y, u, v, isEdge}
   */
  static createInitialGrid(corners, rows, cols) {
    const { tl, tr, br, bl } = corners;
    const grid = [];

    for (let r = 0; r <= rows; r++) {
      const row = [];
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;

        // 双线性插值公式
        const x = (1 - u) * (1 - v) * tl.x +
                  u * (1 - v) * tr.x +
                  u * v * br.x +
                  (1 - u) * v * bl.x;

        const y = (1 - u) * (1 - v) * tl.y +
                  u * (1 - v) * tr.y +
                  u * v * br.y +
                  (1 - u) * v * bl.y;

        // 标记是否是边缘点（边缘点一般固定，不参与图像梯度的吸附变形，以防贴图区域变形漏光）
        const isEdge = r === 0 || r === rows || c === 0 || c === cols;

        row.push({ x, y, u, v, isEdge });
      }
      grid.push(row);
    }
    return grid;
  }

  /**
   * 步骤 2: 图像梯度驱动的网格自动吸附变形（Auto-deform）
   * 原理：计算每个网格点在灰度位移图上的局部梯度，沿着梯度（褶皱走向）自动平移顶点。
   * @param {Array<Array<Object>>} grid - 初始网格
   * @param {ImageData} displacementData - 灰度位移图的像素数据
   * @param {number} intensity - 自动吸附强度系数 (建议值 5 ~ 20)
   * @returns {Array<Array<Object>>} 自动形变后的控制网格
   */
  static autoDeformGrid(grid, displacementData, intensity = 10) {
    const { width, height, data } = displacementData;
    const rows = grid.length - 1;
    const cols = grid[0].length - 1;

    // 辅助函数：安全采样灰度值
    const getLuminance = (x, y) => {
      const px = Math.min(width - 1, Math.max(0, Math.round(x)));
      const py = Math.min(height - 1, Math.max(0, Math.round(y)));
      const idx = (py * width + px) * 4;
      // 灰度图直接读取红通道
      return data[idx] / 255.0;
    };

    const deformedGrid = grid.map(row => row.map(pt => ({ ...pt })));

    // 采样跨度：跨度大可以捕获粗大的褶皱，跨度小捕获细微褶皱
    const sampleStep = Math.max(4, Math.round(Math.min(width, height) * 0.015));

    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const pt = deformedGrid[r][c];
        if (pt.isEdge) continue; // 边界点不进行变形，保持边缘平整

        // 计算当前位置在位移图上的 X 和 Y 轴梯度
        const lLeft   = getLuminance(pt.x - sampleStep, pt.y);
        const lRight  = getLuminance(pt.x + sampleStep, pt.y);
        const lTop    = getLuminance(pt.x, pt.y - sampleStep);
        const lBottom = getLuminance(pt.x, pt.y + sampleStep);

        // 梯度向量：指向变亮（凸起）的方向，反向则是深入暗部（褶皱谷底）
        const gradX = lRight - lLeft;
        const gradY = lBottom - lTop;

        // 自动往明暗交界/谷底方向吸附移动
        // 用 intensity 控制移动距离，并做最大位移限制（如最大移动像素距离限制为图片尺寸的 3%）
        const maxShift = Math.min(width, height) * 0.03;

        const shiftX = Math.min(maxShift, Math.max(-maxShift, gradX * intensity * 15));
        const shiftY = Math.min(maxShift, Math.max(-maxShift, gradY * intensity * 15));

        pt.x += shiftX;
        pt.y += shiftY;
      }
    }

    return deformedGrid;
  }

  /**
   * 步骤 3: 样条曲线网格细分算法 (Bicubic / Catmull-Rom 插值)
   * 将 6x6 的低维控制点网格，自动细分扩展为 30x30 等任意精细度的渲染网格
   * @param {Array<Array<Object>>} controlGrid - 自动形变后的控制网格
   * @param {number} targetRows - 细分后的行数 (如 30)
   * @param {number} targetCols - 细分后的列数 (如 30)
   * @returns {Array<Array<Object>>} 细分后平滑的高精度网格
   */
  static subdivideGrid(controlGrid, targetRows = 30, targetCols = 30) {
    const ctrlRows = controlGrid.length - 1;
    const ctrlCols = controlGrid[0].length - 1;

    // Catmull-Rom 样条插值函数
    // t 介于 0..1 之间，p0, p1, p2, p3 为控制点坐标
    const catmullRom = (p0, p1, p2, p3, t) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (
        (2 * p1) +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3
      );
    };

    // 辅助插值器：获取控制网格上任意浮点行列 (rFloat, cFloat) 处的 X 或 Y 坐标
    const interpolateCoord = (rFloat, cFloat, key) => {
      // 1. 在列方向对 4 行进行一维插值，得到 4 个临时点
      const rInt = Math.floor(rFloat);
      const rRatio = rFloat - rInt;

      const cInt = Math.floor(cFloat);
      const cRatio = cFloat - cInt;

      // 安全边界获取控制点
      const getPt = (r, c) => {
        const pr = Math.min(ctrlRows, Math.max(0, r));
        const pc = Math.min(ctrlCols, Math.max(0, c));
        return controlGrid[pr][pc][key];
      };

      // 对 4 个相邻列节点，分别在行方向做 Catmull-Rom 插值
      const colPoints = [];
      for (let offsetC = -1; offsetC <= 2; offsetC++) {
        const c = cInt + offsetC;
        const p0 = getPt(rInt - 1, c);
        const p1 = getPt(rInt, c);
        const p2 = getPt(rInt + 1, c);
        const p3 = getPt(rInt + 2, c);
        colPoints.push(catmullRom(p0, p1, p2, p3, rRatio));
      }

      // 2. 对这 4 个插值点在列方向做最后一次 Catmull-Rom 插值
      return catmullRom(colPoints[0], colPoints[1], colPoints[2], colPoints[3], cRatio);
    };

    const denseGrid = [];
    for (let r = 0; r <= targetRows; r++) {
      const row = [];
      const v = r / targetRows;
      // 映射回控制网格的浮点行坐标
      const rFloat = v * ctrlRows;

      for (let c = 0; c <= targetCols; c++) {
        const u = c / targetCols;
        // 映射回控制网格的浮点列坐标
        const cFloat = u * ctrlCols;

        // 对 X 和 Y 坐标进行双向样条插值
        const x = interpolateCoord(rFloat, cFloat, 'x');
        const y = interpolateCoord(rFloat, cFloat, 'y');

        row.push({ x, y, u, v });
      }
      denseGrid.push(row);
    }

    return denseGrid;
  }

  /**
   * 步骤 4: 转化为 WebGL 三角形顶点缓冲数据
   * 将高维网格的格子分割成两个三角形，并计算其对应的顶点位置和纹理坐标。
   * @param {Array<Array<Object>>} denseGrid - 高精度细分网格
   * @returns {Object} { positions: Float32Array, uvs: Float32Array } 用于 WebGL bufferData 的数据
   */
  static convertGridToTriangles(denseGrid) {
    const rows = denseGrid.length - 1;
    const cols = denseGrid[0].length - 1;

    // 每个格子由 2 个三角形组成 = 6 个顶点
    // 每个顶点有 2 个通道 (x, y) 和 (u, v)
    const totalVertices = rows * cols * 6;
    const positions = new Float32Array(totalVertices * 2);
    const uvs = new Float32Array(totalVertices * 2);

    let vIdx = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // 一个格子的 4 个角点
        const p0 = denseGrid[r][c];         // 左上
        const p1 = denseGrid[r][c + 1];     // 右上
        const p2 = denseGrid[r + 1][c + 1]; // 右下
        const p3 = denseGrid[r + 1][c];     // 左下

        // 三角形 1: p0 -> p1 -> p3 (左上-右上-左下)
        const tri1 = [p0, p1, p3];
        // 三角形 2: p1 -> p2 -> p3 (右上-右下-左下)
        const tri2 = [p1, p2, p3];

        const addVertex = (pt) => {
          // 写入顶点屏幕坐标 (x, y)
          positions[vIdx * 2] = pt.x;
          positions[vIdx * 2 + 1] = pt.y;

          // 写入对应的纹理坐标 (u, v)
          uvs[vIdx * 2] = pt.u;
          uvs[vIdx * 2 + 1] = pt.v;
          vIdx++;
        };

        tri1.forEach(addVertex);
        tri2.forEach(addVertex);
      }
    }

    return { positions, uvs };
  }
}
