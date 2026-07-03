# POD Print Lab & Free Canvas

### 一套运行在浏览器里的轻量级 POD 印花实验室与自由协作画布
从 3D 形变双屏对比，到多 Factory 批量生产线，再到 100% 解锁框架限制的自由画布协作区。
**原生 HTML / Vanilla JS 驱动 · 零构建编译步骤 · 打开即可秒速工作**

<p>
  <img alt="WebGL" src="https://img.shields.io/badge/WebGL-3D_Mesh-990000?style=flat-square&logo=webgl&logoColor=white">
  <img alt="Canvas 2D" src="https://img.shields.io/badge/Canvas_2D-Mask_%26_Multiply-202020?style=flat-square">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=111">
  <img alt="No build" src="https://img.shields.io/badge/Build-Not_Required-2ea44f?style=flat-square">
</p>

---

## 🚀 三个核心工作区

| 工作区 | 解决什么痛点 | 核心底层能力 |
| :--- | :--- | :--- |
| **[3D 形变双屏对比](./auto-mesh/)** | 判断印花在 3D 面料表面的贴合度与拉伸褶皱是否真实 | WebGL 顶点位移、透视投影、线框模式、双屏联动对比 |
| **[Multi-Factory 批量出图](./batch-generator/)** | 实现多条模板流水线的同时预览、生成与 ZIP 批量打包 | 无限画布拖拽布局、底图与 Mask 配对渲染、JSZip 多线并行导出 |
| **[Free Canvas 自由画布](./free-canvas/)** | 无源本地协作板，可嵌套展示大厂网页与拖入运行本地 HTML 组件 | Chrome DNR 拦截扩展、Iframe 深度冻结机制、Blob URL 瞬时封装 |

---

## 🎨 Free Canvas: 纯前端自由画布
`free-canvas` 是一个专为提高协作和工具集成打造的轻量级画板：
* **静态秒开**：无任何 Node/PowerShell 后端服务，双击 `clickme.bat` 直接在本地拉起。
* **本地 HTML 拖入即用**：支持直接将本地编写的小工具（时钟、表单、自制前端）拖入画布，通过 `Blob URL` 瞬时在安全沙箱内封装实例化，地址栏显示其文件名，随用随删，内存安全回收。
* **高阶 Chrome 原生解锁插件与 Cookie 桥接**：内置 Manifest V3 解锁扩展（`extension/`），自动在 Chrome 底层网络栈抹除网页防嵌套 `X-Frame-Options` 与 `CSP` 响应头。同时在后台智能转译 Cookie 为 `SameSite=None; Secure`，打通跨域登录障碍。
  - **💡 登录避坑指南**：若画板内部分极严格的安全网站（如复杂单点登录 SSO）无法登录，您可以**先在常规浏览器网页标签页中登录该网站**（让浏览器记住 Cookie 登录态），随后在自由画布中刷新，即可自动识别并同步登录！
* **链接/弹窗跳转与 OAuth 分流**：自动拦截 Iframe 内的 `target="_blank"`。若检测到 `window.open` 带有弹出窗口特征参数（如 Google/三方 OAuth 登录弹窗），放行拉起原生小浮动窗口以完成安全登录；对其余标准链接强制在当前卡片原位跳转，绝不跳出。
* **🔙 网页独立导航历史堆栈（后退与刷新）**：Page 卡片增加了后退 `←` 与刷新 `↻` 双键，拥有专属 `history` 堆栈，支持 SPA 单页路由追踪与无刷新原生回退。
* **网页深度冻结 (Freeze)**：默认处于 Frozen 状态，展示精致的磨砂遮罩与 `🔒 按下 F 键 解冻组件` 小药丸，屏蔽一切干扰拖拽的网页鼠标事件。按下 F 键聚焦瞬间解冻进入交互，按 ESC 退出。

---

## 📦 技术架构

```text
POD-Print-Template-Creation/
├── index.html                   # 导航主控制面板
├── README.md                    # 本说明文件
├── auto-mesh/                   # 工作区 1：3D 双屏对比
│   ├── index.html
│   └── auto-mesh-generator.js
├── batch-generator/             # 工作区 2：Multi-Factory 批量出图
│   └── index.html
├── free-canvas/                 # 工作区 3：Free Canvas 自由画布
│   ├── index.html               # 画布前端主页
│   ├── index.js                 # 核心拖拽、缩放、表格与 Z-Index 调度器
│   ├── index.css                # Concentric 大圆角与拟物风 UI 样式
│   ├── clickme.bat              # 本地文件协议一键秒开脚本
│   └── extension/               # Chrome 解锁防嵌套网络拦截插件
│       ├── manifest.json        # 插件 Manifest V3 配置
│       ├── rules.json           # DNR 拦截规则
│       └── content.js           # 页面内跳转/弹窗强制锁定脚本
└── docs/assets/                 # 资源图片
```

---

## ⚡ 快速启动

1. 克隆本项目到本地：
   ```bash
   git clone https://github.com/Spacexist/POD-Print-Template-Creation.git
   cd POD-Print-Template-Creation
   ```
2. 双击项目根目录下的 **`clickme.bat`** 即可自动以默认浏览器打开双屏导航控制面板。
3. **载入外部限制网页（如 Google、TEMU、Baidu）**：
   - 打开 Chrome 浏览器，访问：`chrome://extensions/`
   - 打开右上角 **“开发者模式” (Developer mode)** 开关。
   - 点击左上角 **“加载已解压的扩展程序” (Load unpacked)**，选择 **`free-canvas/extension`** 文件夹导入。
   - 刷新画布，体验 100% 畅通无阻 of 网页分屏互动！
