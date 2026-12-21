# 会议决策系统（Meeting Decision System）

基于 **Tauri 2.0 (Rust) + React 18 + TypeScript + Tailwind CSS** 的 Windows PC 会议决策桌面应用工程框架与高保真原型。

> **在线交互原型（GitHub Pages）**：<https://xiaopengs.github.io/meeting-decision-cockpit/>
>
> 无需安装任何环境，浏览器直接打开即可体验完整高保真交互原型。

> **文档导航**：[整体架构方案说明](docs/ARCHITECTURE.md) · [新建会议流程与模型配置](docs/NEW_MEETING_FLOW.md) · [会议 Agent 框架与选型](docs/AGENT_FRAMEWORK.md)（[交互版](docs/agent-framework.html)） · [Pi 集成与会议专用 Skill](docs/PI_AGENT_INTEGRATION.md) · [编译环境指导](docs/BUILD_GUIDE.md) · [技术架构选型](docs/TECH_ARCHITECTURE.md) · [PRD / UX 设计规范](docs/PRD_UX_DESIGN.md) · [测试验证报告](TEST_REPORT.md)

![会议决策系统 · 主工作台（首页双栏：实时字幕 + 发言分布 / 待办事项）](docs/screenshots/01-live-timeline.webp)

## 目录结构

```text
meeting-decision-cockpit/
├── docs/
│   ├── screenshots/              # 原型界面截图（本 README 引用）
│   ├── ARCHITECTURE.md           # 整体架构方案说明（分层、模块清单、关键链路、协议对比、安全与演进）
│   ├── NEW_MEETING_FLOW.md       # 新建会议流程与模型配置设计（三步向导 / ASR 与大模型配置 / 持久化 / 测试）
│   ├── BUILD_GUIDE.md            # 编译环境指导（Windows/MSVC/Rust/WebView2 安装、自检、排错、CI 与发布）
│   ├── PRD_UX_DESIGN.md          # 产品需求与 UX 交互设计规范
│   ├── TECH_ARCHITECTURE.md      # Windows 技术架构与 AI 管线选型
│   ├── AGENT_FRAMEWORK.md        # 会议 Agent 框架方案与选型（五层管线 / 10 个处理单元 / 选型矩阵 / 成本试算）
│   ├── agent-framework.html      # 交互版方案页：权重可调的选型矩阵 + 成本试算（可随 Pages 在线访问）
│   ├── PI_AGENT_INTEGRATION.md   # Pi 集成方案：RPC 子进程、用户配置模型、会议专用 skill、工具面收敛与实测记录
│   └── DATABASE_SCHEMA.sql       # SQLite + sqlite-vec 本地加密建表脚本
├── skills/
│   └── meeting-decision/         # 会议专用 skill（Pi Skill 规范）：SKILL.md + 4 份 references + 校验/回放脚本 + 样例
├── integrations/
│   └── pi/meeting-board.ts       # Pi 扩展：只注册 board_read / board_propose 两个会议黑板工具
├── prototype/
│   └── meeting_decision_cockpit.html  # 独立可交互高保真原型（双击浏览器直接打开）
├── src/                          # React 18 + TypeScript 前端应用
│   ├── App.tsx / main.tsx        # 应用入口
│   ├── types/meeting.ts          # 领域数据模型
│   ├── core/decisionEngine.js    # 核心算法引擎（智能断句/声纹匹配/导图锁合并/立场三维投影）
│   ├── core/asrSettings.js       # 识别引擎设置：三引擎默认值/归一化/校验/本地持久化/云知声热词计数
│   ├── core/agentSettings.js     # 会议 Agent（大模型）配置：8 家服务商预设/校验/持久化/真实 HTTP 连接探测
│   ├── core/meetingSetup.js      # 新建会议：信息校验/会议档案记录（不含凭证）/历史会议视图适配/持久化
│   ├── core/tencentAsr.js        # 腾讯云实时语音识别（WebSocket v2 签名/流式会话/连通性探测/结果解析）
│   ├── core/unisoundAsr.js       # 云知声 MaaS 实时语音转写（Bearer 握手/start 帧/PCM 流/结果与错误码解析）
│   ├── core/speakerRegistry.js   # 本场发言人注册表（本场派生 → 归档兜底）+ 发言分布最大余数法 + speakerOfCol（纯逻辑，Node 可测）
│   ├── core/xfileProfiles.js     # 人物 X 档案：身份背景/性格/观点主张/声纹模型、校验、localStorage 档案库、声纹→发言人自动识别（纯逻辑，Node 可测）
│   ├── core/cockpitSearch.js     # 历史会议搜索纯逻辑：会议卡片 / 发言记录的匹配与过滤
│   ├── assets/                   # cedar.jpg（雪松雪景 1920×1280）· cedar-thumb.jpg（主题卡片缩略图）
│   ├── hooks/useMeetingStream.ts # Tauri 2.0 流式字幕监听与双模式降级 Hook
│   └── cockpit/                  # 会议决策系统工作台（与最新原型 1:1 同步的 React 组件）
│       ├── MeetingCockpit.tsx    # 主界面状态与布局（主题切换/演示模式开关/发言人注册表/面板联动/历史会议/新建会议/快捷键/Toast）
│       ├── MeetingWizard.tsx     # 新建会议三步向导：会议信息 → 识别模型（ASR）→ 大模型（会议 Agent）+ 创建确认
│       ├── AgentFields.tsx       # 会议 Agent 字段组（服务商/模型/Base URL/API Key/思考档位/测试连接），设置面板与向导共用
│       ├── LivePanel.tsx         # 首页左 2/3：实时字幕（默认形态：筛选 chips + 字幕流 + 当前说话人）与时间轴形态（悬停原话/回看）
│       ├── SharePanel.tsx        # 首页右栏：发言分布（按字幕段权重实时派生百分比，点击联动筛选）
│       ├── TodoPanel.tsx         # 首页右栏：待办事项（勾选、回车新增、空态）
│       ├── StrategyPanel.tsx     # 立论策略：问题讨论点 → 我方切入点 / 其他切入点 / 对方逻辑 / 对方漏洞
│       ├── InsightsPanel.tsx     # 关键洞察：7 条洞察手风琴（互斥展开）
│       ├── MapPanel.tsx          # 共识脑图：节点选中、出处说明、锁定/取消共识、连线实时绘制
│       ├── StancePanel.tsx       # 观点立场矩阵：纵轴讨论点 × 横轴各方立场（动态列，选格看建议 / 列头聚焦）
│       ├── HistoryPanel.tsx      # 历史会议：归档会议 + 新建的进行中会议（置顶、配置快照标签、发言实时同步、头部「新建会议」与面板内搜索）
│       ├── PanelEmpty.tsx        # 演示数据未加载时静态面板（立论策略 / 洞察 / 脑图 / 立场）的空态占位
│       ├── XFileDrawer.tsx       # 人物 X 档案抽屉：左侧档案列表 + 右侧编辑（身份背景 / 性格 / 观点主张 / 声纹录入），支持为未知发言人建档或绑定已有档案
│       ├── SettingsPanel.tsx     # 设置抽屉：外观主题 / 会议 Agent（大模型）/ 三引擎 ASR / 隐私保护 / 人物 X 档案（声纹库入口，不预设发言人）
│       ├── data.ts               # 演示数据与类型定义（与原型同步）
│       ├── icons.tsx             # 内联 SVG 图标精灵
│       ├── clipboard.ts          # 剪贴板复制（含降级实现）
│       └── cockpit.css           # 完整视觉样式（晨雾/霜夜主题、面板联动、历史会议）与响应式断点
├── src-tauri/                    # Tauri 2.0 + Rust Windows 原生后端
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   ├── audio-core/               # meeting-audio-core：零拷贝帧切分、内录状态机、AVX-512/AVX2 RMS、格式回退（独立 crate，可在 Linux 单测）
│   └── src/
│       ├── lib.rs                # Tauri 命令注册与异步流式管线
│       ├── audio_capture.rs      # WASAPI 双轨内录（Loopback + Mic）线程编排与背压投递
│       ├── privacy.rs            # Win32 WDA_EXCLUDEFROMCAPTURE 防录屏保护
│       └── voiceprint.rs         # 余弦相似度声纹匹配与质心更新模块（含 Rust 单测）
├── scripts/
│   ├── verify-windows.ps1        # Windows 一键编译验证：环境体检 + 前端 / 音频核心 / Tauri 6 步测试（PASS/FAIL 汇总 + 日志）
│   └── verify-windows.cmd        # 双击包装（Bypass 执行，结束时暂停显示结果）
├── tests/
│   ├── decisionEngine.test.mjs   # 核心算法与工程完整性测试
│   ├── tencentAsr.test.mjs       # 腾讯云 ASR 签名/解析/探测/流式会话与设置测试
│   ├── unisoundAsr.test.mjs      # 云知声 MaaS 实时转写配置/校验/协议/解析/探测/流式会话测试
│   ├── speakerRegistry.test.mjs  # 发言人注册表 / 发言分布 / 本场派生与归档兜底测试
│   ├── cockpitSearch.test.mjs    # 历史会议搜索与过滤测试
│   ├── agentSettings.test.mjs    # 会议 Agent（大模型）配置：预设/归一/校验/持久化/探测测试
│   ├── meetingSetup.test.mjs     # 新建会议：校验/记录结构/凭证隔离/持久化/历史视图适配测试
│   ├── xfileProfiles.test.mjs    # 人物 X 档案：归一化/校验/声纹录入/持久化/未知发言人派生/声纹匹配自动识别测试
│   └── e2e/cockpit.e2e.mjs       # React 应用真实浏览器端到端功能测试（npm run test:ui，178 项断言）
└── TEST_REPORT.md                # 自动化测试验证报告
```

