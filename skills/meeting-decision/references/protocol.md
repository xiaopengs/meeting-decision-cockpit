# 通信协议（host ↔ Pi agent ↔ board tools）

本文件定义三件事：宿主交给模型的输入信封、模型能调用的两个黑板工具、以及宿主侧（RPC 模式）的调用时序。宿主可用任意语言实现，只要遵守这里的字段。

## 1. 输入信封 `meeting.task/v1`

由宿主构造，作为一次 `prompt` 的 `message` 文本（纯 JSON，不加前后缀；模型不需要看图或文件）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schema` | `"meeting.task/v1"` | 是 | 协议版本，用于宿主与 skill 对齐 |
| `task.id` | string | 是 | 本次任务 id，回填到 `board_propose.taskId` |
| `task.type` | enum | 是 | `topics` / `claims` / `stances` / `consensus` / `insights` / `todos` / `rebuttals` / `summary` |
| `task.priority` | 0–4 | 是 | 0 用户显式 → 4 后台深推演 |
| `task.deadlineMs` | int | 是 | 宿主期望的软截止（毫秒），仅作参考，不用于催促输出 |
| `meeting.id` / `meeting.title` | string | 是 | 会议标识与标题 |
| `meeting.elapsedMs` | int | 否 | 会议已进行时长 |
| `meeting.participants[]` | `{id,name,role}` | 是 | 发言人 id 与显示名；`id` 是 `us` / `zhang` / `li` / `b` 这类稳定短 id |
| `focus` | object | 否 | 对象化任务的目标，如 `{topicId}` 或 `{topicId,speakerId}` |
| `delta.utterances[]` | `{id,speakerId,startMs,text,signals[]}` | 是 | 本批新增的定稿字幕，`text` 是唯一事实来源 |
| `digest.version` | int | 是 | 黑板当前版本号（只增不减） |
| `digest.topics[]` | `{id,title,question}` | 否 | 已有议题摘要 |
| `digest.stanceBrief[]` | `{topicId,speakerId,score}` | 否 | 已有立场分，供判断「是否改口」 |
| `digest.locked[]` | string[] | 否 | 人工锁定的实体 id 或域；模型不得写入 |
| `digest.ids` | `{topic,claim,insight,todo,consensus: string[]}` | 是 | 宿主预分配的可用 id 池（新实体 id 只能从这里取；注意键名是单数） |
| `constraints.maxPatches` | int | 否 | 默认 6 |
| `constraints.language` | string | 否 | 输出语言，默认 `zh-CN` |

**信封大小**：建议 ≤ 8k tokens（约 12k 个汉字）。只放本任务需要的字幕窗口；更多历史通过 `board_read` 取。

## 2. 工具 `board_read`

只读，幂等。用于补上下文：某议题此前说过什么、某条引用的原文、某个域的当前条目。

请求：

```json
{ "domain": "claims", "topicId": "tp_02", "utteranceIds": ["u_98"], "sinceVersion": 38, "limit": 20 }
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `domain` | 否 | `topics` / `claims` / `stances` / `consensus` / `insights` / `todos` / `rebuttals` / `summary`；省略时只返回 `utterances` |
| `topicId` | 否 | 按议题过滤（对 `stances`/`rebuttals`/`consensus` 尤其有用） |
| `utteranceIds` | 否 | 精确取原文（最多 20 个），返回 `utterances[]` |
| `sinceVersion` | 否 | 只返回该版本之后变化的条目 |
| `limit` | 否 | 默认 20，上限 40 |

响应：

```json
{
  "version": 41,
  "items": [{ "entityId": "tp_02:us", "domain": "stances", "value": { "score": 0.6 }, "updatedVersion": 37 }],
  "utterances": [{ "id": "u_98", "speakerId": "li", "text": "我们财务这边希望节点不要再动了。" }],
  "truncated": false
}
```

- 单次响应 ≤ 6k 字符；`truncated: true` 时缩小 `limit` 或用 `topicId` 精确查询，不要反复重试同一请求。
- `utterances` 中的原文可以用于新 patch 的 `citations`。

## 3. 工具 `board_propose`

写入的唯一入口。**整批原子**：任一条校验失败，整批不落库，返回逐条结果供修正。

请求：

```json
{
  "taskId": "t_8f21",
  "patches": [
    {
      "op": "upsert",
      "domain": "stances",
      "entityId": "tp_02:zhang",
      "value": { "score": -0.6, "label": "偏反对", "proposal": "首年预算压到 140 万", "changed": true },
      "confidence": 0.82,
      "citations": ["u_118"],
      "note": "由「单独立项」改口为「压到 140 万」"
    }
  ]
}
```

