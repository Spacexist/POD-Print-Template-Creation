# POD Mockup Editor 开发日志

## 2026-07-02：双工作流整理与 Multi-Factory 无限画布

### 功能

- 主面板保留 3D 形变双屏对比与 Multi-Factory 批量出图两套核心工作流。
- 批量出图升级为无限画布；支持多个独立 Factory、独立印花组、底图/Mask 配对、框内预览和单 Factory ZIP 下载。
- Factory、配对和 Mask 支持拖放重组；新增点阵背景及鼠标邻近指数衰减放大效果。
- Mask 留空时使用全白；底图与 Mask 尺寸不一致时直接报错并阻止导出。

### 整理

- 站内入口改为相对路径，兼容 GitHub Pages 子目录部署。
- clickme.bat 改为使用 Windows 自带 PowerShell/.NET 启动服务器并自动打开浏览器，不依赖 Python。
- 两个主工作区统一提供“返回主面板”入口。
- README 更新为双功能结构，并补充无 Python 依赖的 Windows 一键启动说明。

## 2026-07-01：模板存储改为 IndexedDB

### 修复

- 修复 500 × 500 图片因 Base64 PNG 叠加后触发 `localStorage` 约 5MB 容量限制的问题。
- 产品图、Displacement、Shadow 和模板配置统一保存到 IndexedDB。
- 首次载入自动迁移旧版 `pod-mockup-editor.templates.v1` 数据，迁移成功后释放旧 localStorage 空间。

### 回归结果

- 500 × 500 随机高体积 PNG（约 861KB）保存成功。
- 两个模板合计约 204 万个图片 Data URL 字符，保存、刷新和重新读取正常。
- 页面运行无 JavaScript 异常。

## 2026-07-01：原色剥离与光影提取 v2

### 修复

- 不再直接把产品 RGB 照片灰度化后当作 Displacement / Shadow。
- 新增 `js/surface-map-extractor.js`，先按像素色度估算每种产品原色的基准亮度，再从对数亮度中提取相对明暗。
- 彩色印花、色块和产品原有图案的亮度差不再直接进入贴图；输出的 Displacement / Shadow 均为纯灰度。
- 位移 Shader 对梯度做限幅，并降低高度偏移和高光上限，减少图案边缘被误判为褶皱造成的撕裂、漂白。

### 提取管线

1. RGB 转色度坐标与对数亮度。
2. 以 16 × 16 色度桶估算产品原色的基准亮度。
3. 当前亮度减去同色基准亮度，得到与产品颜色尽量无关的相对光影。
4. 分别平滑生成 Displacement 与 Shadow。
5. 输出中性灰度贴图，并在 WebGL 中做受限位移和光影混合。

### 回归结果

- 四种不同产品底色叠加同一组褶皱时，同一点的 Displacement 最大色间误差：`1 / 255`。
- 褶皱保留范围：`29–30 / 255`。
- Shadow RGB 通道差：`0`。
- 上传、自动提取、遮罩编辑、模板保存、印花上传、WebGL 渲染和 PNG 导出全链路通过。
- WebGL `gl.getError()`：`0`。

### 使用提醒

历史模板中保存的是旧版贴图数据，不会自动变成新版。请重新上传产品图，或在构建模板页点击“重新提取 Displacement + Shadow”，然后重新保存模板。
