# 新建会议流程与模型配置设计（NEW_MEETING_FLOW）

> 对应需求：「需要加入新建会议的流程，用户初始搭建之后，怎么新建会议，怎么配置 ASR 模型，大模型，这些需求方案都设计好，跑通测试」
>
> 适用范围：React 应用（`src/`，Tauri 桌面壳加载的前端）与单文件原型（`prototype/meeting_decision_cockpit.html`）**双端同步**，界面结构、字段 id、校验文案、持久化键与测试断言一致。

## 1. 背景与目标

此前系统只有「首次搭建」一条路：在设置抽屉里配好 ASR（本地 / 腾讯云 / 云知声）与会议 Agent（大模型），界面上始终只有一场固定的演示会议（`seed-demo`），无法开始一场真正属于自己的会议。真实使用中用户会遇到三个断点：

| 断点 | 用户的困惑 | 本方案的回答 |
| --- | --- | --- |
| 入口断点 | 配好模型之后，从哪开一场新会议？ | 顶栏「新建会议」按钮 + 历史会议面板头部「新建会议」按钮，两个入口打开同一个向导 |
| 配置断点 | 每场会议的 ASR / 大模型可能不同（今天用本地离线、明天用腾讯云；这场调高思考档位） | 向导第 2、3 步直接选模型；默认**继承全局设置**，可按场覆盖；创建后把本次选择写回全局默认 |
| 结果断点 | 创建之后到底发生了什么？会议去哪了？刷新还在吗？ | 生成会议档案（`live` 状态）→ 重置本场实时会话 → 进入**待机空会话**（`00:00:00`，不自动播放示例数据，需要预览可点顶栏「演示」）→ 历史会议列表置顶并自动选中 → 刷新后恢复 |

设计目标：

1. **三步向导**完成「会议信息 → 识别模型（ASR）→ 大模型（会议 Agent）+ 创建确认」，每步可回退，退出不产生脏数据。
2. **配置真可用**：校验规则与设置面板同一套；云端 ASR 与模型端点都可「测试连接」，模型探测是**真实 HTTP 请求**（`GET /models`），不是模拟。
3. **凭证不扩散**：SecretKey / SecretId / API Key 只保存在全局设置键中，**会议记录只存模型快照标签**。
4. **创建即入档**：新会议成为「进行中」会议，实时字幕、发言分布、历史会议三处同源联动，刷新可恢复。

## 2. 用户旅程

```text
首次搭建（设置抽屉）                     新建会议（三步向导）                       会中 / 会后
┌──────────────────────┐        ┌─────────────────────────────┐        ┌──────────────────────────┐
│ ① 选 ASR 引擎 + 凭证  │        │ 第1步 会议信息                │        │ 进入待机空会话（00:00:00） │
│ ② 配会议 Agent(大模型)│ ─────▶ │ 第2步 ASR（默认继承，可覆盖）  │ ─────▶ │ 发言分布 / 待办 / 立场归零 │
│ ③ 保存 → 全局默认配置 │        │ 第3步 大模型（继承/覆盖/测试） │        │ 历史会议置顶「进行中」     │
└──────────────────────┘        │ 创建确认 → 创建会议            │        │ 刷新恢复上次进行中会议     │
                                └─────────────────────────────┘        └──────────────────────────┘
```

- 全局默认配置来自两处：设置抽屉「保存设置」与向导「创建会议」。两者写入同一组键（`meeting-cockpit.asr.v1`、`meeting-cockpit.agent.v1`），下次打开向导自动继承。
- 演示会议（`seed-demo`）**不再默认展示**：启动后是待机空会话（标题行「尚未开始会议」、计时 `00:00:00`、字幕空态、各分析面板显示「暂无本场数据」占位）。顶栏「演示」按钮（`#demoBtn`）是唯一的示例数据入口——点击后加载示例会议与 21 条示例发言并开始演示播放，再点一次「退出演示」即回到进入前的会话（无会议 → 待机；新建会议 → 该会议空会话）；演示数据不写入会议档案、不持久化。历史会议里仍保留 4 场归档演示会议作为静态档案。

## 3. 入口与流程总览

| 入口 | 位置 | 行为 |
| --- | --- | --- |
| `#newMeetingBtn` | 顶栏右侧（与「在线支持」并列，`.pill.pill-new`） | 打开向导，回到第 1 步，表单重置 |
| `#historyNewBtn` | 历史会议面板头部（列表计数右侧） | 同上 |

