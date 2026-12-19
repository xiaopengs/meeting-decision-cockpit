/**
 * meeting-board —— 会议决策系统 · Pi 扩展
 *
 * 只做两件事：把宿主的会议黑板暴露成两个受限工具（board_read / board_propose）。
 * 不注册任何文件、网络、shell 能力；启动时必须配合：
 *   --no-builtin-tools --tools board_read,board_propose --no-extensions -e <本文件>
 *
 * 环境变量：
 *   MEETING_HOST_URL    宿主本地端点，如 http://127.0.0.1:48231
 *   MEETING_HOST_TOKEN  一次性令牌，随请求头 x-meeting-token 发送
 */
import { Type } from "typebox";

const HOST_URL = String(process.env.MEETING_HOST_URL || "").replace(/\/+$/, "");
const HOST_TOKEN = String(process.env.MEETING_HOST_TOKEN || "");

async function callHost(path, body, signal) {
  if (!HOST_URL) return { ok: false, payload: { accepted: false, code: "HOST_UNAVAILABLE", message: "MEETING_HOST_URL 未设置" } };
  try {
    const res = await fetch(HOST_URL + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-meeting-token": HOST_TOKEN },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      return { ok: false, payload: { accepted: false, code: "HOST_ERROR", message: `HTTP ${res.status}` } };
    }
    return { ok: true, payload: await res.json() };
  } catch (err) {
    return { ok: false, payload: { accepted: false, code: "HOST_UNAVAILABLE", message: String(err && err.message ? err.message : err) } };
  }
}

function asToolResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], details: payload };
}

export default function meetingBoardExtension(pi) {
  pi.registerTool({
    name: "board_read",
    label: "Board Read",
    description: "读取会议黑板的只读快照：按 domain / topicId 查已有条目，或按 utteranceIds 精确取回原文。补上下文时使用，幂等。",
    promptSnippet: "board_read: 读取会议黑板条目或指定字幕原文（只读）",
    promptGuidelines: ["当信封的 digest 不足以判断（缺少旧立场、旧论点或原文）时，先调用 board_read 精确查询，不要整本重读。"],
    parameters: Type.Object({
      domain: Type.Optional(
        Type.Union([
          Type.Literal("topics"),
          Type.Literal("claims"),
          Type.Literal("stances"),
          Type.Literal("consensus"),
          Type.Literal("insights"),
          Type.Literal("todos"),
          Type.Literal("rebuttals"),
          Type.Literal("summary"),
        ]),
      ),
      topicId: Type.Optional(Type.String({ description: "按议题过滤" })),
      utteranceIds: Type.Optional(Type.Array(Type.String(), { maxItems: 20, description: "精确取原文的字幕 id" })),
      sinceVersion: Type.Optional(Type.Number({ description: "只返回该版本之后变化的条目" })),
      limit: Type.Optional(Type.Number({ minimum: 1, maximum: 40 })),
    }),
    async execute(_toolCallId, params, signal) {
      const { ok, payload } = await callHost("/tools/board_read", params, signal);
      if (!ok) return asToolResult({ version: null, items: [], utterances: [], error: payload.code, message: payload.message });
      return asToolResult(payload);
    },
  });

  pi.registerTool({
    name: "board_propose",
    label: "Board Propose",
    description: "向会议黑板提交一批增量 Patch（整批原子）。返回 accepted 与逐条结果；被拒时按 results[].code / message 修正后重试，最多 2 次。",
    promptSnippet: "board_propose: 提交会议黑板增量 Patch（唯一写入入口）",
    promptGuidelines: ["所有结构化结论都通过 board_propose 提交；一批提交完后结束本次任务，只回复一行 DONE。"],
    parameters: Type.Object({
      taskId: Type.String({ description: "信封中的 task.id" }),
      patches: Type.Array(
        Type.Object({
          op: Type.Union([Type.Literal("upsert"), Type.Literal("retract")]),
          domain: Type.String(),
          entityId: Type.String(),
          value: Type.Optional(Type.Any()),
          confidence: Type.Optional(Type.Number()),
          citations: Type.Array(Type.String()),
          note: Type.Optional(Type.String()),
        }),
        { maxItems: 12 },
      ),
    }),
    async execute(_toolCallId, params, signal) {
      const { ok, payload } = await callHost("/tools/board_propose", params, signal);
      if (!ok) {
        return asToolResult({ accepted: false, acceptedCount: 0, results: [], stateVersion: null, code: payload.code, message: payload.message });
      }
      return asToolResult(payload);
    },
  });
}
