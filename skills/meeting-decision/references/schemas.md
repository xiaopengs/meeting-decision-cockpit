# 黑板域与 Patch 结构（schemas）

## 0. 通用 Patch 信封

```json
{
  "op": "upsert",
  "domain": "stances",
  "entityId": "tp_02:zhang",
  "value": { },
  "confidence": 0.82,
  "citations": ["u_118"],
  "note": "可选，给对账与审计者看的变更说明，≤ 60 字"
}
```

| 字段 | 约束 |
| --- | --- |
| `op` | `upsert`（新增或覆盖）或 `retract`（撤回；此时不写 `value`，`note` 写撤回原因） |
| `domain` | 下表 8 个域之一 |
| `entityId` | 见各域规则；只能使用已有实体或 `digest.ids.<domain>` 池里的 id |
| `value` | 对象，结构见下；字符串统一精简，不留语气词 |
| `confidence` | 0–1 的数字；< 0.5 的判断不要提交 |
| `citations` | 非空数组，元素是真实 utterance id；一条 patch 的引用不超过 6 个 |
| `note` | 可选，≤ 60 字 |

宿主校验器会检查：字段齐全、枚举合法、citation 存在、文本数字能在原文找到、entityId 合法、未触碰 `locked`、总数不超过 `constraints.maxPatches`。

## 1. `topics` 议题

- `entityId`：新议题用 `digest.ids.topic` 里的 id；已有议题用原 id。
- 何时写：出现新的争议对象（≥ 2 句支撑），或已有议题被推进/搁置/合并。

