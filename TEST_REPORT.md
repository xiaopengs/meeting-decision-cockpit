# 自动化测试验证报告（TEST_REPORT）

## 1. 测试运行环境
- **运行时**：Node.js v18.20.4（内置 `node --test` 运行器）
- **验证日期**：2026-12-18

## 2. 执行结果汇总
执行命令：`npm test`（`node --test tests/decisionEngine.test.mjs tests/tencentAsr.test.mjs tests/unisoundAsr.test.mjs`）

- **总用例数**：25
- **通过**：25
- **失败**：0

| 编号 | 测试模块 | 验证内容 | 结果 |
| :--- | :--- | :--- | :--- |
| 1 | `SubtitleSegmenter` | 静音超阈值与句末标点自动定稿断句 | PASS |
| 2 | `SubtitleSegmenter` | 说话人/音轨切换时强制结算前一条草稿字幕 | PASS |
| 3 | `Voiceprint` | 余弦相似度三级置信度判决（≥0.78 命中 / 0.65-0.77 疑似 / <0.65 未知） | PASS |
| 4 | `Voiceprint` | 声纹质心增量更新与 L2 单位归一化 | PASS |
| 5 | `Mindmap` | AI 增量合并严格保护 `locked=true` 人工节点不被覆盖 | PASS |
| 6 | `3D Stance Cube` | 三维观点坐标透视投影与左右立场方向正确性 | PASS |
| 7 | `Loophole Heuristic` | 竞品低价数据缺口与范围工期冲突初筛（且不误报我方发言） | PASS |
| 8 | `Project Integrity` | 原型 HTML、PRD/架构文档、SQL 建表脚本与 Tauri Rust 核心文件完整性 | PASS |
| 9 | `Tencent ASR` | 配置缺省值回填与非法值兜底 | PASS |
| 10 | `Tencent ASR` | 本地/腾讯云模式的凭证与资源 ID 校验 | PASS |
| 11 | `Tencent ASR` | 设置持久化与损坏数据容错 | PASS |
| 12 | `Tencent ASR` | 实时 ASR URL 参数字典序、HMAC-SHA1 签名与 URL 编码 | PASS |
| 13 | `Tencent ASR` | 中间/定稿结果、云端错误码解析 | PASS |
| 14 | `Tencent ASR` | 连通性探测成功/失败/超时/参数缺失 | PASS |
| 15 | `Tencent ASR` | 流式会话 PCM 发送、end 控制帧与回调 | PASS |
| 16 | `Settings Panel` | 原型与 React 设置面板包含腾讯云接入要素 | PASS |
| 17 | `Cloud ASR` | 默认本地引擎与配置常量 | PASS |
| 18 | `Unisound ASR` | 云知声设置归一化：`unisound` 引擎、数组热词转字符串、非法语种回退 `zh-CN` | PASS |
| 19 | `Unisound ASR` | 热词分隔符解析与「5 个汉字或英文单词」计数 | PASS |
| 20 | `Unisound ASR` | 校验：API Key、上下文长度、热词上限、语种与说话人分离约束 | PASS |
| 21 | `Unisound ASR` | 协议：实时转写 URL、Bearer 鉴权头与 `start` 帧（布尔字段传字符串） | PASS |
| 22 | `Unisound ASR` | ResultVO 解析：`variable` / `fixed` / `end` / 业务错误码 / 非识别消息 | PASS |
| 23 | `Unisound ASR` | 连通性探测：无原生 transport 返回预检结果；注入 `connect` 后返回真实握手延迟 / 错误 / 超时 | PASS |
| 24 | `Unisound ASR` | 流式会话：建连后先发 `start` 帧，再发送 PCM / `end` / `heartbeat`，并回传识别结果与错误 | PASS |
| 25 | `Project Integrity` | 原型与 React 工程均包含实时字幕、观点立场与云知声 ASR 接入 | PASS |

## 3. 原型与 React 版交互走查（Playwright）
以 1440×900（另测 1100 / 390 宽度）分别在原型与 `vite` 构建产物上执行，控制台零报错：

- **实时流双形态**：头部「时间轴 / 实时字幕」切换正常；字幕形态下 `#subList` 持续追加说话人与字幕并自动贴底，底部条显示当前发言人（暂停时切换为「已暂停 · 继续记录后恢复实时字幕」），且不再重复展示「最新原话」卡片。
- **实时字幕固定高度可滚动**：字幕列表跟随主卡片高度（1440×900 下 262 px）或按断点固定高度（≤1180 px 为 360 px，≤900 px 为 320 px，≤520 px 为 300 px），始终 `overflow-y: auto` 内部滚动；不再出现窄视口下被全部 21 条字幕撑高（此前 1100 宽下整页被撑到 2333 px）的情况。切换形态时瞬时贴底，新字幕到达后保持贴底。
- **观点立场**：表格卡片四行（我方 / 张明远 / 李敏 / 发言人 B），选中行展开应对建议，「复制建议」可用；导航与页签均已由旧「观点人立方」替换为「观点立场」。
- **云知声设置**：切到云知声引擎后仅展示云知声区块，默认仅本地引擎时两个云端区块均隐藏；超长热词、`ja-JP` 下的上下文 / 热词校验均能给出字段级错误并阻止保存；保存后顶栏胶囊变为「云知声 ASR」，刷新后仍保持；腾讯云与云知声区块的智能标点开关同步。
- **响应式**：1440 / 1100 / 390 宽度下时间轴、实时字幕、观点立场三个视图均无横向溢出。

## 4. 原型静态检查
- `prototype/meeting_decision_cockpit.html` 已通过 Web 应用静态与视觉渲染验证，无语法错误、无死链、无未绑定事件。

## 5. Windows 本机编译与 Rust 单测说明
当前打包环境为 Linux 容器，未安装 Windows MSVC / Rust 工具链；因此 `src-tauri/` 下的 WASAPI 双轨采集与 Win32 `WDA_EXCLUDEFROMCAPTURE` 模块需在 Windows 10/11 本机执行最终编译与验证。完整的 Windows 编译环境安装（VS C++ 生成工具、Rust MSVC、WebView2）、环境自检与排错步骤见 [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md)：

```bash
# 1. 运行 Rust 声纹匹配单元测试
cd src-tauri && cargo test

# 2. 启动 Tauri 2.0 桌面端开发预览
cd .. && npm install && npm run tauri dev
```

## 6. Rust 音频核心（meeting-audio-core）测试与性能验证

运行环境：Linux x86_64（AMD EPYC，支持 AVX-512F/BW 与 AVX2），rustc/cargo 1.99.1；验证日期 2026-12-18。

### 6.1 测试结果

| 套件 | 命令 | 用例数 | 结果 |
| --- | --- | --- | --- |
| 单元测试（lib） | `cd src-tauri/audio-core && cargo test --lib` | 31 | 31 passed, 0 failed |
| 内录边界集成测试 | `cargo test --test loopback_boundaries` | 21 | 21 passed, 0 failed |
| Windows 驱动编译检查 | `cargo check --target x86_64-pc-windows-msvc` | — | 通过（无警告） |
| 壳内单测（`src-tauri`） | `cd src-tauri && cargo test` | voiceprint 等 | 需 Windows 环境（见第 5 节） |