## 架构总览

同一产品以三种形态交付，共用一套领域逻辑与视觉规范：

| 形态 | 入口 | 运行时 | 说明 |
| --- | --- | --- | --- |
| ① 高保真单文件原型 | `prototype/meeting_decision_cockpit.html` | 浏览器 | 内联 CSS/JS + SVG 图标精灵 + 内嵌雪松雪景照片（JPEG base64），无构建、无依赖；默认「霜夜」主题，可切换「晨雾」；视觉与交互基线，GitHub Pages 直接发布 |
| ② React Web 版 | `index.html` + `src/` | Node.js + 浏览器 | React 18 + TypeScript + Vite 6，与原型功能同步（主题、面板联动、历史会议内搜索、演示模式、新建会议与模型配置）；端到端测试 `npm run test:ui` 真实浏览器验证 |
| ③ Windows 桌面版 | `src-tauri/` | Tauri 2.0 + WebView2 | Rust 原生层：WASAPI 双轨采集、Win32 防录屏、声纹匹配 |

```text
┌──────────────────────────────── 展现层 src/cockpit/ ────────────────────────────────┐
│ MeetingCockpit（壳/状态） · LivePanel · SharePanel · TodoPanel · StrategyPanel ·    │
│ InsightsPanel · MapPanel · StancePanel · HistoryPanel · MeetingWizard · AgentFields │
│ XFileDrawer · PanelEmpty · SettingsPanel                                            │
├──────────────────── 集成层 src/hooks/ + src/types/ ─────────────────────────────────┤
│ useMeetingStream（Tauri 运行时探测 / invoke / listen）· 领域类型定义                  │
├──────────────────── 领域层 src/core/（纯 ESM + .d.ts，可被 Node 直测）──────────────┤
│ decisionEngine · asrSettings · agentSettings · meetingSetup · tencentAsr ·         │
│ unisoundAsr · speakerRegistry · xfileProfiles · cockpitSearch                      │
├──────────────────── 原生层 src-tauri/src/（Rust）──────────────────────────────────┤
│ lib.rs 命令/事件 · audio_capture.rs WASAPI 双轨 · privacy.rs 防录屏 · voiceprint.rs  │
└─────────────────────────────────────────────────────────────────────────────────────┘
   存储：localStorage[meeting-cockpit.asr.v1 / .agent.v1 / .meetings.v1 / .current-meeting.v1 / .xfiles.v1]（现状） → SQLite + sqlite-vec（规划）
   外部：腾讯云实时语音识别 · 云知声 MaaS 实时转写 · Google Fonts（可回退系统字体）
```

