# Windows 会议决策桌面应用 · 技术架构选型文档

## 1. 宿主与前端选型
- **桌面框架**：Tauri 2.0（Rust 后端 + Edge WebView2），安装包约 15–30MB，内存占用远低于 Electron，且 Rust 可直接通过 `windows-rs` 调用 Win32 / WASAPI 原生 API。
- **前端栈**：React 18 + TypeScript + Tailwind CSS + Zustand。流式草稿字幕与定稿列表分离存储，防止高频刷新导致右侧白板与 3D 视图掉帧。
- **本地持久化**：SQLite + `sqlite-vec` + SQLCipher，声纹向量与 X 档案默认本地加密存储。

## 2. WASAPI 双轨内录采集
- **系统内录轨（对方）**：打开默认 `Render` 设备并传入 `AUDCLNT_STREAMFLAGS_LOOPBACK`（Win10 20348+ 可升级为进程级 Loopback 仅录会议软件）。
- **本机麦克风轨（我方）**：独立打开默认 `Capture` 设备，物理隔离“我方”与“对方”，无需依赖声纹即可 100% 标定我方发言。
- **统一输出**：借助 WASAPI `autoconvert` 实时重采样为 `16kHz / 16-bit / Mono` PCM，每 200ms 切片送入异步管道。

## 3. 实时 ASR 与智能断句
- **云端模式（已接入腾讯云实时语音识别）**：WebSocket v2 协议 `wss://asr.cloud.tencent.com/asr/v2/{appId}`，参数按字典序拼接后以 `SecretKey` 做 `HMAC-SHA1` 并 Base64 + URL 编码作为 `signature`；音频以 16 kHz / 16-bit / 单声道 PCM 二进制帧发送，结束时发送 `{"type":"end"}`，服务端返回 `slice_type` 0/1/2（开始/中间/定稿）与 `voice_text_str`。支持 `16k_zh` / `16k_zh_large` / `16k_zh_en` / `16k_en` 模型、热词表、自学习模型、智能标点、语气词过滤与说话人分离。
- **云端模式（已接入云知声 MaaS 实时语音转写 `a2t_realtime`）**：WebSocket 直连 `wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr`（可选 `trace_id`），握手头 `Authorization: Bearer {API Key}`。建连后必须先发文本帧 `{"type":"start","data":{…}}`（`start` 之前的音频会被丢弃），随后持续发送 16 kHz / 16-bit / 单声道 PCM 二进制帧，结束时发 `{"type":"end"}`，服务端持续返回 ResultVO（`base_resp` / `type` variable|fixed / `text` / `language` / `speaker` / `wordInfo` / `end`）；空闲时发 `{"type":"heartbeat"}` 保活。`data` 支持 `format`（pcm/opus/adpcm/speex/amr）、`sample`、`variable`、`punctuation`、`post_proc`、`speaker_separate`、`language`（24 种，含藏 / 哈 / 蒙 / 维）、`enable_auto_lang`、`context`（≤ 500 字，仅 zh-CN / en-US）、`hotwords`（≤ 500 条，每词 ≤ 5 个汉字或英文单词，仅 zh-CN / en-US）、`audio_environment`、`text_smoothing`；布尔字段以字符串传递。错误码约定：100001 鉴权或 start 失败、203001 参数错误、203002 空闲超时、203003 / 203004 服务或处理错误、203005 音频解码失败。
- **本地引擎**：Sherpa-ONNX（Zipformer / SenseVoice）或 Whisper.cpp 本地推理，作为默认离线引擎与云端断线回退（超时 3 秒自动切换）。
- **其他在线备选**：FunASR / Paraformer / 火山流式 ASR / Deepgram Nova-2（WebSocket，首字延迟 < 300ms）。
- **三重定稿断句**：Silero VAD 静音 > 650ms、标点恢复模型输出句末标点、或说话人切换时锁定气泡。
- **设置与密钥**：`src/core/asrSettings.js` 统一定义三引擎（local / tencent / unisound）的默认值、归一化、校验与本地持久化；`src/core/tencentAsr.js` 负责签名、连通性探测、流式会话与响应解析；`src/core/unisoundAsr.js` 负责 Bearer 握手头、`start` 帧构造、PCM 流式会话（`sendPcm` / `heartbeat` / `end` / `close`）、ResultVO 解析与错误码提示；设置面板 `SettingsPanel.tsx` 保存凭证与开关到本机 `localStorage`（原型阶段）。由于浏览器 WebSocket 不能自定义 `Authorization` 请求头，云知声的 Bearer 握手（以及腾讯云签名建连）在桌面端由 Rust 原生层完成，前端模块通过可注入的 `connect(url, headers)` 传输层复用同一套协议逻辑；生产版把 API Key / SecretKey 存入 Windows Credential Manager，渲染进程不落盘明文密钥。

## 4. 声纹识别（Speaker Diarization）
- 使用 **3D-Speaker (CAM++)** 或 **WeSpeaker (ECAPA-TDNN)** ONNX 模型在本地提取 192 维 L2 归一化声纹向量。
- 与 `sqlite-vec` 中 X 档案质心做余弦相似度匹配：`≥0.78` 直接命中，`0.65–0.77` 疑似待确认，`<0.65` 进入本场临时在线聚类。

## 5. Windows 防录屏保护
- 对主窗口及所有独立子窗口 `HWND` 调用 `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)`，在 Teams / Zoom / 腾讯会议 / OBS 共享屏幕时完全隐身穿透；老版本 Win10 自动降级为 `WDA_MONITOR` 黑块保护；并配套全局老板键 `Ctrl+Shift+H`（选型规划，当前版本尚未接入全局快捷键注册）。

## 6. 延伸阅读
- 已落地架构的分层、模块清单、关键时序、协议对比与演进路线：[ARCHITECTURE.md](./ARCHITECTURE.md)
- 各平台编译环境搭建、自检、排错与 CI / 发布：[BUILD_GUIDE.md](./BUILD_GUIDE.md)