**lib 31 项覆盖**：`format`（声道/采样率校验 2 项）；`rms`（空/静音、单采样绝对值、`[-32768;3200]` 不溢出不出 NaN、440 Hz 正弦 ≈ peak/√2、AVX-512/AVX2 与标量在奇偶长度与 32k 长度上误差 ≤ max(1e-4·exact, 0.05)、350/349 阈值边界）；`convert`（14 项：奇数字节跨包重组、空包、48k 立体声下混抽取、32k/96k/192k、44.1k 线性插值、8k 上采样、float32 裁剪与 NaN/Inf 归零、24-in-32 int32、6 声道、跨包半帧、reset）；`framer`（11 项：零帧长拒绝、整帧无残留、跨包残留、大包拆多帧、单采样逐包累积、补零标记静音且不扫 RMS、半帧补零保留真实采样、不连续丢弃半帧计数、关闭信号停止产出、`spare_bytes` 零拷贝精确性、大于一帧的直写包）。

**边界集成测试 21 项**（`tests/loopback_boundaries.rs`，假时钟 `now_ms` 驱动状态机）：

| # | 场景 | 断言要点 |
| --- | --- | --- |
| 01 | 无播放空闲补静音 | 按 200 ms 采样时钟精确补帧、`silence_frames_injected` 递增、时间戳对齐节拍 |
| 02 | 未到帧到期时刻的 idle | 不产帧、不补静音 |
| 03 | 静音后恢复真实音频 | 后续真实帧 `is_silence=false`、RMS 正确 |
| 04 | 连续正常数据 | 不注入静音帧 |
| 05 | 超大单包（16000 采样） | 拆 5 帧、`leftover` 正确、各帧内容/ RMS 正确 |
| 06 | 半帧后播放停止 | 半帧被静音补齐为一整帧，RMS 仅来自真实采样段（≈55.9） |
| 07 | 空包 / 单采样包 | 空包无副作用，单采样跨包累积成帧 |
| 08 | `BUFFERFLAGS_SILENT` 且缓冲区含脏数据 | 脏数据被忽略，按静音处理 |
| 09 | `DATA_DISCONTINUITY` | 丢弃半帧并计数、重锚采样时钟（首帧时间戳=1_005_200） |
| 10 | 连续设备错误 | 退避序列 `[500,1000,2000,4000,5000,5000] ms` 上限生效，重连成功重置 |
| 11 | 重连后恢复 | 时间戳严格单调、帧间隔 = 退避时长 + 帧长（100+500+200） |
| 12 | 1 小时休眠后唤醒 | 仅重锚时钟（`clock_rebases+1`），不灌入海量静音 |
| 13 | 落后超过 burst 上限 | 单次 idle 最多补 10 帧，且同 tick 不重复补 |
| 14 | 48 kHz 立体声 float32 回退 | 全链路端到端下混/抽取到 16 kHz 单声道 |
| 15 | 48 kHz 立体声反相 | 左右抵消为静音 |
| 16 | 44.1 kHz 奇数字节包 | 线性重采样跨包连续输出 |
| 17 | 下游背压（`Dropped`） | 计数 5 次仍继续采集，不阻塞 |
| 18 | 下游 `Closed` | 立即停止产出，状态机不再推进 |
| 19 | 非法配置 / 不支持格式 | 0 帧长、非 16 kHz、非法声道/采样率被拒绝 |
| 20 | 1 小时连续（18000 帧） | 逐帧时间戳严格等于 `base + (seq+1)×200`，零漂移 |
| 21 | 混合包长（10/160/500/… 采样） | 采样数守恒，帧长恒为 3200 |

### 6.2 内录热路径性能（基准 `examples/loopback_bench.rs`）

口径：单帧 = 200 ms = 3200 采样 @16 kHz = 20 个 10 ms 设备包；两侧均不含 tokio 通道与 WASAPI 事件等待，设备写入用 320B `copy_from_slice` 模拟；5 轮交替测量取中位数。

| 指标 | 旧实现（逐字节 `VecDeque` + 逐字节 pop + f64 `calc_rms` + `SystemTime::now`） | 新实现（零拷贝直写 + AVX-512 RMS + 采样时钟时间戳） | 提升 |
| --- | --- | --- | --- |
| 单帧 CPU 耗时 | **17.1 µs**（16.9–17.5 µs） | **~175 ns**（172–180 ns） | **≈98×（≈100×）** |
| 相对 200 ms 实时占用 | 0.0086% | 0.00009% | 约 1/100 |
| 剔除设备写入模拟后的纯处理 | — | ~80 ns（含每帧帧缓冲分配 ~15 ns） | **≈214×** |

耗时拆解（稳态）：模拟 `read_from_device` 写入 20×320B ≈ 90–95 ns（54%）、AVX-512 RMS（3200 采样，4 路累加器）≈ 39 ns（23%）、每帧 `Vec` 分配/释放 ≈ 15 ns（8%）、状态机/计数器/闭包 ≈ 25 ns（14%）。旧链路 17.1 µs 中字节队列 push/pop 约占 9.5 + 10.5 µs，f64 RMS 约 2.3 µs。

### 6.3 主要优化项与已修复边界缺陷

1. **零拷贝直写**：`PcmFramer::spare_bytes` + `commit_spare` 让 `read_from_device` 直接写入帧缓冲；未满帧走 `commit_spare_plain` 快速通道（跳过 sink 构造与产帧检查）。
2. **RMS 向量化**：运行时派发 AVX-512（32 采样/向量、4 路 f32 累加器、尾部 f64 精确）→ AVX2（16 采样/向量）→ f64 标量；`max_epi16(-32767)` 钳位避免 `-32768` 成对平方溢出 `i32`。
3. **时间戳由采样时钟推导**：`base_ms + (seq+1) × frame_ms`，不受背压/补帧/发送时刻影响；`frame_ms` 构造期缓存，避免每帧 64 位整数除法；重锚只前进不后退保证严格单调。
4. **错误处理**：读包/等待错误不再 `let _ =` 吞掉；指数退避 500 ms → 1 s → 2 s → 4 s → 上限 5 s，重连成功重置并重锚时钟；`DATA_DISCONTINUITY` 丢半帧重锚。
5. **空闲/长休眠**：`wait_for_event` 超时由 `on_idle` 按节拍补静音帧（单次 ≤10 帧）；落后超过 burst 上限仅重锚时钟，防止唤醒后静音风暴。
6. **背压**：下游 `try_send` 满则计入 `backpressure_drops` 并继续采集，`Closed` 立即停止。
7. **格式回退**：`AUTOCONVERTPCM` 16 kHz 单声道失败时自动使用 `GetMixFormat()` 原生格式（如 48 kHz 立体声 float32 / int32 / 44.1 kHz int16），经 `Converter` 下混 + 抽取/线性重采样。
8. **修复的缺陷**：大包跨多帧时第二帧起被误标 `is_silence`（`current_all_zero` 未重置）；`wasapi_driver` 末尾重复 `stop_stream()`；移除 `lib.rs` 中重复的 `calc_rms` 二次扫描。

### 6.4 Windows 本机复验脚本