向导容器：`#newMeetingWizard > .wizardScrim + section#wizardCard[data-step="1|2|3"][role="dialog"]`。

```text
[1 会议信息] ──下一步(校验)──▶ [2 识别模型] ──下一步(校验)──▶ [3 大模型 + 创建确认] ──创建会议(三项联合校验)──▶ 会议档案(live)
     ▲                              │                                   │
     └──────── 上一步 ──────────────┴──────────── 上一步 ──────────────┘
  关闭：取消按钮 / 右上角 × / 点击遮罩 / Esc —— 均不写入任何存储
```

- 步骤条 `#wizSteps li[data-step]`：当前步骤 `.is-on`，已完成 `.is-done`（序号变 ✓），`aria-current="step"`。
- 底部按钮：`#wizPrev`（第 1 步隐藏）、`#wizNext`（第 3 步隐藏）、`#wizCreate`（仅第 3 步显示）、`#wizCancel`。
- 「下一步」在每一步只做该步校验，不通过则停在当前步并做字段级报错（`.field.has-err` + `.err` 文案）。
- 「创建会议」做**三项联合校验**（会议信息 / ASR / 大模型）：任一项不通过，自动跳回第一个出错的步骤，并保留所有已填值。

## 4. 第 1 步：会议信息

| 字段 | id | 类型 | 默认值 | 校验规则（错误文案） |
| --- | --- | --- | --- | --- |
| 会议标题 | `#wizTitle` | 文本（必填） | 空，聚焦 | 2–40 字；空或过短「请输入会议标题（2–40 字）」，过长「会议标题最多 40 字」 |
| 所属项目 | `#wizProject` | 文本（选填） | 空 | ≤30 字「项目名称最多 30 字」 |
| 会议类型 | `#wizType` | 下拉 | 商务谈判 | 固定 6 项：商务谈判 / 技术评审 / 需求澄清 / 项目例会 / 方案汇报 / 其他（非法值归一为「商务谈判」） |
| 会议日期 | `#wizDate` | 日期 | 当天 | 必须为真实存在的 `YYYY-MM-DD`（`isValidDateStr` 排除 2 月 30 日等）「请选择有效的会议日期」 |
| 开始时间 | `#wizTime` | 时间 | 10:00 | `HH:mm`，00:00–23:59「请填写 HH:mm 格式的开始时间」 |
| 参会人 | `#wizParticipants` | 文本（选填） | 空 | 支持 `,` `，` `、` `;` `；` 与换行分隔；最多 12 位「参会人最多 12 位」，单个名称 ≤20 字「单个参会人名称最多 20 字」 |

- 参会人解析为数组存入会议记录 `participants`，历史会议详情用其长度显示「N 人参会」（优先于发言中出现的发言人数）。
- 参会人只是会议记录里的名单，**不会**变成实时会话的预设发言人：本场发言人由「声纹簇 × 人物 X 档案声纹库」自动识别（命中显示实名，未命中显示「未知发言人 N」并可点击建档绑定），见 README「人物 X 档案与声纹自动识别」与 [ARCHITECTURE.md](./ARCHITECTURE.md) §6。创建会议后 X 档案库保留，但待机/新建会话的 `order` 为空，发言分布显示空态「尚未识别到发言人」。
- 修改任意字段会清除该字段的错误态，避免「已改还红着」。

## 5. 第 2 步：识别模型（ASR）

### 5.1 继承与覆盖

- 打开向导时，引擎与凭证从全局 ASR 设置（`meeting-cockpit.asr.v1`，经 `normalizeAsrSettings` 归一）回填；顶部提示 `#wizAsrInherit`：`已继承全局设置「{本地离线 ASR | 腾讯云 ASR | 云知声 ASR}」，可为本场覆盖`。
- 本步骤的修改**先落在向导草稿里**；只有点击「创建会议」成功后才写回全局默认（`saveAsrSettings`）。取消向导不会篡改全局配置。
- 切换引擎只显示对应区块：本地离线 ASR 显示信息条 `#wizLocalStrip`（无需网络与凭证）；云端引擎显示凭证字段与「测试连接」行 `#wizAsrTestRow`。

### 5.2 三引擎字段与校验（与设置面板同一套 `validateAsrSettings`）

