# 会议决策驾驶舱（Meeting Decision Cockpit）

基于 **Tauri 2.0 (Rust) + React 18 + TypeScript + Tailwind CSS** 的 Windows PC 会议决策桌面应用工程框架与高保真原型。

> **在线交互原型（GitHub Pages）**：<https://xiaopengs.github.io/meeting-decision-cockpit/>
>
> 无需安装任何环境，浏览器直接打开即可体验完整高保真交互原型。

![会议决策驾驶舱 · 主工作台（实时流）](docs/screenshots/01-live-timeline.webp)

## 目录结构

```text
meeting-decision-cockpit/
├── docs/
│   ├── screenshots/              # 原型界面截图（本 README 引用）
│   ├── PRD_UX_DESIGN.md          # 产品需求与 UX 交互设计规范
│   ├── TECH_ARCHITECTURE.md      # Windows 技术架构与 AI 管线选型
│   └── DATABASE_SCHEMA.sql       # SQLite + sqlite-vec 本地加密建表脚本
├── prototype/
│   └── meeting_decision_cockpit.html  # 独立可交互高保真原型（双击浏览器直接打开）
├── src/                          # React 18 + TypeScript 前端应用
│   ├── App.tsx / main.tsx        # 应用入口
│   ├── types/meeting.ts          # 领域数据模型
│   ├── core/decisionEngine.js    # 核心算法引擎（智能断句/声纹匹配/导图锁合并/3D立方投影）
│   ├── core/tencentAsr.js        # 腾讯云实时语音识别（WebSocket v2 签名/流式会话/连通性探测/结果解析）
│   ├── hooks/useMeetingStream.ts # Tauri 2.0 流式字幕监听与双模式降级 Hook
│   └── cockpit/                  # 会议决策驾驶舱工作台（按定稿 v1 原型 1:1 迁移为 React 组件）
│       ├── MeetingCockpit.tsx    # 主界面状态与布局（顶栏/导航/三栏网格/全局搜索/快捷键/Toast）
│       ├── LivePanel.tsx         # 实时流：发言强度时间轴、悬停原话、点击回看、发言人过滤
│       ├── StrategyPanel.tsx     # 讲解策略：我方观点 / 对方漏洞，一键复制与已讲标记
│       ├── MapPanel.tsx          # 共识脑图：节点选中、出处说明、锁定/取消共识、连线实时绘制
│       ├── CubePanel.tsx         # 观点人立方：3D 透视投影、拖拽旋转、节点坐标详情
│       ├── TodoPanel.tsx         # 待办与责任人：勾选完成、回车新增
│       ├── BottomCards.tsx       # 底部卡片：发言分布联动过滤、防录屏保护、接下来
│       ├── SidePanel.tsx         # 右栏：声纹绑定槽、关键洞察手风琴、决策准备度
│       ├── InsightModal.tsx      # 决策推演弹窗（四维评分，ESC/遮罩关闭）
│       ├── SettingsPanel.tsx     # 设置抽屉：识别引擎切换 + 腾讯云 ASR 接入配置/测试连接/保存
│       ├── data.ts               # 原型演示数据与类型定义
│       ├── icons.tsx             # 内联 SVG 图标精灵
│       ├── clipboard.ts          # 剪贴板复制（含降级实现）
│       └── cockpit.css           # 完整视觉样式与响应式断点
├── src-tauri/                    # Tauri 2.0 + Rust Windows 原生后端
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   └── src/
│       ├── lib.rs                # Tauri 命令注册与异步流式管线
│       ├── audio_capture.rs      # WASAPI 双轨内录（Loopback + Mic）采集线程
│       ├── privacy.rs            # Win32 WDA_EXCLUDEFROMCAPTURE 防录屏保护
│       └── voiceprint.rs         # 余弦相似度声纹匹配与质心更新模块（含 Rust 单测）
├── tests/
│   ├── decisionEngine.test.mjs   # 核心算法与工程完整性测试
│   └── tencentAsr.test.mjs       # 腾讯云 ASR 签名/解析/探测/流式会话测试
└── TEST_REPORT.md                # 自动化测试验证报告
```