Linux 容器无法编译 Tauri 壳与真机运行 WASAPI，Windows 本机可用仓库自带脚本一键复验并留档日志：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1            # 环境体检 + 前端 + audio-core 52 项 + Tauri 壳编译/单测
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1 -RunBench  # 追加内录基准（核对 ~100×）
```

- 每步输出写入 `verify-logs\<时间戳>\NN-*.log`（已 gitignore）；失败时控制台打印末尾 15 行并返回退出码 `1`，缺少必要工具返回 `2`。
- 已验证的脚本自身行为：在 Linux PowerShell 7.4 下语法解析 0 错误；`-SkipFrontend -SkipTauri` 冒烟跑通 audio-core 52 项（退出码 0）；模拟 cargo 失败时正确回显末尾输出、记录 FAIL 并返回退出码 1。
- 待在 Windows 本机执行后回填：MSVC 链接、`src-tauri cargo test`（Windows 分支真实编译）、`-RunBench` 基准复测、`-FullBuild` 实际安装包体积（NSIS / MSI，脚本自动列出）与 4 条真机功能自查。


## 7. 会议 Agent（Pi + 会议专用 skill）测试验证（2026-12-20）

环境：Linux 容器、Node.js v22.22.3、Pi `@earendil-works/pi-coding-agent@1.10.0`（由 `scripts/setup-agent-e2e.sh` 安装到 `~/.cache/mdc-e2e/pi-1.10.0`）。

### 7.1 执行命令与汇总

```bash
npm test                  # 既有 25 项
npm run test:agent:unit   # Agent 单元 37 项
bash scripts/setup-agent-e2e.sh
npm run test:agent        # Agent 单元 + 真实 Pi RPC 端到端
npm run test:all          # 25 + 45（含 1 项可选跳过）
```

| 套件 | 用例数 | 通过 | 失败 | 跳过 |
| --- | --- | --- | --- | --- |
| 既有核心 / ASR / 原型完整性（`npm test`） | 25 | 25 | 0 | 0 |
| Agent 单元（`tests/agent/unit-*.test.mjs`） | 37 | 37 | 0 | 0 |
| Agent 端到端（`tests/agent/e2e-pi.test.mjs`） | 8 | 7 | 0 | 1 |

- 既有原型完整性断言已同步为当前命名：`观点立场矩阵` / `stanceMatrix`（替换旧文案「各方观点与立场」/ `stanceList`）。
- Agent 端到端启动真实 Pi RPC 子进程 + 会议 skill + 黑板扩展 + 本地宿主 HTTP，模型由本地 OpenAI 兼容 mock 回放（验证接线与机制，不代表真实模型质量）。
- 端到端场景覆盖：全链路 32/32 accepted、自愈、重试耗尽、超时降级、预算熔断、提示注入越权 patch、worker 意外退出自动重启。逐项观测结果见 [docs/PI_AGENT_INTEGRATION.md](docs/PI_AGENT_INTEGRATION.md) §12。
- 真实模型冒烟默认跳过：提供 `MEETING_MODEL_BASE_URL` / `MEETING_MODEL_ID` / `MEETING_MODEL_KEY` 后重新运行 `npm run test:agent` 即自动启用。

## 8. React 应用功能同步与端到端测试（2026-12-20）

背景：主题（霜夜/晨雾）、面板联动、标题行搜索、历史会议等能力此前只落在单文件原型里，React 应用（`src/`，Tauri 桌面壳加载的前端）仍停留在 v1；本轮把原型能力完整迁移到 React 并补齐测试，确保「不只是改界面」。

### 8.1 同步范围

- **状态与逻辑抽为纯模块**：`src/core/speakerRegistry.js`（`SPEAKERS`/`SPEAKER_ORDER`/`NEW_SPEAKERS`、`computeShares` 最大余数法、`registerSpeaker`、`bindSpeaker`、`appendSpeakerCol`、`addMin`）；`src/core/cockpitSearch.js`（`normalizeQuery`/`matchesText`/`matchesAny`/`meetingCardText`/`visibleMeetings`/`visibleLines`/`speakerIdsInMeeting`）。
- **组件重建**：`MeetingCockpit.tsx`（主题、注册表、采样状态机、搜索、页签）、`LivePanel.tsx`（默认实时字幕 + 筛选 chips + 时间轴 + 悬停原话）、`SharePanel.tsx`（发言分布实时派生）、`TodoPanel.tsx`、`StrategyPanel.tsx`（问题讨论点 → 立论四象限）、`InsightsPanel.tsx`、`StancePanel.tsx`（动态列矩阵 + 待表态空态 + 聚焦）、`HistoryPanel.tsx`（归档列表 + 当时发言回放）；`SettingsPanel.tsx` 新增外观主题、隐私保护、参会人与声纹采样区。移除已被替换的 `BottomCards.tsx`、`SidePanel.tsx`。
- **样式与资源**：`cockpit.css` 与原型同源（含 `html[data-theme="frost"]` 霜夜主题、历史会议、`.stP.empty` 等），雪松背景从内嵌 base64 改为 `src/assets/cedar.jpg`（564 KB）、`cedar-thumb.jpg`（37 KB），由 Vite 打包为带哈希的资源。

### 8.2 执行命令与结果

```bash
npm run build        # tsc 严格类型检查 + vite build：通过（dist 产物 css 95 KB / js 245 KB / 图片 602 KB）
npm test             # 44 项（原 25 项 + speakerRegistry 11 项 + cockpitSearch 8 项）：全部通过
npm run test:ui      # npm run build + node tests/e2e/cockpit.e2e.mjs：116/116 通过
npm run test:agent:unit   # 37 项：全部通过（无回归）
```

| 套件 | 用例/断言数 | 通过 | 失败 | 说明 |
| --- | --- | --- | --- | --- |
| `tests/speakerRegistry.test.mjs` | 11 | 11 | 0 | 初始分布 42/32/14/12；最大余数法（含 200 组随机序列总和恒为 100）；绑定/注册不可变；`addMin` 进位；`appendSpeakerCol` 上限挤出；完整链路 B→C→D 得 38/29/14/12/4/3；数据完整性 |
| `tests/cockpitSearch.test.mjs` | 8 | 8 | 0 | 大小写/空白归一；「回滚」命中 h2、h4 两场；h2 的 6 条发言命中 5 条、h4 命中 1 条；按发言人显示名/时间/关键句标签搜索；参会人去重顺序；洞察与立论问题过滤 |
| `npm test` 其余既有套件 | 25 | 25 | 0 | 仅更新 `unisoundAsr.test.mjs` 中 StancePanel 的旧文案断言为「观点立场 / 问题讨论点与各方立场矩阵 / stMatrix / --st-cols / 应对建议 / empty」 |
| `tests/e2e/cockpit.e2e.mjs` | 116 | 116 | 0 | Chromium headless（CDP）加载 `dist`，全流程零 JS 异常 / 零 console.error |

### 8.3 端到端测试覆盖（`npm run test:ui`）

端到端脚本自带静态服务器托管 `dist/`，用 Chromium headless + CDP 执行真实点击、输入、等待与 DOM 断言（`E2E_SHOTS=<dir>` 可落盘 18 张过程截图）：

| 编号 | 场景 | 关键断言 |
| --- | --- | --- |
| T1 | 初始渲染与首页结构 | 默认霜夜；标题「会议决策系统」；6 个页签；搜索框在 `headrow` 内且在 `h1` 之后、不在顶栏；首页双栏 = 实时字幕（默认形态）+ 发言分布 + 待办；雪松背景已加载；无横向溢出 |
| T2 | 初始数据 | 发言分布 42/32/14/12 合计 100%；chips = 全部 + 4 位；待办 1/4；字幕未变暗 |
| T3 | 主题切换与持久化 | 顶栏按钮霜夜 ⇄ 晨雾、toast 文案、晨雾隐藏霜夜背景层；设置面板主题卡片选中态同步；刷新后仍为晨雾；设置内切回霜夜 |
| T4 | 采样绑定发言人B | 采样中 `is-sampling` + 按钮禁用；2.4 s 后发言人B 变「声纹置信度 97.2%」、按钮变「采样新发言人」、toast 正确 |
| T5 | 新增发言人C | 发言分布 5 列 41/29/14/12/4；chips 6 个；声纹名单 5 人含 C 96.4%；字幕末尾为 C 原话（窗口保持 21 条）；时间轴 `data-who=c`；最新原话 14:42 发言人C；矩阵 `--st-cols=5`、每行 5 格、4 个空态、计数「4 个讨论点 · 5 方发言」 |
| T6 | 新增发言人D | 分布 6 列 38/29/14/12/4/3、紧凑样式；chips 7；矩阵 6 列 × 4 行、8 个空态；按钮「已完成采样」禁用；toast |
| T7 | 筛选跨面板联动 | 点发言分布 C 列 → 仅 C 高亮、时间轴 20/21 列变暗、字幕 20/21 条变暗；切时间轴形态保留变暗；悬停 tooltip 显示该段原话；再点取消恢复「全部」 |
| T8 | 新字幕到达 | 恢复播放 3.5 s：时间轴推进到 14:46、列数仍 21、发言分布重算且合计 100%、最新原话同步、暂停文案正确 |
| T9 | 观点立场矩阵 | 6 列 24 格 + 8 空态；列头「新」；选格详情 = 该格 `data-meta/note`；聚焦列 C 后 25/30 元素变暗且仅 C 列 5 个元素保留；再点取消 |
| T10 | 历史会议 | 4 场列表；h1 默认选中 6 条记录与关键句标签；切 h2 → 标题/日期/6 条（48 小时、关键风险、待确认）；切 h4 → 5 条；页脚只读说明 |
| T11 | 全局搜索 | 「回滚」→ 会议卡片仅 h2、h4 可见，当前 h2 发言 5/6 命中，洞察同步过滤；清空恢复 4/6/7；Ctrl+K 聚焦搜索框 |
| T12 | 立论策略 | 3 个问题、四象限齐全；切换 02 更新详情；左侧选中框无横向滚动且完整位于容器内；标记已讲/恢复；搜索「预算」只留问题 01 |
| T13 | 洞察 / 待办 / 脑图 | 洞察 7 条互斥展开；待办勾选 2/4、回车新增 2/5；脑图 10 节点 + 连线 + 点击叶节点出现「锁定为共识」 |
| T14 | 其它交互 | 决策推演弹窗开/关；麦克风静音切换；提醒频率切 5 分钟并 toast |
| T15 | 移动端 390×844 | 无横向溢出；搜索换行到标题下方整行；字幕固定高度；页签/侧栏可进入历史会议；历史会议单列无溢出 |
| T17 | 错误检查 | 全流程无未捕获 JS 异常、无 console.error（第 9 节新增「T16 新建会议流程」后由 T16 顺延） |

> 说明：E2E 断言中的发言分布数值为「关闭自动播放」后的确定值（初始 42/32/14/12 → 加 C 41/29/14/12/4 → 加 D 38/29/14/12/4/3），与 `tests/speakerRegistry.test.mjs` 的纯逻辑结果一致；时间轴达到 `MAX_COLS=21` 后新列挤出头列，故新增 C/D 后窗口仍为 21 列（最早从 14:00 滚动到 14:04，末尾为 C 14:42 / D 14:44）。

## 9. 新建会议流程与模型配置测试（2026-12-21）

背景：此前只有「首次搭建」（设置抽屉配置 ASR / 会议 Agent）与固定的演示会议，缺少「怎么新建一场会议、怎么在新建时为这场会议选 ASR 与大模型」的流程。本轮在 React 应用与单文件原型双端同步实现三步向导（会议信息 → 识别模型 → 大模型 + 创建确认）、真实 HTTP 模型探测、会议档案持久化与创建后会话重置，并补齐单元与浏览器端到端测试。设计说明见 [docs/NEW_MEETING_FLOW.md](docs/NEW_MEETING_FLOW.md)。

### 9.1 变更范围

- **新增领域模块**：`src/core/agentSettings.js`（8 家服务商预设 / 4 档思考 / 归一化 / 校验 / `localStorage` 读写 / 模型清单地址与鉴权头 / `probeAgentModel` 真实探测）、`src/core/meetingSetup.js`（会议输入校验 / `asrSnapshot` 与 `agentSnapshot` 快照 / `createMeeting` 会议档案 / 会议列表与当前会议 id 持久化 / 历史会议视图适配）及同名 `.d.ts`。
- **新增/重建组件**：`src/cockpit/MeetingWizard.tsx`（三步向导）、`src/cockpit/AgentFields.tsx`（会议 Agent 字段组，设置面板与向导共用）；`SettingsPanel.tsx` 新增「会议 Agent」区并联合校验保存；`HistoryPanel.tsx` 支持新建的进行中会议（置顶、自动选中、配置快照标签、发言实时同步、头部「新建会议」入口、空态）；`LivePanel.tsx` 增加字幕 / 时间轴空态；`MeetingCockpit.tsx` 连接新建会议、全局默认保存、会话重置与刷新恢复；`cockpitSearch.js` 的 `meetingCardText` 纳入项目 / 类型 / ASR / 大模型标签。
- **单文件原型**：同步顶栏与历史会议「新建会议」入口、三步向导 HTML/CSS/JS、真实 `fetch` 模型探测、会议档案与刷新恢复；修复同步过程中发现的 4 处问题（第 3 步摘要随字段实时刷新、`renderWhoChips()` 保留「全部」筛选 chip、`appendCol()` 后刷新进行中会议的历史详情、向导继承文案动态显示已保存服务商与模型）。
- **测试脚本**：`package.json` 的 `test` 追加 `tests/agentSettings.test.mjs`、`tests/meetingSetup.test.mjs`；`tests/e2e/cockpit.e2e.mjs` 新增本地模拟 LLM 端点与 T16（28 条断言），原 T16 运行时错误检查顺延为 T17。

### 9.2 执行命令与结果

```bash
npm run build        # tsc 严格类型检查 + vite build：通过（dist css 101.93 KB / js 279.17 KB / cedar 564.40 KB + thumb 37.52 KB）
npm test             # 60 项（44 + agentSettings 10 + meetingSetup 6）：全部通过
npm run test:ui      # npm run build + node tests/e2e/cockpit.e2e.mjs：144/144 通过
```

| 套件 | 用例/断言数 | 通过 | 失败 | 说明 |
| --- | --- | --- | --- | --- |
| `tests/agentSettings.test.mjs` | 10 | 10 | 0 | 8 家服务商与 4 档思考；归一化回退；校验（Base URL / 模型 ID / API Key / 停用跳过）；持久化与损坏回退；探测 URL 与鉴权头（OpenAI 兼容 `Bearer` / Anthropic `x-api-key`）；`probeAgentModel`：校验拦截不发请求、停用跳过、2xx 返回延迟 / 模型清单 / `modelAvailable`、401 / 404 / 502 / 网络异常 / 超时；原型含 8 家服务商与 4 档 thinking |
| `tests/meetingSetup.test.mjs` | 6 | 6 | 0 | 输入归一化（参会人多分隔符）；校验；`asrSnapshot / agentSnapshot` 标签不含凭证；`createMeeting`（id `mtg-20261222-a1b2`、`week=周二`、`fullDate`、`live`、无 `secretKey / apiKey`）；持久化与损坏回退；`meetingEyebrow / fmtDuration / colsToHistoryLines / meetingToHistoryItem` |
| `npm test` 既有套件 | 44 | 44 | 0 | decisionEngine / tencentAsr / unisoundAsr / speakerRegistry / cockpitSearch 无回归（合计 **60/60**） |
| `tests/e2e/cockpit.e2e.mjs` | 144 | 144 | 0 | 原 116 项全部通过 + 新增 T16 28 项；全流程零 JS 异常 / 零 console.error |
| 原型 CDP 探测（临时脚本，不入库） | 24 | 24 | 0 | 原型同路径全流程 + 真实 HTTP 探测模拟 LLM 端点；零 JS 异常 |

### 9.3 新增端到端覆盖（`tests/e2e/cockpit.e2e.mjs` T16）

端到端脚本新增一个带 CORS 头的本地模拟大模型端点（`GET /v1/models` 返回 `[{id:'qwen3-8b'},{id:'mock-llm'}]`，记录命中请求），用于验证模型探测是**真实 HTTP 请求**而非模拟：

| 步骤 | 关键断言 |
| --- | --- |
| 入口与初始态 | 顶栏 `#newMeetingBtn` 文案「新建会议」；初始标题行「Q3 ERP 重构项目 · 商务与技术终审会」 |
| 打开向导 | 向导可见且停在第 1 步；焦点在 `#wizTitle`；空标题点「下一步」→ 停在第 1 步并显示「请输入会议标题」 |
| 第 1 步 → 第 2 步 | 填标题 / 项目 / 类型 / 日期 / 时间 / 参会人 → 进入第 2 步；默认继承本地离线 ASR，云端字段与测试行隐藏 |
| 第 2 步校验 | 切腾讯云 → 空凭证被拦截（AppID / SecretId / SecretKey 三条字段错误）；填非法凭证点测试 → 被拦截且不发请求；切回本地通过 |
| 第 3 步配置 | 8 家服务商、默认 `deepseek`、思考 `medium`；空模型点测试 → 字段错误 + 「请先补全并修正」且模拟端点命中数仍为 0 |
| 预设与探测 | 切 `llamacpp` → Base URL 自动填 `http://127.0.0.1:8080/v1`、Key 字段隐藏、placeholder 含 `qwen3-8b`；改填模拟端点与 `qwen3-8b` → 测试成功「连接成功 · N ms · 模型 qwen3-8b 可用」；模拟端点收到 `GET /v1/models` |
| 创建确认 | 摘要 `title / when / project / participants / asr / agent` 与输入一致 |
| 创建成功 | 向导关闭；标题行变为「Q4 数据中台选型 · 需求澄清 · Q4 数据中台选型首次沟通会」；计时 `00:00:0x`；实时字幕空态「会议已创建，等待首条发言…」；toast 含模型名 |
| 会话重置 | 发言分布 4 人 0%；筛选 chips 5 个；立场矩阵 4 列；待办清空 |
| 持久化 | `meetings.v1` 1 场（标题、`asr.engine=local`、`agent.model=qwen3-8b`）；`agent.v1` 为 `llamacpp / qwen3-8b`；`current-meeting.v1` 为该会议 id；记录序列化文本不含 `apiKey / secretKey / secretId` |
| 字幕与历史会议 | 3.6 s 后首条字幕进入且发言分布重算；历史会议 5 场 · 1 场进行中，新会议置顶且自动选中，详情含项目/类型、ASR、大模型标签与本场 1 条发言，页脚「进行中」 |
| 刷新恢复 | 重新加载后标题保留、计时重置、历史列表仍为 5 场 · 1 场进行中且选中该会议 |
| 设置联动 | 设置面板「会议 Agent」区回显已保存 `llamacpp / qwen3-8b`；切到 `deepseek` 后保存被拦截并提示，不覆盖已保存值 |
| 第二场与取消 | 再次打开向导自动继承已保存的 ASR 与大模型默认配置；取消后不新增会议记录 |