| 引擎 | 字段 | 校验规则（字段键） |
| --- | --- | --- |
| 本地离线 ASR（`local`） | 无 | 不校验；无需网络与凭证 |
| 腾讯云 ASR（`tencent`） | 腾讯云 AppID `#wizAppId`、地域 `#wizRegion`、SecretId `#wizSecretId`、SecretKey `#wizSecretKey`（默认隐藏，可切换显示）、模型 `#wizAsrModel`（16k_zh / 16k_zh_large / 16k_zh_en / 16k_en） | AppID 6–12 位数字（`appId`）；SecretId 以 `AKID` 开头（`secretId`）；SecretKey ≥16 位（`secretKey`） |
| 云知声 ASR（`unisound`） | API Key `#wizUniKey`（默认隐藏）、模型 `#wizUniModel`（默认 `u2-asr`）、语种 `#wizUniLanguage`（24 种） | API Key ≥8 位且不含空格（`uniApiKey`）；语种为藏/哈/蒙/维且开启说话人分离时拦截（`uniLanguage`） |
| 通用开关 | 智能标点 `#wizPunctuation`、说话人分离 `#wizDiarization`（`role="switch"` + `aria-checked`） | 布尔值原样写入 ASR 设置 |

### 5.3 测试连接（`#wizAsrTestBtn` / `#wizAsrTestResult`）

1. 先校验：不通过 → 字段级报错 + 「请先补全并修正识别配置」，**不发请求**。
2. 腾讯云：调用 `probeTencentAsr(settings, { timeoutMs: 5000 })`，按官方 WebSocket v2 协议生成 HMAC-SHA1 签名并握手 `wss://asr.cloud.tencent.com/asr/v2/{appId}`，成功显示 `连接成功 · {latencyMs} ms · {model} 模型可用`，失败显示可读错误。
3. 云知声：调用 `probeUnisoundAsr(settings, { timeoutMs: 5000 })`；浏览器内先做协议预检（URL / Bearer 头 / `start` 帧 / 字段），无原生 transport 时显示 `配置校验通过 · {uniModel} · Bearer 鉴权由桌面端原生层建连`，注入 `connect` 时为真实握手延迟。
4. 状态机：`idle 尚未测试连接` → `testing 正在握手… / 正在校验端点…` → `ok | error`；修改引擎或字段后状态回到「尚未测试连接 / 配置已修改」。
5. 测试连接只是「体检」，**不是创建的前置条件**（模型端点可能在内网、需要走原生层），不阻断「下一步」。
6. 原型侧：腾讯云 / 云知声的校验与结果文案与 React 版一致，「测试连接」为 800 ms 模拟（原型不建真实 WebSocket）；大模型探测与 React 版一样是真实 `fetch`（超时 4000 ms）。

## 6. 第 3 步：大模型（会议 Agent）

### 6.1 服务商预设（`AGENT_PROVIDERS`，8 家）

| id | 显示名 | 协议 | 默认 Base URL | 需 API Key | 预设模型（datalist 提示） |
| --- | --- | --- | --- | --- | --- |
| `deepseek`（默认） | DeepSeek 开放平台 | OpenAI 兼容 | `https://api.deepseek.com/v1` | 是 | deepseek-v4-flash / deepseek-chat / deepseek-reasoner |
| `zhipu` | 智谱 BigModel（GLM） | OpenAI 兼容 | `https://open.bigmodel.cn/api/paas/v4` | 是 | glm-5.3-flash / glm-4.6 |
| `qwen` | 阿里云百炼（通义千问） | OpenAI 兼容 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | 是 | qwen-plus / qwen-max / qwen-turbo |
| `moonshot` | Moonshot（Kimi） | OpenAI 兼容 | `https://api.moonshot.cn/v1` | 是 | kimi-k3 / kimi-k2 |
| `anthropic` | Anthropic（Claude） | Anthropic Messages | `https://api.anthropic.com` | 是 | claude-sonnet-4-5 / claude-opus-4-1 |
| `openai` | OpenAI | OpenAI 兼容 | `https://api.openai.com/v1` | 是 | gpt-5 / gpt-4.1 |
| `llamacpp` | 本地 llama.cpp（OpenAI 兼容） | OpenAI 兼容 | `http://127.0.0.1:8080/v1` | 否（隐藏 Key 字段） | qwen3-8b |
| `custom` | 自定义（OpenAI 兼容） | OpenAI 兼容 | 空 | 是 | — |

### 6.2 字段与校验（`validateAgentSettings`，与设置面板共用 `AgentFields` 组件）

