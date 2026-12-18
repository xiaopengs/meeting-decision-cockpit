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
- **在线模式**：FunASR / Paraformer / 火山流式 ASR / Deepgram Nova-2（WebSocket，首字延迟 < 300ms）。
- **离线模式**：Sherpa-ONNX（Zipformer / SenseVoice）或 Whisper.cpp 本地推理。
- **三重定稿断句**：Silero VAD 静音 > 650ms、标点恢复模型输出句末标点、或说话人切换时锁定气泡。

## 4. 声纹识别（Speaker Diarization）
- 使用 **3D-Speaker (CAM++)** 或 **WeSpeaker (ECAPA-TDNN)** ONNX 模型在本地提取 192 维 L2 归一化声纹向量。
- 与 `sqlite-vec` 中 X 档案质心做余弦相似度匹配：`≥0.78` 直接命中，`0.65–0.77` 疑似待确认，`<0.65` 进入本场临时在线聚类。

## 5. Windows 防录屏保护
- 对主窗口及所有独立子窗口 `HWND` 调用 `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)`，在 Teams / Zoom / 腾讯会议 / OBS 共享屏幕时完全隐身穿透；老版本 Win10 自动降级为 `WDA_MONITOR` 黑块保护；并配套全局老板键 `Ctrl+Shift+H`。