### 9.4 原型侧验证

以 CDP 驱动 `prototype/meeting_decision_cockpit.html`（本地 HTTP 托管 + 本地模拟 LLM 端点），在清空 `localStorage` 后走同一路径：24 项断言全部通过（入口与初始态、三步向导与字段校验、非法凭证测试拦截、`llamacpp` 预设、真实 HTTP 探测成功、创建后空态 / 计时归零 / 发言分布 0% / 5 个筛选 chip / 4 列立场矩阵、会议记录与默认配置持久化且不含密钥、创建 toast、3.5 s 后首条字幕进入、历史会议 5 场含 1 场进行中且置顶自动选中并含配置快照与本场发言、刷新恢复、第二场继承、取消不新增）；全程零未捕获异常、零 `console.error`。

### 9.5 本轮已修复问题

| 问题 | 原因 | 修复 |
| --- | --- | --- |
| 原型第 3 步摘要不随字段变化 | 仅在 `wizGo(3)` 时刷新摘要 | 字段输入、引擎 / 服务商切换、启用开关变化时，若处于第 3 步则调用 `wizUpdateSummary()` |
| 原型创建后筛选条只剩 4 个 chip（「全部」消失） | `renderWhoChips()` 删除 `#liveFilters` 内全部 `.who-chip` 后只按发言人重建 | 重建时先插入 `data-who=""` 的「全部」按钮，并按 `curFilter` 设置高亮 |
| 原型进行中会议的历史详情不随新字幕更新 | 历史详情只在创建 / 切换时渲染，`appendCol()` 未刷新 | `appendCol()` 末尾若当前会议即 `histCur`，刷新历史列表与详情 |
| 原型向导第 3 步继承提示恒为默认文案 | `#wizAgentInherit` 静态文本未在打开向导时重写 | `openWizard()` 按已保存的服务商与模型拼接「已继承全局设置「…」，可为本场覆盖」 |
| React 向导继承提示与摘要出现「DeepSeek 开放平台 · 」（模型为空） | 直接取 `agentSnapshot().label` | 向导内改为模型为空时显示「未填写模型」 |

