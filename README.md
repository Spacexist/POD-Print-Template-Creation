<div align="center">

# POD Print Template Creation

### 一套浏览器里的 POD 印花实验室

从 3D 形变对比、Mask 正片叠底，到多 Factory 批量出图。
原生 HTML / JavaScript 驱动，无构建步骤，打开即可工作。

<p>
  <img alt="WebGL" src="https://img.shields.io/badge/WebGL-3D_Mesh-990000?style=flat-square&logo=webgl&logoColor=white">
  <img alt="Canvas 2D" src="https://img.shields.io/badge/Canvas_2D-Mask_%26_Multiply-202020?style=flat-square">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=111">
  <img alt="No build" src="https://img.shields.io/badge/Build-Not_Required-2ea44f?style=flat-square">
</p>

[进入 3D 对比](./auto-mesh/) · [进入 Mask 合成](./mask-multiply/) · [进入 Multi‑Factory](./batch-generator/)

</div>

![Multi-Factory 无限画布工作区](./docs/assets/multi-factory-workspace.png)

## 三个工作区

| 工作区 | 解决什么问题 | 核心能力 |
| --- | --- | --- |
| [3D 形变双屏对比](./auto-mesh/) | 判断 3D 网格包裹是否比传统贴图更自然 | WebGL 网格、透视投影、褶皱收缩、左右联动对比 |
| [Mask 正片叠底合成](./mask-multiply/) | 快速验证单个产品的遮罩和印花排版 | 灰度转 Alpha、平铺/拉伸、Multiply 光影融合 |
| [Multi‑Factory 批量出图](./batch-generator/) | 让多套产品模板同时批量生产效果图 | 无限画布、独立 Factory、独立印花组、ZIP 导出 |

<details>
<summary><strong>查看主面板</strong></summary>

![POD Mockup Editor 主面板](./docs/assets/dashboard.png)

</details>

## Multi‑Factory：把模板当成生产线

每个 Factory 都是一套完整且互不干扰的生产单元：

```text
Factory
├── 独立印花文件夹
├── 底图 / Mask 配对 01
├── 底图 / Mask 配对 02
├── ...
├── 框内预览与印花变换
└── 独立 ZIP 下载
```

- 从左侧拖入“空白 Factory”，即可在无限画布创建新生产线。
- 新 Factory 默认包含一组空配对；Mask 留空时自动按全白处理。
- 底图与 Mask 必须像素尺寸完全一致，不一致会立即报错并阻止导出。
- 配对和 Mask 可以拖出 Factory，也可以拖入其他 Factory 重新组织。
- 空格 + 左键或中键平移，滚轮以鼠标为中心缩放。
- 点阵背景在鼠标附近按距离指数衰减放大，远处自然恢复。

## 工作流

```mermaid
flowchart LR
    Home["主面板"] --> Compare["3D 形变双屏对比"]
    Home --> Mask["Mask 正片叠底"]
    Home --> Batch["Multi-Factory 批量出图"]

    Compare --> C1["底图 + 印花"]
    C1 --> C2["WebGL 3D / 传统 Multiply"]

    Mask --> M1["底图 + 黑白 Mask + 印花"]
    M1 --> M2["Alpha 裁切 + 光影融合"]

    Batch --> B1["创建多个独立 Factory"]
    B1 --> B2["每 Factory：印花组 × 底图/Mask"]
    B2 --> B3["预览并下载 ZIP"]
```

## 快速开始

项目没有构建步骤。克隆后启动一个静态服务器即可：

```bash
git clone https://github.com/Spacexist/POD-Print-Template-Creation.git
cd POD-Print-Template-Creation
python -m http.server 8088
```

浏览器打开：

```text
http://127.0.0.1:8088/index.html
```

Windows 用户也可以直接双击：

```text
clickme.bat
```

> 建议使用 Chrome 或 Edge。WebGL 与本地文件读取能力在现代 Chromium 浏览器中表现最佳。

## 技术结构

```text
POD-Print-Template-Creation/
├── index.html                  # 三功能主面板
├── auto-mesh/
│   ├── index.html             # 3D 双屏对比 UI
│   └── auto-mesh-generator.js # 网格生成逻辑
├── mask-multiply/
│   └── index.html             # Mask / Multiply 工作区
├── batch-generator/
│   └── index.html             # Multi-Factory 无限画布
├── css/                       # 编辑器样式
├── js/                        # 渲染、模板、导出与 IndexedDB
├── shaders/                   # WebGL Shader
├── templates/                 # 模板资源
├── test-materials/            # 测试素材
├── docs/assets/               # README 界面预览
└── CHANGELOG.md               # 开发记录
```

## 关键实现

- **3D 形变**：顶点着色器读取高度信息，对网格进行 Z 轴位移、XY 收缩和透视投影。
- **Mask 合成**：Canvas 将 Mask 灰度转换为 Alpha，再使用 `source-in` 裁切印花。
- **光影融合**：通过 `multiply` 保留产品底图原有的明暗、纹理和褶皱。
- **无限画布**：Factory 使用世界坐标布局，视口统一控制平移和缩放。
- **批量导出**：JSZip 在浏览器端生成 Windows 路径安全的 ZIP 文件。

## 使用说明

- 图片处理和合成都在浏览器端完成。
- Multi‑Factory 页面通过 cdnjs 加载 JSZip；使用 ZIP 导出时需要访问该 CDN。
- `*.before-*` 与 `*.pre-*-backup.html` 是本地回滚快照，已在 `.gitignore` 中排除。

## Push 前检查

```bash
git status
git diff --check
```

详细变更见 [CHANGELOG.md](./CHANGELOG.md)。