| 字段 | id（向导 / 设置） | 规则（错误键） |
| --- | --- | --- |
| 启用会议 Agent | `#wizAgentEnabled` / `#agentEnabled` | 停用时**整组不校验**，创建后记录为「不启用（仅本地规则）」 |
| 模型服务商 | `#wizAgentProvider` / `#agentProvider` | 切换服务商自动填入该服务商默认 Base URL、更新模型 placeholder、按需显示/隐藏 API Key 字段 |
| 模型 ID | `#wizAgentModel` / `#agentModel` | 必填、不含空格：「请填写模型 ID」/「模型 ID 不能包含空格」（`agentModel`） |
| Base URL | `#wizAgentBaseUrl` / `#agentBaseUrl` | 以 `http://` 或 `https://` 开头：「请输入 http(s):// 开头的 Base URL」（`agentBaseUrl`） |
| API Key | `#wizAgentKey` / `#agentKey` | `needKey` 服务商必填：≥8 位且不含空格（`agentKey`）；`llamacpp` 隐藏不校验 |
| 思考档位 | `#wizAgentThinking` / `#agentThinking` | 关闭·最快 / 低·轻任务 / 中·推荐（默认）/ 高·深推演 |
| 能力条 | infoStrip | `meeting-decision v1.0 · 8 个任务已就绪`（固定展示会议 skill 状态） |

顶部继承提示 `#wizAgentInherit`：`已继承全局设置「{服务商标签} · {模型ID | 未填写模型}」，可为本场覆盖`；停用时为 `已继承全局设置「不启用（仅本地规则）」，可为本场覆盖`。

### 6.3 测试连接（真实 HTTP 探测，`probeAgentModel`）

1. 校验不通过 → 字段级报错 + 「请先补全并修正模型配置」，**不发任何请求**（E2E 断言：此时模拟端点命中数仍为 0）。
2. 停用状态 → 直接返回 `ok / skipped`。
3. 请求地址：OpenAI 兼容 `GET {baseUrl}/models` + `Authorization: Bearer {apiKey}`（无 Key 时不带该头）；Anthropic `GET {baseUrl}/v1/models` + `x-api-key` + `anthropic-version: 2023-06-01`。超时 **5000 ms**（`AbortController`；原型内为 4000 ms，文案同步为 4000 ms）。
4. 结果展示（`#wizAgentTestResult` 状态类 `is-testing / is-ok / is-err`）：
   - 2xx 且模型清单包含所填模型：`连接成功 · {ms} ms · 模型 {model} 可用`
   - 2xx 但模型清单不含该模型：`连接成功 · {ms} ms · 端点可达，模型列表未包含 {model}`
   - 2xx 但响应非 JSON：视为端点可达（`modelAvailable = null`）
   - HTTP 401/403：`鉴权失败（HTTP 401）：API Key 无效或无权限`；404：`端点不存在（HTTP 404）：请检查 Base URL 是否包含版本路径`；429：`请求过于频繁（HTTP 429）：请稍后重试`；≥500：`模型服务异常（HTTP 5xx）`
   - 网络异常：`无法连接端点（网络不可达或浏览器 CORS 限制）`；超时：`连接超时（5000 ms）`
5. 实现上 `probeAgentModel(raw, { fetchImpl, timeoutMs })` 接受注入的 `fetchImpl`，Node 单测用桩函数覆盖各状态码；浏览器 E2E 起一个带 CORS 头的本地模拟 LLM 端点（`/v1/models` 返回 `[{id:'qwen3-8b'},{id:'mock-llm'}]`）做真实请求。

### 6.4 与设置面板的关系

设置抽屉在「音频与回退」之前新增 `<section class="setSection" id="agentSection">`，标题「会议 Agent / Pi 运行时 · 大模型接入」，复用同一个 `AgentFields` 组件（字段 id 前缀为空）。两个入口共享：

- 同一份校验（`validateAgentSettings`）与字段错误键；
- 同一份持久化（`loadAgentSettings` / `saveAgentSettings` → `meeting-cockpit.agent.v1`）；
- 同一份探测（`probeAgentModel`）。

设置面板的「保存设置」同时校验 ASR 与会议 Agent：Agent 不合法时 toast「请先补全并修正会议 Agent 配置后再保存」，且**不关闭抽屉、不覆盖已保存值**；「恢复默认」同时重置两组配置。

## 7. 创建会议：确认、落库与会话重置

### 7.1 创建确认摘要（第 3 步下半区）

