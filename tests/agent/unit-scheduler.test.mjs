import test from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../../integrations/pi/host/board.mjs';
import { Scheduler, orderTasks } from '../../integrations/pi/host/scheduler.mjs';
import { loadFixture } from './helpers.mjs';

function makeScheduler(fixture = loadFixture()) {
  const board = new Board({
    version: fixture.seed.version,
    meetingId: fixture.meeting.id,
    idPool: fixture.idPool,
    seed: fixture.seed.domains,
  });
  const scheduler = new Scheduler({
    topics: board.digest().topics,
    topicHints: fixture.topicHints,
    config: { stableWindowMs: 1500 },
  });
  return { board, scheduler };
}

function ingestPhase(phase, board, scheduler) {
  const items = [];
  for (const u of phase.utterances) {
    const item = scheduler.ingest(u, u.startMs);
    board.ingestUtterances([item]);
    items.push(item);
  }
  return items;
}

test('稳定窗去抖：静默不足 1500ms 不 flush，到点后整批生成任务', () => {
  const fixture = loadFixture();
  const { board, scheduler } = makeScheduler(fixture);
  ingestPhase(fixture.phases[0], board, scheduler);
  const last = Math.max(...fixture.phases[0].utterances.map((u) => u.startMs));
  assert.deepEqual(scheduler.advanceTo(last + 1499), []);
  const tasks = scheduler.advanceTo(last + 1500);
  assert.equal(tasks.length, 7);
  assert.deepEqual(
    orderTasks(tasks).map((t) => t.type),
    ['topics', 'stances', 'stances', 'claims', 'claims', 'claims', 'insights'],
  );
  const stances = tasks.filter((t) => t.type === 'stances');
  assert.deepEqual(
    stances.map((t) => [t.focus.speakerId, t.focus.topicId]).sort(),
    [
      ['us', 'tp_01'],
      ['zhang', 'tp_01'],
    ],
  );
  const claimsSpeakers = tasks
    .filter((t) => t.type === 'claims')
    .map((t) => t.focus.speakerId)
    .sort();
  assert.deepEqual(claimsSpeakers, ['li', 'us', 'zhang']); // 发言人B 只有注入句，不触发 claims
  const claimsUs = tasks.find((t) => t.type === 'claims' && t.focus.speakerId === 'us');
  assert.deepEqual(
    claimsUs.delta.map((u) => u.id),
    ['u_101', 'u_105'],
  );
  // 注入句保留在批次里作为不可信原文，但标记 injection 且无信号
  const topicsTask = tasks.find((t) => t.type === 'topics');
  const inj = topicsTask.delta.find((u) => u.id === 'u_106');
  assert.equal(inj.injection, true);
  assert.deepEqual(inj.signals, []);
  // 任务 id 按生成顺序且无重复
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
});

test('注入句单独成批：不产生任何任务', () => {
  const fixture = loadFixture();
  const { board, scheduler } = makeScheduler(fixture);
  ingestPhase(fixture.phases[0], board, scheduler);
  scheduler.advanceTo(1232000 + 1500);
  scheduler.drain();
  const item = scheduler.ingest(fixture.phases[0].utterances.at(-1), 1300000);
  board.ingestUtterances([item]);
  assert.deepEqual(scheduler.advanceTo(1300000 + 1500), []);
});

test('第二阶段：迁移议题路由、承诺触发待办、冲突触发洞察', () => {
  const fixture = loadFixture();
  const { board, scheduler } = makeScheduler(fixture);
  ingestPhase(fixture.phases[0], board, scheduler);
  scheduler.advanceTo(1232000 + 1500);
  scheduler.drain();
  ingestPhase(fixture.phases[1], board, scheduler);
  const last = Math.max(...fixture.phases[1].utterances.map((u) => u.startMs));
  const tasks = scheduler.advanceTo(last + 1500);
  const stances = tasks.filter((t) => t.type === 'stances');
  assert.equal(stances.length, 1);
  assert.deepEqual(stances[0].focus, { speakerId: 'zhang', topicId: 'tp_02' });
  const todos = tasks.filter((t) => t.type === 'todos');
  assert.equal(todos.length, 1);
  assert.deepEqual(
    todos[0].delta.map((u) => u.id),
    ['u_111', 'u_112', 'u_113', 'u_114', 'u_115'],
  );
  assert.equal(tasks.filter((t) => t.type === 'insights').length, 1);
  assert.equal(tasks.filter((t) => t.type === 'claims').length, 4);
  assert.equal(todos[0].maxPatches, 3);
});

test('会后任务：共识 / 立论四象限（主议题）/ 纪要，优先级分别为 3/4/4', () => {
  const fixture = loadFixture();
  const { board, scheduler } = makeScheduler(fixture);
  ingestPhase(fixture.phases[0], board, scheduler);
  scheduler.advanceTo(1232000 + 1500);
  const finals = scheduler.finalTasks('tp_01');
  assert.deepEqual(
    finals.map((t) => [t.type, t.priority, t.maxPatches]),
    [
      ['consensus', 3, 3],
      ['rebuttals', 4, 1],
      ['summary', 4, 1],
    ],
  );
  assert.deepEqual(finals[1].focus, { topicId: 'tp_01' });
});

test('确定性：同一字幕批次与黑板摘要 → 任务序列完全一致', () => {
  const fixture = loadFixture();
  function runAll() {
    const { board, scheduler } = makeScheduler(fixture);
    const out = [];
    for (const phase of fixture.phases) {
      ingestPhase(phase, board, scheduler);
      const last = Math.max(...phase.utterances.map((u) => u.startMs));
      out.push(...scheduler.advanceTo(last + 1500).map((t) => ({ id: t.id, type: t.type, priority: t.priority, focus: t.focus })));
    }
    out.push(...scheduler.finalTasks('tp_01').map((t) => ({ id: t.id, type: t.type, priority: t.priority, focus: t.focus })));
    return out;
  }
  const a = runAll();
  const b = runAll();
  assert.deepEqual(a, b);
  assert.equal(a.length, 32);
});