- **关键链路**：WASAPI 双轨 → `mpsc` → `TranscriptEvent` → `meeting:transcript` 事件 → 前端；云端 ASR 由「设置校验 → 探测/建连 → `start`/PCM/`end` 帧 → 结果解析」四段组成，腾讯云 HMAC 签名入 URL、云知声 Bearer 头由原生层建连。
- **状态模型**：`MeetingCockpit` 集中持有主题、页签、筛选、播放、演示模式（`demoOn`）、时间轴列（`cols`）、待办、**X 档案库**（`xfiles` 持久化档案 / `demoXfiles` 演示副本）、会议 Agent 配置、已创建会议列表与当前会议等状态；本场发言人 `order` 与 `registry` 不再手工维护，由 `clusterOrderFromCols(cols)` + `buildSessionSpeakers(profiles, order)` 从「本场声纹簇 × X 档案声纹库」实时派生；最新原话只记录模式 / 时间 / 声纹簇，发言人姓名随档案实时派生（改名即联动）；`LivePanel` 持有「实时字幕 / 时间轴」形态切换；`HistoryPanel` 持有面板内搜索词（显式搜索仅作用于历史会议）；`MeetingWizard` 持有向导三步与三组草稿（会议信息 / ASR / 会议 Agent）；`StancePanel` / `StrategyPanel` / `SettingsPanel` 各自持有局部状态。发言分布由 `src/core/speakerRegistry.js` 的 `computeShares()` 从当前 `cols` 实时派生，不落库。
- **响应式**：断点 1180 / 900 / 520 px；实时字幕区在窄视口按 360 / 320 / 300 px 固定高度并内部滚动。
- **人物 X 档案与声纹自动识别（不预设发言人）**：每份 X 档案含姓名、人物关系（我方 / 客户方 / 竞品 / 其他，决定头像配色与阵营）、职务角色、单位、**身份背景**、**性格**（标签）、**观点主张**（多条）与**声纹**（是否录入、样本数、置信度、模板 / 簇 id），可新建 / 编辑 / 删除 / 录入（重采样）声纹，档案库持久化到 `localStorage[meeting-cockpit.xfiles.v1]`。会议开始时不预置任何发言人：没有字幕就没有发言人（发言分布空态「尚未识别到发言人」）；声纹簇按首次出现顺序进入本场 `order`，与档案声纹模板匹配命中 → 实名 + 声纹置信度 + 档案配色，未命中 → 「未知发言人 N」（发言分布标「待建档」，实时字幕标签为可点击按钮「未识别 · 点击建档」→ 打开 X 档案抽屉的绑定模式：绑定已有档案或新建档案并绑定，绑定即录入本场声纹，全站立即实名）。改名 / 改关系 / 录入声纹后，实时字幕、发言分布、筛选 chips、最新原话、观点立场矩阵列头与格内发言人同步刷新。演示模式使用临时示例档案（林知远 / 张明远 / 李敏已录入 → 自动识别 3 位，王蕾未录入 → 留下 1 位待建档），不读写档案库。
- **历史会议**：新增「历史会议」面板（侧栏时钟入口 / 页签 / 移动端页签均可进入），左侧归档会议列表（4 场归档会议 + 新建的进行中会议），右侧按时间顺序回放当时发言记录并标注关键句（风险 / 分歧 / 待办）；**搜索框收在历史会议面板内**（会议列表上方，`⌘K / Ctrl+K` 可从任意页签切到历史会议并聚焦），只过滤会议卡片与发言记录，不再波及立论策略 / 洞察等其它面板。
- **演示模式（mock 数据收进按钮）**：默认进入为空会话——标题行「尚未开始会议」、计时 `00:00:00`、状态「待机」、实时字幕 / 待办 / 立论策略 / 关键洞察 / 共识脑图 / 观点立场全部为空态，不再自动播放任何示例数据。点击顶栏「演示」按钮后加载示例会议（Q3 ERP 重构 · 42:31、21 条字幕、4 条待办、全部分析面板数据）并每 3 秒模拟新发言；再次点击「退出演示」回到进入前的会话（无会议 → 待机；新建会议 → 该会议空会话）。演示数据不写入会议档案、不跨刷新保留。
- **简化顶部指标**：移除「决策准备度 17/20」指标与决策推演弹窗、移除「声纹识别准确率 98.4%」，标题行右侧只保留「会议已进行」计时。
- **新建会议与模型配置**：顶栏与历史会议面板均可打开「新建会议」三步向导——会议信息 → 识别模型（ASR，默认继承全局设置）→ 大模型（会议 Agent，默认继承 + 真实 HTTP 测试连接）→ 创建确认；创建后生成进行中会议档案（`live`）、重置本场会话、进入实时字幕空态、在历史会议置顶选中并支持刷新恢复。详见 [docs/NEW_MEETING_FLOW.md](docs/NEW_MEETING_FLOW.md)。
- **响应式**：断点 1180 / 900 / 520 px；实时字幕区在窄视口按 360 / 320 / 300 px 固定高度并内部滚动；≤ 520px 时顶栏「识别模型 / 演示」收成图标按钮、隐藏「在线支持」，保证 390px 宽度不裁切；历史会议搜索框在侧栏内占满整行。
- **视觉主题**：默认「霜夜」深色主题——深海蓝调处理后的雪松雪景高清照片（1920×1280 内嵌 JPEG，来源 Wikimedia Commons `Snow falling on cedars 2`，CC0）+ 半透明磨砂玻璃面板 + 冰蓝强调色；顶栏主题按钮或「设置 → 外观主题」可切换「晨雾」浅色工作台，选择写入 `localStorage[mdc-theme]` 持久化，未选择时回退默认「霜夜」。
- **功能测试（React 版）**：`npm test` 76 项（核心算法 / ASR / 发言人注册表 / **人物 X 档案** / 搜索逻辑 / 会议 Agent 配置 / 新建会议 / 工程完整性）+ `npm run test:ui` 178 项真实浏览器端到端断言（Chromium headless + CDP 点击 `vite build` 产物，覆盖初始待机空会话与「演示」开关、主题切换与持久化、X 档案抽屉查看 / 校验 / 新建 / 录入声纹、未知发言人点击建档绑定与改名全站实名联动、真实档案库空态新建 / 持久化 / 刷新保留 / 删除、筛选联动、新字幕到达重算、立场矩阵聚焦、历史会议切换与面板内搜索（含 ⌘K）、新建会议三步向导与真实模型端点探测 / 持久化 / 创建后不自动播 mock / 演示退出 / 刷新恢复、已移除的准备度与弹窗、立论策略选中框不裁切、移动端无溢出、全流程零 JS 异常）。
- 完整的分层说明、模块清单、时序图、云端协议对比、数据模型、安全边界、现状与演进路线见 **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。

## 会议 Agent 框架（方案与选型）

