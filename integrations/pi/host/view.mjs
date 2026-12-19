// 黑板状态 → 界面视图模型（首页 / 立论策略 / 观点立场矩阵 / 关键洞察 / 待办 / 共识 / 纪要）
// 字段结构对齐原型 prototype/meeting_decision_cockpit.html 的数据形态。

export function buildViewModel(board, meeting) {
  const participants = meeting?.participants || [];
  const nameOf = (id) => participants.find((p) => p.id === id)?.name || id;
  const heard = board.heardUtterances();
  const active = heard.filter((u) => !u.injection);
  const totalTurns = active.length || 1;

  const speakers = participants.map((p) => {
    const count = active.filter((u) => u.speakerId === p.id).length;
    return {
      id: p.id,
      name: p.name,
      role: p.role,
      turns: count,
      share: +(count / totalTurns).toFixed(3),
    };
  });

  const todos = board.domainItems('todos').map((t) => ({
    entityId: t.entityId,
    owner: t.value.owner,
    ownerName: t.value.owner === null ? '待认领' : nameOf(t.value.owner),
    action: t.value.action,
    dueText: t.value.dueText ?? null,
    status: t.value.status,
    citations: t.citations,
    updatedVersion: t.updatedVersion,
  }));

  const topics = board.digest().topics;
  const stanceMatrix = {
    columns: participants.map((p) => ({ id: p.id, name: p.name, role: p.role })),
    rows: topics.map((t) => ({
      topicId: t.id,
      title: t.title,
      question: t.question,
      cells: participants.map((p) => {
        const it = board.domains.stances[`${t.id}:${p.id}`];
        if (!it) return { speakerId: p.id, empty: true };
        return {
          speakerId: p.id,
          empty: false,
          score: it.value.score,
          label: it.value.label,
          proposal: it.value.proposal,
          changed: !!it.value.changed,
          citations: it.citations,
          updatedVersion: it.updatedVersion,
        };
      }),
    })),
  };

  const claims = board
    .domainItems('claims')
    .map((c) => ({ entityId: c.entityId, ...c.value, citations: c.citations, updatedVersion: c.updatedVersion }));

  const consensus = board
    .domainItems('consensus')
    .map((c) => ({ entityId: c.entityId, ...c.value, citations: c.citations }));

  const insights = board
    .domainItems('insights')
    .map((i) => ({ entityId: i.entityId, ...i.value, citations: i.citations, confidence: i.confidence }));

  const rebuttals = board
    .domainItems('rebuttals')
    .map((r) => ({ topicId: r.entityId, ...r.value, citations: r.citations }));

  const summary = board
    .domainItems('summary')
    .map((s) => ({ entityId: s.entityId, ...s.value, citations: s.citations }));

  // 出处审计：除种子条目外，每条入库记录必须至少 1 条真实 utterance 引用
  const orphans = [];
  for (const d of ['claims', 'stances', 'consensus', 'insights', 'todos', 'rebuttals', 'summary']) {
    for (const it of board.domainItems(d)) {
      if (it.note === 'seed') continue;
      if (!it.citations || it.citations.length === 0) orphans.push(`${d}:${it.entityId}`);
      else if (it.citations.some((id) => !board.utterances.has(id))) orphans.push(`${d}:${it.entityId}:bad-citation`);
    }
  }

  return {
    meeting: {
      id: meeting?.id || null,
      title: meeting?.title || '',
      participants,
    },
    version: board.version,
    home: { speakers, todos },
    topics,
    stanceMatrix,
    claims,
    consensus,
    insights,
    rebuttals,
    summary,
    counts: board.counts(),
    provenance: { orphanItems: orphans, allCited: orphans.length === 0 },
  };
}
