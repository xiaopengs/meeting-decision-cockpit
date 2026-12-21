# 整体架构方案说明（ARCHITECTURE）

> 项目：会议决策驾驶舱（Meeting Decision Cockpit） · 版本：v0.1.0
>
> 本文档描述仓库**当前已落地**的完整架构（单文件高保真原型 + React 前端 + 核心算法/ASR 模块 + Tauri 2.0 Rust 原生层），并明确区分「已实现」与「规划中」的能力边界。编译与运行环境见 [BUILD_GUIDE.md](./BUILD_GUIDE.md)，AI 管线选型见 [TECH_ARCHITECTURE.md](./TECH_ARCHITECTURE.md)，产品与交互规范见 [PRD_UX_DESIGN.md](./PRD_UX_DESIGN.md)。

## 1. 方案定位与设计原则

面向 Windows PC 会议场景的实时决策辅助工作台：把会议语音流转化为「3 秒可读」的战术界面，覆盖**实时流（首页双栏：实时字幕 2/3 + 发言分布 / 待办）、立论策略、关键洞察、共识脑图、观点立场矩阵**等工作页签，以及**人物 X 档案（声纹自动识别，不预设发言人）**、主题切换与云端 ASR 设置。默认进入为待机空会话，示例（mock）数据收进顶栏「演示」按钮按需加载。