实时会议内容的处理不是「接一个大模型」：每个 Agent 何时触发、拿多少上下文、写回哪个状态域、失败怎么降级，都需要一套确定性框架。完整方案见 **[docs/AGENT_FRAMEWORK.md](docs/AGENT_FRAMEWORK.md)**，交互版（权重可拖的选型矩阵 + 成本试算）见 **[docs/agent-framework.html](docs/agent-framework.html)** · 在线版 <https://xiaopengs.github.io/meeting-decision-cockpit/agent-framework.html>。

> **v1.1 落地选择（2026-12-20）**：Agent 运行时采用 **Pi（`@earendil-works/pi-coding-agent`）+ 会议专用 skill `meeting-decision`**，以 RPC 子进程方式集成；Rust 侧保留规则信号、调度、校验与黑板。详见 **[docs/PI_AGENT_INTEGRATION.md](docs/PI_AGENT_INTEGRATION.md)**。

| 落地维度 | 结论 |
| --- | --- |
| 集成 | Pi 1.10.0 RPC 子进程（JSONL over stdio），由 Tauri 壳托管；固定版本 sidecar，`--agent-dir` 指向应用私有目录 |
| 模型配置 | 设置页「会议 Agent」：服务商 / Base URL / 模型 ID / API Key / 思考档位；写私有 `models.json`，Key 仅经环境变量注入，不改 `~/.pi` |
| 领域规则 | skill `meeting-decision`：8 个任务（topics / claims / stances / consensus / insights / todos / rebuttals / summary）+ 9 条硬规则 + 引用/数字校验器 |
| 工具面 | 只暴露 `board_read` / `board_propose`；无文件、命令、网络工具；`--no-context-files` 防提示词注入 |
| 实测（Pi 1.10.0） | 加载 `skill:meeting-decision` → 仅 2 个工具 → board_read → board_propose 被拒 → 修正重试 → 接受 → `agent_settled`（本地 mock 全程 0.3s） |

| 维度 | 结论 |
| --- | --- |
| 架构 | 五层：采集（已有）→ 感知（已有）→ **规则信号层** → **Agent 运行时** → 视图模型合成 |
| 编排 | 自研确定性黑板状态机：Agent 之间不对话，单一写入者 + 版本号 + 出处校验；编排器本身不调用 LLM |
| 单元 | 1 个规则信号层 A0 + 9 个专职 Agent（字幕规整、议题、论点、立场、共识、攻防推演、洞察、待办、纪要） |
| 调度 | 事件 / 节拍 / 用户三类触发；1.5s 稳定窗 + 1s 微批；并发 3 路；单会预算 300k tokens，超限熔断只走本地 |
| 模型路由 | Tier 0 规则 → Tier 1 本地 Qwen3-4B/8B → Tier 2 云中档（GLM-5.3-Flash / DeepSeek V4 Flash 等实测择一）→ Tier 3 云深档（DeepSeek V4 / GLM-5） |
| 成本 | 均衡混合默认约 **¥1.58 / 会议小时**（40h/月 ≈ ¥63）；经济组合 ¥1.01；全本地 ¥0 API；全云高配 ¥3.86 |
| 实时目标 | 定稿 → 卡片增量端到端 P95 ≤ 3s；轻任务 1.5s、中档 3s、深档 8s；100% 出处可定位、幻觉率 ≤ 2% |

## 编译环境要求

| 目标 | 前置环境 | 构建 / 运行 |
| --- | --- | --- |
| 高保真原型 | 任意现代浏览器（Chrome / Edge） | 无需构建：直接打开 `prototype/meeting_decision_cockpit.html` 或访问在线版 |
| React Web 版 | Git、**Node.js 20 LTS+（≥18.18）**、npm、8 GB 内存建议 | `npm install` → `npm run dev`（:1420）/ `npm run build`（`tsc` 严格检查 + Vite 打包）/ `npm test`（76 项）/ `npm run test:ui`（构建 + 浏览器 E2E 178 项） |
| Windows 桌面版 | 上述全部 + **Windows 10 2004+ / 11**、**VS 2022 C++ 生成工具**（MSVC v143 + Windows SDK）、**Rust stable-msvc**（≥1.77.2）、**WebView2 Runtime** | `npm run tauri dev` / `npm run tauri build`（MSI / NSIS 产物在 `src-tauri/target/release/bundle/`） |

Windows 从零安装（管理员 PowerShell）：

```powershell
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
winget install --id Rustlang.Rustup -e
winget install --id Microsoft.EdgeWebView2Runtime -e
rustup default stable-x86_64-pc-windows-msvc
```

> 逐步安装说明、环境自检清单、常见编译错误排查（链接器缺失、GNU 工具链、端口占用、图标缺失、镜像配置）、Rust 单测与 CI / Pages 发布流程，详见 **[docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md)**。

## 体积与性能优势

### 安装包体积（Windows 桌面版）

| 组成 | 大小 | 说明 |
| --- | --- | --- |
| 前端 `dist/` | **约 1.0 MB**（实测：JS 296 KB / gzip 94 KB + CSS 111 KB / gzip 21 KB + 雪松背景图 564 KB + 缩略图 38 KB） | 运行时依赖仅 `react` / `react-dom` / `zustand` / `lucide-react` 四个，Vite 已 tree-shake |
| 可执行文件（release） | 约 **4–7 MB**（估算） | 已启用 `[profile.release]`：`strip`、`LTO`、`opt-level = "s"`、`panic = "abort"`、`codegen-units = 1`；未做这些优化时通常 12–20 MB |
| NSIS 安装包（主分发） | 约 **2–4 MB**（估算） | LZMA 压缩；默认 `downloadBootstrapper` 不内嵌 WebView2 |
| MSI 安装包（GPO 分发） | 约 **3–5 MB**（估算） | WiX 生成，通常比 NSIS 略大 |
| 安装后磁盘占用 | 约 **8–15 MB**（估算） | 复用系统已装 WebView2（Win11 内置，Win10 按需由引导器安装） |

- **不打包浏览器内核**：Tauri 2 复用系统 WebView2，安装包只含 Rust 原生可执行文件 + 前端静态资源（对比 Electron 动辄 80–150 MB）。
- **WebView2 安装模式**：不要选 `offlineInstaller` 或固定版本（会增大 100 MB 以上）；仅目标机完全断网时才用 `embedBootstrapper`（约 +2 MB）。
- 估算项以本机 `npm run tauri build` 实际产物为准；用 `scripts/verify-windows.ps1 -FullBuild` 时脚本会在打包结束后列出每个 `.msi` / `.exe` 的实际 MB 大小。详细说明见 [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md) 2.5 节。

