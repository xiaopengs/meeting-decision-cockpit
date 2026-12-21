/* 全局搜索的纯逻辑：统一大小写与空白，供各面板（待办 / 洞察 / 立论 / 立场 / 历史会议）复用 */
export function normalizeQuery(q) {
  return String(q == null ? '' : q).trim().toLowerCase();
}

export function matchesText(text, q) {
  const n = normalizeQuery(q);
  if (!n) return true;
  return String(text == null ? '' : text).toLowerCase().includes(n);
}

export function matchesAny(parts, q) {
  const n = normalizeQuery(q);
  if (!n) return true;
  return parts.some((p) => String(p == null ? '' : p).toLowerCase().includes(n));
}

/** 历史会议卡片可搜索文本：日期 / 标签 / 标题 / 时间 / 发言内容 */
export function meetingCardText(m) {
  return [m.date, m.week, m.fullDate, m.time, m.dur, m.title, m.tag, m.project, m.type, m.asrLabel, m.agentLabel]
    .concat((m.lines || []).map((l) => l.text))
    .join(' ');
}

/** 单条发言记录可搜索文本：时间 / 发言人 / 内容 / 关键句标签 */
export function historyLineText(line, speakerName) {
  return [line.t, speakerName || '', line.text, line.key || ''].join(' ');
}

export function meetingMatches(m, q) {
  return matchesText(meetingCardText(m), q);
}

export function lineMatches(line, speakerName, q) {
  return matchesText(historyLineText(line, speakerName), q);
}

/** 返回命中的会议列表（保持原顺序） */
export function visibleMeetings(meetings, q) {
  return (meetings || []).filter((m) => meetingMatches(m, q));
}

/** 返回某场会议中命中的发言记录（保持时间顺序） */
export function visibleLines(meeting, q, nameOf) {
  if (!meeting) return [];
  const qn = normalizeQuery(q);
  return (meeting.lines || []).filter((l) => lineMatches(l, nameOf ? nameOf(l.who) : '', qn));
}

/** 从发言记录中提取去重后的发言人 id（按首次出现顺序） */
export function speakerIdsInMeeting(meeting) {
  const ids = [];
  ((meeting && meeting.lines) || []).forEach((l) => {
    if (!ids.includes(l.who)) ids.push(l.who);
  });
  return ids;
}