| 原则 | 落地方式 |
| --- | --- |
| 双轨分离「我方 / 对方」 | WASAPI 麦克风（Capture）+ 系统回环（Render Loopback）两条独立采集线程，物理区分音轨，不依赖声纹即可标定我方发言 |
| 本地优先、云端可选 | 默认本地离线 ASR；设置项可切换腾讯云实时语音识别或云知声 MaaS 实时转写，凭据只存本机 |
| 纯逻辑可测 | 断句、声纹匹配、导图锁合并、云端 ASR 签名/帧构造/响应解析全部收敛到 `src/core/*.js`，被前端与 `node --test` 共享 |
| AI 不覆盖人工 | 共识脑图节点 `locked: true` 后，增量合并只补充、不覆写人工编辑（`mergeMindmapBranches`） |
| 视觉基线单一来源 | 单文件原型 `prototype/meeting_decision_cockpit.html` 是视觉与交互基线，React 组件 1:1 迁移，GitHub Pages 直接发布该文件 |
| 隐私与防录屏 | Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` 启动即生效，旧系统降级 `WDA_MONITOR` |
| 零外部 UI 依赖 | 图标为内联 SVG 精灵（28 个 symbol），视觉由 CSS 变量设计系统驱动，不引入重型 UI 框架 |

## 2. 系统总览：三种运行形态

仓库同时维护同一产品的三种可运行形态，共用同一套领域逻辑与视觉规范：

```text
┌───────────────────────────────────────────────────────────────────────┐
│  ① 高保真单文件原型   prototype/meeting_decision_cockpit.html          │
│     内联 CSS + 原生 JS，无构建、无依赖（仅 Google Fonts 可回退）        │
│     用途：交互基线 / GitHub Pages 在线体验 / 设计走查截图来源           │
│                          │ 1:1 迁移                                   │
│                          ▼                                            │
│  ② React Web 版        index.html + src/（React 18 + TS + Vite 6）     │
│     npm run dev → :1420     npm run build → dist/                     │
│     ┌──────────────────────────────┬──────────────────────────────┐   │
│     │ 展现层 src/cockpit/*          │ 领域层 src/core/*.js + .d.ts  │   │
│     └──────────────────────────────┴──────────────────────────────┘   │
│                          │ @tauri-apps/api invoke / listen            │
│                          ▼                                            │
│  ③ Windows 桌面版      src-tauri/（Tauri 2.0 + Rust，WebView2 宿主）   │
│     WASAPI 双轨采集 → mpsc → 事件 meeting:transcript → 前端            │
│     Win32 防录屏保护 / 声纹匹配模块（含 cargo test）                    │
└───────────────────────────────────────────────────────────────────────┘
```

| 形态 | 运行时 | 是否构建 | 验证方式 |
| --- | --- | --- | --- |
| 单文件原型 | 任意现代浏览器（Chrome / Edge） | 否 | 浏览器直接打开、或 `python3 -m http.server` 本地服务；Playwright 走查 |
| React Web 版 | Node.js 20 LTS+ / 浏览器 | 是（`tsc && vite build`） | `npm test`（60 项）、`npm run test:ui`（158 项）、`npm run build`、`vite preview` |
| Windows 桌面版 | Tauri 2.0 + WebView2 + Rust MSVC | 是（`npm run tauri build`） | 需 Windows 10/11 本机编译运行；核心 Rust 单测 `cargo test` |

## 3. 分层架构

### 3.1 分层总图

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ 展现层  src/cockpit/                                                         │
│  MeetingCockpit.tsx（壳：主题/顶栏/演示开关/导航/Tab/快捷键/Toast/状态）      │
│  LivePanel（实时字幕/时间轴） · SharePanel（发言分布） · TodoPanel（待办）    │
│  StrategyPanel（立论策略） · InsightsPanel（关键洞察） · MapPanel（共识脑图） │
│  StancePanel（立场矩阵·动态列） · HistoryPanel（历史会议回放 + 面板内搜索）  │
│  XFileDrawer（人物 X 档案抽屉） · PanelEmpty（待机空态占位）                   │
│  SettingsPanel（主题/三引擎/隐私/人物 X 档案入口抽屉）                        │
│  cockpit.css（CSS 变量 + 晨雾/霜夜主题 + 响应式）· icons.tsx · data.ts       │
├────────────────────────────────────────────────────────────────────────────┤
│ 集成层  src/hooks/useMeetingStream.ts · src/types/meeting.ts                 │
│  Tauri 运行时探测（window.__TAURI_INTERNALS__）· invoke 命令 · listen 事件    │
├────────────────────────────────────────────────────────────────────────────┤
│ 领域核心层  src/core/（纯 ESM，附 .d.ts，可被 Node 直接测试）                 │
│  decisionEngine.js：断句/声纹匹配/质心更新/导图锁合并/三维投影/漏洞启发式     │
│  asrSettings.js：三引擎默认值/归一化/校验/localStorage 持久化/云知声热词计数  │
│  tencentAsr.js：腾讯云 v2 签名 URL / 响应解析 / 探测 / 流式会话客户端        │
│  unisoundAsr.js：云知声 Bearer / start 帧 / 探测 / 流式会话 / 错误码映射      │
│  speakerRegistry.js：本场发言人注册表（派生/归档兜底）/ 发言分布最大余数法     │
│  xfileProfiles.js：人物 X 档案模型/校验/持久化/声纹匹配 → 本场发言人派生      │
│  cockpitSearch.js：历史会议内搜索（会议卡片 / 发言记录）                     │
├────────────────────────────────────────────────────────────────────────────┤
│ 原生层  src-tauri/src/（Rust，Tauri 2.0 命令与事件）                         │
│  lib.rs（命令注册/事件推送/静音过滤）· audio_capture.rs（WASAPI 双轨编排）     │
│  audio-core/（零拷贝直写帧切分 + 内录状态机 + AVX-512/AVX2 RMS）              │
│  privacy.rs（WDA 防录屏）· voiceprint.rs（余弦匹配三级判决 + Rust 单测）      │
├────────────────────────────────────────────────────────────────────────────┤
│ 存储与外部服务                                                               │
│  localStorage[asr.v1 / agent.v1 / meetings.v1 / current-meeting.v1 /         │
│   xfiles.v1]（当前）→ 规划：SQLite + sqlite-vec                               │
│  腾讯云 ASR wss://asr.cloud.tencent.com/asr/v2/{appId}                       │
│  云知声 MaaS wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr  │
└────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 展现层（`src/cockpit/`）

- **状态集中**：`MeetingCockpit.tsx` 用 React 内置 `useState / useRef / useCallback` 持有全部界面状态（当前页签、频率分段、演示开关 `demoOn`、筛选、播放、设置抽屉、Toast 等），各面板通过 props 接收数据与回调，没有引入全局 store（`zustand` 仅在 `package.json` 依赖中预留，尚未启用）。历史会议搜索词由 `HistoryPanel` 内部持有，不再跨面板共享。
- **演示数据与单一数据源**：`src/core/xfileProfiles.js` 提供人物 X 档案（`XFILE_STORAGE_KEY='meeting-cockpit.xfiles.v1'`、`normalizeXFileInput`、`validateXFileInput`、`createXFile`、`loadXFiles / saveXFiles / upsertXFile / deleteXFile`、`enrollXFileVoice`、`speakerFromXFile`、`unknownSpeaker`、`clusterOrderFromCols`、`buildSessionSpeakers`、`DEMO_XFILES / cloneDemoXFiles`），`src/core/speakerRegistry.js` 提供 `SPEAKERS` / `SPEAKER_ORDER`（归档回放兜底）、`ARCHIVE_SPEAKERS`、`speakerById`、`speakerOfCol`、`speakerByName`、`computeShares()` 等；本场 `order = clusterOrderFromCols(cols)`、`registry = buildSessionSpeakers(profiles, order).registry`：声纹簇命中档案声纹模板（`voice.enrolled && voice.template === 簇 id`）→ 实名 + 置信度 + 档案配色，否则 `unknownSpeaker` 生成「未知发言人 N」；没有字幕就没有发言人（待机 / 新建会议后 `order = []`，发言分布空态「尚未识别到发言人」）。`data.ts` 提供 `ChartCol`、`STANCE_ROWS`、`ARGUE`、`INSIGHTS`、`HISTORY`、`INITIAL_TODOS`、`MORE_COLS` 等类型化数据（与原型同步），**仅在点击顶栏「演示」按钮后渲染**。默认 `demoOn=false`：`currentMeeting=null`、`cols=[]`、`secs=0`、`todos=[]`，标题行「尚未开始会议」、各分析面板显示 `PanelEmpty`；点击「演示」后载入 `SEED_MEETING` + `INITIAL_COLS`（21 条）+ `INITIAL_TODOS` 并开始播放，计时与每 3 秒追加一列（超出 `MAX_COLS = 21` 后头部轮转）只在 `playing && demoOn` 时运行；再次点击「退出演示」恢复 `demoBaseRef` 记录的进入前会话（无会议 → 待机；新建会议 → 该会议空会话），演示数据不写入会议档案、不持久化。发言分布、筛选 chips、时间轴、字幕、立场矩阵列均从同一派生注册表渲染；演示模式用 `demoXfiles` 临时副本，改名 / 改关系 / 绑定 / 录入声纹后全站实时联动（最新原话只存模式 / 时间 / 簇 id，姓名随档案派生）。`src/core/cockpitSearch.js` 提供 `meetingCardText` / `meetingMatches` / `lineMatches` / `visibleMeetings` / `visibleLines` 等纯函数，供 `HistoryPanel` 面板内搜索复用并单测（已移除跨面板的全局搜索与各面板的 `matchesText` 过滤）。`src/core/agentSettings.js` 与 `src/core/meetingSetup.js` 提供会议 Agent 配置与新建会议档案的纯逻辑，由 `SettingsPanel`（`AgentFields`）、`MeetingWizard`、`HistoryPanel`、`MeetingCockpit` 共用。
- **新建会议向导**：`MeetingWizard.tsx` 是三步（会议信息 → 识别模型 → 大模型 + 创建确认）受控组件，持有三组草稿与字段错误；`AgentFields.tsx` 是设置抽屉与向导共用的会议 Agent 字段组（`prefix` 区分 DOM id：设置 `agent*` / 向导 `wizAgent*`）。创建成功后 `MeetingCockpit.handleCreateMeeting` 保存全局默认配置、落会议档案、重置本场会话；`HistoryPanel` 合并「新建的进行中会议 + 4 场归档会议」，当前会议自动置顶选中并随实时字幕同步。设计细节见 [NEW_MEETING_FLOW.md](./NEW_MEETING_FLOW.md)。
- **设计系统**：`cockpit.css`（与原型内联样式同源）以 `:root` CSS 变量定义颜色与字体（`--ink #111315`、`--mint #d9ebe5`、`--mint-ink #27584e`、`--lilac`、`--pink`、`--soft`、`--line` 等）与 DM Sans / 系统中文字体栈；组件样式通过语义类名组织（`.panel`、`.liveCard`、`.stanceRow`、`.settingsPanel` 等）。共 148 处 `var(--…)` 引用。Tailwind / PostCSS 配置已就绪，但当前视觉体系由手写 CSS 变量实现（`cockpit.css` 未引入 `@tailwind` 指令）。
- **图标与剪贴板**：`icons.tsx` 内联 SVG 精灵；`clipboard.ts` 封装 `navigator.clipboard` 并带 `execCommand` 降级。

### 3.3 领域核心层（`src/core/`）

| 模块 | 职责 | 关键导出 |
| --- | --- | --- |
| `decisionEngine.js` | 三重定稿断句、声纹余弦匹配（≥0.78 命中 / 0.65–0.77 待确认 / <0.65 未知）、质心增量更新与 L2 归一化、共识脑图增量合并（保护 `locked`）、立场三维投影、竞品低价/工期漏洞启发式 | `SubtitleSegmenter`、`cosineSimilarity`、`matchVoiceprint`、`updateVoiceprintCentroid`、`l2Normalize`、`mergeMindmapBranches`、`projectCubePoint`、`detectLoopholeHeuristic` |
| `asrSettings.js` | 三引擎（`local` / `tencent` / `unisound`）设置模型、常量（模型/地域/24 语种/禁分离语种/中英语种）、`normalizeAsrSettings` 容错归一、`validateAsrSettings` 校验、`localStorage` 读写、云知声热词解析与「5 个汉字或英文单词」计数 | `DEFAULT_ASR_SETTINGS`、`ASR_STORAGE_KEY`、`normalizeAsrSettings`、`validateAsrSettings`、`loadAsrSettings`、`saveAsrSettings`、`parseUnisoundHotwords`、`hotwordUnits` |
| `agentSettings.js` | 会议 Agent（大模型）配置：8 家服务商预设（协议 / 默认 Base URL / 是否需 Key / 预设模型）、4 档思考、归一化与校验、`localStorage` 读写、模型清单地址与鉴权头、真实 HTTP 连接探测（可注入 `fetchImpl` 与超时） | `AGENT_STORAGE_KEY`、`AGENT_PROVIDERS`、`AGENT_THINKING`、`DEFAULT_AGENT_SETTINGS`、`agentProvider`、`normalizeAgentSettings`、`validateAgentSettings`、`loadAgentSettings`、`saveAgentSettings`、`agentModelsUrl`、`agentAuthHeaders`、`probeAgentModel` |
| `meetingSetup.js` | 新建会议：会议信息归一化与校验、日期派生（`MM-DD` / 星期 / 中文日期）、ASR 与大模型快照（不含凭证）、`createMeeting` 生成会议档案、已创建会议与当前会议 id 持久化、历史会议视图适配（进行中/已归档标签、发言列表、发布/配置标签） | `MEETING_STORAGE_KEY`、`CURRENT_MEETING_KEY`、`MEETING_TYPES`、`SEED_MEETING`、`parseParticipants`、`validateMeetingInput`、`normalizeMeetingInput`、`createMeeting`、`normalizeMeetingRecord`、`loadCreatedMeetings`、`saveCreatedMeetings`、`appendCreatedMeeting`、`loadCurrentMeetingId`、`saveCurrentMeetingId`、`asrSnapshot`、`agentSnapshot`、`meetingToHistoryItem`、`meetingEyebrow`、`colsToHistoryLines` |
| `tencentAsr.js` | 腾讯云实时语音识别 v2：参数按字典序拼接、HMAC-SHA1 + Base64 + URL 编码签名、`slice_type` 结果解析、连通性探测、流式会话（PCM 帧 + end 控制帧） | `buildTencentRealtimeUrl`、`parseTencentAsrResponse`、`probeTencentAsr`、`createTencentAsrClient`；并透传 `asrSettings.js` 导出保持兼容 |
| `unisoundAsr.js` | 云知声 MaaS 实时转写：URL 构造、Bearer 握手头、`start` 帧（布尔字段传字符串）、ResultVO 解析与错误码提示、探测（无原生 transport 时为协议预检）、流式会话（`sendPcm` / `heartbeat` / `end` / `close`） | `buildUnisoundRealtimeUrl`、`buildUnisoundAuthHeaders`、`buildUnisoundStartFrame`、`parseUnisoundAsrResponse`、`probeUnisoundAsr`、`createUnisoundAsrClient` |
| `xfileProfiles.js` | 人物 X 档案：字段归一化与校验（姓名 2–20 字、关系四类）、头像配色（我方 0 / 竞品 3 / 客户方 1·2 / 其他 4·5 交替）、档案库 `localStorage` 读写、声纹录入 / 重采样、未匹配簇生成「未知发言人 N」、本场发言人派生 | `XFILE_STORAGE_KEY`、`XFILE_RELATIONS`、`XFILE_TONES`、`VOICE_ENROLL_CONF`、`normalizeXFileInput`、`validateXFileInput`、`createXFile`、`loadXFiles`、`saveXFiles`、`upsertXFile`、`deleteXFile`、`enrollXFileVoice`、`xfileVoiceLabel`、`speakerFromXFile`、`unknownSpeaker`、`clusterOrderFromCols`、`buildSessionSpeakers`、`DEMO_XFILES`、`cloneDemoXFiles` |
| `speakerRegistry.js`（归档兜底） | `speakerById` 先查本场派生注册表 → 归档发言人 → 首位 → 占位；`speakerOfCol` 按 `col.segs[0][0]` 归属；`computeShares` 按发言段权重最大余数法派发百分比 | `SPEAKERS`、`SPEAKER_ORDER`、`ARCHIVE_SPEAKERS`、`NEW_SPEAKERS`、`speakerById`、`speakerOfCol`、`speakerByName`、`computeShares`、`registerSpeaker`、`bindSpeaker`、`appendSpeakerCol`、`addMin`、`MAX_COLS` |
| `*.d.ts` | 为上述纯 JS 模块提供 TypeScript 类型声明，供 `tsc` 严格模式检查 | 同名类型与函数声明 |

### 3.4 集成层（`src/hooks/`、`src/types/`）

- `useMeetingStream.ts`：检测 `window.__TAURI_INTERNALS__` 判断是否运行在桌面壳内；封装 `start_meeting_capture` / `stop_meeting_capture` / `set_privacy_protection` 三个命令与 `meeting:transcript` 事件订阅，把 `isFinal` 事件分流到定稿列表或草稿态。**当前主界面在「演示」模式下使用示例数据流，尚未把该 Hook 接入 `MeetingCockpit` 实时渲染**，属于下一阶段集成点。
- `types/meeting.ts`：`TranscriptEvent`、`CubeCoordinate`、`XFileProfile`、`MindmapNode`、`MindmapBranch`、`TacticItem`、`LoopholeAlert` 等领域模型。

### 3.5 原生层（`src-tauri/src/`）

- `lib.rs`：注册 3 个 Tauri 命令（`set_privacy_protection`、`start_meeting_capture`、`stop_meeting_capture`），管理采集运行标志 `MeetingState`；异步任务消费 `mpsc::channel<AudioChunk>(64)`，直接读取采集层已算好的 `AudioChunk.rms`，按阈值（`rms < 350` 或 `is_silence`）过滤静音，组装 `TranscriptEvent` 并通过 `app.emit("meeting:transcript", …)` 推送；`setup` 中对主窗口默认开启防录屏保护。
- `audio_capture.rs`：薄编排层，`spawn_dual_track_capture` 启动两条独立线程（`wasapi-loopback` 读默认 Render 设备、`wasapi-mic` 读默认 Capture 设备）；每轨调用 `meeting_audio_core::wasapi_driver::run_track_loop`，把 `PcmEvent` 经 `tx.try_send` 非阻塞投递给下游（队列满计 `Dropped` 并继续采集，下游关闭即停止），不再阻塞采集线程。非 Windows 平台由 `#[cfg]` 裁剪。
- `audio-core/`（`meeting-audio-core`，独立 crate，纯逻辑可在 Linux 单测，Windows 驱动经 `--target x86_64-pc-windows-msvc` 检查）：
  - `framer.rs`：定长帧切分（默认 3200 采样 / 200 ms），`spare_bytes` + `commit_spare` 零拷贝直写，设备缓冲直接写入帧缓冲；`commit_spare_plain` 为未满帧快速通道；
  - `rms.rs`：`i16` RMS，运行时派发 AVX-512（4 路累加器）→ AVX2 → f64 标量；`max_epi16(-32767)` 钳位防 `-32768²` 成对求和溢出 `i32`；
  - `pump.rs`：内录状态机 `LoopbackPump`，覆盖空闲补静音帧（单次 ≤10 帧突发、长休眠只重锚时钟）、`DATA_DISCONTINUITY` 丢半帧并重锚、设备错误指数退避（500 ms → 1 s → 2 s → 4 s → 上限 5 s）与重连重置、背压计数、采样时钟推导的严格单调时间戳（`base + (seq+1)*frame_ms`，`frame_ms` 构造期缓存免每帧除法）及 `PumpStats` 诊断统计；
  - `convert.rs`：格式回退转换（多声道下混、整数倍盒式抽取、非整数倍线性重采样、i16/i32/f32 解码、跨包半帧/相位连续）；
  - `wasapi_driver.rs`（`cfg(windows)`）：优先 `AUTOCONVERTPCM` 16 kHz 单声道 i16，设备拒绝时自动回退 `GetMixFormat()` 原生格式；读包/等待错误不再被 `let _ =` 吞掉，事件超时按采样时钟补静音，`MAX_PACKET_FRAMES = 32_000` 保护单包异常。
- `privacy.rs`：调用 `SetWindowDisplayAffinity`，优先 `WDA_EXCLUDEFROMCAPTURE`，失败回退 `WDA_MONITOR`；关闭时恢复 `WDA_NONE`；非 Windows 返回明确错误。
- `voiceprint.rs`：余弦相似度、最近邻匹配与三级判决（0.78 / 0.65），附 Rust 单元测试；与前端 `decisionEngine.js` 的声纹判决阈值保持一致。

### 3.6 存储与外部服务

- **现状**：浏览器 / WebView 的 `localStorage`，存四组配置：ASR 设置（`meeting-cockpit.asr.v1`，含 `engine`、腾讯云字段、云知声字段、转写开关、`fallbackLocal`，读取时经 `normalizeAsrSettings` 容错合并）；会议 Agent 配置（`meeting-cockpit.agent.v1`，`enabled / provider / baseUrl / model / apiKey / thinking`）；已创建会议档案（`meeting-cockpit.meetings.v1`，`MeetingRecord[]`，只含 ASR 与大模型快照，不含凭证）；当前会议 id（`meeting-cockpit.current-meeting.v1`，用于刷新恢复）。
- **规划**：`docs/DATABASE_SCHEMA.sql` 已定义 SQLite 表结构（`meetings`、`xfile_profiles`、`voiceprint_embeddings`、`transcript_segments`、`mindmap_nodes`、`tactical_snapshots`），声纹以 192 维向量 BLOB 存储，供后续 SQLCipher 加密与 `sqlite-vec` 检索接入。
- **外部服务**：腾讯云实时语音识别、云知声 MaaS 实时转写（详见第 8 节）；Google Fonts 仅提供 DM Sans，加载失败时自动回退系统字体，不影响功能。

## 4. 目录与模块清单

```text
meeting-decision-cockpit/
├── index.html                  # React 版入口（字体、meta、挂载点）
├── package.json                # scripts: dev / build / preview / test / tauri
├── vite.config.ts              # React 插件、端口 1420 strictPort
├── tailwind.config.js / postcss.config.js
├── prototype/
│   └── meeting_decision_cockpit.html   # 单文件高保真原型（含图标精灵/样式/脚本；与 React 版功能同步）
├── src/
│   ├── main.tsx / App.tsx      # 挂载 React 根并引入 cockpit.css
│   ├── types/meeting.ts        # 领域类型
│   ├── hooks/useMeetingStream.ts
│   ├── core/                   # 纯逻辑模块 + d.ts（见 3.3）
│   └── cockpit/                # 展现层组件（含 MeetingWizard / AgentFields / XFileDrawer）、data、icons、clipboard、cockpit.css
├── src-tauri/                  # Cargo.toml / tauri.conf.json / capabilities / src/*.rs
│   └── audio-core/             # meeting-audio-core：framer / rms / pump / convert / wasapi_driver + tests/
├── scripts/                    # 工具脚本（verify-windows.ps1/.cmd：Windows 本机一键编译验证）
├── tests/                      # node:test 用例（decisionEngine / tencentAsr / unisoundAsr / speakerRegistry / xfileProfiles / cockpitSearch / agentSettings / meetingSetup）+ e2e/cockpit.e2e.mjs（Chromium CDP 功能测试）
├── docs/                       # 本文档、新建会议流程、构建指南、选型、PRD、数据库脚本、截图
├── README.md / TEST_REPORT.md
```

## 5. 关键链路

### 5.1 会议音频 → 字幕（桌面端，当前为骨架链路）

```mermaid
sequenceDiagram
    participant WASAPI as WASAPI 双轨线程
    participant CH as mpsc::channel&lt;AudioChunk&gt;
    participant LIB as lib.rs 异步任务
    participant FE as WebView (useMeetingStream)
    WASAPI->>WASAPI: Loopback/Mic 16kHz·16bit·Mono，read_from_device 直写帧缓冲，200ms 切片
    WASAPI->>WASAPI: LoopbackPump：AVX RMS + 采样时钟时间戳 + 空闲补静音/重连退避
    WASAPI->>CH: try_send AudioChunk { track, pcm_i16, rms, is_silence, timestamp_ms }（满则丢弃并计数）
    CH->>LIB: recv()
    LIB->>LIB: rms < 350 或 is_silence 丢弃；组装 TranscriptEvent
    LIB-->>FE: app.emit("meeting:transcript", event)
    FE->>FE: isFinal ? 定稿列表 : 草稿态（setInterim）
```

> 当前 `lib.rs` 的 `text` 为占位提示（`等待接入 ASR 流式结果...`），麦克风轨直接归为「我方（主讲）100」，系统回环轨为「待匹配声纹 0」。后续在 `lib.rs` 中把 `pcm_i16` 送入本地引擎或云端 WebSocket 客户端，即可复用既有事件结构。

### 5.2 云端 ASR 会话（腾讯声 / 云知声）

```mermaid
sequenceDiagram
    participant UI as SettingsPanel / 调用方
    participant SET as asrSettings.js
    participant CLI as tencentAsr.js | unisoundAsr.js
    participant NAT as 原生 transport connect(url, headers)
    participant ASR as 云端 ASR WebSocket
    UI->>SET: validateAsrSettings(raw) / load
    UI->>CLI: probeXxx(raw, { connect })
    alt 浏览器内（无 connect）
        CLI-->>UI: preflight（URL/Bearer 头/start 帧/字段校验），verified:false
    else 注入 connect（原生层/测试）
        CLI->>NAT: url, headers
        NAT->>ASR: WebSocket 握手（签名 URL 或 Authorization: Bearer）
        ASR-->>CLI: onopen（latencyMs）
    end
    CLI->>ASR: 建连后先发控制帧（腾讯：签名 URL 即鉴权；云知声：{"type":"start","data":{…}}）
    CLI->>ASR: 16kHz PCM 二进制帧（客户端按帧发送）
    ASR-->>CLI: 中间 / 定稿结果（slice_type / ResultVO）
    CLI-->>UI: onResult / onEnd / onError（错误码映射为中文提示）
    CLI->>ASR: {"type":"end"} 结束流（云知声空闲可发 {"type":"heartbeat"}）
```

### 5.3 形态切换与自动贴底（实时流）

- **时间轴形态**：每列代表 2 分钟发言强度（`ChartCol.segs` 为多段高度），悬停显示原话（`chartTip`），点击回看选中列，按发言人筛选降低非选中透明度。
- **实时字幕形态**：列表按说话人逐条渲染（头像、姓名、时间、声纹置信度标签、字幕正文、新条目入场动画），底部固定条实时显示当前发言人及状态（播放 / 已暂停），并隐藏重复的「最新原话」卡片。
- **滚动与固定高度**：桌面宽屏下字幕区高度由主卡片（`flex` 高度链：`.stage 100vh → .app → .main → .hero → .panel → .liveCard → .subWrap`）决定；≤1180 px 断点页面转为流式布局，字幕区按 `360 / 320 / 300 px` 固定高度（1180 / 900 / 520 断点），`overflow-y: auto` 内部滚动。切换形态与新增字幕时瞬时定位到底部（原型 `scrollSubToEnd(instant)`；React `LivePanel` 的 `useEffect` 依赖 `[mode, cols.length, newestT, active]`，并临时将 `scrollBehavior` 置为 `auto`）。

### 5.4 设置保存与持久化

1. `SettingsPanel` 打开时以 `loadAsrSettings()` / `loadAgentSettings()` 回填表单；切换引擎卡片仅渲染对应引擎区块（本地无云端字段）。
2. 保存 / 测试前调用 `validateAgentSettings` 与 `validateAsrSettings`：腾讯云校验 AppID（6–12 位数字）、SecretId（`AKID` 开头）、SecretKey 长度、热词表/自学习 ID 格式；云知声校验 API Key、语种、上下文 ≤500 字、热词条数与单词长度、说话人分离与语种冲突；会议 Agent 校验 Base URL（`http(s)://`）、模型 ID（非空、无空格）、API Key（需 Key 服务商 ≥8 位且无空格）。
3. 校验失败时字段级报错并聚焦；通过后 `saveAsrSettings` / `saveAgentSettings` 分别写入 `meeting-cockpit.asr.v1`、`meeting-cockpit.agent.v1`，顶栏胶囊与 Toast 同步提示当前引擎与模型。

### 5.5 新建会议与模型配置向导

1. 入口：顶栏 `#newMeetingBtn` 或历史会议头部 `#historyNewBtn` → `MeetingWizard` 打开（`wizardOpen=true`），草稿默认值来自当前 ASR / 会议 Agent 配置（继承全局设置）。
2. 第 1 步「会议信息」：`validateMeetingInput` 校验标题（2–40 字）、项目（≤30 字）、类型（6 类）、日期（真实 `YYYY-MM-DD`）、时间（`HH:mm`）、参会人（≤12 位、单个 ≤20 字，支持 `,，、;；\n` 分隔）。
3. 第 2 步「识别模型（ASR）」：三引擎卡片与对应凭证字段；云端引擎「测试连接」调用 `probeTencentAsr`（真实 WebSocket 握手）或 `probeUnisoundAsr`（协议预检 / 注入 `connect` 时真实握手）；进入下一步前执行 `validateAsrSettings`。
4. 第 3 步「大模型（会议 Agent）」：`AgentFields`（服务商预设自动填 Base URL、Key 显示/隐藏、思考档位）与「测试连接」→ `probeAgentModel` 真实请求 `GET {baseUrl}/models`（Anthropic `/v1/models`），返回延迟与 `modelAvailable`；下方 6 行创建确认摘要随表单实时汇总。
5. 「创建会议」：三项联合校验（失败跳回第一个出错步骤）→ 保存全局默认 → `createMeeting` 生成 `mtg-YYYYMMDD-xxxx`（`live`，仅快照标签，无凭证）→ 持久化会议列表与当前会议 id → `resetSession()` 重置计时/字幕/发言分布（空态）/待办/本场发言人与声纹匹配（X 档案库保留）/筛选/立场列，并进入待机空会话（`playing=false`、`demoOn=false`，不自动开始计时与播放，需要预览可点「演示」） → 关闭向导 → 更新标题行 → 历史会议置顶选中 → Toast。
6. 历史会议：`HistoryPanel` 以 `meetingToHistoryItem` 把当前进行中会议与实时 `cols` / `secs` 合并为视图项，排在归档会议之前；当前会议无发言时展示空态，发言随实时字幕同步；`meetingCardText` 纳入项目/类型/ASR/模型标签及全部发言文本，供 `HistoryPanel` 面板内搜索框 `#searchInput` 匹配（只过滤会议卡片与发言记录，不影响其它面板）。
7. 刷新恢复：挂载时读取 `meeting-cockpit.current-meeting.v1`，命中已创建会议则设为当前会议并重置会话（计时归零、字幕空态）。

## 6. 前端状态与交互模型

| 状态 | 位置 | 说明 |
| --- | --- | --- |
| `activeTab: 'live' \| 'strategy' \| 'insights' \| 'map' \| 'stance' \| 'history'` | `MeetingCockpit` | 六个工作页签，左侧导航（rail）与顶部 tabs 同步 |
| `theme: 'frost' \| 'mist'` | `MeetingCockpit` | 写入 `<html data-theme>` 与 `localStorage[mdc-theme]`，首屏预置脚本避免闪烁 |
| `order` / `registry`（派生） | `MeetingCockpit`（`useMemo`） | `order = clusterOrderFromCols(cols)`（声纹簇按首次出现顺序）；`registry = buildSessionSpeakers(profiles, order).registry` 由 X 档案声纹匹配派生（命中实名 / 未命中「未知发言人 N」）；无预设发言人，无字幕即无发言人 |
| `xfiles` / `demoXfiles` / `xfileState` | `MeetingCockpit` | `xfiles` 为持久化档案库（`meeting-cockpit.xfiles.v1`，`loadXFiles` 初始化）；`demoXfiles` 为演示用临时副本（进入演示 `cloneDemoXFiles()`，退出清空）；`profiles = demoOn ? demoXfiles : xfiles`。`commitProfiles` 在演示态只改副本、非演示态写 `saveXFiles`。`xfileState = { open, bind, select }` 控制 `XFileDrawer`（`bind` 非空为绑定模式） |
| `quoteRef` | `MeetingCockpit` | 最新原话 / 回看的出处：`{ mode: 'idle' \| 'latest' \| 'review', t, who }`；`quoteMeta` 的发言人姓名由 `speakerById(registry, order, who)` 实时派生（改档案名即联动） |
| `cols: ChartCol[]` | `MeetingCockpit` | 实时流演示列，定时器每 3 秒追加，超过 21 列轮转；发言分布由 `computeShares(cols, order)` 实时计算 |
| `playing` / `filterWho` / `selectedT` | `MeetingCockpit` | 暂停播放（非演示模式下点击仅提示「当前没有实时流」）、跨面板共享的发言人筛选、点击回看 |
| `demoOn` / `demoBaseRef` | `MeetingCockpit` | 演示模式开关（默认 `false`）与进入演示前的会话基线；演示计时与每 3 秒 `appendCol` 仅在 `playing && demoOn` 时运行；`demoOn=false` 时立论策略 / 洞察 / 立场 / 脑图渲染 `PanelEmpty` |
| `mode: 'subtitle' \| 'chart'` | `LivePanel` 内部 | 实时流形态切换，默认「实时字幕」 |
| 选中格 `{ row, col }` / 聚焦列 `focus` | `StancePanel` 内部 | 观点立场矩阵选格看建议、点列头聚焦/取消；列数为 `order.length`（CSS 变量 `--st-cols`） |
| 当前历史会议 `cur` / 搜索词 `q` | `HistoryPanel` 内部 | 归档会议 / 进行中会议切换与回放；新建的进行中会议自动选中；面板内搜索框 `#searchInput` 只过滤本面板的会议卡片与发言记录，空词恢复全部，无命中显示 `#histNoHit` |
| `agent: AgentSettings` | `MeetingCockpit` | 会议 Agent（大模型）全局配置，与设置面板、向导共享持久化 `meeting-cockpit.agent.v1` |
| `createdMeetings: MeetingRecord[]` / `currentMeeting` | `MeetingCockpit` | 已创建会议档案（新会议在前，含 `live` 状态）与当前会议（`MeetingRecord \| null`，初始 `null` 即待机；点击「演示」时临时为 `seed-demo`，退出演示后恢复进入前的值）；驱动标题行、历史会议合并与刷新恢复 |
| `wizardOpen: boolean` | `MeetingCockpit` | 新建会议向导开关；关闭或取消不写入任何存储 |
| 向导草稿（meeting / asr / agent / 错误 / 测试状态 / step） | `MeetingWizard` 内部 | 三步向导的受控表单状态与字段级错误，创建成功回调 `onCreated({ input, asr, agent })` |
| 设置表单与测试状态 | `SettingsPanel` 内部 | 引擎、ASR 字段、会议 Agent 字段、字段错误、测试中/成功/失败、防录屏开关 |
| 档案抽屉 | `XFileDrawer` 内部 | `sel`（档案 id 或 `'new'`）、`draft`、`errors`、`sampling`（2.4s → `onEnroll`）、`dirty`；`bindTarget` 非空时显示绑定横幅、列表「绑定」按钮，新建时保存按钮为「保存并绑定」 |

- **键盘**：`Ctrl/Cmd + K` 切到「历史会议」页签并聚焦面板内搜索框 `#searchInput`（随后全选）；`Esc` 关闭设置抽屉 / X 档案抽屉 / 新建会议向导。
- **已移除的顶部元素**：标题行不再有搜索框、不再有「决策准备度」指标与对应的决策推演弹窗（`InsightModal`，原 `#openModal` / `#modal`），也不再有「声纹识别准确率」指标；`.metrics` 只保留「会议已进行」计时，顶栏新增「演示 / 退出演示」按钮 `#demoBtn`。
- **已移除的预设发言人**：不再有 `SEED_REGISTRY` / `SEED_ORDER` 与 `NEW_SPEAKERS` 驱动的新增 C / D 流程，设置面板也没有「参会人与声纹 · 开始采样」；`SPEAKERS` / `SPEAKER_ORDER` 仅作为归档会议回放兜底。
- **可访问性**：页签使用 `role="tab"` / `aria-selected`，字幕列表 `role="log" aria-live="polite"`，形态切换与开关使用 `aria-pressed` / `role="switch"` + `aria-checked`，行选择使用 `aria-pressed`。

## 7. 响应式与视觉规范

- **断点**：`1180 px`（右侧栏移到下方、页面转自然高度）、`900 px`（隐藏左侧导航、单列布局、标题与工具纵向排列）、`520 px`（设置抽屉全屏、字段单列）。
- **桌面视口基线**：1440×900 为截图与走查基准；各页签在 1440 / 1100 / 390 宽度下均无横向溢出。
- **配色**：暖灰底（`--bg #e4e7ea`）+ 白卡 + 薄荷绿主强调（`--mint`）+ 淡紫 / 淡粉辅助标记；深色文字 `--ink` 用于高对比主操作。
- **字号**：正文 13.5 px / 行高 1.55；中文正文 1.55–1.7；卡片标题 14–19 px；移动端点击目标 ≥44 px（侧栏按钮、胶囊等）。

## 8. 云端 ASR 适配层对比

| 维度 | 腾讯云实时语音识别 | 云知声 MaaS 实时转写（`a2t_realtime`） |
| --- | --- | --- |
| 端点 | `wss://asr.cloud.tencent.com/asr/v2/{appId}` | `wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr` |
| 鉴权 | 参数按字典序拼接 → HMAC-SHA1(SecretKey) → Base64 → URL 编码 `signature` | 握手头 `Authorization: Bearer {API Key}` |
| 建连控制帧 | 签名 URL 即鉴权 | 必须先发 `{"type":"start","data":{…}}`，此前音频被丢弃；空闲可发 `{"type":"heartbeat"}` |
| 音频 | 16 kHz PCM 二进制帧，结束发 `{"type":"end"}` | 16 kHz / 16-bit / Mono PCM，结束发 `{"type":"end"}`；`format` 支持 pcm/opus/adpcm/speex/amr |
| 结果 | `slice_type` 0/1/2（开始 / 中间 / 定稿）、`voice_text_str`、云端错误码 | ResultVO：`base_resp`、`type`(variable/fixed)、`text`、`language`、`speaker`、`wordInfo`、`end`；错误码 100001 / 203001–203005 |
| 可选参数 | 模型（`16k_zh` 等）、热词表 ID、自学习模型 ID、标点、语气词过滤、说话人分离 | 24 语种、`context`（≤500 字）、`hotwords`（≤500 条、每词 ≤5 单位）、`punctuation`、`post_proc`、`speaker_separate`、`text_smoothing`、`audio_environment` 等 |
| 特殊约束 | AppID 6–12 位数字；SecretId 以 `AKID` 开头；SecretKey ≥16 位 | 上下文/热词仅 `zh-CN` / `en-US`；藏（`zh-CN-bo`）/ 哈（`zh-CN-k-k`）/ 蒙（`zh-CN-mn`）/ 维（`zh-CN-ug`）不支持说话人分离 |
| 浏览器限制 | WebSocket 无法自定义请求头，但签名在 URL 上，浏览器可直接握手 | 无法携带 `Authorization` 头：无注入 `connect` 时 `probeUnisoundAsr` 返回协议预检结果，客户端需 `deps.connect(url, headers)` 由原生层建连 |
| 原型内「测试连接」 | 900 ms 模拟成功 | 900 ms 模拟成功（真实握手需原生 transport 注入） |

两套客户端接口约定一致：`probeXxx(raw, options)` 返回 `{ ok, verified, mode, latencyMs, error, fieldErrors }`，`createXxxClient(raw, handlers, deps)` 返回带 `sendPcm / end / close`（云知声额外 `heartbeat`）的会话对象。

## 9. 数据模型与存储

| 模型 | 位置 | 用途 |
| --- | --- | --- |
| `TranscriptEvent` | `types/meeting.ts`、`lib.rs`（camelCase 序列化） | 转写事件：`utteranceId`、`track`、`speakerId/Name`、`confidence`、`text`、`isFinal`、`timestampMs` |
| `XFileProfile` / `CubeCoordinate` | `core/xfileProfiles.js`、`types/meeting.ts`、`DATABASE_SCHEMA.sql` | 人物 X 档案：`id / name / relation(我方\|客户方\|竞品\|其他) / role / org / background / personality[] / viewpoints[] / voice{enrolled,samples,conf,template,updatedAt} / tone / createdAt / updatedAt`（JSON 存 `localStorage[meeting-cockpit.xfiles.v1]`）；另含 192 维声纹、项目、立场三维坐标（规划） |
| `MindmapNode` / `MindmapBranch` | `types/meeting.ts`、`DATABASE_SCHEMA.sql` | 共识脑图节点（`locked` 人工锁）与分支 |
| `TacticItem` / `LoopholeAlert` | `types/meeting.ts` | 立论策略（问题讨论点 × 切入点 / 逻辑 / 漏洞）与漏洞预警条目 |
| `AsrSettings` | `core/asrSettings.js` | 三引擎配置；持久化键 `meeting-cockpit.asr.v1` |
| `AgentSettings` | `core/agentSettings.js` | 会议 Agent 配置（`enabled / provider / baseUrl / model / apiKey / thinking`）；持久化键 `meeting-cockpit.agent.v1` |
| `MeetingRecord` | `core/meetingSetup.js` | 新建会议档案：`id / title / project / type / date / week / fullDate / time / dur / status / createdAt / participants / asr(快照) / agent(快照) / lines`；持久化键 `meeting-cockpit.meetings.v1`，凭证不入档 |
| `ChartCol` / `StanceItem` / `SpeakerProfile` / `TodoItem` | `cockpit/data.ts` | 实时流列、观点立场矩阵（讨论点 × 发言人）、发言人档案与待办（示例数据，仅演示模式渲染） |

SQLite 侧已给出 6 张表的建表脚本（`docs/DATABASE_SCHEMA.sql`）：`meetings`、`xfile_profiles`、`voiceprint_embeddings`、`transcript_segments`、`mindmap_nodes`、`tactical_snapshots`。当前运行时尚未接入 SQLite，界面数据为内存态演示数据。

## 10. 安全与隐私

- **防录屏**：`privacy.rs` 默认在启动时对主窗口应用 `WDA_EXCLUDEFROMCAPTURE`（Windows 10 2004+）；不支持时回退 `WDA_MONITOR`（共享屏幕显示黑块）；设置项关闭时恢复 `WDA_NONE`。仅对主窗口生效，弹窗/抽屉位于同一 WebView 窗口内。
- **凭据存放**：ASR 凭据与会议 Agent 的 API Key 仅保存在本机 `localStorage`（原型阶段），不上传仓库；会议记录只写模型快照标签（`asrSnapshot` / `agentSnapshot` 不输出 SecretId、SecretKey、API Key、AppID）；生产建议迁移至 Windows Credential Manager，由 Rust 侧读取并建连，渲染进程不接触明文。模型连接探测在浏览器内为直连（可能受 CORS 限制），桌面端应由原生层发起。
- **CSP**：`tauri.conf.json` 当前 `security.csp` 为 `null`（便于原型联调）。上线前建议配置严格 CSP，至少限制 `connect-src` 为自身资源与 `wss://asr.cloud.tencent.com`、`wss://maas-api.unisound.com`。
- **音频流向**：本地引擎模式音频不出本机；启用云端引擎时 PCM 仅发往所选服务商端点；当前版本尚未在桌面端真实建立云端连接。
- **依赖面**：运行时依赖仅 React、Tauri API（及未启用的 zustand / lucide-react），无远程脚本注入；字体为唯一外部样式资源。

## 11. 测试与质量保障

| 层级 | 工具 | 覆盖 |
| --- | --- | --- |
| 领域逻辑 | `node --test`（`npm test`，76 项） | `decisionEngine`：断句、声纹三级判决、质心更新、导图锁保护、3D 投影、漏洞启发式、工程完整性；`tencentAsr`：设置归一/校验/持久化、签名 URL、结果解析、探测、流式会话、设置面板要素；`unisoundAsr`：设置归一、热词解析计数、校验规则、URL/Bearer/start 帧、ResultVO 解析、探测、流式会话、工程完整性；`speakerRegistry`：注册表/发言分布最大余数法/本场派生与归档兜底；`xfileProfiles`：档案归一化/校验/头像配色/持久化/声纹录入与重采样/未知发言人编号/`buildSessionSpeakers` 声纹匹配；`cockpitSearch`：会议与发言搜索；`agentSettings`：服务商预设/校验/持久化/探测状态码映射；`meetingSetup`：会议输入校验/会议档案/凭证隔离/历史视图适配 |
| 类型与构建 | `tsc`（strict、noEmit）+ `vite build` | 全量 `src/` 类型检查与产物打包 |
| 真实浏览器 E2E（React） | `npm run test:ui`（`tests/e2e/cockpit.e2e.mjs`，178 项断言） | 自托管 `dist` + Chromium headless（CDP）真实点击与输入：主题、初始待机空会话与「演示 / 退出演示」开关、人物 X 档案抽屉（查看 / 校验 / 新建 / 录入声纹 / 改名全站联动）、未知发言人点击建档绑定、真实档案库持久化与删除、筛选、历史会议与面板内搜索（含 `⌘K`）、立论策略、洞察/待办/脑图的空态与演示态、移动端无溢出、新建会议三步向导（含本地模拟 LLM 端点的真实 HTTP 探测）、创建后不自动播放示例数据、持久化与会话重置、演示退出恢复基线、刷新恢复、已移除的决策准备度/声纹识别准确率/推演弹窗、零 JS 异常 |
| 原型静态与交互 | 浏览器 / CDP 脚本（手动走查，见 `TEST_REPORT.md`） | 各页签渲染、形态切换、设置校验与持久化、新建会议向导全流程、响应式无溢出、控制台零报错 |
| Rust | `cargo test`（`voiceprint.rs` 内嵌测试） | 余弦相似度与三级阈值判决 |
| Rust 音频核心 | `cd src-tauri/audio-core && cargo test`（lib 31 项 + 边界集成 21 项） | 帧切分/零拷贝直写、RMS（AVX-512/AVX2/标量一致性、`-32768` 溢出）、格式转换回退、内录状态机 21 项边界（静音补帧、长休眠、不连续、设备错误退避/重连、背压、关闭、1 小时时钟零漂移、混合包长守恒等） |
| Rust 音频基准 | `cargo run --release --example loopback_bench` | 单帧 3200 采样：旧链路 ~17.1 µs → 新链路 ~175 ns（约 98–100×；剔除模拟设备写入后纯处理约 214×），测试见 `TEST_REPORT.md` |

## 12. 现状边界与演进路线

| 能力 | 现状 | 下一步 |
| --- | --- | --- |
| 双轨采集 | Rust 侧 WASAPI 实现完成，Linux 下编译裁剪；核心逻辑抽到 `meeting-audio-core` 并在本机通过 52 项 Rust 测试，Windows 驱动经 `cargo check --target x86_64-pc-windows-msvc` 检查 | Windows 真机验证音轨分离、默认输出设备切换重连与采样格式协商 |
| ASR 接入 | 设置、校验、协议客户端、响应解析完成；原型测试为模拟 | 在 Rust 侧建立 WebSocket 客户端（TLS + 自定义头），把 PCM 帧接入腾讯云 / 云知声，并复用 `meeting:transcript` 事件 |
| 本地 ASR | 设置项与回退开关就绪 | 集成 Sherpa-ONNX / SenseVoice 模型推理 |
| 声纹 | JS/Rust 匹配与更新算法完成，原型为演示置信度 | 接入 CAM++ / WeSpeaker 提取 192 维向量，绑定 X 档案 |
| 智能总结/策略 | 演示数据驱动（仅点击「演示」后渲染） | 按 [AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md) 与 [PI_AGENT_INTEGRATION.md](./PI_AGENT_INTEGRATION.md) 落地：规则信号层留 Rust，认知内核用 Pi + 会议专用 skill（RPC 子进程 + `board_read` / `board_propose`），遵守 `locked` 节点保护 |
| 新建会议与模型配置 | 三步向导（会议信息 / ASR / 会议 Agent + 创建确认）、校验、真实 HTTP 模型探测、会议档案与会话重置、刷新恢复在 React 与原型双端完成；凭证存 `localStorage`，会议记录只存快照 | 原生层探测命令（规避 CORS）、写入 Pi 私有 `models.json`、凭证迁移 Credential Manager、会议写入 SQLite、增加「结束会议 → 归档」 |
| 持久化 | localStorage 存 ASR / 会议 Agent 配置、已创建会议与当前会议 id | SQLite + SQLCipher + sqlite-vec 落地建表脚本 |
| 原生壳 | Tauri 窗口/命令/事件/防录屏完成 | Windows 打包（图标、MSI/NSIS）、自动更新与代码签名 |

## 13. 相关文档

- [NEW_MEETING_FLOW.md](./NEW_MEETING_FLOW.md) —— 新建会议流程与模型配置设计（三步向导字段与校验、ASR / 大模型配置继承与探测协议、持久化与数据模型、异常边界、测试设计）
- [AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md) —— 会议 Agent 框架方案与选型（五层管线、调度、10 个处理单元、选型矩阵、成本试算）；交互版 [agent-framework.html](./agent-framework.html)
- [PI_AGENT_INTEGRATION.md](./PI_AGENT_INTEGRATION.md) —— Pi 集成方案与会议专用 skill（RPC 子进程、设置页模型配置、工具面收敛、实测记录）
- [BUILD_GUIDE.md](./BUILD_GUIDE.md) —— 编译环境搭建、构建打包、排错与发布流程
- [TECH_ARCHITECTURE.md](./TECH_ARCHITECTURE.md) —— Windows 技术选型与 AI 管线选型
- [PRD_UX_DESIGN.md](./PRD_UX_DESIGN.md) —— 产品需求与 UX 交互规范
- [DATABASE_SCHEMA.sql](./DATABASE_SCHEMA.sql) —— SQLite 建表脚本
- [../TEST_REPORT.md](../TEST_REPORT.md) —— 自动化测试与交互走查报告
- [../README.md](../README.md) —— 项目总览与快速开始
