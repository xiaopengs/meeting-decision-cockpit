// 降级链：模型超时 / 预算耗尽 / 子进程异常时，仅用规则模板对少数域做保守抽取；
// 没有安全模板的域保持旧值，由宿主标记「待更新」（skipped）。
// 所有降级 patch 仍走 board_propose → 校验器 → 黑板，不绕开单一写入者。

const NOTE_MAX = 60;
const clip = (s, n) => Array.from(String(s || '')).slice(0, n).join('');
const firstSentence = (s) => String(s || '').split(/[。；！？\n]/)[0].trim();

function pickUnusedId(task, domain, poolKey, board) {
  const pool = task.envelope?.digest?.ids?.[poolKey] || [];
  for (const id of pool) {
    if (!board.domains[domain]?.[id]) return id;
  }
  return null;
}

const DUE_RE = /(?:下{0,2}周[一二三四五六日天]|周[一二三四五六日天]|明天|今天|月底)前?/;

function fallbackTodo(task, board, reason) {
  const patches = [];
  const used = new Set(Object.keys(board.domains.todos || {}));
  const pool = task.envelope?.digest?.ids?.todo || [];
  for (const u of task.delta || []) {
    if (u.injection || !(u.signals || []).includes('commitment')) continue;
    const entityId = pool.find((id) => !used.has(id));
    if (!entityId) break;
    used.add(entityId);
    const dueText = (u.text.match(DUE_RE) || [null])[0];
    let action = u.text
      .replace(/^我们?(?:这边)?/, '')
      .replace(/^(?:下{0,2}周[一二三四五六日天]|周[一二三四五六日天]|明天|今天|月底)前?/, '')
      .replace(/^来/, '')
      .trim();
    action = clip(firstSentence(action).replace(/[，,。；;].*$/, ''), 36);
    if (!action) continue;
    patches.push({
      op: 'upsert',
      domain: 'todos',
      entityId,
      value: { owner: u.speakerId, action, dueText, dueIso: null, status: 'open' },
      confidence: 0.58,
      citations: [u.id],
      note: clip(`降级：规则模板抽取（${reason}）`, NOTE_MAX),
    });
    if (patches.length >= 2) break;
  }
  return patches;
}

function fallbackClaim(task, board, reason) {
  const u = (task.delta || []).find((x) => !x.injection && (x.signals || []).length > 0);
  if (!u) return [];
  const entityId = pickUnusedId(task, 'claims', 'claim', board);
  const topicId = task.envelope?.digest?.topics?.[0]?.id;
  if (!entityId || !topicId) return [];
  const signals = u.signals || [];
  let attitude = 'neutral';
  if (signals.includes('decision') && !signals.includes('disagreement')) attitude = 'supportive';
  else if (signals.includes('disagreement')) attitude = 'opposed';
  const claim = clip(firstSentence(u.text), 48);
  return [
    {
      op: 'upsert',
      domain: 'claims',
      entityId,
      value: { speakerId: u.speakerId, topicId, claim, attitude, turnId: u.id },
      confidence: 0.55,
      citations: [u.id],
      note: clip(`降级：规则模板抽取（${reason}）`, NOTE_MAX),
    },
  ];
}

function fallbackStance(task, board, reason) {
  const { speakerId, topicId } = task.focus || {};
  if (!speakerId || !topicId) return [];
  const mine = (task.delta || []).filter((u) => u.speakerId === speakerId && !u.injection);
  const u = mine.find((x) => (x.signals || []).includes('decision')) || mine[0];
  if (!u) return [];
  const negative = /不同意|反对|不能|不行|不让|压到|冲突|最多|封顶|重新上会|超出/.test(u.text);
  const score = negative ? -0.5 : 0.5;
  const label = negative ? '偏反对' : '偏支持';
  const existing = (task.envelope?.digest?.stanceBrief || []).find((s) => s.topicId === topicId && s.speakerId === speakerId);
  const changed = !existing || existing.score === null || Math.abs(Number(existing.score) - score) >= 0.15;
  return [
    {
      op: 'upsert',
      domain: 'stances',
      entityId: `${topicId}:${speakerId}`,
      value: { score, label, proposal: clip(firstSentence(u.text), 30), changed },
      confidence: 0.56,
      citations: [u.id],
      note: clip(`降级：规则模板抽取（${reason}）`, NOTE_MAX),
    },
  ];
}

/**
 * @returns {{skipped: boolean, patches: Array, reason: string}}
 */
export function buildFallbackPatches(task, runtime, reason = 'model-unavailable') {
  const board = runtime.board;
  let patches = [];
  if (task.type === 'todos') patches = fallbackTodo(task, board, reason);
  else if (task.type === 'claims') patches = fallbackClaim(task, board, reason);
  else if (task.type === 'stances') patches = fallbackStance(task, board, reason);
  else return { skipped: true, patches: [], reason: 'no-safe-template' };
  if (!patches.length) return { skipped: true, patches: [], reason: 'no-template-match' };
  return { skipped: false, patches, reason };
}