### 内录采集性能（WASAPI Loopback 热路径）

单帧 = 200 ms / 3200 采样 / 20 个 10 ms 设备包；基准命令：`cd src-tauri/audio-core && cargo run --release --example loopback_bench`（交替多轮取中位数）。

| 指标 | 旧实现 | 重写后 | 提升 |
| --- | --- | --- | --- |
| 单帧处理耗时 | 17.1 µs | **~175 ns**（172–180 ns） | **≈98×（约 100×）** |
| 单核实时占用 | 0.0086% | **0.00009%** | 约 1/100 |
| 剔除模拟设备写入后的纯处理 | — | ~80 ns | **≈214×** |

- **零拷贝直写**：`spare_bytes` / `commit_spare` 让设备缓冲直接 memcpy 进正在拼装的帧缓冲，未满帧走快速通道，替掉旧实现 `VecDeque<u8>` 的逐字节 push/pop；帧缓冲按整帧 + 余量分配，不再逐帧扩容。
- **RMS 向量化**：运行时派发 AVX-512（4 路 f32 累加器）→ AVX2 → f64 标量兜底，3200 采样 RMS 由 ~2.36 µs 降至 ~54 ns；`max_epi16(-32767)` 钳位避免 `-32768` 平方和溢出 `i32`，同时在切帧时顺带计算，删掉消费端二次扫描。
- **时间戳由采样时钟推导**：`base + (seq + 1) × frame_ms`，`frame_ms` 构造期缓存免每帧整数除法；重锚只进不退，严格单调，1 小时逐帧零漂移。
- **边界与容错**：事件超时按节拍补静音帧（单次 ≤10 帧，长休眠只重锚）；`DATA_DISCONTINUITY` 丢弃半帧并重锚；读包/等待错误不再吞掉，指数退避 500 ms → 5 s 上限自动重连；`try_send` 非阻塞背压计数；`AUTOCONVERTPCM` 失败自动回退原生格式（48k 立体声 float32/int16、44.1k 等）并下混 / 重采样到 16 kHz 单声道。
- **测试覆盖**：`meeting-audio-core` 共 **52 项测试**（lib 单测 31 + 内录边界集成 21：空闲补静音、静音后恢复、超大包拆帧、半帧补齐、空包 / 单采样包、`SILENT` 脏数据、不连续重锚、退避序列、1 小时休眠 / 零漂移、burst 上限、格式回退、反相抵消、奇数字节包、背压、下游关闭、非法配置等）+ 前端 76 项 + UI 端到端 178 项；详见 [TEST_REPORT.md](TEST_REPORT.md)。

## 原型截图

> 以下截图由 `prototype/meeting_decision_cockpit.html` 实际渲染截取（桌面 1440×900，移动端 390×844）。默认打开为空会话（「尚未开始会议」待机态），mock 示例数据收进顶栏「演示」按钮：点击后才是带 42:31 计时、21 条字幕与 4 条待办的演示会议。全部截图均为默认「霜夜」主题（晨雾主题可切换，见 [docs/NEW_MEETING_FLOW.md](docs/NEW_MEETING_FLOW.md) 与移动端截图）。

**首页双栏排版**：左侧 **2/3 为实时字幕**（可一键切到「时间轴」看发言强度与节奏），右侧 **1/3 只放「发言分布」与「待办事项」**；防录屏保护与人物 X 档案（声纹库）一并收进设置抽屉。实时字幕按发言顺序垂直滚动、新句自动贴底，底部条实时标注当前发言人；宽度 ≤ 900px 自动改为单列堆叠，≤ 520px 工具栏与筛选条横向滑动，触控目标不小于 34px。

| 首页 · 实时字幕（左 2/3）+ 发言分布 / 待办（右 1/3） | 时间轴形态（现场节奏） |
| --- | --- |
| ![首页双栏：左侧实时字幕，右侧发言分布与待办事项](docs/screenshots/01-live-timeline.webp) | ![时间轴：每 2 分钟发言强度柱状图，可点击色块回看原话](docs/screenshots/05-timeline.webp) |
| 演示态：声纹自动识别出张明远 / 林知远 / 李敏（声纹置信度），未知声纹为「未知发言人 1」并在字幕里提供「未识别 · 点击建档」；右栏发言占比可点击高亮，待办可勾选 / 新增 | 与实时字幕互切的时间轴视图，按声纹归属显示发言强度，点击色块回看该段原话 |

| 立论策略 | 共识脑图 |
| --- | --- |
| ![立论策略：以问题讨论点为起点，四象限呈现我方切入点、其他切入点、对方逻辑点与对方漏洞](docs/screenshots/02-strategy.webp) | ![共识脑图：议题根节点、分支与叶子结论](docs/screenshots/03-consensus-map.webp) |
| 左栏选问题讨论点，右侧四象限：我方切入点（复制 / 标记已讲）、其他切入点、对方逻辑点与论点、对方漏洞与追问 | 以议题为根节点的共识树，可锁定共识并查看出处 |

| 观点立场 | 关键洞察 |
| --- | --- |
| ![观点立场：纵轴为问题讨论点、横轴为各方立场与方案的矩阵](docs/screenshots/04-stance.webp) | ![关键洞察：双列卡片，点击展开应对提示](docs/screenshots/08-insights.webp) |
| 纵轴问题讨论点、横轴各方立场与方案，格子标注立场与主张；点格子看应对建议，点列头聚焦某方 | 从对话实时提炼的 7 条关键洞察，双列卡片点击展开应对提示 |

| 默认待机 · 空会话（mock 收进「演示」按钮） | 点击「演示」后的示例会议 |
| --- | --- |
| ![默认待机首页：标题行「尚未开始会议」、计时 00:00:00、实时字幕空态、待办空态，顶栏「演示」按钮](docs/screenshots/21-idle-waiting.webp) | ![演示模式：加载示例会议 21 条字幕、42:31 计时、4 条待办与全部分析面板](docs/screenshots/22-demo-mode.webp) |
| 默认不展示任何 mock 数据、也不预设发言人：实时字幕 / 发言分布（「尚未识别到发言人」）/ 待办 / 立论策略 / 关键洞察 / 共识脑图 / 观点立场均为空态 | 点顶栏「演示」按 X 档案声纹自动识别 3 位发言人并留下 1 位「未知发言人 1 · 待建档」，每 3 秒模拟新发言；再点「退出演示」回到进入前的空会话，演示数据不写入会议档案 |

