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
