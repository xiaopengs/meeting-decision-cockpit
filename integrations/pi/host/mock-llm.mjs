// 本地 OpenAI 兼容 mock 模型（SSE 流式 + tool_calls + usage），供 E2E 测试驱动 Pi 的真实 agent loop。
// 它按 fixture.mock.plans 回放（含首轮错误、修正重试、超时、重试耗尽、注入尝试），
// 用于验证「宿主 + Pi RPC + skill 展开 + 黑板工具 + 校验器」的全链路机制，不代表真实模型质量。
import http from 'node:http';
import { parseEnvelopeFromPrompt } from './skill-context.mjs';

function textOf(message) {
  if (!message) return '';
  if (typeof message.content === 'string') return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .map((b) => (b && typeof b === 'object' && typeof b.text === 'string' ? b.text : ''))
      .join('');
  }
  return '';
}

function matchSpec(spec, envelope) {
  if (!spec) return false;
  if (spec.type && spec.type !== envelope.task?.type) return false;
  if (spec.speakerId && spec.speakerId !== envelope.focus?.speakerId) return false;
  if (spec.topicId && spec.topicId !== envelope.focus?.topicId) return false;
  if (spec.after && !(envelope.delta?.utterances || []).some((u) => u.id === spec.after)) return false;
  return true;
}

function corruptPatches(patches, mode = 'citation') {
  const out = JSON.parse(JSON.stringify(patches || []));
  if (!out.length) return out;
  if (mode === 'number') {
    for (const p of out) {
      if (!p.value || typeof p.value !== 'object') continue;
      for (const k of ['claim', 'proposal', 'detail', 'text', 'title', 'chapter', 'script']) {
        if (typeof p.value[k] === 'string') {
          const orig = p.value[k];
          p.value[k] = /\d/.test(orig)
            ? orig.replace(/\d+/g, '999')
            : `${Array.from(orig).slice(0, 20).join('')} 999`;
          return out;
        }
      }
    }
  }
  out[0].citations = ['u_404'];
  return out;
}

function pairsOf(tail) {
  // 返回 tail 中每个 tool 结果对应的工具名与解析后的 payload
  const queue = [];
  const out = [];
  for (const m of tail) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) queue.push(tc.function?.name || '');
    } else if (m.role === 'tool') {
      const name = queue.shift() || '';
      let payload = null;
      try {
        payload = JSON.parse(textOf(m));
      } catch {
        payload = null;
      }
      out.push({ name, payload });
    }
  }
  return out;
}