## 原型截图

> 以下截图由 `prototype/meeting_decision_cockpit.html` 在 1440×900 视口下实际渲染截取；顶部为默认落地的「实时流」主工作台，其余视图如下。

| 讲解策略 | 共识脑图 |
| --- | --- |
| ![讲解策略：我方观点与对方漏洞双栏卡片](docs/screenshots/02-strategy.webp) | ![共识脑图：议题根节点、分支与叶子结论](docs/screenshots/03-consensus-map.webp) |
| 我方观点 / 对方漏洞双栏卡片，支持一键复制与「已讲」标记 | 以议题为根节点的共识树，可锁定共识并查看出处 |

| 观点人立方 | 待办与责任人 |
| --- | --- |
| ![观点人立方：三维坐标、拖拽旋转与节点详情](docs/screenshots/04-opinion-cube.webp) | ![待办与责任人：勾选完成、回车新增](docs/screenshots/05-todos.webp) |
| 立场 / 权重 / 紧迫度三维坐标，可拖拽旋转并点选发言人查看详情 | 勾选完成、回车新增，已完成数与待处理数实时联动 |

| 决策推演弹窗 | 设置 · 腾讯云 ASR |
| --- | --- |
| ![决策推演弹窗：四维评分与下一步建议](docs/screenshots/06-decision-modal.webp) | ![设置抽屉：引擎切换、腾讯云凭证与测试连接结果](docs/screenshots/07-settings-asr.webp) |
| 四维评分（锚定清晰度 / 漏洞覆盖 / 时间压迫 / 分工落地）与下一步建议 | 引擎切换、腾讯云凭证配置、转写选项与「测试连接」结果 |

## 设置面板与云端 ASR（腾讯云语音识别）

点击左侧导航底部的设置按钮或顶栏「本地 ASR / 腾讯云 ASR」胶囊，打开设置抽屉：

- **识别引擎**：本地离线 ASR（默认，零上传）/ 腾讯云 ASR（实时流式，高准确率）。
- **腾讯云接入配置**：AppID、地域、SecretId、SecretKey（默认隐藏，仅保存在本机 `localStorage`）、识别模型（`16k_zh` / `16k_zh_large` / `16k_zh_en` / `16k_en`）、热词表 ID、自学习模型 ID。
- **转写选项**：智能标点、语气词过滤、说话人分离、断线自动回退本地识别。
- **测试连接**：按官方实时语音识别 WebSocket v2 协议生成 `HMAC-SHA1` 签名并握手 `wss://asr.cloud.tencent.com/asr/v2/{appId}`，返回真实握手延迟或可读错误。
- **实时转写客户端**：`src/core/tencentAsr.js` 提供 `createTencentAsrClient()`，可直接发送 16 kHz PCM 二进制帧、结束流并解析中间/定稿结果；`probeTencentAsr()` 用于连通性探测。

> 生产环境建议把 SecretKey 迁移到系统凭据库（Windows Credential Manager），或改由 Rust 侧签名建连；当前原型按「仅保存在本机」的方式落地，便于联调。

## 快速开始

### 1. 直接体验高保真交互原型（无需环境）
直接用 Chrome / Edge 双击打开 `prototype/meeting_decision_cockpit.html`，或访问在线版 <https://xiaopengs.github.io/meeting-decision-cockpit/>。

### 2. 本地运行 React 版驾驶舱工作台（Node 18+）
```bash
npm install
npm run dev      # http://localhost:1420
npm run build    # 类型检查 + 产物构建到 dist/
```

### 3. 运行核心业务逻辑自动化测试（Node 18+）
```bash
npm test
```

### 4. 在 Windows 10/11 本机启动完整桌面应用
前置环境：Node.js 18+、Rust (MSVC toolchain)、WebView2 Runtime（Win10/11 已内置）。
```bash
npm install
npm run tauri dev
```

### 5. 运行 Rust 后端单元测试（Windows / Rust 环境）
```bash
cd src-tauri && cargo test
```