`#wizSummary` 随表单**实时**汇总 6 行（React 状态驱动；原型由字段 `input/change`、引擎/服务商切换、启用开关触发 `wizUpdateSummary()`）：

| 行 | `data-sum` / `data-wsum` | 内容 |
| --- | --- | --- |
| 会议标题 | `title` | 标题或「—」 |
| 会议时间 | `when` | `{date} {time} · {type}` |
| 所属项目 | `project` | 项目名或「未填写」 |
| 参会人 | `participants` | `、` 连接或「未填写」 |
| 语音识别 | `asr` | `本地离线 ASR` / `腾讯云 ASR · {model}` / `云知声 ASR · {uniModel} · {uniLanguage}` |
| 会议 Agent | `agent` | `{服务商标签} · {model | 未填写模型}` / `不启用（仅本地规则）` |

### 7.2 点「创建会议」后的动作顺序

1. 三项联合校验；失败 → 字段报错并跳回第一个出错步骤，到此为止。
2. 把向导里的 ASR 与大模型配置**保存为全局默认**（`saveAsrSettings` / `saveAgentSettings`），设置面板与顶栏 ASR 胶囊同步回显。
3. 生成会议记录（`createMeeting`）：`id = mtg-YYYYMMDD-xxxx`，`status = 'live'`，`dur = '00:00:00'`，`lines = []`，`week / fullDate` 由日期派生，`asr` / `agent` 只写快照（见 §8）。
4. 追加到已创建会议列表（同 id 替换，新会议排最前）并持久化；写入当前会议 id。
5. **重置本场实时会话**（`resetSession` / `resetLiveForMeeting`）：
   - 计时归零（`00:00:00`）、字幕清空并显示空态 `#subEmpty`「会议已创建，等待首条发言…」、时间轴清空并显示空态；
   - 发言分布回到空态「尚未识别到发言人」、筛选 chips 只剩「全部」（不预设任何发言人）；
   - 待办清空；本场发言人与声纹匹配全部清空（`xfiles` 人物 X 档案库**保留**，但档案库有声纹也不会凭空产生发言人）；筛选清空；
   - 立场矩阵无列；最新原话回到「等待发言」；
   - 切回「实时字幕」形态、切到「实时」页签；**不自动开始计时与记录**，进入待机空会话（`playing = false`、`demoOn = false`），需要预览界面联动时点击顶栏「演示」按钮（`#demoBtn`）。
6. 关闭向导，顶栏标题行 `#meetingEyebrow` 更新为 `[project, type, title]` 非空项以 ` · ` 连接。
7. 历史会议列表重绘：新会议置顶（`进行中`，`.tag-mint`），并**自动选中**；详情显示配置快照标签（类型 / 时间 / 发言数 / 参会人数 / ASR / 大模型）与空态提示。
8. 提示 toast：`会议已创建：{标题} · {ASR 摘要} / {模型名 | 会议 Agent 未启用}`。

## 8. 持久化与数据模型

| localStorage 键 | 内容 | 写入时机 |
| --- | --- | --- |
| `meeting-cockpit.asr.v1` | `AsrSettings`（含 `agent` 旧嵌套字段，向后兼容） | 设置保存 / 创建会议 |
| `meeting-cockpit.agent.v1` | `AgentSettings`：`enabled / provider / baseUrl / model / apiKey / thinking` | 设置保存 / 创建会议 |
| `meeting-cockpit.meetings.v1` | `MeetingRecord[]`（新会议在前） | 创建会议 / 归档更新 |
| `meeting-cockpit.current-meeting.v1` | 当前（上次创建）会议 id | 创建会议 |
| `mdc-theme` | 主题（`frost` / `mist`） | 主题切换（既有） |

会议记录结构（`createMeeting` 产物，凭证绝不出现）：

```json
{
  "id": "mtg-20261222-a1b2",
  "title": "Q4 数据中台选型首次沟通会",
  "project": "Q4 数据中台选型",
  "type": "需求澄清",
  "date": "2026-12-22",
  "week": "周二",
  "fullDate": "2026年12月22日",
  "time": "10:30",
  "dur": "00:00:00",
  "status": "live",
  "createdAt": "2026-12-20T03:20:00.000Z",
  "participants": ["林知远", "张明远", "李敏"],
  "asr":   { "engine": "local", "model": "offline", "label": "本地离线 ASR" },
  "agent": { "enabled": true, "provider": "llamacpp", "providerLabel": "本地 llama.cpp（OpenAI 兼容）",
             "model": "qwen3-8b", "baseUrl": "http://127.0.0.1:8080/v1", "thinking": "medium",
             "label": "本地 llama.cpp（OpenAI 兼容） · qwen3-8b" },
  "lines": []
}
```