### 9.6 边界说明

- 浏览器内直连第三方模型端点可能受 CORS 限制（会显示「无法连接端点（网络不可达或浏览器 CORS 限制）」）；桌面端应由 `src-tauri` 原生层发起探测与调用（尚未接入）。
- 会议与配置仍为 `localStorage` 演示级持久化；`src-tauri` 尚未把会议写入 SQLite，也未把会议 Agent 配置写入 Pi 的 `models.json`。
- 会议 Agent 尚未随新建会议真正启动 Pi 会话处理字幕（可点击顶栏「演示」用示例流预览界面联动）；「结束会议 → 归档」流程待 v2 补充。

## 10. 演示数据收进按钮 · 移除决策准备度与声纹识别准确率 · 搜索移入历史会议（2026-12-21）

背景：需求「这个 mock 的数据演示，先收起来，可以放到按钮中，后面可以点击进行演示，会议决策准备度是什么，干掉吧，另外声纹识别准确率也干掉，搜索看起来也没用放到历史会议里面搜索」。本轮把默认进入从「开箱演示态」改为**待机空会话**，示例数据只在点击顶栏「演示」按钮后加载；删除顶部「决策准备度」指标、对应决策推演弹窗与「声纹识别准确率」指标；标题行搜索框移入历史会议面板，只过滤会议与发言记录。**本节结论取代第 8、9 节中关于「标题行全局搜索 / 决策推演弹窗 / 默认演示会议 / 初始数据 42-32-14-12」的旧描述**（E2E 断言数 144 → 158）。

### 10.1 变更范围