| 历史会议 · 面板内搜索 | 未加载演示时的分析面板空态 |
| --- | --- |
| ![历史会议面板内搜索：列表上方搜索「回滚」过滤会议卡片与发言记录](docs/screenshots/23-history-search.webp) | ![立论策略在未加载演示数据时的空态占位卡片](docs/screenshots/24-panel-empty.webp) |
| 搜索框收在历史会议面板内（⌘K 切到历史会议并聚焦），只过滤会议卡片与发言记录；命中的会议显示配置快照，发言流仅保留命中条目 | 未点「演示」或不含本场数据时，立论策略 / 关键洞察 / 共识脑图 / 观点立场显示统一空态引导 |

| 人物 X 档案 · 编辑档案（身份背景 / 性格 / 观点主张 / 声纹） | 未知发言人 · 绑定模式（选择已有档案或新建并绑定） |
| --- | --- |
| ![人物 X 档案抽屉：左侧档案列表与声纹状态，右侧编辑身份背景、性格、观点主张与声纹录入](docs/screenshots/25-xfile-drawer.webp) | ![绑定模式抽屉：顶部「正在为未知发言人 1 绑定 X 档案」横幅，每份档案带「绑定」按钮](docs/screenshots/26-xfile-bind-unknown.webp) |
| 左侧 4 份演示档案（3 份已录入声纹、王蕾未录入）；右侧编辑姓名 / 人物关系 / 职务 / 单位 / 身份背景 / 性格 / 观点主张，底部「录入声纹 / 重新采样」与「保存档案 / 删除档案」 | 从实时字幕「未识别 · 点击建档」进入：选择已有档案点「绑定」，或新建档案后点「保存并绑定」；绑定即录入本场声纹并立即全站实名 |

| 真实档案库 · 新建并录入声纹（localStorage 持久化） |
| --- |
| ![真实档案库：只保留新建的「陈一鸣」一份档案，客户方配色，已录入声纹 1 段样本 97.2%](docs/screenshots/27-xfile-real-archive.webp) |
| 非演示模式下档案库落 `localStorage[meeting-cockpit.xfiles.v1]`：新建「陈一鸣」→ 录入声纹 1 段样本 97.2% → 刷新后档案保留，但待机仍为空会话（档案库有声纹也不会预设发言人） |

| 设置 · 隐私保护与人物 X 档案 | 设置 · 会议 Agent（见下） |
| --- | --- |
| ![设置抽屉：防录屏保护开关与人物 X 档案（档案 chip 列表、X 档案声纹库、管理 X 档案入口）](docs/screenshots/10-settings-privacy.webp) | ![设置抽屉：会议 Agent 服务商、模型 ID、Base URL、API Key、思考档位与测试连接](docs/screenshots/13-settings-agent.webp) |
| 防录屏保护（WDA_EXCLUDEFROMCAPTURE）开关与保护状态；人物 X 档案区展示档案库 chip（姓名 / 关系配色 / 声纹置信度与样本数）与「管理 X 档案」入口（旧「参会人与声纹 · 开始采样」已移除） | 见下节 |

| 设置 · 腾讯云 ASR | 设置 · 云知声 MaaS 实时转写 |
| --- | --- |
| ![设置抽屉：三引擎切换、腾讯云凭证与测试连接结果](docs/screenshots/07-settings-tencent.webp) | ![设置抽屉：云知声 API Key、u2-asr 模型、语种、上下文、热词与测试连接结果](docs/screenshots/09-settings-unisound.webp) |
| 三引擎切换（本地 / 腾讯云 / 云知声），腾讯云凭证、热词表与「测试连接」结果 | 云知声 API Key、`u2-asr` 模型、24 语种、上下文提示与热词、说话人分离开关及「测试连接」结果 |

| 设置 · 会议 Agent（模型接入） | 移动端 · 会议 Agent |
| --- | --- |
| ![设置抽屉：会议 Agent 服务商、模型 ID、Base URL、API Key、思考档位与测试连接成功](docs/screenshots/13-settings-agent.webp) | ![移动端设置：会议 Agent 字段单列堆叠，测试按钮与状态可读](docs/screenshots/14-mobile-agent.webp) |
| 服务商预设自动填 Base URL；「测试连接」校验端点 / 模型 / 工具调用；展示 skill 状态与两个黑板工具说明 | 390×844 视口：字段单列堆叠，启用开关与测试状态适配触控 |

| 历史会议 · 发言记录回放 | 未知发言人点击建档 → 绑定王蕾（全站实名联动） |
| --- | --- |
| ![历史会议：左侧归档会议列表，右侧当时发言记录](docs/screenshots/15-history.webp) | ![绑定王蕾后：实时字幕实名 王蕾 + 声纹 97.2%，发言分布去掉「待建档」，筛选 chips 同步](docs/screenshots/16-speaker-linkage.webp) |
| 4 场归档会议，切换后回放当时逐条发言与关键句标记（风险 / 分歧 / 待办） | 在字幕里点「未识别 · 点击建档」→ 选王蕾「绑定」：绑定即录入本场声纹，字幕 / 发言分布 / 筛选 chips / 立场矩阵全部改为实名（toast「已绑定：未知发言人 1 → 王蕾 · 声纹 97.2%」） |

| 新建会议 · 第 3 步（大模型 + 创建确认） | 创建后 · 实时字幕空态 |
| --- | --- |
| ![新建会议向导第 3 步：大模型服务商、模型 ID、Base URL、思考档位、测试连接成功与创建确认摘要](docs/screenshots/17-new-meeting-wizard.webp) | ![创建新会议后的实时字幕空态：计时归零、发言分布 0%、标题行与新建会议入口](docs/screenshots/18-created-live-empty.webp) |
| 顶栏或历史会议头部「新建会议」打开；8 家服务商预设、Base URL 自动填入、真实探测 `GET /models` 显示「连接成功 · 模型可用」；底部 6 行创建确认摘要 | 创建后重置本场会话：计时从 `00:00:00` 开始、实时字幕空态「会议已创建，等待首条发言…」、发言分布空态「尚未识别到发言人」（不预设发言人）、toast 提示 ASR / 模型；**不再自动播放 mock 字幕**，需要预览时点顶栏「演示」 |