- **凭证边界**：`asrSnapshot` 只输出 `engine / model / region / language / label`；`agentSnapshot` 只输出 `enabled / provider / providerLabel / model / baseUrl / thinking / label`。SecretId、SecretKey、API Key、AppID 均不进入会议记录与历史会议视图（单测与 E2E 均断言记录序列化文本不含 `apiKey|secretKey|secretId`）。
- **损坏容错**：`loadCreatedMeetings` 对非数组、非对象条目逐条 `normalizeMeetingRecord` 过滤；字段非法回退默认（日期 `2026-01-01`、时间 `00:00`、类型「其他」、状态 `live`）；`localStorage` 不可用时静默降级为仅本次会话生效。

## 9. 历史会议与刷新恢复

| 能力 | 规则 |
| --- | --- |
| 列表合并 | `meetingToHistoryItem()` 把新会议转成历史会议视图项（`tag: 进行中`、`tagCls: tag-mint`、`date` 取 `MM-DD`、`lines` 来自实时 `cols`、`dur` 来自计时），排在 4 场归档演示会议之前；头部计数 `N 场 · M 场进行中`（无进行中时为 `N 场 · 已归档`） |
| 自动选中 | 新创建会议的 `status === 'live'` 时，历史面板自动选中它并渲染详情 |
| 配置快照标签 | 详情元信息行追加 `data-hist-meta="kind"`（项目 · 类型）、`data-hist-meta="asr"`（ASR 标签）、`data-hist-meta="agent"`（大模型标签） |
| 实时同步 | 当前进行中会议的发言随实时字幕同步进入历史详情（`appendCol` 后刷新，React 由 `useMemo` 依赖 `cols` 自动更新）；详情页脚「进行中 · 发言记录随实时字幕同步」；无发言时显示 `#histEmpty`「会议已创建，等待首条发言…」 |
| 搜索 | 搜索框 `#searchInput` 位于历史会议面板内（`historySideHead` 与会议列表之间，`.search.histSearch`），只过滤会议卡片与发言记录，不影响立论策略 / 关键洞察等其它面板；`meetingCardText` 除 `project / type / asrLabel / agentLabel` 外还拼接全部发言文本，原型卡片用 `dataset.search` 保持同口径；无命中显示 `#histNoHit`「没有匹配「…」的会议」；`⌘K / Ctrl+K` 切到历史会议页签并聚焦该搜索框 |
| 刷新恢复 | 启动时读取 `current-meeting.v1`，在已创建会议中找到对应记录 → 设为当前会议、更新标题行、重置实时会话（计时归零）、选中该会议并渲染历史列表与详情 |

## 10. 异常处理与边界

| 场景 | 行为 |
| --- | --- |
| 空标题 / 标题过长 / 日期非法 / 时间格式错 | 停在当前步，字段级报错，不进入下一步，不落库 |
| 切到腾讯云或云知声但凭证为空 | 校验拦截；测试连接同样被拦截并提示 |
| 云知声选藏 / 哈 / 蒙 / 维且开启说话人分离 | `uniLanguage` 字段报错拦截 |
| 模型配置不全时点「测试连接」 | 字段级报错 + 提示，**不发网络请求** |
| 模型端点 401/404/429/5xx / 网络不可达 / 超时 | 逐类给出可读错误文案，不阻塞重试 |
| 端点可达但模型不在清单中 | 仍提示「连接成功」，但标明「模型列表未包含 X」，由用户判断是否为代理别名 |
| 停用会议 Agent | 跳过校验与探测；会议记录写「不启用（仅本地规则）」 |
| 关闭向导（取消 / × / 遮罩 / Esc） | 不写入任何存储，不修改全局默认配置，不产生会议记录 |
| 连续创建第二场 | 向导自动继承上一场保存的 ASR 与大模型默认配置；新会议置顶并选中，上一场仍在列表（状态沿用其记录值） |
| localStorage 写入失败 / 数据损坏 | 静默降级或逐条归一过滤，界面不崩溃 |
| 浏览器直连第三方模型端点 | 受 CORS 限制时会显示「无法连接端点（网络不可达或浏览器 CORS 限制）」；桌面端应由原生层发起探测与调用 |
| 创建后立刻刷新 | 恢复进行中会议（标题保留、计时从 00:00 重新开始、字幕空态） |