- **React（`src/`）**：
  - `MeetingCockpit.tsx`：初始 `playing=false`、`secs=0`、`cols=[]`、`quoteText='“尚未开始会议…”'`、`todos=[]`、`currentMeeting=null`、`demoOn=false`；新增 `#demoBtn`「演示 / 退出演示」与 `toggleDemo()`（进入时载入 `SEED_MEETING` + 21 条 `INITIAL_COLS` + `42:31` + 4 条 `INITIAL_TODOS` 并开始播放；退出时恢复 `demoBaseRef` 记录的进入前会话）；计时与每 3 秒 `appendCol` 仅在 `playing && demoOn` 时运行；`handleCreateMeeting` 重置为待机空会话（不再自动播放示例流）；删除 `InsightModal`、`modalOpen`、标题行搜索框、决策准备度按钮、声纹识别准确率指标，`.metrics` 仅剩「会议已进行」；`Ctrl/Cmd+K` 改为切到历史会议并聚焦面板内搜索框（`historySearchRef`）。
  - 新增 `PanelEmpty.tsx`（统一空态占位「暂无本场数据」）；`StrategyPanel` / `InsightsPanel` / `StancePanel` / `MapPanel` 去掉 `q` 与 `matchesText` 过滤、新增 `empty` prop；`TodoPanel` 去掉搜索过滤并增加 `#todoEmpty` 空态；`LivePanel` 新增 `idle` / `demoOn` prop 区分待机、会议空会话与演示态文案；`HistoryPanel` 删除 `q` prop，改为内部状态 `q`，在 `historySideHead` 与列表之间渲染 `#searchInput`（`.search.histSearch`）并显示 `#histNoHit` 无命中提示；删除 `InsightModal.tsx`；`cockpit.css` 追加 v7 段（`.pill-demo`、`.histSearch`、`.histNoHit`、`.todoEmpty`、`.panelEmpty` 及霜夜主题适配、`≤520px` 顶栏图标化压缩）。
- **单文件原型（`prototype/meeting_decision_cockpit.html`）**：同步顶栏 `#demoBtn`、待机空会话初始态、`setDemoUI()` / `toggleDemo()`、四个分析面板的 `data-panel-empty` 空态占位、历史面板内 `#searchInput` 与 `#histNoHit`、`applySearch()` 仅作用于 `#historyList .searchable, #historyDetail .searchable`（卡片用 `dataset.search = 标题/项目/类型/标签/日期/全部发言文本` 匹配）；删除决策推演弹窗（`<!-- ===== modal ===== -->` 与 `/* ---------- modal ---------- */` 脚本）、标题行搜索框、`#openModal` 与声纹识别准确率指标；`setPlaying()` 仅在 `demoOn` 下启动计时与 `appendCol` 定时器；`resetLiveForMeeting()` 清空待办并重置注册表、停止播放。
- **测试**：`tests/e2e/cockpit.e2e.mjs` 从 144 项扩到 158 项（新增待机态、演示开关、历史面板内搜索、已移除顶部元素的断言，重写 T16 创建后不自动播 mock / 演示加载 / 退出恢复基线）；`tests/decisionEngine.test.mjs` 工程完整性第 26 项改为「搜索框位于历史面板内、`#demoBtn` 存在、原型与 React 均不含 决策准备度 / 声纹识别准确率 / `openModal` / `modal` / `InsightModal`」；`docs/NEW_MEETING_FLOW.md` 中「演示会议保留」「创建后自动开始计时」改为待机空会话 + 演示按钮；`cockpitSearch.test.mjs` 的 9 项纯函数用例保持不变（`meetingMatches` / `lineMatches` 仍是面板内搜索的判定逻辑）。

### 10.2 执行命令与结果

```bash
npm run build             # tsc 严格类型检查 + vite build：通过（dist css 104.56 KB / js 278.99 KB / cedar 564.40 KB + thumb 37.52 KB）
npm test                  # 60 项：全部通过
npm run test:ui           # npm run build + node tests/e2e/cockpit.e2e.mjs：158/158 通过
npm run test:agent:unit   # 37 项：全部通过（无回归）
node /tmp/probe_proto_v7.mjs  # 原型 CDP 探测 23 项（临时脚本，不入库）：23/23 通过，零 JS 异常
```

| 套件 | 用例/断言数 | 通过 | 失败 | 说明 |
| --- | --- | --- | --- | --- |
| `npm test`（decisionEngine / tencentAsr / unisoundAsr / speakerRegistry / cockpitSearch / agentSettings / meetingSetup） | 60 | 60 | 0 | 仅第 26 项工程完整性断言按 v7 新设计重写；其余无改动 |
| `tests/e2e/cockpit.e2e.mjs` | 158 | 158 | 0 | 原 144 项 + 新增 14 项；T1 / T3 / T11 / T12 / T14 / T15 / T16 调整；带 `E2E_SHOTS` 复跑同样 158/158、零 JS 异常 / 零 console.error |
| 原型 CDP 探测（临时脚本，不入库） | 23 | 23 | 0 | 初始待机空会话、演示开/关、演示中暂停、历史内搜索与无命中、`⌘K`、新建会议不自动播 mock、会议中加载/退出演示恢复基线、刷新恢复、零 JS 异常 |

### 10.3 端到端覆盖调整（`tests/e2e/cockpit.e2e.mjs`）

| 用例 | v7 断言要点 |
| --- | --- |
| T1 初始渲染 | 导航后默认待机：标题行「尚未开始会议」、计时 `00:00:00`、`#liveState`「待机」；字幕空态引导点击「新建会议」或「演示」；`#todoEmpty`「暂无待办 · 会议开始后自动提取」；发言分布 `0%,0%,0%,0%`；立论策略 / 关键洞察 / 观点立场 / 共识脑图 4 个 `.panelEmpty` 可见且无 mock 面板；`#demoBtn` 文案「演示」、`aria-pressed=false`；历史会议 4 场；搜索框位于历史面板内；`.metrics .metric` 仅 1 个，页面不含「决策准备度 / 声纹识别准确率」与 `#openModal`；标题行无 `.search`。随后 `ensureDemoPaused()`（点「演示」并暂停）再跑原有演示态断言，并校验按钮变「退出演示」 |
| T3 主题与刷新 | 刷新后演示模式不持久化：回到待机空会话（「尚未开始会议 / 待机」），再进入演示暂停态继续主题断言 |
| T11 历史会议内搜索 | 「回滚」→ 卡片仅 h2、h4 可见，h2 发言 5/6 命中，`hiddenElsewhere === 0`（其它面板不受影响）；切到关键洞察仍 7 条全可见；清空恢复 4 场 / 6 条 / 0 命中；无命中显示 `#histNoHit`；`Ctrl+K` 从实时页签切到历史会议并聚焦 `#searchInput` |
| T12 立论策略 | 去掉「搜索『预算』只留问题 01」断言，改为历史搜索词不隐藏立论策略问题列表 |
| T14 其它交互 | 断言 `#openModal, #modal` 不存在、`.metrics .metric` 为 1、无「决策准备度 / 声纹识别准确率」文案；麦克风静音与提醒频率断言保留 |
| T15 移动端 390×844 | 无横向溢出；标题行无搜索框；`#demoBtn` 存在且为「待机」；字幕固定高度；进入历史会议后 4 张卡单列无溢出，`#searchInput` 存在且 `.histSearch` 宽度 ≥ 侧栏宽度 − 4 |
| T16 新建会议 | 清空 `localStorage` 后初始为待机（顶栏有「新建会议」与「演示」）；三步向导创建成功后 **3.6 s 仍 0 条字幕 / `00:00:00` / `待机` / `demoOn=false`**；点 `#demoBtn` → 21 条字幕、`42:3x`、`实时记录中`、标题仍为新会议、toast 含「演示」；3.5 s 后末条「首期范围清单」、时间轴 `14:42`；暂停后切历史会议：5 场 · 1 场进行中、置顶选中、配置快照可见、21 条本场发言末条一致；再点 `#demoBtn` 退出 → 按钮回「演示」、标题为新会议、`00:00:00`、`待机`、0 条、「等待首条发言」、toast「已退出演示」；历史详情回到空态；刷新后恢复新会议待机态。设置回显 / 保存拦截 / 第二场继承 / 取消断言保留 |

### 10.4 本轮已修复问题

