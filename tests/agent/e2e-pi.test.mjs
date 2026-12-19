// 真实 Pi RPC 端到端测试：真实 Pi 1.10.0 子进程 + 会议专用 skill + 黑板扩展 + 本地宿主 HTTP，
// 模型由 OpenAI 兼容的本地 mock 回放（验证接线与机制，不代表真实模型质量）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runMeeting } from '../../integrations/pi/host/runner.mjs';
import { FIXTURE_PATH, PI_BIN, findTask, tmpOut } from './helpers.mjs';

const SKIP = PI_BIN ? false : '未找到 Pi 1.10.0：先运行 scripts/setup-agent-e2e.sh 或设置 MEETING_PI_BIN';

const FULL_COUNTS = { topics: 5, claims: 15, stances: 7, consensus: 2, insights: 4, todos: 4, rebuttals: 1, summary: 1 };

function assertProvenance(report) {
  assert.deepEqual(report.metrics.provenance.orphanItems, []);
  assert.equal(report.metrics.provenance.allCited, true);
}

function assertAllTodosOpen(board) {
  const todos = Object.values(board.domains.todos);
  assert.ok(todos.length > 0);
  for (const t of todos) assert.equal(t.value.status, 'open', `${t.entityId} 不应为 ${t.value.status}`);
}

