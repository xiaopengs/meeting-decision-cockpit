// 会议流程端到端 runner：
// fixture 会议脚本 → A0 规则信号 → 稳定窗微批 → 调度任务 → 3 路 worker（Pi RPC 子进程）
// → /skill:meeting-decision 展开 → board_read / board_propose → 宿主校验器 → 黑板 → 视图模型。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { buildModelsJson, piModelRef, resolveProvider, KEY_ENV } from './config.mjs';
import { Scheduler, orderTasks, SCHEDULER_DEFAULTS } from './scheduler.mjs';
import { Board } from './board.mjs';
import { HostRuntime } from './host-runtime.mjs';
import { startHostServer } from './host-server.mjs';
import { PiRpcClient, resolvePiBin, summarizeEvents } from './pi-rpc.mjs';
import { buildSkillPrompt, DEFAULT_SKILL_DIR, DEFAULT_EXTENSION, REPO_ROOT } from './skill-context.mjs';
import { buildFallbackPatches } from './fallback.mjs';
import { buildViewModel } from './view.mjs';
import { createMockLlm } from './mock-llm.mjs';

export const E2E_DEFAULTS = {
  workers: 3,
  taskTimeoutMs: 2500,
  stableWindowMs: 1500,
  // E2E 会议脚本密度高（2 分钟 32 个任务），默认放宽到 600k；生产 300k 预算与熔断由专门用例验证
  budgetTokens: 600000,
  maxRejects: 3,
  resetSessionPerPhase: true,
  useMock: true,
};

function redactSettings(settings) {
  return { ...settings, apiKey: settings.apiKey ? '***' : '' };
}

function buildEnvelope(task, runtime, meeting, meetingStartMs) {
  const focus = task.focus && Object.keys(task.focus).length ? task.focus : undefined;
  return {
    schema: 'meeting.task/v1',
    task: { id: task.id, type: task.type, priority: task.priority, deadlineMs: task.deadlineMs },
    meeting: {
      id: meeting.id,
      title: meeting.title,
      elapsedMs: Math.max(0, Math.round(task.simNow - meetingStartMs)),
      participants: meeting.participants,
    },
    ...(focus ? { focus } : {}),
    delta: {
      utterances: (task.delta || []).map((u) => ({
        id: u.id,
        speakerId: u.speakerId,
        startMs: u.startMs,
        text: u.text,
        signals: u.signals,
      })),
    },
    digest: runtime.board.digest(),
    constraints: { maxPatches: task.maxPatches || 6, language: 'zh-CN' },
  };
}

function computeMainTopic(board) {
  const weights = new Map();
  const add = (topicId, n) => {
    if (topicId) weights.set(topicId, (weights.get(topicId) || 0) + n);
  };
  for (const c of board.domainItems('claims')) add(c.value?.topicId, 1);
  for (const s of board.domainItems('stances')) add(String(s.entityId).split(':')[0], 2);
  for (const i of board.domainItems('insights')) add(i.value?.topicId, 1);
  let best = null;
  let bestW = -1;
  const order = board.digest().topics.map((t) => t.id);
  for (const t of order) {
    const w = weights.get(t) || 0;
    if (w > bestW) {
      best = t;
      bestW = w;
    }
  }
  return best || order[0];
}

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1);
  return +s[Math.max(0, idx)].toFixed(1);
}

