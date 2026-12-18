# 自动化测试验证报告（TEST_REPORT）

## 1. 测试运行环境
- **运行时**：Node.js v18.20.4（内置 `node --test` 运行器）
- **验证日期**：2026-12-18

## 2. 执行结果汇总
执行命令：`npm test`（`node --test tests/decisionEngine.test.mjs`）

- **总用例数**：8
- **通过**：8
- **失败**：0
- **总耗时**：~247 ms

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

## 3. 原型静态检查
- `prototype/meeting_decision_cockpit.html` 已通过 Web 应用静态与视觉渲染验证，无语法错误、无死链、无未绑定事件。

## 4. Windows 本机编译与 Rust 单测说明
当前打包环境为 Linux 容器，未安装 Windows MSVC / Rust 工具链；因此 `src-tauri/` 下的 WASAPI 双轨采集与 Win32 `WDA_EXCLUDEFROMCAPTURE` 模块需在 Windows 10/11 本机执行最终编译与验证：

```bash
# 1. 运行 Rust 声纹匹配单元测试
cd src-tauri && cargo test

# 2. 启动 Tauri 2.0 桌面端开发预览
cd .. && npm install && npm run tauri dev
```