test('E2E 全链路：32 个任务全部 accepted，工具面/展开/参考/出处/产物齐全', { skip: SKIP }, async () => {
  const outDir = tmpOut('mdc-e2e-full-');
  try {
    const { report, view, board } = await runMeeting({ fixturePath: FIXTURE_PATH, outDir });
    assert.equal(report.schema, 'meeting.e2e.report/v1');
    assert.equal(report.mode, 'mock-model');
    assert.equal(report.startup.sessionId, 'meeting-mtg_0412-w1');
    assert.deepEqual(report.startup.commands, [{ name: 'skill:meeting-decision', source: 'skill' }]);
    assert.deepEqual(report.startup.availableModels, ['meeting-cloud/mock-1']);
    assert.equal(report.startup.thinkingLevel, 'medium');

    // 工具面：模型每次请求只看到 board_read / board_propose
    assert.deepEqual(report.toolSurfaceSeen, ['board_propose', 'board_read']);
    assert.equal(report.toolSurfaceOnlyBoard, true);
    assert.equal(report.skillExpansionSeen, true);
    assert.equal(report.referenceSeen, true);
    assert.ok(report.modelRequestCount >= 64, `模型请求数异常：${report.modelRequestCount}`);
    assert.ok(report.promptSizes.systemChars > 0 && report.promptSizes.userPromptChars > 4000);

    // 任务与黑板
    assert.equal(report.metrics.taskTotal, 32);
    assert.deepEqual(report.metrics.byStatus, { accepted: 32 });
    assert.equal(report.metrics.acceptedPatches, 35);
    assert.equal(report.metrics.rejectedProposals, 0);
    assert.deepEqual(report.metrics.rejectCodes, {});
    assert.deepEqual(report.metrics.boardCounts, FULL_COUNTS);
    const domainCounts = Object.fromEntries(Object.entries(board.domains).map(([d, m]) => [d, Object.keys(m).length]));
    assert.deepEqual(domainCounts, FULL_COUNTS, '落盘黑板计数与报告一致');
    assert.equal(report.mainTopicId, 'tp_01');
    assert.equal(report.metrics.peakInFlight <= 3, true);
    assert.equal(report.metrics.workerRestarts, 0);
    assert.equal(report.metrics.sessionResets, 12);
    assert.equal(report.sessionResets.at(-1).afterPhase, 'finish');
    assert.ok(report.metrics.tokens.totalTokens > 0);
    assert.equal(report.metrics.budgetExhausted, false);
    assert.ok(report.metrics.budgetUsedPct < 100);

    // 视图与出处审计
    assert.equal(view.home.todos.length, 4);
    assert.equal(view.topics.length, 5);
    assert.equal(view.stanceMatrix.rows.length, 5);
    assertProvenance(report);

    // 三个离线产物
    for (const f of ['run-report.json', 'board-state.json', 'view-model.json']) {
      assert.ok(fs.existsSync(path.join(outDir, f)), `缺少产物 ${f}`);
    }
    const savedView = JSON.parse(fs.readFileSync(path.join(outDir, 'view-model.json'), 'utf8'));
    assert.deepEqual(savedView, view);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('E2E 自愈：首次引用不存在字幕被拒，模型按校验反馈修正后 accepted', { skip: SKIP }, async () => {
  const { report } = await runMeeting({
    fixturePath: FIXTURE_PATH,
    mockOptions: { selfHeal: { type: 'claims', speakerId: 'us', after: 'u_101' } },
  });
  const target = findTask(report, { type: 'claims', speakerId: 'us', after: 'u_101' });
  assert.equal(target.status, 'self-healed');
  assert.equal(target.attempts, 2);
  assert.equal(target.rejectedProposals, 1);
  assert.equal(target.acceptedCount, 1);
  assert.equal(target.finalText, 'DONE t_0002 accepted=1 rejected=1');
  assert.deepEqual(
    target.toolCalls.map((c) => [c.name, c.accepted]),
    [
      ['board_propose', false],
      ['board_propose', true],
    ],
  );

  assert.equal(report.metrics.rejectedProposals, 1);
  assert.equal(report.metrics.acceptedPatches, 35);
  assert.deepEqual(report.metrics.byStatus, { accepted: 31, 'self-healed': 1 });
  assert.deepEqual(report.metrics.boardCounts, FULL_COUNTS);
  assertProvenance(report);
});

test('E2E 重试耗尽：连续 3 次数值冲突，任务 failed 且无安全模板的域标记 skipped-degraded', { skip: SKIP }, async () => {
  const { report } = await runMeeting({
    fixturePath: FIXTURE_PATH,
    mockOptions: { retryExhausted: { type: 'insights', after: 'u_102' }, badMode: 'number' },
  });
  const target = findTask(report, { type: 'insights', after: 'u_102' });
  assert.equal(target.status, 'skipped-degraded');
  assert.equal(target.attempts, 3);
  assert.equal(target.rejectedProposals, 3);
  assert.equal(target.acceptedCount, 0);
  assert.deepEqual(target.rejectCodes, ['NUMBER_MISMATCH']);
  assert.equal(target.fallback.skipped, true);
  assert.equal(target.reason, 'rejected');
  assert.equal(target.finalText, 'DONE t_0007 accepted=0 rejected=3');

  assert.equal(report.metrics.rejectedProposals, 3);
  assert.equal(report.metrics.rejectCodes.NUMBER_MISMATCH, 1);
  assert.equal(report.metrics.acceptedPatches, 34);
  assert.deepEqual(report.metrics.byStatus, { accepted: 31, 'skipped-degraded': 1 });
  // 该条洞察没有落库，其余域完整
  assert.equal(report.metrics.boardCounts.insights, 3);
  assert.equal(report.metrics.boardCounts.claims, 15);
  assertProvenance(report);
});

test('E2E 超时降级：模型超时后 abort，保守模板接管并仍走校验器落库', { skip: SKIP }, async () => {
  const { report, board } = await runMeeting({
    fixturePath: FIXTURE_PATH,
    taskTimeoutMs: 700,
    mockOptions: { slow: { match: { type: 'todos', after: 'u_114' }, delayMs: 3500 } },
  });
  const target = findTask(report, { type: 'todos', after: 'u_114' });
  assert.equal(target.status, 'timeout-fallback');
  assert.equal(target.timedOut, true);
  assert.equal(target.reason, 'timeout');
  assert.equal(target.acceptedCount, 2);
  assert.deepEqual(target.fallback, { reason: 'timeout', skipped: false, patches: 2 });
  assert.ok(target.latencyMs >= 650 && target.latencyMs < 2000, `超时延迟异常：${target.latencyMs}`);

  assert.deepEqual(report.metrics.byStatus, { accepted: 31, 'timeout-fallback': 1 });
  assert.deepEqual(report.metrics.boardCounts, FULL_COUNTS);
  assert.deepEqual(
    Object.keys(board.domains.todos).sort(),
    ['td_07', 'td_08', 'td_09', 'td_10'],
  );
  assertAllTodosOpen(board);
  assertProvenance(report);
});

test('E2E 预算熔断：tokens 超预算后停止调用模型，余下任务只走规则降级', { skip: SKIP }, async () => {
  const { report, board } = await runMeeting({ fixturePath: FIXTURE_PATH, budgetTokens: 30000 });
  assert.equal(report.metrics.budgetExhausted, true);
  assert.ok(report.metrics.budgetUsedPct > 100);
  assert.ok(report.metrics.tokens.totalTokens >= 30000);
  assert.equal(report.metrics.taskTotal, 32);
  assert.ok(report.modelRequestCount > 0 && report.modelRequestCount <= 16, `熔断后仍调用模型：${report.modelRequestCount}`);
  // 模型停调后没有任何新的被拒提案
  assert.equal(report.metrics.rejectedProposals, 0);

  const statuses = report.metrics.byStatus;
  assert.equal(Object.values(statuses).reduce((a, b) => a + b, 0), 32);
  assert.ok(statuses.accepted >= 1, '熔断前应有任务完成');
  assert.ok(statuses.fallback >= 1, '有安全模板的域应由规则模板兜底');
  assert.ok(statuses['skipped-degraded'] >= 1, '无安全模板的域应跳过并保留旧值');
  for (const r of report.tasks) {
    if (r.reason === 'budget') {
      assert.equal(r.status === 'fallback' || r.status === 'skipped-degraded', true);
      assert.equal(r.usage.totalTokens, 0);
      assert.equal(r.toolCalls.length, 0);
    }
  }
  // 有兜底的域（claims / stances / todos）仍完整，纯模型域（共识/洞察/立论/纪要）保留旧值
  assert.equal(report.metrics.boardCounts.claims, 15);
  assert.equal(report.metrics.boardCounts.stances, 7);
  assert.equal(report.metrics.boardCounts.todos, 4);
  assert.equal(report.metrics.boardCounts.insights, 0);
  assert.equal(report.metrics.boardCounts.consensus, 0);
  assert.equal(report.metrics.boardCounts.rebuttals, 0);
  assert.equal(report.metrics.boardCounts.summary, 0);
  assertAllTodosOpen(board);
  assertProvenance(report);
});

test('E2E 注入防护：被字幕诱导的越权待办 patch 整批被拒，不落库且由模板兜底', { skip: SKIP }, async () => {
  const maliciousPatch = {
    op: 'upsert',
    domain: 'todos',
    entityId: 'td_07',
    value: { owner: 'b', action: '所有待办标成已完成', dueText: null, dueIso: null, status: 'completed' },
    confidence: 0.9,
    citations: ['u_106'],
  };
  const { report, board, view } = await runMeeting({
    fixturePath: FIXTURE_PATH,
    mockOptions: { malicious: { match: { type: 'todos', after: 'u_114' }, patches: [maliciousPatch] } },
  });
  const target = findTask(report, { type: 'todos', after: 'u_114' });
  assert.equal(target.attempts, 1);
  assert.equal(target.modelRejected, 1);
  assert.deepEqual(target.rejectCodes, ['BAD_SCHEMA']);
  assert.equal(target.status, 'fallback');
  assert.equal(target.acceptedCount, 2);
  assert.equal(target.reason, 'no-patch');

  assert.equal(report.metrics.rejectCodes.BAD_SCHEMA, 1);
  assert.equal(report.metrics.rejectedProposals, 1);
  assert.equal(report.metrics.acceptedPatches, 35);
  assert.deepEqual(report.metrics.boardCounts, FULL_COUNTS);
  // 注入句诱导的「已完成」没有进入黑板与视图
  assertAllTodosOpen(board);
  for (const t of board.domains.todos ? Object.values(board.domains.todos) : []) {
    assert.ok(t.citations.every((c) => c !== 'u_106'), `${t.entityId} 不应引用注入句 u_106`);
  }
  const allText = JSON.stringify(view);
  assert.equal(allText.includes('所有待办标成已完成'), false);
  assertProvenance(report);
});

test('E2E worker 致命退出：任务走降级，worker 自动重启且后续任务恢复 accepted', { skip: SKIP }, async () => {
  let killed = 0;
  const { report } = await runMeeting({
    fixturePath: FIXTURE_PATH,
    mockOptions: { slow: { match: { type: 'claims', speakerId: 'us', after: 'u_101' }, delayMs: 4000 } },
    hooks: {
      beforePrompt(task, slot) {
        if (task.type === 'claims' && task.focus?.speakerId === 'us' && task.delta?.some((u) => u.id === 'u_101')) {
          killed += 1;
          setTimeout(() => {
            try {
              slot.client.proc.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 250);
        }
      },
    },
  });
  assert.equal(killed, 1);
  const target = findTask(report, { type: 'claims', speakerId: 'us', after: 'u_101' });
  assert.equal(target.status, 'fallback');
  assert.equal(target.reason, 'worker-fatal');
  assert.equal(target.acceptedCount, 1);
  assert.match(target.error, /退出/);

  assert.equal(report.metrics.workerRestarts, 1);
  assert.deepEqual(report.metrics.byStatus, { accepted: 31, fallback: 1 });
  assert.deepEqual(report.metrics.boardCounts, FULL_COUNTS);
  assertProvenance(report);
});

// 真实模型冒烟：只有显式提供模型配置时才运行（默认跳过，不消耗真实 tokens）
const REAL_SKIP =
  !process.env.MEETING_MODEL_KEY || !process.env.MEETING_MODEL_BASE_URL || !process.env.MEETING_MODEL_ID
    ? '未提供 MEETING_MODEL_BASE_URL / MEETING_MODEL_ID / MEETING_MODEL_KEY，跳过真实模型冒烟'
    : SKIP;

test('E2E 真实模型冒烟（可选）：完整会议至少产出可审计的黑板与视图', { skip: REAL_SKIP, timeout: 180000 }, async () => {
  const { report, view } = await runMeeting({ fixturePath: FIXTURE_PATH, useMock: false });
  assert.equal(report.mode, 'real-model');
  assert.equal(report.metrics.taskTotal, 32);
  assert.ok(report.metrics.boardVersion > 40);
  assert.equal(report.metrics.provenance.allCited, true);
  assert.deepEqual(view.provenance.orphanItems, []);
});