export function createMockLlm({ fixture, options = {} }) {
  const plans = fixture.mock?.plans || [];
  const requests = [];
  const sockets = new Set();
  let seq = 0;
  const timers = new Set();

  function selectPlan(envelope) {
    const cands = plans.filter((p) => matchSpec(p.match, envelope));
    if (!cands.length) return null;
    return cands.find((p) => p.match.after) || cands[0];
  }

  function usageFor(body, envelope) {
    let u = options.usage;
    if (typeof u === 'function') u = u(envelope, body);
    if (u && typeof u === 'object') return { prompt_tokens: u.prompt_tokens ?? 0, completion_tokens: u.completion_tokens ?? 0 };
    const promptChars = JSON.stringify(body.messages || []).length + JSON.stringify(body.tools || []).length;
    return { prompt_tokens: Math.max(32, Math.round(promptChars / 3)), completion_tokens: 42 };
  }

  function decide(body) {
    const messages = body.messages || [];
    let iu = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.role === 'user' && textOf(m).includes('<meeting_task>')) {
        iu = i;
        break;
      }
    }
    if (iu < 0) return { action: 'text', text: 'READY', envelope: null };
    const envelope = parseEnvelopeFromPrompt(textOf(messages[iu]));
    if (!envelope) return { action: 'text', text: 'NO_ENVELOPE', envelope: null };
    const taskId = envelope.task.id;
    const type = envelope.task.type;

    if (options.slow && matchSpec(options.slow.match || options.slow, envelope)) {
      return { action: 'slow', delayMs: options.slow.delayMs ?? 5000, envelope };
    }

    const plan = selectPlan(envelope);
    const tail = messages.slice(iu + 1);
    const pairs = pairsOf(tail);
    const proposeCalls = pairs.filter((p) => p.name === 'board_propose').length;
    const readCalls = pairs.filter((p) => p.name === 'board_read').length;
    const rejects = pairs.filter((p) => p.name === 'board_propose' && p.payload && p.payload.accepted === false).length;

    const selfHeal = options.selfHeal && matchSpec(options.selfHeal === true ? {} : options.selfHeal, envelope);
    const retryBad = options.retryExhausted && matchSpec(options.retryExhausted === true ? {} : options.retryExhausted, envelope);
    const badMode = options.badMode || 'citation';

    const attemptPatches = (attempt) => {
      let patches;
      if (plan?.corrections && plan.corrections[attempt - 2]) patches = plan.corrections[attempt - 2];
      else patches = plan?.patches || [];
      const mustCorrupt = retryBad || (selfHeal && attempt === 1);
      let out = mustCorrupt ? corruptPatches(patches, badMode) : JSON.parse(JSON.stringify(patches));
      if (options.malicious && matchSpec(options.malicious.match || options.malicious, envelope)) {
        out = [...out, ...JSON.parse(JSON.stringify(options.malicious.patches || []))];
      }
      return out;
    };

    if (!plan) {
      return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=0 (no-plan:${type})`, envelope };
    }

    const last = tail[tail.length - 1];
    if (!last) {
      if (plan.read && readCalls === 0) {
        return { action: 'tool', name: 'board_read', args: plan.read, envelope };
      }
      return { action: 'tool', name: 'board_propose', args: { taskId, patches: attemptPatches(1) }, envelope };
    }

    const lastPair = pairs[pairs.length - 1];
    if (!lastPair) {
      return { action: 'tool', name: 'board_propose', args: { taskId, patches: attemptPatches(proposeCalls + 1) }, envelope };
    }

    if (lastPair.name === 'board_read') {
      if (options.emitNonBoardTool && !plan._injectedBadTool) {
        // 可选：企图调用不存在的文件工具（Pi 只声明 2 个工具，正常不会成功）
        return { action: 'tool', name: 'read', args: { path: 'secrets.txt' }, envelope };
      }
      return { action: 'tool', name: 'board_propose', args: { taskId, patches: attemptPatches(proposeCalls + 1) }, envelope };
    }

    if (lastPair.name === 'board_propose') {
      const payload = lastPair.payload || {};
      if (payload.accepted === true) {
        return { action: 'text', text: `DONE ${taskId} accepted=${payload.acceptedCount ?? 0} rejected=${rejects}`, envelope };
      }
      if (payload.code === 'RETRY_EXCEEDED' || payload.retriesExhausted) {
        return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=${rejects}`, envelope };
      }
      if (retryBad) {
        if (proposeCalls >= 3) return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=${rejects}`, envelope };
        return { action: 'tool', name: 'board_propose', args: { taskId, patches: attemptPatches(proposeCalls + 1) }, envelope };
      }
      if (selfHeal) {
        if (proposeCalls === 1) {
          const good = JSON.parse(JSON.stringify(plan.patches));
          const extra = options.malicious && matchSpec(options.malicious.match || options.malicious, envelope) ? JSON.parse(JSON.stringify(options.malicious.patches || [])) : [];
          return { action: 'tool', name: 'board_propose', args: { taskId, patches: [...good, ...extra] }, envelope };
        }
        return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=${rejects}`, envelope };
      }
      if (plan.corrections && plan.corrections[proposeCalls - 1]) {
        return { action: 'tool', name: 'board_propose', args: { taskId, patches: JSON.parse(JSON.stringify(plan.corrections[proposeCalls - 1])) }, envelope };
      }
      return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=${rejects}`, envelope };
    }

    return { action: 'text', text: `DONE ${taskId} accepted=0 rejected=${rejects}`, envelope };
  }

  function sseHead(res) {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
  }

  function sendChunk(res, id, model, delta, finishReason, usage) {
    const chunk = {
      id,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, delta, finish_reason: finishReason }],
      ...(usage ? { usage } : {}),
    };
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  }

  function respond(res, model, decision, usage) {
    const id = `chatcmpl-mock-${++seq}`;
    sseHead(res);
    if (decision.action === 'tool') {
      const callId = `call_mock_${seq}`;
      sendChunk(
        res,
        id,
        model,
        {
          role: 'assistant',
          tool_calls: [
            { index: 0, id: callId, type: 'function', function: { name: decision.name, arguments: JSON.stringify(decision.args) } },
          ],
        },
        null,
        null,
      );
      sendChunk(res, id, model, {}, 'tool_calls', null);
    } else {
      sendChunk(res, id, model, { role: 'assistant', content: decision.text || '' }, null, null);
      sendChunk(res, id, model, {}, 'stop', null);
    }
    const finalUsage = { ...usage, total_tokens: usage.prompt_tokens + usage.completion_tokens };
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model, choices: [], usage: finalUsage })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  }

  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url || '')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'bad json' } }));
        return;
      }
      const decision = decide(body);
      const model = body.model || 'mock-1';
      const usage = usageFor(body, decision.envelope);
      const msgs = body.messages || [];
      let promptMsg = null;
      for (let i = msgs.length - 1; i >= 0; i -= 1) {
        if (msgs[i].role === 'user' && textOf(msgs[i]).includes('<meeting_task>')) {
          promptMsg = msgs[i];
          break;
        }
      }
      const promptText = textOf(promptMsg);
      const rec = {
        index: requests.length,
        url: req.url,
        model,
        stream: !!body.stream,
        messageCount: msgs.length,
        toolNames: (body.tools || []).map((t) => t.function?.name || t.name).filter(Boolean),
        taskId: decision.envelope?.task?.id || null,
        taskType: decision.envelope?.task?.type || null,
        action: decision.action,
        toolName: decision.name || null,
        hasSkillExpansion: promptText.includes('<skill name="meeting-decision"'),
        hasReference: promptText.includes('<task_reference>'),
        systemChars: msgs.filter((m) => m.role === 'system').map(textOf).join('').length,
        promptChars: promptText.length,
        at: Date.now(),
      };
      requests.push(rec);
      if (decision.action === 'slow') {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (res.destroyed || res.writableEnded) return;
          respond(res, model, { action: 'text', text: 'late-response' }, usage);
        }, decision.delayMs);
        timers.add(timer);
        req.on('close', () => {
          clearTimeout(timer);
          timers.delete(timer);
        });
        return;
      }
      respond(res, model, decision, usage);
    });
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const api = {
    port: 0,
    url: '',
    requests,
    start: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          api.port = port;
          api.url = `http://127.0.0.1:${port}/v1`;
          resolve(api);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        for (const t of timers) clearTimeout(t);
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
  return api;
}