## 11. 交互与可访问性

- 向导为 `role="dialog"`，`Esc` 关闭；打开后焦点落到 `#wizTitle`；切换步骤时 `#wizBody` 滚动回顶部，`aria-current="step"` 标注当前步。
- 开关类控件（启用会议 Agent、智能标点、说话人分离）使用 `role="switch"` + `aria-checked`；密钥字段默认 `type="password"`，旁边按钮切换显示 / 隐藏并同步文案。
- 响应式：`≤520px` 时向导卡片满宽、摘要行单列、历史面板新建按钮只保留图标（文字隐藏）；第 3 步内容在 `.wizardBody` 内滚动，不产生横向溢出。
- 主题：向导与新增区块在「霜夜」（默认）与「晨雾」两套主题下均有对应配色（`html[data-theme="frost"]` 覆盖）。

## 12. 实现落点与双端一致性

| 层 | React 应用（`src/`） | 单文件原型（`prototype/meeting_decision_cockpit.html`） |
| --- | --- | --- |
| 模型配置领域逻辑 | `src/core/agentSettings.js` + `.d.ts` | 脚本内 `AGENT_PROVIDERS / AGENT_DEFAULT / validateAgent / wizValidateAgent / wizProbeAgent` |
| 新建会议领域逻辑 | `src/core/meetingSetup.js` + `.d.ts` | 脚本内 `MEET_KEY / CUR_KEY / wizValidateMeeting / allMeetings / meetingEyebrow` |
| 大模型字段组件 | `src/cockpit/AgentFields.tsx`（设置与向导共用，`prefix` 区分字段 id） | 设置 `#asrForm` 内 Agent 区块 + 向导 `#newMeetingWizard` 第 3 步（同 id 约定：`wizAgent*` / `agent*`） |
| 向导 | `src/cockpit/MeetingWizard.tsx` | `#newMeetingWizard` HTML + `wiz*` 脚本 |
| 壳与状态 | `src/cockpit/MeetingCockpit.tsx`（`agent`、`createdMeetings`、`currentMeeting`、`wizardOpen`、`resetSession`、`handleCreateMeeting`、挂载恢复） | IIFE 内 `currentMeeting / CREATED / resetLiveForMeeting`、`#wizCreate` 处理、init 恢复 |
| 历史会议 | `src/cockpit/HistoryPanel.tsx`（`meetings`、`onNew`、配置标签、空态、自动选中） | `renderHistoryList / renderHistoryDetail / selectHistory / allMeetings` |
| 样式 | `src/cockpit/cockpit.css`（v6 + v7 段） | 内联 `<style>` 同名 v6 + v7 段 |

字段 id、类名与文案双端一致（React 版向导字段加 `wiz` 前缀的设计只体现在组件里，DOM id 与原型完全相同），便于测试脚本与截图互相参照。

## 13. 测试设计与结果

