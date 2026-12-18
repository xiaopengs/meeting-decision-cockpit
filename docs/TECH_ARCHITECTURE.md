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
- **本地引擎**：Sherpa-ONNX（Zipformer / SenseVoice）或 Whisper.cpp 本地推理，作为默认离线引擎与云端断线回退（超时 3 秒自动切换）。
- **其他在线备选**：FunASR / Paraformer / 火山流式 ASR / Deepgram Nova-2（WebSocket，首字延迟 < 300ms）。
- **三重定稿断句**：Silero VAD 静音 > 650ms、标点恢复模型输出句末标点、或说话人切换时锁定气泡。
- **设置与密钥**：前端 `src/core/tencentAsr.js` 负责签名、连通性探测、流式会话与响应解析；设置面板 `SettingsPanel.tsx` 保存 AppID/地域/模型/开关到本机 `localStorage`（原型阶段）。生产版将 SecretKey 存入 Windows Credential Manager（或 Rust 侧完成签名建连），渲染进程不落盘明文密钥。

## 4. 声纹识别（Speaker Diarization）
- 使用 **3D-Speaker (CAM++)** 或 **WeSpeaker (ECAPA-TDNN)** ONNX 模型在本地提取 192 维 L2 归一化声纹向量。
- 与 `sqlite-vec` 中 X 档案质心做余弦相似度匹配：`≥0.78` 直接命中，`0.65–0.77` 疑似待确认，`<0.65` 进入本场临时在线聚类。

## 5. Windows 防录屏保护
- 对主窗口及所有独立子窗口 `HWND` 调用 `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)`，在 Teams / Zoom / 腾讯会议 / OBS 共享屏幕时完全隐身穿透；老版本 Win10 自动降级为 `WDA_MONITOR` 黑块保护；并配套全局老板键 `Ctrl+Shift+H`。
