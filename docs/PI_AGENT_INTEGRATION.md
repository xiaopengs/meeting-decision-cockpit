# 会议 Agent 集成方案：Pi + 会议专用 Skill（PI_AGENT_INTEGRATION）

> 版本 v1.0 · 2026-12-20 · 配套：[会议专用 skill](../skills/meeting-decision/SKILL.md) · [黑板扩展](../integrations/pi/meeting-board.ts) · 前置阅读：[AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md)
>
> 上游文档：[Pi Documentation](https://docs.pi.dev/latest)（RPC / Skills / Models / Extensions / CLI / Packages / Environment variables）

## 0. 结论

**不自研 Agent 运行时，也不做多智能体对话。** 用 [Pi](https://pi.dev)（`@earendil-works/pi-coding-agent`，本次实测 1.10.0）做「大脑」：统一多模型接入、agent loop、工具调用、会话与上下文压缩；用一份**会议专用 skill** `meeting-decision` 承载领域规则与输出契约；Rust 侧只保留「外骨骼」——规则信号、微批调度、校验器、黑板落库与预算熔断。

- **用户只配模型**：设置里选服务商、填 Base URL / 模型 ID / API Key / 思考档位，保存即生效；应用把配置写进自己的私有目录（`--agent-dir`），凭据只经环境变量注入子进程，不动用户的 `~/.pi`。
- **集成方式**：**RPC 子进程**（JSONL over stdin/stdout），由 Tauri 的 Rust 壳直接托管。不把 Node 塞进前端，不把 Pi 当库编进 Rust。
- **工具面最小**：`--no-builtin-tools --tools board_read,board_propose`，模型只能读写会议黑板，没有文件、命令、网络工具；字幕属于不可信输入也不怕被"说服"去执行动作。
- **可验证**：已在 Pi 1.10.0 上跑通「加载 skill → 仅暴露 2 个工具 → board_read → board_propose 被拒 → 修正重试 → 接受 → 输出 DONE → `agent_settled`」全链路（模型为本地 mock，见 §8）。

## 1. 职责分层

| 层 | 归属 | 负责 | 不负责 |
| --- | --- | --- | --- |
| 采集 / 感知 | 已有 Rust（audio-core） | WASAPI 双轨、三引擎 ASR、声纹绑定、定稿断句 | 语义判断 |
| L2 规则信号 | Rust（新增，零模型） | 决策词、承诺词、数字/日期、问句、分歧；触发信号 | 抽取议题/立场 |
| 调度外骨骼 | Rust（新增） | 触发入队、优先级、微批、并发 3、预算熔断、对账、策略降级 | 生成内容 |
| 认知内核 | **Pi + `meeting-decision` skill** | 议题、论点、立场、共识、洞察、待办、立论四象限、纪要 | 决定何时调用、写不写库 |
| 模型接入 | **Pi**（内置 provider + `models.json`） | 鉴权、请求、流式、重试、工具循环、上下文压缩 | 领域规则 |
| 黑板与校验 | Rust + SQLite | 增量 Patch 校验（Schema / 出处 / 数字 / 版本）、单一写入者、人工锁定 | 语义判断 |
| 视图 | React（不变） | 首页双栏、立论策略、观点立场矩阵、共识脑图、关键洞察 | — |

相对 [AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md) 的变化：原「L3 Agent 运行时（自研黑板状态机 + 10 个单元）」中的**认知部分**（A2–A9 的 prompt 编排、模型调用、工具循环、会话记忆）整体交给 Pi；**确定性部分**（A0、触发、去抖、预算、校验、落库）仍留在 Rust。A0–A9 的语义与数据契约不变，见 §7 对照表。

## 2. 架构

```text
┌────────────────────────────── 会议决策系统（Tauri 壳） ──────────────────────────────┐
│                                                                                     │
│  音频 ─▶ audio-core ─▶ ASR/声纹 ─▶ 定稿字幕 + 规则信号（Rust，零模型）                  │
│                                        │                                            │
│                                        ▼                                            │
│   调度外骨骼（Rust） 微批/优先级/预算 ──▶ 组 envelope ──┐                             │
│        ▲                                              │ JSONL over stdio (RPC)      │
│        │  /tools/board_read  /tools/board_propose      ▼                             │
│   本地 HTTP（127.0.0.1 + 一次性令牌）        ┌──────────────────────────────┐         │
│        │                                     │  pi --mode rpc（子进程）       │         │
│        ▼                                     │  ├─ 模型接入（models.json）    │──▶ 用户配置的模型
│   校验器 → 黑板（SQLite）→ 视图 Patch ─▶ 前端  │  ├─ skill: meeting-decision   │         │
│                                              │  └─ extension: meeting-board  │         │
│                                              └──────────────────────────────┘         │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

- **谁决定时机**：只有 Rust 外骨骼。Pi 的一次 `prompt` 就是一次任务，模型不决定"下一步触发谁"。
- **谁写黑板**：只有宿主校验器。Pi 通过 `board_propose` 提交，校验通过才落库；整批原子，拒绝即返回逐条错误码。
- **会话**：一个会议一个 Pi session（`--session-id meeting-<meetingId>`），重启可续；每 60s 对账后压缩或换新 session 并带最新 `digest`，避免上下文膨胀。

## 3. 集成方式选型

| 方式 | 进程边界 | 能力覆盖 | 集成成本 | 结论 |
| --- | --- | --- | --- | --- |
| **RPC 子进程**（`pi --mode rpc`） | 独立进程，JSONL | 全部：会话、模型切换、工具、skill、事件流 | 低：Rust 读写管道即可；崩溃不影响壳 | **采用** |
| TypeScript SDK sidecar（Node 内嵌 Pi） | 独立 Node 进程，需再暴露一层 RPC/HTTP 给 Rust | 最细（自定义 ResourceLoader、工具函数直调） | 高：多一层服务与协议 | 暂不采用；若将来要做「进程内多会话/自定义会话存储」再评估 |
| Print / JSON 单次模式（`pi -p`、`--mode json`） | 一次性进程 | 无多轮工具、无会话、冷启动每次 ~1s+ | 低 | 仅用于离线批处理与回放，不进实时链路 |
| 只用 `pi-ai` + 自研 loop | 同进程 | 只有模型调用，失去 skill/工具/会话/压缩 | 回到自研 | 不采用（违背本次目标） |

选 RPC 的三个理由：**语言无关**（Rust 侧只认 JSON 行）、**隔离**（模型/扩展/沙箱问题不拖垮壳）、**可升级**（固定版本的 Pi 独立二进制，升级不改壳代码）。

## 4. 启动参数（最小权限）

```bash
pi --mode rpc \
  --agent-dir  "%LOCALAPPDATA%\\MeetingDecision\\pi" \
  --no-extensions --extension "<app>\\pi-extensions\\meeting-board.ts" \
  --no-skills     --skill     "<app>\\pi-skills\\meeting-decision" \
  --no-builtin-tools --tools  "board_read,board_propose" \
  --no-context-files --no-prompt-templates --no-themes --no-mcp \
  --model      "meeting-cloud/<modelId>" \
  --thinking   medium \
  --session-id "meeting-<meetingId>" \
  --name       "会议决策 · <会议标题>"
```

环境变量：`PI_OFFLINE=1`、`MEETING_MODEL_KEY=<apiKey>`、`MEETING_HOST_URL=http://127.0.0.1:<port>`、`MEETING_HOST_TOKEN=<一次性令牌>`。

| 参数 | 作用 |
| --- | --- |
| `--agent-dir` | 配置/会话/资源全部隔离到应用私有目录（不读写 `~/.pi/agent`） |
| `--no-extensions` + `-e` | 只加载自带的 `meeting-board.ts`，不加载任何用户/项目扩展 |
| `--no-skills` + `--skill` | 只加载 `meeting-decision` 这一个 skill |
| `--no-builtin-tools` + `--tools` | 只把 `board_read` / `board_propose` 声明给模型；**没有** `read` / `bash` / `edit` / `write` / `grep` / `find` / `ls` |
| `--no-context-files` | 不读取 `AGENTS.md` / `CLAUDE.md`，切断提示词注入面 |
| `--no-prompt-templates` / `--no-themes` / `--no-mcp` | 去掉无关资源与 MCP 连接 |
| `--model meeting-cloud/<id>` | 指向设置页写入的自定义 provider（见 §5） |
| `--thinking` | 思考档位；Pi 会按模型能力自动 clamp（不支持推理的模型落到 `off`） |
| `--session-id` | 每个会议一个持久会话；崩溃重启后续用同一 id |
| `PI_OFFLINE=1` | 禁止 Pi 启动时访问 pi.dev 刷模型目录/版本检查；只有模型请求出网 |

> 实测：上述参数下，请求体里 `tools` 数组长度 = 2（`board_read`、`board_propose`），无任何内置工具；`get_commands` 只返回 `skill:meeting-decision`。

## 5. 用户配置模型（设置页 → Pi）

### 5.1 设置页字段（原型已加在「设置 → 会议 Agent」）

| 字段 | 示例 | 写入位置 |
| --- | --- | --- |
| 启用会议 Agent | 开 | 应用设置（SQLite / 本地配置） |
| 模型服务商 | DeepSeek / 智谱 / 通义 / Moonshot / Anthropic / OpenAI / 本地 llama.cpp / 自定义 | 决定 `api` 类型与默认 Base URL |
| Base URL | `https://api.deepseek.com/v1` | `models.json` → `providers["meeting-cloud"].baseUrl` |
| 模型 ID | `deepseek-v4-flash` | `models.json` → `models[].id` + 启动参数 `--model` |
| API Key | `sk-…` | **不写 models.json**；Windows DPAPI 加密保存，启动子进程时注入 `MEETING_MODEL_KEY`，models.json 里写 `"apiKey": "$MEETING_MODEL_KEY"` |
| 思考档位 | `off` / `low` / `medium` / `high` | 启动参数 `--thinking` |

服务商预设（`api` 类型与 Base URL 直接映射到 Pi 的 provider 配置）：

| 预设 | `api` | 默认 Base URL | 备注 |
| --- | --- | --- | --- |
| DeepSeek | `openai-completions` | `https://api.deepseek.com/v1` | 默认推荐，性价比档 |
| 智谱 BigModel | `openai-completions` | `https://open.bigmodel.cn/api/paas/v4` | GLM 系列 |
| 阿里云百炼 | `openai-completions` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | Qwen 系列 |
| Moonshot | `openai-completions` | `https://api.moonshot.cn/v1` | Kimi 系列 |
| Anthropic | `anthropic-messages` | `https://api.anthropic.com` | Claude 系列 |
| OpenAI | `openai-responses` / `openai-completions` | `https://api.openai.com/v1` | GPT 系列 |
| 本地 llama.cpp | `openai-completions` | `http://127.0.0.1:8080/v1` | 无需 Key（`apiKey` 写占位值）；`PI_OFFLINE=1` 下纯本机 |
| 自定义 | `openai-completions` | 用户填写 | 任何 OpenAI 兼容网关 / 代理 / vLLM |

### 5.2 应用写出的 `models.json`（示例）

```json
{
  "providers": {
    "meeting-cloud": {
      "name": "会议决策系统 · 云端模型",
      "baseUrl": "https://api.deepseek.com/v1",
      "api": "openai-completions",
      "apiKey": "$MEETING_MODEL_KEY",
      "models": [
        {
          "id": "deepseek-v4-flash",
          "name": "DeepSeek V4 Flash",
          "reasoning": true,
          "input": ["text"],
          "contextWindow": 131072,
          "maxTokens": 8192
        }
      ]
    }
  }
}
```

- 服务商切换只改 `baseUrl` / `api` / `models`，provider id 固定为 `meeting-cloud`，启动参数无需变化。
- `reasoning` 决定 Pi 是否暴露思考档位；不确定时填 `false`（`--thinking` 会被 clamp 到 `off`，不影响调用）。
- 模型必须支持 **tool calling**；建议 `contextWindow ≥ 64k`（信封 ≤ 8k tokens，但会话会累积）。
- 测试连接（设置页按钮）：宿主直接向 Base URL 发一次 `POST /chat/completions`（`max_tokens: 1`、带一个空工具定义、模型 ID 用所填值），同时验证 鉴权 / 模型存在 / 工具调用字段可用；失败原因按 HTTP 401 / 404 / 400 映射成中文提示。
- 不想用云端时选「本地 llama.cpp」：`llama-server` 起在 `127.0.0.1:8080`，零出网、API 成本 ¥0。
- 进阶：可提供「复用本机 Pi 登录态」开关（把 `--agent-dir` 指向 `%USERPROFILE%\.pi\agent`），默认关闭，保持应用与用户全局配置隔离。

## 6. 会议专用 skill：`meeting-decision`

目录（仓库内 `skills/meeting-decision/`）：

```text
skills/meeting-decision/
├── SKILL.md                      # 入口：角色、信封、工作流、任务路由、9 条硬规则
├── references/
│   ├── protocol.md               # 输入信封、board_read / board_propose 协议、错误码、RPC 时序
│   ├── schemas.md                # 8 个域的 value 结构与 entityId 规则
│   ├── playbooks.md              # 8 个任务类型的判断方法与常见错误
│   └── house-rules.md            # 引用 / 数字 / 置信度 / 改口 / 注入防护 的正反例
├── scripts/
│   ├── validate_patch.mjs        # 离线校验器 CLI（与宿主同规则）
│   ├── board.mjs                 # 本地黑板演练：apply / show / digest
│   ├── replay_eval.mjs           # 回放集评测：通过率、错误码分布
│   └── lib/validate.mjs          # 校验规则实现（零依赖）
└── assets/
    ├── sample-task.json          # meeting.task/v1 示例（Q3 ERP 预算会）
    ├── sample-patches.json       # 合规样例（3 条）
    └── sample-patches.invalid.json # 反例（数字改写 / 未知 id / 高严重度缺依据）
```

**设计要点**

1. **只做认知**：skill 不调度、不决定何时被调用；宿主用 `prompt` 送一个 task，skill 把它变成一组 Patch。
2. **渐进披露**：Pi 启动时只把 `name + description + 路径` 放进系统提示；模型判断匹配后自己读 `SKILL.md`，需要细节再读 `references/`，不把 4 份文档一次性塞进上下文。
3. **输出即协议**：最终结果只能通过 `board_propose` 提交（工具不可用时才退化为最终消息里的 JSON），宿主不解析自由文本。
4. **硬规则可机检**：9 条硬规则里 7 条由校验器强制执行（引用存在、数字逐字、id 池、locked、条数上限、confidence 范围、high 严重度需 ≥2 条依据）；「不编造 / 注入防护」靠 prompt 约束 + 校验器兜底。
5. **脚本不在运行时执行**：因为工具面被裁剪为两个，模型没有 `bash`；`scripts/` 只服务开发者/CI 的回放评测与本地演练。

**三种使用方式**

| 场景 | 方式 |
| --- | --- |
| 应用内（正常） | `pi --no-skills --skill <app>/pi-skills/meeting-decision ...` |
| 开发者在自己的 Pi 里试 | `cp -r skills/meeting-decision ~/.pi/agent/skills/`，然后 `/skill:meeting-decision`，或 `pi --skill ./skills/meeting-decision` |
| 离线校验 / 回放 | `node scripts/validate_patch.mjs assets/sample-task.json assets/sample-patches.json`；`node scripts/replay_eval.mjs dataset.jsonl` |

**黑板工具协议**（完整定义见 `references/protocol.md`）

| 工具 | 参数 | 返回 |
| --- | --- | --- |
| `board_read` | `domain?`、`topicId?`、`utteranceIds?`、`sinceVersion?`、`limit?`（≤40） | `{version, items[], utterances[], truncated}`；单次 ≤ 6k 字符 |
| `board_propose` | `{taskId, patches[]}` | `{accepted, acceptedCount, results[{index,ok,code?,message?}], stateVersion}`；**整批原子** |

错误码：`BAD_SCHEMA`、`BAD_CITATION`、`NUMBER_MISMATCH`、`UNKNOWN_ENTITY`、`LOCKED`、`TOO_MANY`、`STALE_TASK`、`CONFIDENCE_RANGE`。模型只修被点名的 patch，最多重试 2 次；`STALE_TASK` 不重试。

## 7. 外骨骼与 Pi 的边界

一次任务的完整时序：

1. A0 规则信号命中（决策词 / 数字 / 问句 / 承诺词）或节拍到点 → 调度器判断 task 类型与优先级 → 入队。
2. 去抖微批（1s）后组信封：`task + meeting + focus + delta(新字幕) + digest(状态摘要 + id 池 + locked)` → RPC `prompt`。
3. Pi 加载 `meeting-decision`，必要时 `board_read` 补上下文，按 playbook 分析。
4. `board_propose` 到达宿主；校验器逐条校验，失败返回错误码，成功则写 SQLite、版本 +1、向前端推增量 Patch。
5. Pi 输出 `DONE <taskId> ...` 并触发 `agent_settled`；宿主记 `agent_runs`（模型、耗时、tokens、skill 版本、accepted/rejected）。
6. 60s 对账：`compact`（自定义指令保留决议与未决项）或 `new_session` + 最新 digest；单会 300k tokens 预算到 100% → 后续任务只走本地规则/模板。
7. 新任务到来时若上一任务仍在流式：用户显式操作（P0）先 `abort` 再发；后台任务用 `followUp` 排队或直接跳过。

A0–A9 对照：

| 原单元 | Pi 方案中的归属 |
| --- | --- |
| A0 信号抽取 | **Rust 保留**（零模型） |
| A1 字幕规整 | 默认不进 Pi（原文为准，保引用可校验）；可选：本地小模型/独立 skill 任务，写回 `utterance.textClean` 需宿主特批 |
| A2 议题 / A3 论点 / A4 立场 / A5 共识 / A7 洞察 / A8 待办 | **Pi + skill**（`topics` / `claims` / `stances` / `consensus` / `insights` / `todos`） |
| A6 攻防推演 / A9 纪要与复盘 | **Pi + skill**（`rebuttals` / `summary`，高优先级或会后低频；可用 `set_model` 切深档模型） |
| 调度、校验、预算、对账 | **Rust 保留**（本次设计的核心，Pi 不替代） |

> 模型分档：用户默认只配一个模型，全部任务使用它；在「高级」里可另配一个"深推演模型"（写入同一 `models.json` 的第二条 model），`rebuttals` / `summary` 任务前宿主用 RPC `set_model` 切换、完成后切回；不配则用主模型，思考档位调高即可。

## 8. 实测记录（2026-12-20，pi 1.10.0）

环境：Linux 容器、Node v22.22.3、`npm i @earendil-works/pi-coding-agent@1.10.0`（官方源，121 个包）。模型与宿主为本地 mock（OpenAI 兼容 SSE + 校验器宿主），用于验证**接线**而非模型质量。

| 验证项 | 结果 |
| --- | --- |
| skill 加载 | `get_commands` 返回 1 条：`skill:meeting-decision`，`source: skill`，path 指向 `SKILL.md` |
| 自定义 provider | `models.json` 中 `meeting-cloud` + `"apiKey": "$MEETING_MODEL_KEY"` 生效；`get_available_models` 返回 `meeting-cloud/mock-1` |
| 工具面 | 请求里 `tools` 仅 `board_read`、`board_propose`（n=2）；无任何内置工具 |
| 完整闭环 | `prompt(信封)` → `board_read` → `board_propose`（`u_404` 引用，宿主校验器返回 `BAD_CITATION` 拒绝）→ 模型修正后再次提交 3 条 → `accepted: true, stateVersion: 42` → 最终输出 `DONE t_8f21 accepted=3 rejected=0` → `agent_settled` |
| 耗时 | 本地 mock 全链路 0.3s（真实模型取决于供应商延迟） |
| 校验器 | 样例 `3/3 通过`；反例报 4 个错误：`NUMBER_MISMATCH`（`¥1,400,000` 拆分出 400 不在原文）、`UNKNOWN_ENTITY`（`cl_99`）、`BAD_SCHEMA`（high 严重度仅 1 条依据）、`NUMBER_MISMATCH`（引用原文不含「9」） |
| `board.mjs` / `replay_eval.mjs` | `apply` 后 `version=1`、`digest` 可生成；回放评测输出通过率与错误分布 |

未验证（需真实环境）：真实模型的抽取质量与 P95 延迟、Windows 下 Tauri sidecar 打包、Pi 独立二进制的自动更新策略。

## 9. 成本与上下文治理

- 每个任务通常 1 次 `board_read` + 1 次 `board_propose`（2–3 个模型回合）。Pi 会话会累积历史与工具结果，token 会比裸调用高，必须靠纪律压住：
  - 信封只带增量窗口（≤ 8k tokens），历史走 `board_read` 按需取；
  - `board_read` 单次 ≤ 6k 字符；`board_propose` 返回逐条错误但不回显整个 value；
  - 每 60s 对账后 `compact` 或 `new_session`；
  - 单会 300k tokens 预算熔断（沿用 AGENT_FRAMEWORK）。
- 量级估算：80 任务/h × ≈2.5 回合 ×（3k 输入 + 0.6k 输出）≈ 600k 输入 + 120k 输出 tokens/h；按 2026-12 中档价（输入 ¥1–2/M、输出 ¥4–8/M）约 **¥1.1–2.2 / 会议小时**，与 [AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md) 的 ¥1.58 估算同量级（±30%），实际以回放集实测账单为准。全本地模型为 ¥0。
- 分发：Pi 以独立二进制（Windows PowerShell 安装脚本或 `npm -g`）随应用作为 sidecar 分发；固定版本 + SHA256；`node_modules` 解包约 25MB，安装包增量以实际二进制为准。

## 10. 风险与对策

| 风险 | 对策 |
| --- | --- |
| Pi 上游迭代快（1.x 周更） | 固定版本 + 升级前跑 50 场回放集；skill 协议带 `schema` 版本号 |
| 模型 tool calling 不稳定 / 参数写错 | 工具参数 JSON Schema 校验 + 宿主校验器错误码回传 + 重试 ≤2 + 降级到规则模板 / 保留旧值标「待更新」 |
| 字幕里的提示词注入 | 无文件/命令/网络工具；`--no-context-files`；skill 声明字幕为不可信数据；输出只能经 `board_propose` 且过校验器 |
| 子进程崩溃 / 挂起 | 看门狗：心跳超时 kill + 重启（`--session-id` 续会话）；单任务 2.5s 无响应 `abort` 并降级；壳不依赖子进程内存状态 |
| 上下文膨胀 / 成本失控 | 增量信封 + `compact`/`new_session` + 单会预算熔断 + 工具结果截断 |
| 供应商限流 / 断网 | 同 provider 内换模型只需改 `models.json`；离线切本地 llama.cpp；规则层兜底 |
| 模型价目/名称变化 | 设置页只让用户填模型 ID 与 Base URL；价格只用于估算，以官网为准 |

## 11. 落地路线

| 阶段 | 内容 | 出口门槛 |
| --- | --- | --- |
| M0（已完成） | 协议 `meeting.task/v1`、skill 与校验器、`meeting-board` 扩展、RPC 接线实测 | 样例通过校验；Pi 1.10.0 端到端闭环（本文件 §8） |
| M1 | Rust 宿主：sidecar 启动/看门狗、`/tools/*` 端点、models.json 生成、设置页接线；先接 `topics` / `claims` / `todos` / `stances` | 真实模型下端到端 P95 ≤ 3s；校验拒收自愈率 ≥ 90% |
| M2 | 补齐 `consensus` / `insights` / `rebuttals` / `summary`；预算熔断、对账压缩；20 场回放集门禁 | 出处可定位 100%、幻觉 ≤ 2%、立场一致率 ≥ 80%、≤ ¥2/小时 |
| M3 | 本地 llama.cpp 降级、深推演模型切换、Windows 安装包集成与体积验收 | 断网可运行；安装包增量达标 |

## 12. 参考宿主实现与自动化验证（2026-12-20）

为了在 Rust 壳接入前把协议跑通，仓库内提供了一套可直接运行的 Node 参考宿主 `integrations/pi/host/`，并配套自动化测试 `tests/agent/`。

| 模块 | 职责 |
| --- | --- |
| `rules.mjs` | A0 规则信号（决策 / 承诺 / 数字 / 日期 / 问句 / 分歧 / 否定 / 实体）与注入句识别 |
| `scheduler.mjs` | 稳定窗 1500ms 去抖、微批、议题路由、优先级队列、会后任务 |
| `board.mjs` | 会议黑板（8 域 + 版本号 + 已听字幕），`board_read` 过滤/分页/6000 字符截断，`applyValidated` 整批原子写入 |
| `host-runtime.mjs` | 任务注册快照、`STALE_TASK`、整批原子 `propose`、重试上限 3、人工锁定（校验时取黑板最新摘要）、预算计数 |
| `host-server.mjs` | 本地 HTTP `/tools/board_read` `/tools/board_propose` `/health`，一次性令牌 + 256KB 体积限制 |
| `skill-context.mjs` | 显式 `/skill:meeting-decision` 展开 + `<meeting_task>` 信封 + 按任务类型裁剪的 `<task_reference>` |
| `pi-rpc.mjs` | Pi RPC 子进程 JSONL 客户端：命令 id 关联、`agent_settled` 等待、超时 `abort`、退出检测 |
| `fallback.mjs` | 超时 / 预算 / 重试耗尽 / worker 致命错误时的保守模板（仅 `todos` / `claims` / `stances`，仍走校验器） |
| `view.mjs` | 视图模型（发言分布、待办、立场矩阵、洞察、共识、立论四象限、纪要）与出处审计 |
| `mock-llm.mjs` | 本地 OpenAI 兼容 SSE mock，按 fixture 回放计划，支持 `selfHeal` / `retryExhausted` / `slow` / `malicious` 故障注入 |
| `runner.mjs` / `cli.mjs` | 多 worker 调度、会话重置、报告与产物输出（`run-report.json` / `board-state.json` / `view-model.json`） |

**关键修正（相较 §8 的单次探测）**

- Pi 的渐进披露依赖 `read` / `bash`，本集成裁剪掉全部内置工具后宿主必须显式发送 `/skill:meeting-decision ` 前缀并附 `<task_reference>`；抓包确认每次模型请求都含 `<skill name="meeting-decision"` 与 `<task_reference>`。
- 校验器读取的 `digest.locked` 改为在 `propose` 时合并黑板当前摘要，人工锁定在任务登记后生效也能立即拦截。
- 降级模板修复了多条待办共用同一 id、负面词覆盖不全（最多 / 封顶 / 重新上会 / 超出）等问题；出处审计跳过 `note: "seed"` 的种子条目。

**自动化测试结果**（`npm run test:agent`，Linux、Node v22.22.3、Pi 1.10.0）

| 套件 | 数量 | 结果 |
| --- | --- | --- |
| `unit-rules` | 9 | 全部通过 |
| `unit-config` | 5 | 全部通过 |
| `unit-scheduler` | 5 | 全部通过 |
| `unit-host` | 14 | 全部通过（含 HTTP 鉴权/400/404/405/413、并发版本单调、锁定、重试耗尽、引用范围） |
| `unit-view` | 4 | 全部通过（首页发言分布、fixture 32 任务静态模拟与矩阵、出处审计） |
| `e2e-pi`（真实 Pi RPC + mock 模型） | 8 | 7 通过，1 跳过（真实模型冒烟需自备 Key） |

E2E 场景：

| 场景 | 观测结果 |
| --- | --- |
| 全链路正常（3 worker） | 32/32 accepted；入库 patch 35；工具面仅 `board_read` / `board_propose`；`skillExpansionSeen` 与 `referenceSeen` 均为 true；峰值并发 3；12 次 `new_session`；黑板 v72，计数 `{topics:5,claims:15,stances:7,consensus:2,insights:4,todos:4,rebuttals:1,summary:1}`；出处审计 0 孤立条目 |
| 自愈 | `claims/us` 首次引用 `u_404` 被拒（`BAD_CITATION`），模型修正后 accepted；任务 `attempts=2, rejectedProposals=1`，状态 `self-healed`；最终黑板与正常路径一致 |
| 重试耗尽 | 指定 `insights` 连续 3 次数值被改写（`NUMBER_MISMATCH`），任务 `failed`；无安全模板 → `skipped-degraded`，保留旧值，`insights` 计数 4→3 |
| 超时降级 | 指定 `todos` 延迟 3.5s、任务超时 700ms：自动 `abort` → `timeout-fallback`，保守模板产出 2 条待办（`td_07`/`td_08`）并通过校验，其余 31 个任务 accepted |
| 预算熔断 | 预算 30k tokens：`budgetExhausted=true`，仅 13 次模型请求后停止调用；后续任务只走规则降级；有模板域（claims/stances/todos）计数完整，纯模型域（insights/consensus/rebuttals/summary）保留旧值；出处审计通过 |
| 注入防护 | 注入句诱导的 `todos.status="completed"` 补丁被 `BAD_SCHEMA` 整批拒绝；任务由模板兜底，黑板待办全部 `open` 且无一条引用注入句 `u_106` |
| worker 致命退出 | 任务执行中 `SIGKILL` 子进程：该任务走 `worker-fatal` 模板降级；runner 自动重启 worker，后续 31 个任务全部 accepted，`workerRestarts=1` |
| 真实模型冒烟（跳过） | 需 `MEETING_MODEL_BASE_URL` / `MEETING_MODEL_ID` / `MEETING_MODEL_KEY`；本次未验证真实模型质量与延迟 |

**尚未覆盖**：真实模型下的抽取质量、工具调用稳定性与 P95 延迟；worker 心跳看门狗（长时间挂起）的独立用例；Rust 壳托管 Pi sidecar 与前端设置页持久化（见 §11 M1）。

## 13. 参考来源

1. Pi 文档总入口：<https://docs.pi.dev/latest>（RPC：`/rpc`、Skills：`/skills`、SDK：`/sdk`、Models：`/models`、CLI：`/cli`、Extensions：`/extensions`、Packages：`/packages`、Environment variables：`/environment-variables`）
2. 仓库与包：[earendil-works/pi](https://github.com/earendil-works/pi)、`@earendil-works/pi-coding-agent`（本次实测 1.10.0，MIT）
3. 技能规范：[Agent Skills specification](https://agentskills.io/specification)
4. 模型价目与命名：见 [AGENT_FRAMEWORK.md §11](./AGENT_FRAMEWORK.md#11-价格与方法来源2026-12-检索快照)（2026-12 检索快照，以官网实时价为准）
