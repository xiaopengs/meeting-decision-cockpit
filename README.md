# 会议决策驾驶舱（Meeting Decision Cockpit）

基于 **Tauri 2.0 (Rust) + React 18 + TypeScript + Tailwind CSS** 的 Windows PC 会议决策桌面应用工程框架与高保真原型。

> **在线交互原型（GitHub Pages）**：<https://xiaopengs.github.io/meeting-decision-cockpit/>
>
> 无需安装任何环境，浏览器直接打开即可体验完整高保真交互原型。

## 目录结构

```text
meeting-decision-cockpit/
├── docs/
│   ├── PRD_UX_DESIGN.md          # 产品需求与 UX 交互设计规范
│   ├── TECH_ARCHITECTURE.md      # Windows 技术架构与 AI 管线选型
│   └── DATABASE_SCHEMA.sql       # SQLite + sqlite-vec 本地加密建表脚本
├── prototype/
│   └── meeting_decision_cockpit.html  # 独立可交互高保真原型（双击浏览器直接打开）
├── src/                          # React 18 + TypeScript 前端应用
│   ├── types/meeting.ts          # 领域数据模型
│   ├── core/decisionEngine.ts    # 核心算法引擎（智能断句/声纹匹配/导图锁合并/3D立方投影）
│   ├── hooks/useMeetingStream.ts # Tauri 2.0 流式字幕监听与双模式降级 Hook
│   └── components/MeetingCockpit.tsx  # 桌面驾驶舱主界面组件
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
│   └── decisionEngine.test.mjs   # Node 原生自动化测试套件
└── TEST_REPORT.md                # 自动化测试验证报告
```

## 快速开始

### 1. 直接体验高保真交互原型（无需环境）
直接用 Chrome / Edge 双击打开 `prototype/meeting_decision_cockpit.html`。

### 2. 运行核心业务逻辑自动化测试（Node 18+）
```bash
npm test
```

### 3. 在 Windows 10/11 本机启动完整桌面应用
前置环境：Node.js 18+、Rust (MSVC toolchain)、WebView2 Runtime（Win10/11 已内置）。
```bash
npm install
npm run tauri dev
```

### 4. 运行 Rust 后端单元测试（Windows / Rust 环境）
```bash
cd src-tauri && cargo test
```