```json
{
  "title": "首年预算：180 万还是 140 万",
  "question": "首年预算按 180 万锚定还是压到 140 万",
  "status": "open"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `title` | string ≤ 28 字 | 议题标题，两点式：「对象：分歧」 |
| `question` | string ≤ 40 字 | 一句说清「在争什么」，必须是一个真正的问题句 |
| `status` | `open` / `decided` / `parked` | 未决 / 已拍板 / 搁置 |
| `mergedInto` | string（可选） | `status=parked` 且被并入其他议题时填目标 `topicId` |

## 2. `claims` 论点

- `entityId`：从 `digest.ids.claim` 取，一条主张一个 id。
- 一条 claim 只描述**一个人在一个议题上的一次主张**；同一人多句同义合并。

```json
{
  "speakerId": "zhang",
  "topicId": "tp_02",
  "claim": "首年预算封顶 140 万，超出部分不列入今年",
  "premise": "今年财务盘子只批了 140 万",
  "evidence": "去年同类项目实际花了 132 万",
  "ask": "超出部分走明年预算",
  "attitude": "opposed"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `speakerId` | string | 必须出现在 `meeting.participants` |
| `topicId` | string | 必须存在于 `digest.topics` 或本批 `topics` patch |
| `claim` | string ≤ 48 字 | 主张本身，一句话 |
| `premise` / `evidence` / `ask` | string（可选） | 前提 / 证据 / 诉求；没说不写，不补 |
| `attitude` | `supportive` / `opposed` / `neutral` / `conditional` | 对该议题的态度 |
| `turnId` | string（可选） | 该话轮起始 utterance id |

## 3. `stances` 立场

- `entityId`：**固定为 `<topicId>:<speakerId>`**。
- 何时写：新增/变化/改口。`changed: true` 仅在相对 `digest.stanceBrief`（或 board_read 的现有值）发生变化时使用，并在 `note` 写明「由…改为…」。

```json
{
  "score": -0.6,
  "label": "偏反对",
  "proposal": "首年预算压到 140 万",
  "changed": true
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `score` | number \| null | −1（强烈反对）… +1（强烈支持）；证据不足写 `null` |
| `label` | enum | `支持` / `偏支持` / `中立` / `偏反对` / `反对` / `倾向未明`；与 `score` 方向一致 |
| `proposal` | string ≤ 30 字 | 该方在该议题上的方案主张 |
| `changed` | boolean | 是否相对上次立场发生变化 |

方向对照：`score ≥ 0.6` → 支持；`0.2–0.6` → 偏支持；`−0.2–0.2` → 中立；`−0.6–−0.2` → 偏反对；`≤ −0.6` → 反对；`null` → 倾向未明。

## 4. `consensus` 共识与分歧

- `entityId`：从 `digest.ids.consensus` 取。
- 只写「建议态」，人工锁定由用户在界面完成；不得写 `locked` 里的 id。

```json
{
  "topicId": "tp_03",
  "kind": "disagreement",
  "text": "核心报表 9 月 30 日上线是否可延到 10 月 15 日，双方未达成一致",
  "supporters": ["zhang", "li"],
  "opponents": ["us"]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `topicId` | string | 关联议题 |
| `kind` | `agreed` / `disagreement` / `blocker` | 共识 / 未决分歧 / 阻塞项 |
| `text` | string ≤ 60 字 | 一句话写清共识或分歧的实质 |
| `supporters` / `opponents` | string[] | 发言人 id 数组，可为空；不要猜没表态的人 |

## 5. `insights` 洞察与风险

- `entityId`：从 `digest.ids.insight` 取。同类、同对象 90 秒内只写一条。

```json
{
  "kind": "number",
  "severity": "high",
  "title": "预算口径与节点口径打架",
  "detail": "张明远给出 140 万上限，但李敏要求 9 月 30 日上线；按 140 万排期至少晚 15 天",
  "suggestion": "先确认 140 万里是否包含迁移费用"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `kind` | `number` / `conflict` / `deadline` / `owner` / `risk` | 数字矛盾 / 口径冲突 / 时间节点 / 责任缺失 / 其他风险 |
| `severity` | `high` / `medium` / `low` | `high` 必须有 ≥ 2 条依据（两条 citations 或两条原文事实） |
| `title` | string ≤ 22 字 | 结论式短标题 |
| `detail` | string ≤ 80 字 | 事实 + 依据，只写原文有的事 |
| `suggestion` | string ≤ 40 字 | 可执行动作（提问、确认、补材料） |

## 6. `todos` 待办

- `entityId`：从 `digest.ids.todo` 取。
- 只抽取**明确承诺**（「我来跟」「我周五前给」）；建议、假设、问句不抽。

```json
{
  "owner": "zhang",
  "action": "给出 140 万预算的明细拆分",
  "dueText": "下周三前",
  "dueIso": null,
  "status": "open"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `owner` | string \| null | 发言人 id；无人认领写 `null`（界面显示「待认领」） |
| `action` | string ≤ 36 字 | 动词开头，一件事 |
| `dueText` | string \| null | 原文时间说法，逐字照抄（如「下周三前」） |
| `dueIso` | string \| null | 原文有确定日期时才换算（如 `2026-09-30`），否则 `null` |
| `status` | `open` | 模型只写 `open`；完成由用户界面或宿主维护 |

## 7. `rebuttals` 立论四象限（立论策略页）

- `entityId`：`<topicId>`（一个议题一条，整体替换）。
- 只在 `task.type=rebuttals`（P0/P4）时写。

```json
{
  "ourEntry": {
    "headline": "锚定 180 万，换 9 月 30 日准时上线",
    "script": "180 万是把上线风险一起买下来的价格；压到 140 万，9 月 30 日这个节点就守不住。",
    "why": "把预算和节点绑在一起谈，避免对方只砍价不担责",
    "tags": ["锚定", "节点"]
  },
  "alternatives": [
    { "who": "li", "label": "分期验收", "script": "首期先上核心报表，二期再补迁移", "why": "给对方留台阶，也降低我方首期压力" }
  ],
  "theirLogic": {
    "speakerId": "zhang",
    "premise": "今年财务盘子只批了 140 万",
    "inference": "超出部分不能进今年预算",
    "conclusion": "首年预算必须封顶 140 万"
  },
  "loopholes": [
    { "text": "140 万的口径没有说明是否包含三期迁移费用", "ask": "这 140 万里包含三期迁移吗？", "severity": "high" }
  ]
}
```

| 字段 | 约束 |
| --- | --- |
| `ourEntry.headline` | ≤ 22 字，一句话主张 |
| `ourEntry.script` | ≤ 80 字，可直接说出口的话术 |
| `ourEntry.why` | ≤ 40 字，为什么有效（机制，不是重复主张） |
| `ourEntry.tags` | 1–3 个短标签 |
| `alternatives[]` | 0–2 条；`who` 是 `meeting.participants` 的 id；`label` ≤ 8 字；`script` ≤ 60 字；`why` ≤ 30 字 |
| `theirLogic` | 三段论证链：`premise` → `inference` → `conclusion`，各 ≤ 40 字，必须来自对方原话或可直接推出的省略前提（不引入新事实） |
| `loopholes[]` | 1–2 条；`text` ≤ 40 字；`ask` ≤ 30 字；`severity` 三级；漏洞只能属于四类：口径不清、前提不成立、推论跳步、代价未计 |

## 8. `summary` 纪要与复盘

- `entityId`：用 `meeting.id`（或宿主在 `focus.snapshotId` 指定的快照 id）。
- 只归纳黑板上已入库的结构与原文，不新增判断。

```json
{
  "chapter": "预算与节点（00:00–00:40）",
  "decisions": [{ "topicId": "tp_01", "text": "首年预算按 180 万作为谈判锚点" }],
  "openItems": [{ "topicId": "tp_03", "text": "9 月 30 日节点是否可延，未决" }],
  "nextAgenda": ["确认 140 万口径是否含迁移费用"]
}
```

| 字段 | 约束 |
| --- | --- |
| `chapter` | ≤ 30 字 |
| `decisions[]` | 0–6 条；`text` ≤ 50 字；每条带 `topicId` |
| `openItems[]` | 0–6 条；同上 |
| `nextAgenda[]` | 0–5 条；每条 ≤ 30 字 |

未出现的字段不要留 `null` 占位；可选字段没有内容就整个省略。