| 问题 | 原因 | 修复 |
| --- | --- | --- |
| E2E 首轮「默认不展示 mock」失败 | `todos` 初始仍为 `INITIAL_TODOS`；分布空态百分比格式写成 `0%,0%` 而非 `0%,0%,0%,0%` | `MeetingCockpit` 初始 `todos` 改为 `[]`；断言改为 4 个 `0%` |
| TS 错误 `'currentMeeting' is possibly 'null'` | `historyView` 的 `useMemo` 内直接取 `currentMeeting.id` | 先在外部取 `currentMeetingId = currentMeeting ? currentMeeting.id : ''` |
| `demoOn` 声明顺序 TDZ 风险 | `resetSession` 的依赖先于 `demoOn` 声明 | 将 `demoOn` / `demoBaseRef` 声明移到播放状态区块之前 |
| 原型历史搜索「回滚」只命中卡片、0 条发言 | 原型 `applySearch` 用 `el.textContent` 匹配卡片，不含发言文本，与 React `meetingCardText` 口径不一致 | `renderHistoryList()` 为每张卡写入 `dataset.search`（含全部发言文本），`applySearch` 优先读 `dataset.search` |
| 原型退出演示后仍停留在历史页签 | `toggleDemo` 退出分支与 `#wizCreate` 未切回实时页签 | 两处补 `showTab('live')` |
| 移动端顶栏右侧按钮被裁切 | 390 px 下四个胶囊按钮宽度超出 | `≤520px` 时 `.pill-demo` / `.pill-asr` 收成 34 px 图标按钮，`.pill-new` 缩窄内边距 |
| 历史搜索框被列表卡片挤到下方 | `.histList` 的 `order` 与搜索框顺序冲突 | `.histSearch` 设 `order: 0` |

### 10.5 边界说明

- 演示模式是纯前端会话态：不写入 `meeting-cockpit.meetings.v1`、刷新后不恢复（回到待机或上次创建的会议）；退出演示只恢复进入前的会话基线，不保留演示期间新增的发言。
- 非演示模式下点击实时流播放按钮仅提示「当前没有实时流 · 点击顶部『演示』加载示例数据」，不会凭空产生字幕。
- 4 场归档会议（`HISTORY`）仍作为静态历史档案保留在历史会议面板中，不属于演示开关控制范围。
- 原「决策推演」弹窗与顶部「决策准备度 / 声纹识别准确率」指标已整体删除（React 与原型同步）；设置抽屉内的声纹采样 / 绑定功能在 v7 保留，v8 起由「人物 X 档案」抽屉（见第 11 节）取代。

## 11. 人物 X 档案与声纹自动识别（移除预设发言人）（2026-12-21）

### 11.1 变更范围

- **新增领域模块 `src/core/xfileProfiles.js`（+ `.d.ts`）**：人物 X 档案模型（姓名 / 人物关系 / 职务角色 / 单位 / 身份背景 / 性格标签 / 观点主张 / 声纹 `{enrolled, samples, conf, template}` / 配色 `tone`）；`normalizeXFileInput`、`validateXFileInput`（姓名 2–20 字、关系四选一）、`createXFile` / `nextTone`、`loadXFiles / saveXFiles / upsertXFile / deleteXFile`（`localStorage['meeting-cockpit.xfiles.v1']`）、`enrollXFileVoice`、`xfileVoiceLabel`、`speakerFromXFile`、`unknownSpeaker`、`clusterOrderFromCols`、`buildSessionSpeakers`（声纹模板精确匹配 → 实名；未命中按出现顺序编号「未知发言人 N」）、`DEMO_XFILES / cloneDemoXFiles`。
- **发言人注册表改为派生**：`src/core/speakerRegistry.js` 新增 `speakerOfCol(col, registry, order)`（按 `col.segs[0][0]` 归属），`speakerById` 先查本场派生 → 归档 → 首位 → 占位；`SPEAKERS` / `SPEAKER_ORDER` 仅作归档回放兜底（`ARCHIVE_SPEAKERS`）。移除 `SEED_REGISTRY` / `SEED_ORDER` 驱动的预设发言人与「开始采样 → 绑定发言人B → 新增 C / D」流程。
- **React 端**：新增 `src/cockpit/XFileDrawer.tsx`（左侧档案列表 + 右侧编辑表单：姓名 / 关系 / 职务 / 单位 / 身份背景 / 性格 / 观点主张 / 声纹录入 2.4s / 保存 / 删除；绑定模式横幅 + 列表「绑定」按钮 + 「保存并绑定」）；`MeetingCockpit.tsx` 持有 `xfiles / demoXfiles / xfileState / quoteRef`，`order = clusterOrderFromCols(cols)`、`registry = buildSessionSpeakers(profiles, order).registry` 实时派生，`#railXfile` 侧栏入口；`LivePanel` 未知发言人标签改为可点击按钮「未识别 · 点击建档」（`data-bind-who`）、无字幕时当前发言条显示「等待发言」；`SharePanel` 空态 `#shareEmpty`「尚未识别到发言人」、未知发言人列加 `is-unknown` 与「待建档」；`StancePanel` 列头 / 格内发言人取派生注册表、未知列加 `is-unknown`；`SettingsPanel` 原「参会人与声纹」区替换为「人物 X 档案」区（`#xfileSection`，chip 列表 / 空态引导 / `#openXfiles`「管理 X 档案」）；`cockpit.css` 追加 v8 段。
- **单文件原型 `prototype/meeting_decision_cockpit.html`**：同步全部结构与逻辑（同样 DOM id 与类名）：`#railXfile`、`#xfileSection`、`#xfileDrawer` / `#xfList` / `#xfEditor` / `#xfBindBanner` / `#xfForm` / `#voiceBox` / `#xfSave` / `#xfDelete`、`buildSessionSpeakers` / `rebuildSessionSpeakers` / `speakerOfCol` / `renderShare` 空态 / `syncStanceSpeakers` / `refreshSpeakerUi`；`toggleDemo` 进入时 `cloneDemoXFiles()` 并在 toast 追加「（已自动识别 3 位 · 1 位待建档）」，退出清空；`resetLiveForMeeting` / `#wizCreate` 清空本场发言人（保留真实档案库）。
- **测试**：新增 `tests/xfileProfiles.test.mjs`（16 项）；`tests/decisionEngine.test.mjs` 第 26 项改为新模型断言（并断言旧 `voiceSampleBtn` / `参会人与声纹` / `NEW_SPEAKERS` / `onSpeakerBorn` / `resetRegistryToSeed` 已移除、双端文件与关键 id 同步）；`tests/e2e/cockpit.e2e.mjs` 重写 T1 待机 / 演示断言、T2 分布与未知发言人断言、T4–T9（X 档案抽屉 / 绑定 / 改名联动 / 筛选 / 新字幕 / 立场矩阵），新增 T14b（真实档案库全流程）。

### 11.2 执行命令与结果

```bash
npm run build             # tsc 严格类型检查 + vite build：通过（dist css 110.83 KB / js 296.18 KB / cedar 564.40 KB + thumb 37.52 KB）
npm test                  # 76 项：全部通过（原 60 项 + xfileProfiles 16 项）
npm run test:ui           # npm run build + node tests/e2e/cockpit.e2e.mjs：178/178 通过
npm run test:agent:unit   # 37 项：全部通过（无回归）
E2E_SHOTS=/tmp/e2e_shots_v8 node tests/e2e/cockpit.e2e.mjs   # 带截图复跑：178/178 通过，零 JS 异常 / 零 console.error
node probe_proto_v8.mjs   # 原型 CDP 探测 63 项（临时脚本，不入库）：63/63 通过，零 JS 异常
```

