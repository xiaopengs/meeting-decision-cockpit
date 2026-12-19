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
│   ├── core/decisionEngine.js    # 核心算法引擎（智能断句/声纹匹配/导图锁合并/立场三维投影）
│   ├── core/asrSettings.js       # 识别引擎设置：三引擎默认值/归一化/校验/本地持久化/云知声热词计数
│   ├── core/tencentAsr.js        # 腾讯云实时语音识别（WebSocket v2 签名/流式会话/连通性探测/结果解析）
│   ├── core/unisoundAsr.js       # 云知声 MaaS 实时语音转写（Bearer 握手/start 帧/PCM 流/结果与错误码解析）
│   ├── hooks/useMeetingStream.ts # Tauri 2.0 流式字幕监听与双模式降级 Hook
│   └── cockpit/                  # 会议决策驾驶舱工作台（按定稿 v1 原型 1:1 迁移为 React 组件）
│       ├── MeetingCockpit.tsx    # 主界面状态与布局（顶栏/导航/三栏网格/全局搜索/快捷键/Toast）
│       ├── LivePanel.tsx         # 实时流：时间轴形态（发言强度/悬停原话/回看/过滤）与实时字幕形态（说话人+字幕垂直滚动）
│       ├── StrategyPanel.tsx     # 讲解策略：我方观点 / 对方漏洞，一键复制与已讲标记
│       ├── MapPanel.tsx          # 共识脑图：节点选中、出处说明、锁定/取消共识、连线实时绘制
│       ├── StancePanel.tsx       # 各方观点与立场：表格卡片梳理（立场/权重/紧迫度条 + 应对建议 + 复制）
│       ├── TodoPanel.tsx         # 待办与责任人：勾选完成、回车新增
│       ├── BottomCards.tsx       # 底部卡片：发言分布联动过滤、防录屏保护、接下来
│       ├── SidePanel.tsx         # 右栏：声纹绑定槽、关键洞察手风琴、决策准备度
│       ├── InsightModal.tsx      # 决策推演弹窗（四维评分，ESC/遮罩关闭）
│       ├── SettingsPanel.tsx     # 设置抽屉：本地/腾讯云/云知声三引擎切换 + 凭证配置/校验/测试连接/保存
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
│   ├── tencentAsr.test.mjs       # 腾讯云 ASR 签名/解析/探测/流式会话与设置测试
│   └── unisoundAsr.test.mjs      # 云知声 MaaS 实时转写配置/校验/协议/解析/探测/流式会话测试
└── TEST_REPORT.md                # 自动化测试验证报告
```

## 原型截图

> 以下截图由 `prototype/meeting_decision_cockpit.html` 在 1440×900 视口下实际渲染截取；顶部为默认落地的「实时流 · 时间轴」主工作台，其余视图如下。

**实时流支持两种形态**：主面板头部可一键在「时间轴」与「实时字幕」之间切换——时间轴看发言强度与节奏，实时字幕按说话人逐句字幕垂直滚动（字幕区固定高度、内部可滚动，新句自动贴底），底部条实时标注当前发言人。

| 实时字幕形态 | 观点立场 |
| --- | --- |
| ![实时字幕：说话人 + 字幕逐条垂直滚动，底部显示正在说话的人](docs/screenshots/08-live-subtitle.webp) | ![各方观点与立场：表格卡片式梳理，含立场评分、核心观点、诉求筹码、权重与紧迫度](docs/screenshots/04-stance.webp) |
| 按说话人垂直滚动字幕、新句自动贴底，底部条显示「正在说话 · 实时转写中…」 | 表格卡片梳理各方立场（分值条）、核心观点、诉求与筹码、权重 / 紧迫度双条与应对建议 |

| 讲解策略 | 共识脑图 |
| --- | --- |
| ![讲解策略：我方观点与对方漏洞双栏卡片](docs/screenshots/02-strategy.webp) | ![共识脑图：议题根节点、分支与叶子结论](docs/screenshots/03-consensus-map.webp) |
| 我方观点 / 对方漏洞双栏卡片，支持一键复制与「已讲」标记 | 以议题为根节点的共识树，可锁定共识并查看出处 |

| 待办与责任人 | 决策推演弹窗 |
| --- | --- |
| ![待办与责任人：勾选完成、回车新增](docs/screenshots/05-todos.webp) | ![决策推演弹窗：四维评分与下一步建议](docs/screenshots/06-decision-modal.webp) |
| 勾选完成、回车新增，已完成数与待处理数实时联动 | 四维评分（锚定清晰度 / 漏洞覆盖 / 时间压迫 / 分工落地）与下一步建议 |

| 设置 · 腾讯云 ASR | 设置 · 云知声 MaaS 实时转写 |
| --- | --- |
| ![设置抽屉：三引擎切换、腾讯云凭证与测试连接结果](docs/screenshots/07-settings-tencent.webp) | ![设置抽屉：云知声 API Key、u2-asr 模型、语种、上下文、热词与测试连接结果](docs/screenshots/09-settings-unisound.webp) |
| 三引擎切换（本地 / 腾讯云 / 云知声），腾讯云凭证、热词表与「测试连接」结果 | 云知声 API Key、`u2-asr` 模型、24 语种、上下文提示与热词、说话人分离开关及「测试连接」结果 |

## 设置面板与云端 ASR（腾讯云 / 云知声 MaaS）

点击左侧导航底部的设置按钮或顶栏「本地 ASR / 腾讯云 ASR / 云知声 ASR」胶囊，打开设置抽屉：

- **识别引擎**：本地离线 ASR（默认，零上传）/ 腾讯云 ASR（实时流式，高准确率）/ 云知声 ASR（MaaS 实时转写 `a2t_realtime`，`u2-asr` 模型）。
- **腾讯云接入配置**：AppID、地域、SecretId、SecretKey（默认隐藏，仅保存在本机 `localStorage`）、识别模型（`16k_zh` / `16k_zh_large` / `16k_zh_en` / `16k_en`）、热词表 ID、自学习模型 ID。
- **云知声 MaaS 接入配置**：API Key（密码框，仅保存在本机）、模型（`u2-asr`），并按官方 [`realtime-asr` 文档](https://maas.unisound.com/docs/guide/speech/realtime-asr) 提供：
  - 语种 `language`（24 种，含 `zh-CN` / `en-US` / 粤语 / 藏 `zh-CN-bo` / 哈 `zh-CN-k-k` / 蒙 `zh-CN-mn` / 维 `zh-CN-ug` 等）；
  - 上下文提示 `context`（≤ 500 字，仅中文 / 英语语种生效）；
  - 热词 `hotwords`（逗号或空格分隔，最多 500 条，单个词不超过 5 个汉字或英文单词，仅中文 / 英语语种生效）；
  - 转写开关：智能标点 `punctuation`、数字规范化 `post_proc`、说话人分离 `speaker_separate`（藏 / 哈 / 蒙 / 维语种不支持分离，会自动校验拦截）。
- **转写选项**：智能标点、语气词过滤、说话人分离、断线自动回退本地识别。
- **测试连接**：
  - 腾讯云：按官方实时语音识别 WebSocket v2 协议生成 `HMAC-SHA1` 签名并握手 `wss://asr.cloud.tencent.com/asr/v2/{appId}`，返回真实握手延迟或可读错误。
  - 云知声：按 `wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr` 生成 `Authorization: Bearer {API Key}` 握手头，浏览器内先完成协议预检（URL / Bearer 头 / `start` 帧 / 字段校验），注入原生 `connect` 时执行真实握手并返回延迟。
- **实时转写客户端**：`src/core/tencentAsr.js` 的 `createTencentAsrClient()` 发送 16 kHz PCM 二进制帧、解析 `slice_type` 0/1/2 结果；`src/core/unisoundAsr.js` 的 `createUnisoundAsrClient()` 建连后先发 `{"type":"start","data":{…}}` 再发送 PCM 二进制帧，支持 `heartbeat` / `end` 控制帧，并解析 ResultVO（`base_resp` / `text` / `type` / `end` / `speaker` 与错误码 100001、203001–203005）；`probeTencentAsr()` / `probeUnisoundAsr()` 用于连通性探测。设置模型与校验规则统一在 `src/core/asrSettings.js`。

> 浏览器 WebSocket 无法自定义 `Authorization` 请求头，云知声的 Bearer 握手与腾讯云的 SecretKey 签名均应由桌面端原生层（Tauri Rust 侧）建连或代理；原型阶段配置仅保存在本机 `localStorage`，生产环境建议迁移到 Windows Credential Manager。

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