| 层级 | 命令 | 用例/断言 | 结果 |
| --- | --- | --- | --- |
| 单元测试（模型配置） | `npm test`（`tests/agentSettings.test.mjs`） | 10 项：8 家服务商与 4 档思考、归一化回退、校验规则、持久化与损坏回退、探测 URL 与鉴权头、`probeAgentModel`（校验拦截不发请求 / 停用跳过 / 2xx 延迟与模型清单与 `modelAvailable` / 401 / 404 / 502 / 网络异常 / 超时）、原型含 8 家服务商与 4 档 thinking | 10/10 通过 |
| 单元测试（新建会议） | `npm test`（`tests/meetingSetup.test.mjs`） | 6 项：输入归一化、校验、`asrSnapshot / agentSnapshot` 不含凭证、`createMeeting`（id 格式、星期、中文日期、live 状态、无密钥字段）、持久化与损坏回退、`meetingEyebrow / fmtDuration / colsToHistoryLines / meetingToHistoryItem` | 6/6 通过 |
| 单元测试（既有） | `npm test` | 44 项（decisionEngine / tencentAsr / unisoundAsr / speakerRegistry / cockpitSearch） | 44/44 通过（合计 **60/60**） |
| 浏览器 E2E（React） | `npm run test:ui`（`tests/e2e/cockpit.e2e.mjs` T16，v7 重写） | 入口 → 打开向导 → 空标题校验 → 进入第 2 步继承本地 ASR → 腾讯云空凭证校验 → 非法凭证测试拦截 → 第 3 步 8 服务商 / medium → 空模型测试拦截且模拟端点零命中 → 切 llama.cpp 自动填 Base URL 且隐藏 Key → 填模拟端点与 `qwen3-8b` → 测试成功且收到 `GET /v1/models` → 摘要正确 → 创建（向导关闭、标题更新、计时归零、24 条待办与字幕清空、toast）→ 创建后 **3.6s 仍 0 条字幕 / `00:00:00` / `待机` / `demoOn=false`**（不自动播放示例数据）→ 持久化（1 场 / agent llama.cpp+qwen3-8b / asr local / currentId 一致 / 无密钥字段）→ 点 `#demoBtn` 加载演示：21 条字幕、`42:3x`、「实时记录中」、标题仍为新会议、3.5s 后末条追加且时间轴推进 → 暂停 → 切历史会议：5 场含 1 场进行中并置顶自动选中（配置标签 + 21 条本场发言）→ 再点 `#demoBtn` 退出演示：回到新会议空会话（`00:00:00` / `待机` / 0 条 / `demoOn=false` / toast「已退出演示」）→ 刷新后恢复新会议待机态 → 设置面板回显已保存模型 → 设置保存被不合法配置拦截且不覆盖 → 第二场向导自动继承 → 取消不新增 | 通过（合计 **158/158**） |
| 真实浏览器探测（原型） | CDP 脚本（临时，不入库） | v7 23 项：初始待机空会话、演示开/关与演示中暂停、新建会议不自动播 mock、会议中加载/退出演示恢复基线、历史会议内搜索（含无命中与 `⌘K`）、刷新恢复，零 JS 异常 | 23/23 通过 |
| 既有回归 | `npm run test:ui` 其余 130 项 / `npm run test:agent:unit` 37 项 | 旧断言按 v7 新设计调整（T1 / T3 / T11 / T12 / T14 / T15 与单测第 26 项）后全部通过 | 通过 |

E2E 断言要点（节选）：创建后 `#shareBody` 为空态 `#shareEmpty`（「尚未识别到发言人」）、`#shareBody .shareCol` 0 个、`#liveFilters .who-chip` 仅「全部」、立场矩阵无列；`JSON.parse(localStorage['meeting-cockpit.meetings.v1'])` 长度 1 且序列化文本不匹配 `/apiKey|secretKey|secretId/`；`current-meeting.v1` 等于该会议 id。

## 14. 已知边界与后续演进

| 边界 | 现状 | 下一步（v2） |
| --- | --- | --- |
| 浏览器直连第三方模型端点 | 测试连接在浏览器内直接 `fetch`，受第三方 CORS 限制；桌面端尚未把探测接到 Rust | Tauri 命令 `probe_agent_model` 由原生层发起（不受 CORS 约束），并写入 Pi 私有 `models.json` |
| 原生桌面壳 | 新会议与配置目前只保存在 WebView `localStorage`，`src-tauri` 未持久化会议与模型配置 | 会议写入 SQLite（`DATABASE_SCHEMA.sql` 的 `meetings` 表），密钥迁移至 Windows Credential Manager |
| 会议内实时处理 | 新建会议后会议 Agent 尚未真正接 Pi 子进程处理字幕（界面联动可点顶栏「演示」用示例流预览） | 按 [PI_AGENT_INTEGRATION.md](./PI_AGENT_INTEGRATION.md) 用会话配置快照启动/重启 Pi 会话 |
| 会议归档 | `status` 目前只有 `live`；缺少「结束会议 → archived」入口 | 增加「结束会议」，归档后 `lines` 落库并从进行中移除 |
| 模型清单校验 | 仅校验「清单是否包含该模型」，不校验工具调用能力（Pi 需要 Function Calling） | 在测试连接中加入一次最小工具调用探针 |

## 15. 相关文档

- [ARCHITECTURE.md](./ARCHITECTURE.md) —— 分层架构、模块清单、状态模型
- [PI_AGENT_INTEGRATION.md](./PI_AGENT_INTEGRATION.md) —— Pi 运行时与会议 Agent 模型配置约定
- [AGENT_FRAMEWORK.md](./AGENT_FRAMEWORK.md) —— 会议 Agent 框架与 8 个任务
- [TEST_REPORT.md](../TEST_REPORT.md) —— 本轮测试执行记录（第 9 节）