响应（成功）：

```json
{ "accepted": true, "acceptedCount": 1, "results": [{ "index": 0, "ok": true }], "stateVersion": 42 }
```

响应（被拒）：

```json
{
  "accepted": false,
  "acceptedCount": 0,
  "results": [
    { "index": 0, "ok": false, "code": "BAD_CITATION", "message": "citations 中的 u_999 不在会议记录里" }
  ],
  "stateVersion": 41
}
```

### 错误码与修正动作

| code | 含义 | 怎么修 |
| --- | --- | --- |
| `BAD_SCHEMA` | 缺字段、类型错、枚举越界 | 对照 `schemas.md` 补齐或改类型 |
| `BAD_CITATION` | citation 不存在 / 为空 / 指向别的会议 | 换成信封或 `board_read` 里真实存在的 id |
| `NUMBER_MISMATCH` | 文本里的数字在引用原文中找不到 | 改回原文写法，或删掉无出处的数字 |
| `UNKNOWN_ENTITY` | `entityId` 或引用 id 不在池子里 | 改用 `digest.ids` / `digest.topics` 中的 id |
| `LOCKED` | 目标被人工锁定 | 删除该 patch，不换 id 重写 |
| `TOO_MANY` | 超过 `maxPatches` | 合并同类项，保留置信度最高的几条 |
| `STALE_TASK` | `stateVersion` 已过期、任务被抢占取消 | 放弃本次提交，回复 `STALE` 即可，宿主会重发新任务 |
| `CONFIDENCE_RANGE` | `confidence` 不在 0–1 | 修正数值；< 0.5 的建议直接不提交 |

重试最多 2 次；每次只改被点名的 patch，不要重发整批。

## 4. 宿主调用时序（RPC 模式）

```text
宿主（Rust/任意语言）                                   pi 子进程（--mode rpc）
  │ 启动：--agent-dir <appData>/pi --no-extensions -e meeting-board.ts
  │       --no-skills --skill <appData>/pi/skills/meeting-decision
  │       --no-builtin-tools --tools board_read,board_propose
  │       --no-context-files --no-prompt-templates --no-themes --no-mcp
  │       --model meeting-cloud/<id> --thinking medium --session-id meeting-<mid>
  │
  │── {"id":"p1","type":"prompt","message":"<信封 JSON>"} ──────────────▶│
  │◀─ {"type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}
  │◀─ {"type":"tool_execution_start","toolName":"board_read",...} ─────│ 扩展 POST 宿主 /tools/board_read
  │◀─ {"type":"tool_execution_end",...}
  │◀─ {"type":"tool_execution_start","toolName":"board_propose",...} ──│ 扩展 POST 宿主 /tools/board_propose
  │◀─ {"type":"tool_execution_end",...}
  │◀─ {"type":"agent_settled"} ────────────────────────────────────────│ 本次任务真正结束
```

- 必须等到 `agent_settled` 再认为该任务完成；`agent_end` 之后可能还有重试、压缩或排队工作。
- 模型请求期间（流式）再发 `prompt` 必须带 `streamingBehavior: "steer" | "followUp"`；会议场景建议不排队，直接 `abort` 旧任务再发新任务（用户显式操作优先级最高）。
- 扩展 `meeting-board.ts` 通过 `MEETING_HOST_URL` / `MEETING_HOST_TOKEN` 访问宿主本地 HTTP 端点（`127.0.0.1` 随机端口 + 一次性令牌），宿主不可达时工具返回 `{accepted:false, code:"HOST_UNAVAILABLE"}`，模型应停止重试并回复 `DONE <taskId> accepted=0 rejected=0`。
- 一轮 `prompt` 结束后如继续复用同一 session，宿主可用 `compact`（自定义指令）或在 60s 对账时 `new_session` 并用最新 `digest` 重启，避免上下文无限增长。

## 5. 回退：无工具环境

当模型在纯 `--print` / 手工 CLI 演练中运行时，把同样结构写成最终文本即可：

```json
{ "taskId": "t_8f21", "patches": [ { "op": "upsert", "domain": "stances", "entityId": "tp_02:zhang", "value": { "...": "..." }, "confidence": 0.82, "citations": ["u_118"] } ] }
```

离线校验：`node scripts/validate_patch.mjs assets/sample-task.json patches.json`。