| 历史会议 · 进行中会议（置顶 + 配置快照 + 实时同步） | 新建会议 · 第 1 步（晨雾主题） |
| --- | --- |
| ![历史会议：新建的进行中会议置顶选中，详情显示配置快照标签与本场发言](docs/screenshots/19-history-live-meeting.webp) | ![晨雾主题下的新建会议向导第 1 步：会议标题、项目、类型、日期、时间、参会人](docs/screenshots/20-new-meeting-wizard-mist.webp) |
| 新建会议置顶为「进行中」并自动选中；详情含项目/类型、ASR、大模型配置快照标签，发言随实时字幕同步，头部计数「5 场 · 1 场进行中」 | 会议信息字段与校验规则：标题 2–40 字、参会人支持顿号/逗号/分号分隔、日期时间必填 |

| 移动端 · 首页（单列堆叠） | 移动端 · 设置抽屉 |
| --- | --- |
| ![移动端首页：顶栏、横向滑动页签与实时字幕卡片](docs/screenshots/11-mobile-home.webp) | ![移动端设置：隐私保护、人物 X 档案与保存按钮](docs/screenshots/12-mobile-settings.webp) |
| 390×844 视口：实时字幕、发言分布、待办事项依次单列堆叠，内部滚动 | 设置抽屉全屏展开，表单、开关与人物 X 档案 chip 适配触控 |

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
- **隐私保护与人物 X 档案**：防录屏保护开关（`WDA_EXCLUDEFROMCAPTURE`，默认开启）与保护状态；「人物 X 档案」区展示档案库 chip（头像 / 姓名 / 声纹置信度与样本数，未录入显示「未录入声纹」），「管理 X 档案」打开档案抽屉（左侧列表 + 右侧编辑身份背景 / 性格 / 观点主张，支持新建 / 编辑 / 删除 / 录入或重采样声纹；空库时给出建档引导）；不再有预设发言人，也不再提供「开始采样 → 绑定发言人B → 新增 C / D」流程。
- **会议 Agent（模型接入）**：启用开关；服务商预设（DeepSeek / 智谱 BigModel / 阿里云百炼 / Moonshot / Anthropic / OpenAI / 本地 llama.cpp / 自定义 OpenAI 兼容）、模型 ID、Base URL（随服务商自动填入）、API Key（默认隐藏，仅保存在本机）、思考档位（关闭 / 低 / 中 / 高）；展示会议 skill `meeting-decision v1.0 · 8 个任务已就绪`；「测试连接」真实请求模型清单端点（`GET {baseUrl}/models`，Anthropic 为 `/v1/models`）并显示延迟与模型是否可用，字段不完整时不发请求。保存时同时校验 ASR 与会议 Agent，落本机 `meeting-cockpit.agent.v1`（桌面端写入私有 `models.json` 并由模型进程以环境变量取 Key）。
- **测试连接**：
  - 腾讯云：按官方实时语音识别 WebSocket v2 协议生成 `HMAC-SHA1` 签名并握手 `wss://asr.cloud.tencent.com/asr/v2/{appId}`，返回真实握手延迟或可读错误。
  - 云知声：按 `wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr` 生成 `Authorization: Bearer {API Key}` 握手头，浏览器内先完成协议预检（URL / Bearer 头 / `start` 帧 / 字段校验），注入原生 `connect` 时执行真实握手并返回延迟。
- **实时转写客户端**：`src/core/tencentAsr.js` 的 `createTencentAsrClient()` 发送 16 kHz PCM 二进制帧、解析 `slice_type` 0/1/2 结果；`src/core/unisoundAsr.js` 的 `createUnisoundAsrClient()` 建连后先发 `{"type":"start","data":{…}}` 再发送 PCM 二进制帧，支持 `heartbeat` / `end` 控制帧，并解析 ResultVO（`base_resp` / `text` / `type` / `end` / `speaker` 与错误码 100001、203001–203005）；`probeTencentAsr()` / `probeUnisoundAsr()` 用于连通性探测。设置模型与校验规则统一在 `src/core/asrSettings.js`。

> 浏览器 WebSocket 无法自定义 `Authorization` 请求头，云知声的 Bearer 握手与腾讯云的 SecretKey 签名均应由桌面端原生层（Tauri Rust 侧）建连或代理；原型阶段配置仅保存在本机 `localStorage`，生产环境建议迁移到 Windows Credential Manager。

## 新建会议与模型配置（ASR / 大模型）

首次搭建（在设置抽屉里配好 ASR 与会议 Agent）之后，点击顶栏「新建会议」或历史会议面板头部的「新建会议」，进入三步向导：

| 步骤 | 内容 | 关键规则 |
| --- | --- | --- |
| ① 会议信息 | 标题、所属项目、会议类型（商务谈判 / 技术评审 / 需求澄清 / 项目例会 / 方案汇报 / 其他）、日期、开始时间、参会人 | 标题 2–40 字；项目 ≤30 字；参会人支持 `,` `，` `、` `;` `；` 与换行分隔，最多 12 位且单个 ≤20 字；日期 `YYYY-MM-DD`、时间 `HH:mm` |
| ② 识别模型（ASR） | 本地离线 / 腾讯云 / 云知声三选一，凭证字段与转写开关 | **默认继承全局设置，可为本场覆盖**；校验与设置面板同一套（`validateAsrSettings`）；云端引擎可「测试连接」（腾讯云真实握手 / 云知声协议预检或原生建连） |
| ③ 大模型（会议 Agent） | 启用开关、8 家服务商预设、模型 ID、Base URL、API Key、思考档位 + 6 行创建确认摘要 | **默认继承全局设置，可覆盖**；校验 `validateAgentSettings`；「测试连接」真实请求 `GET {baseUrl}/models`（Anthropic 为 `/v1/models`），返回延迟与「模型可用 / 列表未包含」；配置不完整时不发请求 |

点「创建会议」后依次发生：

