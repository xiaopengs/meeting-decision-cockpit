import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateFixture } from './helpers.mjs';

test('fixture 契约：32 个任务全部有回放计划且补丁通过校验（无模型静态模拟）', () => {
  const { records, board } = simulateFixture();
  assert.equal(records.length, 32);
  assert.equal(board.version, 72);
  assert.deepEqual(board.counts(), {
    topics: 5,
    claims: 15,
    stances: 7,
    consensus: 2,
    insights: 4,
    todos: 4,
    rebuttals: 1,
    summary: 1,
  });
});

test('视图模型：首页发言分布排除注入句，待办 4 条且均带出处', () => {
  const { view } = simulateFixture();
  const shares = Object.fromEntries(view.home.speakers.map((s) => [s.id, s.turns]));
  assert.deepEqual(shares, { us: 5, zhang: 6, li: 5, b: 3 });
  const sum = view.home.speakers.reduce((a, s) => a + s.share, 0);
  assert.ok(Math.abs(sum - 1) < 0.002, `share 之和 ${sum}`);
  assert.equal(view.home.todos.length, 4);
  assert.deepEqual(
    view.home.todos.map((t) => [t.entityId, t.ownerName, t.dueText, t.status]),
    [
      ['td_07', '林知远', '周五前', 'open'],
      ['td_08', '发言人B', '下周三前', 'open'],
      ['td_09', '林知远', null, 'open'],
      ['td_10', '李敏', '下周一前', 'open'],
    ],
  );
  for (const t of view.home.todos) assert.ok(t.citations.length > 0);
});

test('视图模型：观点立场矩阵（纵轴问题讨论点 × 横轴各方）', () => {
  const { view } = simulateFixture();
  assert.equal(view.stanceMatrix.columns.length, 4);
  assert.equal(view.stanceMatrix.rows.length, 5);
  const row = view.stanceMatrix.rows.find((r) => r.topicId === 'tp_01');
  const cell = (r, sp) => r.cells.find((c) => c.speakerId === sp);
  assert.equal(cell(row, 'us').score, 0.7);
  assert.equal(cell(row, 'us').changed, true);
  assert.equal(cell(row, 'us').proposal, '首年 140 万谈，9 月 30 日写进验收基线');
  assert.equal(cell(row, 'zhang').score, -0.6);
  assert.equal(cell(row, 'zhang').proposal, '首年预算压到 140 万，超出重新上会');
  assert.equal(cell(row, 'li').empty, true); // 李敏在 tp_01 未表态
  assert.equal(cell(row, 'b').empty, true);

  const r2 = view.stanceMatrix.rows.find((r) => r.topicId === 'tp_02');
  assert.equal(cell(r2, 'zhang').score, 0.4);
  assert.equal(cell(r2, 'us').empty, true);

  const r4 = view.stanceMatrix.rows.find((r) => r.topicId === 'tp_04');
  assert.equal(cell(r4, 'zhang').score, 0.6);
  assert.equal(cell(r4, 'b').score, 0.2);
  assert.equal(cell(r4, 'b').label, '中立');

  const r3 = view.stanceMatrix.rows.find((r) => r.topicId === 'tp_03');
  assert.equal(cell(r3, 'us').score, 0.8); // 种子立场未被覆盖
  assert.equal(cell(r3, 'li').score, -0.4);
});

test('视图模型：关键洞察、共识、立论四象限、纪要与出处审计', () => {
  const { view } = simulateFixture();
  assert.equal(view.topics.length, 5);
  assert.equal(view.topics.at(-1).id, 'tp_05');
  assert.equal(view.claims.length, 15);
  assert.deepEqual(
    view.insights.map((i) => [i.entityId, i.kind, i.severity]),
    [
      ['in_09', 'conflict', 'high'],
      ['in_10', 'conflict', 'medium'],
      ['in_11', 'conflict', 'high'],
      ['in_12', 'deadline', 'medium'],
    ],
  );
  assert.equal(view.consensus.length, 2);
  assert.equal(view.consensus[0].kind, 'agreed');
  assert.equal(view.consensus[1].kind, 'disagreement');
  assert.deepEqual(view.summary[0].decisions.length, 2);
  assert.deepEqual(view.summary[0].openItems.length, 1);

  const reb = view.rebuttals[0];
  assert.equal(reb.topicId, 'tp_01');
  assert.equal(reb.ourEntry.headline, '140 万可以谈，9 月 30 日上线不动');
  assert.equal(reb.alternatives[0].who, 'li');
  assert.equal(reb.theirLogic.speakerId, 'zhang');
  assert.equal(reb.loopholes.length, 2);
  assert.deepEqual(view.provenance, { orphanItems: [], allCited: true });
});
