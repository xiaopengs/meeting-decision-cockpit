// 测试公共工具：fixture 加载、无模型静态模拟（调度 + 校验 + 落库）、记录检索。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Board } from '../../integrations/pi/host/board.mjs';
import { HostRuntime } from '../../integrations/pi/host/host-runtime.mjs';
import { Scheduler, orderTasks } from '../../integrations/pi/host/scheduler.mjs';
import { buildViewModel } from '../../integrations/pi/host/view.mjs';
import { resolvePiBin } from '../../integrations/pi/host/pi-rpc.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const FIXTURE_PATH = path.join(REPO_ROOT, 'integrations/pi/host/fixtures/meeting-q3-erp.json');
export const PI_BIN = resolvePiBin();

export function loadFixture() {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
}

export function matchSpec(spec, envelope) {
  if (!spec) return true;
  const m = spec.match || spec;
  if (m.type && m.type !== envelope.task?.type) return false;
  if (m.speakerId && m.speakerId !== envelope.focus?.speakerId) return false;
  if (m.topicId && m.topicId !== envelope.focus?.topicId) return false;
  if (m.after && !(envelope.delta?.utterances || []).some((u) => u.id === m.after)) return false;
  return true;
}

export function pickPlan(fixture, envelope) {
  const cands = (fixture.mock?.plans || []).filter((p) => matchSpec(p.match, envelope));
  if (!cands.length) return null;
  return cands.find((p) => p.match.after) || cands[0];
}

export function buildEnvelope(task, board, fixture) {
  const focus = task.focus && Object.keys(task.focus).length ? task.focus : undefined;
  const meeting = fixture.meeting;
  return {
    schema: 'meeting.task/v1',
    task: { id: task.id, type: task.type, priority: task.priority, deadlineMs: task.deadlineMs },
    meeting: {
      id: meeting.id,
      title: meeting.title,
      elapsedMs: Math.max(0, task.simNow - (meeting.startMs || 0)),
      participants: meeting.participants,
    },
    ...(focus ? { focus } : {}),
    delta: { utterances: (task.delta || []).map((u) => ({ id: u.id, speakerId: u.speakerId, startMs: u.startMs, text: u.text, signals: u.signals })) },
    digest: board.digest(),
    constraints: { maxPatches: task.maxPatches || 6, language: 'zh-CN' },
  };
}

/**
 * 不启动 Pi / 模型，按 fixture.mock.plans 顺序模拟整场会议：调度 → 注册任务 → 直接提交计划 patch → 校验落库。
 * 用于视图模型、fixture 契约与确定性单测；E2E 另走真实 Pi RPC。
 */
export function simulateFixture(fixture = loadFixture()) {
  const board = new Board({
    version: fixture.seed?.version ?? 40,
    meetingId: fixture.meeting.id,
    idPool: fixture.idPool,
    locked: fixture.seed?.locked || [],
    seed: fixture.seed?.domains || {},
  });
  const scheduler = new Scheduler({
    topics: board.digest().topics,
    topicHints: fixture.topicHints || [],
    config: { stableWindowMs: 1500, taskTimeoutMs: 2500 },
  });
  const runtime = new HostRuntime({ board, meeting: fixture.meeting, budgetTokens: 10_000_000 });
  const records = [];

  function dispatch(tasks) {
    for (const task of orderTasks(tasks)) {
      const envelope = buildEnvelope(task, board, fixture);
      runtime.registerTask(envelope);
      const plan = pickPlan(fixture, envelope);
      if (!plan) throw new Error(`fixture 缺少任务 ${task.id}（${task.type} ${JSON.stringify(task.focus)}）的回放计划`);
      const out = runtime.propose(task.id, { taskId: task.id, patches: plan.patches });
      if (!out.accepted) throw new Error(`任务 ${task.id} 的 fixture 补丁未通过校验：${JSON.stringify(out.results)}`);
      records.push({ task, envelope, out });
    }
  }

  for (const phase of fixture.phases) {
    for (const u of phase.utterances) {
      const item = scheduler.ingest(u, u.startMs);
      board.ingestUtterances([item]);
    }
    const lastStart = Math.max(...phase.utterances.map((u) => u.startMs));
    scheduler.advanceTo(lastStart + 1500);
    dispatch(scheduler.drain());
  }
  const finishAt = Math.max(...fixture.phases.at(-1).utterances.map((u) => u.startMs)) + 1500 + 5000;
  scheduler.lastIngestAt = finishAt - 1500;
  dispatch(scheduler.finalTasks(fixture.mainTopicId));
  scheduler.drain();

  return { board, runtime, scheduler, records, view: buildViewModel(board, fixture.meeting) };
}

export function findTask(report, spec) {
  return report.tasks.find((t) => {
    if (spec.type && t.taskType !== spec.type) return false;
    if (spec.speakerId && t.focus?.speakerId !== spec.speakerId) return false;
    if (spec.topicId && t.focus?.topicId !== spec.topicId) return false;
    if (spec.after && !(t.deltaIds || []).includes(spec.after)) return false;
    if (spec.status && t.status !== spec.status) return false;
    return true;
  });
}

export function findTasks(report, spec) {
  return report.tasks.filter((t) => {
    if (spec.type && t.taskType !== spec.type) return false;
    if (spec.speakerId && t.focus?.speakerId !== spec.speakerId) return false;
    if (spec.status && t.status !== spec.status) return false;
    if (spec.after && !(t.deltaIds || []).includes(spec.after)) return false;
    return true;
  });
}

export function tmpOut(prefix = 'mdc-agent-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}