1. 本次 ASR 与大模型配置**保存为全局默认**（设置抽屉与向导共享 `meeting-cockpit.asr.v1` / `meeting-cockpit.agent.v1`，下次新建自动继承）；
2. 生成会议档案 `mtg-YYYYMMDD-xxxx`（`status: live`，只存 ASR 与大模型**快照标签**，不写入 SecretId / SecretKey / API Key），持久化到 `meeting-cockpit.meetings.v1` 与 `meeting-cockpit.current-meeting.v1`；
3. **重置本场实时会话**：计时从 `00:00:00` 开始、实时字幕空态「会议已创建，等待首条发言…」、发言分布空态「尚未识别到发言人」、待办清空、本场发言人与声纹匹配清空（X 档案库保留，但不会凭空产生发言人）、筛选复位、立场矩阵无列，切回实时字幕；
4. 历史会议列表将该会议**置顶为「进行中」并自动选中**，详情带项目/类型、ASR、大模型配置快照标签，本场发言随实时字幕同步；刷新后恢复上次进行中的会议；
5. 取消向导（按钮 / 遮罩 / Esc）不写入任何存储、不改变全局默认配置。

> 浏览器内直连第三方模型端点可能受 CORS 限制（会给出「无法连接端点（网络不可达或浏览器 CORS 限制）」提示），桌面端应由原生层发起探测与调用。完整设计（字段校验表、探测协议与错误映射、数据模型、异常边界、双端一致性、测试设计）见 **[docs/NEW_MEETING_FLOW.md](docs/NEW_MEETING_FLOW.md)**。

## 快速开始

### 1. 直接体验高保真交互原型（无需环境）
直接用 Chrome / Edge 双击打开 `prototype/meeting_decision_cockpit.html`，或访问在线版 <https://xiaopengs.github.io/meeting-decision-cockpit/>。

### 2. 本地运行 React 版系统工作台（Node 20 LTS+，最低 18.18）
```bash
npm install
npm run dev      # http://localhost:1420
npm run build    # 类型检查 + 产物构建到 dist/
```

### 3. 运行核心业务逻辑自动化测试（Node 20 LTS+）
```bash
npm test                  # 核心算法 / ASR / 发言人注册表 / 人物 X 档案 / 搜索逻辑 / 会议 Agent 配置 / 新建会议 / 工程完整性：76 项
npm run test:ui           # 前端构建 + 真实浏览器（Chromium headless）端到端功能测试：178 项断言
npm run test:agent:unit   # 会议 Agent 单元测试：规则 / 配置 / 调度 / 宿主校验 / 视图：37 项
bash scripts/setup-agent-e2e.sh   # 首次运行 E2E 前安装 Pi 1.10.0 到 ~/.cache/mdc-e2e（不污染项目依赖）
npm run test:agent        # Agent 单元 + 真实 Pi RPC 端到端（mock 模型）：44 项通过，1 项真实模型冒烟默认跳过
npm run test:all          # 以上全部
npm run e2e:agent         # 直接跑一场 fixture 会议并打印任务/延迟/tokens/出处审计报告（--out 可落盘 3 份 JSON）
```

`npm run test:ui` 的端到端测试不引入额外 npm 依赖，直接以 Chromium headless + CDP 驱动 `vite build` 产物；自动探测 Linux / macOS / Windows 的 Chromium / Chrome / Edge，也可用 `CHROME_PATH` 指定浏览器路径，`E2E_SHOTS=<目录>` 可落盘过程截图（新建会议向导、创建后空态、历史会议等）。
Agent 端到端测试会启动真实 `pi --mode rpc` 子进程、加载 `skills/meeting-decision`、只暴露 `board_read` / `board_propose` 两个工具，并经由本地宿主 HTTP 校验落库；模型由本地 OpenAI 兼容 mock 按 fixture 回放（验证接线与机制，不代表真实模型质量）。真实模型冒烟需提供 `MEETING_MODEL_BASE_URL` / `MEETING_MODEL_ID` / `MEETING_MODEL_KEY` 后自动启用，或手动执行 `npm run e2e:agent -- --real`。

### 4. 在 Windows 10/11 本机启动完整桌面应用
前置环境：Node.js 20 LTS+、VS 2022 C++ 生成工具（MSVC + Windows SDK）、Rust stable-msvc（≥1.77.2）、WebView2 Runtime（Win11 已内置）。从零安装、环境自检与排错见 [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md)。
```bash
npm install
npm run tauri dev
```

### 4.1 Windows 一键编译验证（推荐）
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1            # 环境体检 + npm test/build + audio-core 52 项 + src-tauri 编译与单测
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1 -RunBench  # 追加内录基准（核对 ~100×）
```
也可双击 `scripts\verify-windows.cmd`。`-FullBuild` 追加 `npm run tauri build` 完整打包；`-KeepGoing` 失败后继续；日志写入 `verify-logs\<时间戳>\`（gitignore）。参数与退出码说明见 [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md) 2.8 节。

### 5. 运行 Rust 音频核心测试与基准（Linux / Windows 均可，纯逻辑不依赖声卡）
```bash
cd src-tauri/audio-core
cargo test                                    # 52 项：lib 31 + 边界集成 21（静音补帧/长休眠/不连续/重连退避/背压/时钟漂移等）
cargo run --release --example loopback_bench  # 内录热路径基准：旧链路 ~17.1 µs/帧 → 新链路 ~175 ns/帧
```

### 6. 运行 Rust 后端单元测试（Windows / Rust 环境）
```bash
cd src-tauri && cargo test                    # voiceprint 等壳内单测
```
Windows 驱动还可单独做跨目标检查：`cd src-tauri/audio-core && cargo check --target x86_64-pc-windows-msvc`。

### 7. 在 Pi 中试用会议专用 skill（可选）
Pi 是独立的 agent 运行时，模型配置在它自己的 `~/.pi/agent/models.json` / `/login`，与桌面端设置互不影响；桌面端集成时用 `--skill` 指定同一份目录。
```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent   # Node.js ≥ 22.19；或 curl -fsSL https://pi.dev/install.sh | sh
cp -r skills/meeting-decision ~/.pi/agent/skills/                 # 也可不复制：pi --skill ./skills/meeting-decision
node skills/meeting-decision/scripts/validate_patch.mjs \
  skills/meeting-decision/assets/sample-task.json skills/meeting-decision/assets/sample-patches.json   # ✅ 3/3 通过
node skills/meeting-decision/scripts/replay_eval.mjs your-dataset.jsonl                              # 回放集评测
```
在 Pi 里用 `/skill:meeting-decision` 显式加载；协议、黑板工具与启动参数见 [docs/PI_AGENT_INTEGRATION.md](docs/PI_AGENT_INTEGRATION.md) 与 [skills/meeting-decision/SKILL.md](skills/meeting-decision/SKILL.md)。