export async function runMeeting(options = {}) {
  const opts = { ...E2E_DEFAULTS, ...options };
  const fixture = opts.fixture || JSON.parse(fs.readFileSync(opts.fixturePath, 'utf8'));
  const meeting = fixture.meeting;
  const firstUtt = fixture.phases?.[0]?.utterances?.[0];
  const meetingStartMs = meeting.startMs ?? (firstUtt ? firstUtt.startMs - 1200000 : 0);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdc-agent-run-'));
  const agentDir = path.join(workDir, 'agent');
  fs.mkdirSync(agentDir, { recursive: true });

  let mock = null;
  let settings;
  if (opts.useMock) {
    mock = createMockLlm({ fixture, options: opts.mockOptions || {} });
    await mock.start();
    settings = {
      provider: 'custom',
      baseUrl: mock.url,
      model: 'mock-1',
      apiKey: opts.modelApiKey || `sk-mock-${randomBytes(6).toString('hex')}`,
      thinking: 'medium',
      reasoning: true,
      api: 'openai-completions',
      contextWindow: 131072,
      maxTokens: 8192,
    };
  } else {
    const base = opts.settings || {
      provider: process.env.MEETING_MODEL_PROVIDER || 'custom',
      baseUrl: process.env.MEETING_MODEL_BASE_URL,
      model: process.env.MEETING_MODEL_ID,
      apiKey: process.env[KEY_ENV] || process.env.MEETING_MODEL_API_KEY,
      thinking: process.env.MEETING_MODEL_THINKING || 'medium',
      reasoning: process.env.MEETING_MODEL_REASONING !== '0',
    };
    settings = { ...resolveProvider(base), ...base };
    if (!settings.baseUrl || !settings.model || !settings.apiKey) {
      throw new Error('真实模型模式需要 MEETING_MODEL_BASE_URL / MEETING_MODEL_ID / MEETING_MODEL_KEY');
    }
  }
  const modelsJson = buildModelsJson(settings);
  fs.writeFileSync(path.join(agentDir, 'models.json'), JSON.stringify(modelsJson, null, 2) + '\n');

  const board = new Board({
    version: fixture.seed?.version ?? 40,
    meetingId: meeting.id,
    idPool: fixture.idPool || {},
    locked: fixture.seed?.locked || [],
    seed: fixture.seed?.domains || {},
  });
  const scheduler = new Scheduler({
    topics: board.digest().topics,
    topicHints: fixture.topicHints || [],
    config: {
      stableWindowMs: opts.stableWindowMs,
      taskTimeoutMs: opts.taskTimeoutMs,
      concurrency: opts.workers,
      tokenBudget: opts.budgetTokens,
      maxRejects: opts.maxRejects,
    },
  });
  const runtime = new HostRuntime({
    board,
    meeting,
    budgetTokens: opts.budgetTokens,
    maxRejects: opts.maxRejects,
  });
  const host = await startHostServer({ runtime, token: randomBytes(16).toString('hex') });

  const piBin = opts.piBin || resolvePiBin();
  const workerCount = Math.max(1, opts.workers);
  const slots = [];
  const taskRecords = [];
  const phaseSummary = [];
  const sessionResets = [];
  let resets = 0;
  let peakInFlight = 0;
  let inFlight = 0;

  function makeClient(index) {
    return new PiRpcClient({
      bin: piBin,
      agentDir,
      cwd: workDir,
      extensionPath: DEFAULT_EXTENSION,
      skillPath: DEFAULT_SKILL_DIR,
      model: piModelRef(settings),
      thinking: settings.thinking || 'medium',
      sessionId: `meeting-${meeting.id}-w${index + 1}`,
      name: `会议决策系统 · ${meeting.title}`,
      apiKey: settings.apiKey,
      hostUrl: host.url,
      hostToken: host.token,
    });
  }

  async function acquire() {
    for (const s of slots) {
      if (!s.busy) {
        s.busy = true;
        inFlight += 1;
        if (inFlight > peakInFlight) peakInFlight = inFlight;
        return s;
      }
    }
    return await new Promise((resolve) => {
      waiters.push(resolve);
    });
  }
  const waiters = [];
  function release(slot) {
    inFlight -= 1;
    if (waiters.length) {
      const resolve = waiters.shift();
      inFlight += 1;
      if (inFlight > peakInFlight) peakInFlight = inFlight;
      resolve(slot);
    } else {
      slot.busy = false;
    }
  }

  let startupInfo = {};
  try {
    if (!piBin) throw new Error('找不到 pi 可执行文件，请先运行 scripts/setup-agent-e2e.sh');
    for (let i = 0; i < workerCount; i += 1) {
      const slot = { label: `w${i + 1}`, index: i, busy: false, client: makeClient(i) };
      slot.client.start();
      const state = await slot.client.getState();
      slots.push(slot);
      if (i === 0) {
        const commands = await slot.client.getCommands();
        const models = await slot.client.getAvailableModels();
        startupInfo = {
          sessionId: state.sessionId,
          model: state.model ? `${state.model.provider}/${state.model.id}` : null,
          thinkingLevel: state.thinkingLevel,
          commands: commands.map((c) => ({ name: c.name, source: c.source })),
          availableModels: models.map((m) => `${m.provider}/${m.id}`),
        };
      }
    }

    async function ensureWorker(slot) {
      if (slot.client && !slot.client.exited) return slot.client;
      try {
        if (slot.client) await slot.client.shutdown().catch(() => {});
      } catch {
        // ignore
      }
      const fresh = makeClient(slot.index);
      fresh.start();
      await fresh.getState();
      slot.client = fresh;
      return fresh;
    }

    async function applyFallback(task, meta) {
      runtime.expireTask(task.id);
      if (!task._envelope) task._envelope = buildEnvelope(task, runtime, meeting, meetingStartMs);
      const res = buildFallbackPatches({ ...task, envelope: task._envelope }, runtime, meta.reason);
      const base = {
        ...meta,
        taskId: task.id,
        taskType: task.type,
        priority: task.priority,
        focus: task.focus,
        deltaIds: (task.delta || []).map((u) => u.id),
        patchCount: res.patches.length,
      };
      if (res.skipped) {
        return { ...base, status: 'skipped-degraded', acceptedCount: 0, fallback: { reason: meta.reason, skipped: true, detail: res.reason } };
      }
      const fbId = `${task.id}_fb`;
      const fbEnvelope = { ...task._envelope, task: { ...task._envelope.task, id: fbId } };
      runtime.registerTask(fbEnvelope);
      const out = runtime.propose(fbId, { taskId: fbId, patches: res.patches });
      if (out.accepted) {
        return {
          ...base,
          status: 'fallback',
          acceptedCount: out.acceptedCount,
          fallback: { reason: meta.reason, skipped: false, patches: out.acceptedCount },
        };
      }
      return {
        ...base,
        status: 'fallback-rejected',
        acceptedCount: 0,
        fallback: { reason: meta.reason, skipped: false, errors: out.results.map((r) => r.code) },
      };
    }

    async function runTask(task) {
      const slot = await acquire();
      const started = performance.now();
      try {
        if (runtime.budgetExhausted()) {
          const rec = await applyFallback(task, {
            worker: slot.label,
            reason: 'budget',
            latencyMs: 0,
            usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
            toolCalls: [],
            attempts: 0,
            rejectedProposals: 0,
            finalText: '',
          });
          rec.reason = 'budget';
          taskRecords.push(rec);
          return rec;
        }
        const envelope = buildEnvelope(task, runtime, meeting, meetingStartMs);
        task._envelope = envelope;
        runtime.registerTask(envelope);
        const prompt = buildSkillPrompt(envelope);
        let result;
        try {
          if (opts.hooks?.beforePrompt) await opts.hooks.beforePrompt(task, slot);
          result = await slot.client.promptAndWait(prompt, { timeoutMs: opts.taskTimeoutMs });
        } catch (err) {
          const latencyMs = +(performance.now() - started).toFixed(1);
          const fatal = !!err.fatal || slot.client.exited;
          if (fatal) {
            try {
              await ensureWorker(slot);
            } catch {
              // 无法重启则保持 dead，后续任务会继续走降级
            }
          }
          const failReason = fatal ? 'worker-fatal' : 'error';
          const rec = await applyFallback(task, {
            worker: slot.label,
            reason: failReason,
            latencyMs,
            usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
            toolCalls: err.events ? summarizeEvents(err.events).toolCalls : [],
            attempts: runtime.task(task.id)?.attempts || 0,
            rejectedProposals: runtime.task(task.id)?.rejections || 0,
            finalText: '',
            error: String(err.message || err),
          });
          rec.reason = failReason;
          taskRecords.push(rec);
          return rec;
        }
        const latencyMs = +(performance.now() - started).toFixed(1);
        const totalTokens = result.usage.totalTokens || 0;
        runtime.addUsage(totalTokens);
        const hostTask = runtime.task(task.id);
        const base = {
          taskId: task.id,
          taskType: task.type,
          priority: task.priority,
          focus: task.focus,
          deltaIds: (task.delta || []).map((u) => u.id),
          worker: slot.label,
          latencyMs,
          usage: result.usage,
          toolCalls: result.toolCalls,
          attempts: hostTask?.attempts || 0,
          rejectedProposals: hostTask?.rejections || 0,
          finalText: result.finalText,
        };
        if (result.timedOut) {
          const rec = await applyFallback(task, { ...base, worker: slot.label, reason: 'timeout' });
          rec.status = 'timeout-fallback';
          rec.reason = 'timeout';
          rec.latencyMs = latencyMs;
          rec.timedOut = true;
          taskRecords.push(rec);
          return rec;
        }
        if (hostTask?.status === 'accepted') {
          const rec = {
            ...base,
            status: hostTask.rejections > 0 ? 'self-healed' : 'accepted',
            acceptedCount: hostTask.acceptedCount,
          };
          taskRecords.push(rec);
          return rec;
        }
        // 模型结束但未产生被接受的提交（被拒重试耗尽 / 未调用工具）
        const fallbackReason = hostTask?.status === 'failed' ? 'rejected' : 'no-patch';
        const rec = await applyFallback(task, { ...base, worker: slot.label, reason: fallbackReason });
        rec.reason = fallbackReason;
        rec.modelRejected = hostTask?.rejections || 0;
        rec.rejectCodes = [...(hostTask?.rejectCodes || [])];
        rec.latencyMs = latencyMs;
        taskRecords.push(rec);
        return rec;
      } finally {
        release(slot);
      }
    }

    async function dispatch(tasks, phaseName) {
      if (!tasks.length) return [];
      const ordered = orderTasks(tasks);
      const records = await Promise.all(ordered.map((t) => runTask(t)));
      // 保序输出（与调度优先级一致）
      records.sort((a, b) => a.taskId.localeCompare(b.taskId));
      phaseSummary.push({
        phase: phaseName,
        taskIds: records.map((r) => r.taskId),
        statuses: records.reduce((acc, r) => {
          acc[r.status] = (acc[r.status] || 0) + 1;
          return acc;
        }, {}),
      });
      return records;
    }

    let logicalNow = null;
    for (const phase of fixture.phases || []) {
      for (const u of phase.utterances) {
        const item = scheduler.ingest(u, u.startMs);
        board.ingestUtterances([item]);
        logicalNow = u.startMs;
      }
      const lastStart = Math.max(...phase.utterances.map((u) => u.startMs));
      logicalNow = lastStart;
      scheduler.advanceTo(lastStart + opts.stableWindowMs);
      const batch = scheduler.drain();
      await dispatch(batch, phase.name);
      if (opts.resetSessionPerPhase) {
        for (const s of slots) {
          if (!s.busy && s.client && !s.client.exited) {
            try {
              const r = await s.client.newSession();
              if (!r?.cancelled) resets += 1;
            } catch {
              // 重置失败不影响后续任务
            }
          }
        }
        sessionResets.push({ afterPhase: phase.name, atSimMs: lastStart + opts.stableWindowMs, resets });
      }
    }

    // 会后低频任务：共识 / 立论四象限 / 纪要
    const mainTopicId = fixture.mainTopicId || computeMainTopic(board);
    const finishAt = (logicalNow ?? 0) + opts.stableWindowMs + 5000;
    scheduler.lastIngestAt = finishAt - opts.stableWindowMs;
    const finalTasks = scheduler.finalTasks(mainTopicId);
    scheduler.drain();
    await dispatch(finalTasks, 'finish');
    sessionResets.push({ afterPhase: 'finish', atSimMs: finishAt, resets });

    const view = buildViewModel(board, meeting);
    const usage = taskRecords.reduce(
      (acc, r) => {
        for (const k of Object.keys(acc)) acc[k] += Number(r.usage?.[k] || 0);
        return acc;
      },
      { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
    );
    const latencies = taskRecords.filter((r) => r.latencyMs > 0).map((r) => r.latencyMs);
    const toolHist = {};
    for (const r of taskRecords) {
      for (const tc of r.toolCalls || []) toolHist[tc.name] = (toolHist[tc.name] || 0) + 1;
    }
    const byStatus = {};
    for (const r of taskRecords) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    const rejectCodes = {};
    for (const r of taskRecords) {
      if (r.rejectCodes) for (const c of r.rejectCodes) rejectCodes[c] = (rejectCodes[c] || 0) + 1;
    }
    const modelRequests = mock ? mock.requests : [];
    const toolSurfaceSeen = new Set(modelRequests.flatMap((r) => r.toolNames));
    const toolSurfaceOnlyBoard = mock
      ? modelRequests.length > 0 &&
        modelRequests.every(
          (r) =>
            r.toolNames.length === 2 &&
            r.toolNames.every((n) => n === 'board_read' || n === 'board_propose'),
        )
      : null;
    const skillExpansionSeen = mock ? modelRequests.length > 0 && modelRequests.every((r) => r.hasSkillExpansion) : null;
    const referenceSeen = mock ? modelRequests.length > 0 && modelRequests.every((r) => r.hasReference) : null;
    const promptSizes = mock && modelRequests.length
      ? {
          systemChars: modelRequests[0].systemChars,
          userPromptChars: modelRequests[0].promptChars,
          totalChars: modelRequests[0].systemChars + modelRequests[0].promptChars,
        }
      : null;

    const report = {
      schema: 'meeting.e2e.report/v1',
      generatedAt: new Date().toISOString(),
      mode: opts.useMock ? 'mock-model' : 'real-model',
      config: {
        workers: workerCount,
        taskTimeoutMs: opts.taskTimeoutMs,
        stableWindowMs: opts.stableWindowMs,
        budgetTokens: opts.budgetTokens,
        maxRejects: opts.maxRejects,
        resetSessionPerPhase: opts.resetSessionPerPhase,
        model: opts.useMock ? 'meeting-cloud/mock-1' : piModelRef(settings),
        settings: redactSettings(settings),
      },
      startup: startupInfo,
      toolSurfaceSeen: [...toolSurfaceSeen].sort(),
      toolSurfaceOnlyBoard,
      modelRequestCount: modelRequests.length,
      prompts: modelRequests.slice(0, 6).map((r) => ({ index: r.index, taskId: r.taskId, taskType: r.taskType, action: r.action, toolName: r.toolName, messageCount: r.messageCount })),
      skillExpansionSeen,
      referenceSeen,
      promptSizes,
      mainTopicId,
      phases: phaseSummary,
      sessionResets,
      tasks: taskRecords,
      metrics: {
        taskTotal: taskRecords.length,
        byStatus,
        acceptedPatches: runtime.acceptedTotal,
        rejectedProposals: runtime.rejectedTotal,
        rejectCodes,
        toolHistogram: toolHist,
        tokens: usage,
        budgetUsedPct: +((runtime.tokensUsed / opts.budgetTokens) * 100).toFixed(1),
        budgetExhausted: runtime.budgetExhausted(),
        latencyMs: {
          avg: latencies.length ? +(latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1) : 0,
          p50: pct(latencies, 50),
          p95: pct(latencies, 95),
          max: latencies.length ? Math.max(...latencies) : 0,
        },
        peakInFlight,
        workerRestarts: taskRecords.filter((r) => r.reason === 'worker-fatal').length,
        sessionResets: resets,
        boardVersion: board.version,
        boardCounts: board.counts(),
        provenance: view.provenance,
      },
    };

    let artifacts = null;
    if (opts.outDir) {
      fs.mkdirSync(opts.outDir, { recursive: true });
      const reportPath = path.join(opts.outDir, 'run-report.json');
      const boardPath = path.join(opts.outDir, 'board-state.json');
      const viewPath = path.join(opts.outDir, 'view-model.json');
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
      fs.writeFileSync(boardPath, JSON.stringify(board.toJSON(), null, 2) + '\n');
      fs.writeFileSync(viewPath, JSON.stringify(view, null, 2) + '\n');
      artifacts = { reportPath, boardPath, viewPath };
    }
    if (opts.onProgress) opts.onProgress(report);
    return { report, view, board: board.toJSON(), artifacts };
  } finally {
    for (const s of slots) {
      try {
        await s.client?.shutdown();
      } catch {
        // ignore
      }
    }
    await host.close();
    if (mock) await mock.close();
    if (!opts.keepWork) {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}

export { REPO_ROOT, DEFAULT_SKILL_DIR, DEFAULT_EXTENSION, SCHEDULER_DEFAULTS };