| 套件 | 用例/断言数 | 通过 | 失败 | 说明 |
| --- | --- | --- | --- | --- |
| `npm test`（含新增 `xfileProfiles.test.mjs`） | 76 | 76 | 0 | 新增 16 项：归一化 / 校验 / 头像配色与关系 / 持久化与损坏回退 / 声纹录入与重采样 / 未知发言人编号 / `buildSessionSpeakers` 匹配 / 演示档案克隆 |
| `tests/e2e/cockpit.e2e.mjs` | 178 | 178 | 0 | 原 158 项按 v8 调整并新增 20 项（T4–T9 重建 + T14b） |
| 原型 CDP 探测（临时脚本，不入库） | 63 | 63 | 0 | 待机空态、演示自动识别（3 + 1 未知）、抽屉查看 / 校验 / 新建 / 录入、改名联动、未知发言人点击建档绑定王蕾、退出演示复原、真实库持久化 / 刷新 / 删除、设置入口、晨雾主题、零 JS 异常 |
| `npm run test:agent:unit` | 37 | 37 | 0 | 无回归 |

### 11.3 端到端覆盖调整（`tests/e2e/cockpit.e2e.mjs`）

| 用例 | v8 断言要点 |
| --- | --- |
| T1 初始渲染 | 待机：`#shareEmpty`「尚未识别到发言人」、`#shareBody .shareCol` 0 个、chips 仅「全部」、当前发言条「等待发言」、`#railXfile` 存在且抽屉未挂载；演示：`shareOrder === 'zhang,us,li,b'`、`shareUnknown === 'b'`、toast 含「已自动识别 3 位 · 1 位待建档」 |
| T2 初始数据 | 演示分布 `zhang,us,li,b` = `32,42,14,12`；chips `全部*,张明远,林知远,李敏,未知发言人 1`；未知列标「待建档」、字幕 `.subTag.is-unknown` 3 个且 `data-bind-who === 'b'` |
| T4 X 档案抽屉（演示副本） | 设置「人物 X 档案」区 4 个 chip（林知远 99% · 3 段 … 王蕾未录入）、`#voiceSub`「4 份档案 · 3 份已录入声纹」、无 `#voiceSampleBtn` / 「参会人与声纹」；`#openXfiles` → 设置关、抽屉开、默认选中林知远且背景 / 性格 / 观点主张回填；新建：空姓名「请输入姓名」、1 字「姓名至少 2 个字」、默认关系客户方、声纹禁用、无删除键；保存赵敏（竞品 → `av-b`）→ 5 份档案、toast、localStorage 仍为 `null`；录入声纹 2.4s → 1 段 97.2%、按钮「重新采样」、toast |
| T5 未知发言人绑定 | 新档案未绑定 → b 列仍「未知发言人 1 · 待建档」、占比 12%；点 `[data-bind-who="b"]` → 绑定横幅 + 5 个 `xfBindBtn`；绑定模式下新建按钮「保存并绑定」；选王蕾 → 状态「未录入声纹」；点王蕾「绑定」→ 抽屉关闭、toast「已绑定：未知发言人 1 → 王蕾 · 声纹 97.2%」、字幕实名 + 声纹 97.2%、发言分布去「待建档」、chips 同步、立场 b 列头「王蕾 / 竞品 · 市场总监」、演示不落库 |
| T6 改名联动 | 侧栏 `#railXfile` 重开：王蕾已录入 97.2% · 1 段、非绑定模式；改张明远 → 「张总」保存 → 字幕 / 发言分布 / chips / 最新原话 / 列表行 / 立场列头与格内同步；改回原名恢复 |
| T7 筛选联动 | 点发言分布李敏列 → chips / share 仅李敏、时间轴变暗 18 / 字幕变暗 18（李敏条目 3）、toast「已高亮 李敏 的发言」；切时间轴形态保留变暗与 tooltip；取消恢复 |
| T8 新字幕 | 推进 14:42、最新原话「14:42 林知远」、上限 21 列、分布重算合计 100%、状态「已暂停」 |
| T9 立场矩阵 | 4 列 × 4 行 = 16 格无空态；列顺序与 chips 一致（推进后 21 列轮转首个 zhang 列被移除 → `us,zhang,li,b`，姓名 林知远 / 张明远 / 李敏 / 王蕾）；王蕾列头与格内实名、去未知态；选格看建议、聚焦王蕾 dim 15 / 保留 5、再点取消 |
| T14b 真实档案库 | 移除 `xfiles.v1` 后刷新：待机空会话 + `#shareEmpty`；设置显示 `#xfileEmptyHint` 无 chip；`#railXfile` 打开：`#xfEmpty`、`0 份档案`、自动新建态、无删除键、声纹禁用；新建「陈一鸣」（客户方 → tone 1 / `av-zhang`）写入 `localStorage`（字段完整、`voice: null`）；录入声纹 → `voice.template === 'self-' + id`、samples 1、97.2%；关闭 → 刷新：待机仍空会话但 chip 保留（1 份 · 1 份已录入）；删除 → toast、`localStorage === []`、回空态新建表单；Esc 关闭抽屉 |

### 11.4 本轮已修复问题

| 问题 | 原因 | 修复 |
| --- | --- | --- |
| 抽屉表单标题缺少 `#xfFormTitle` / `#xfFormSub` | React 版重建时漏了 id（原型有） | `XFileDrawer.tsx` 标题 `h3` / `span` 补 id，保持双端 DOM 一致 |
| 改档案姓名后「最新原话」仍显示旧名 | `quoteMeta` 是拼接好的字符串快照（如「最新原话 · 14:40 张明远」），不随档案库刷新 | 改为 `quoteRef { mode, t, who }` + `useMemo` 用 `speakerById(registry, order, who)` 派生姓名；回看同理由 `col.segs[0][0]` 派生；顺带移除未使用的 `speakerOfCol` 导入 |
| E2E 页面求值报 `SyntaxError: Invalid or unexpected token` | 测试用模板字符串内嵌 `\n` 多行观点，求值时变成真实换行截断单引号字符串 | 模板内改 `\\n` 转义 |
| T7 字幕变暗断言失败（`cSubs` 实际 3 而非 4） | 旧断言按「发言段数」写死，v8 按 `segs[0][0]` 归属列 | 断言改为 3（与 `cCols === 3` 一致，`dimSubs = subs - cSubs` 成立） |
| T9 立场列顺序断言 `zhang,us,li,b` 失败 | T8 播放推进使 21 列上限轮转，最早含 zhang 的 14:00 列被移除，首现顺序变为 `us,zhang,li,b` | 断言改为「与本场 chips 顺序一致 + 四个实名」，不再写死顺序 |

### 11.5 边界说明

- 演示模式的人物档案是 `cloneDemoXFiles()` 临时副本：新建 / 编辑 / 绑定 / 录入声纹都只改副本，不写 `meeting-cockpit.xfiles.v1`，退出演示即丢弃；真实模式才落库。
- 声纹识别当前为**模板精确匹配**（`voice.enrolled && voice.template === 声纹簇 id`），用于打通「档案声纹 → 本场发言人」的交互与数据链路；真实的声纹向量提取与相似度判决由 `src/core/decisionEngine.js` / `src-tauri/src/voiceprint.rs` 规划接入。
- 「未知发言人 N」按本场首次出现顺序编号；某声纹簇在本场被绑定到某份档案后，该档案 `voice.template` 指向该簇，重新采样已有声纹的档案保留原模板（置信度 98.1%），首次录入为 `self-{id}`（97.2%）。
- 4 场归档会议（`HISTORY`）仍以 `ARCHIVE_SPEAKERS` 兜底显示当时发言人姓名，不受本场档案改名影响。
