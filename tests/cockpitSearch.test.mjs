// 全局搜索纯逻辑测试 —— 直接测 React 应用使用的 src/core/cockpitSearch.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  historyLineText,
  lineMatches,
  matchesAny,
  matchesText,
  meetingCardText,
  meetingMatches,
  normalizeQuery,
  speakerIdsInMeeting,
  visibleLines,
  visibleMeetings,
} from '../src/core/cockpitSearch.js';
import { SPEAKERS, speakerById } from '../src/core/speakerRegistry.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataTs = fs.readFileSync(path.join(projectRoot, 'src/cockpit/data.ts'), 'utf-8');
function readTsConst(name) {
  const re = new RegExp(`export const ${name}(?::[^=]+)? = (\\[[\\s\\S]*?\\]);`);
  const m = dataTs.match(re);
  assert.ok(m, `data.ts 中未找到常量 ${name}`);
  return JSON.parse(m[1]);
}
const HISTORY = readTsConst('HISTORY');
const INSIGHTS = readTsConst('INSIGHTS');
const ARGUE = readTsConst('ARGUE');
const ORDER = ['us', 'zhang', 'li', 'b'];
const nameOf = (who) => speakerById(SPEAKERS, ORDER, who).name;
const displayName = (who) => {
  const sp = speakerById(SPEAKERS, ORDER, who);
  return sp.id === 'us' ? '我方 · 林知远' : sp.name;
};

test('normalizeQuery / matchesText：去空白、忽略大小写、空查询全部命中', () => {
  assert.equal(normalizeQuery('  回滚 '), '回滚');
  assert.equal(normalizeQuery(null), '');
  assert.equal(matchesText('报价里包含 48 小时回滚和书面 SLA', '回滚'), true);
  assert.equal(matchesText('报价里包含 48 小时回滚和书面 SLA', 'sla'), true, '英文应忽略大小写');
  assert.equal(matchesText('报价里包含 48 小时回滚和书面 SLA', '   SLA  '), true);
  assert.equal(matchesText('任何文本', ''), true);
  assert.equal(matchesText('任何文本', '   '), true);
  assert.equal(matchesText('任何文本', '不存在的词'), false);
  assert.equal(matchesAny(['标题', '  123 '], '123'), true);
  assert.equal(matchesAny(['标题', '内容'], '缺失'), false);
});

test('历史会议卡片文本包含标题、日期、标签与全部发言内容', () => {
  const h2 = HISTORY.find((m) => m.id === 'h2');
  const text = meetingCardText(h2);
  assert.ok(text.includes('技术架构与回滚方案评审'));
  assert.ok(text.includes('2026-12-16'));
  assert.ok(text.includes('技术评审'));
  assert.ok(text.includes('回滚演练方案'));
  assert.equal(meetingMatches(h2, '回滚'), true);
  assert.equal(meetingMatches(h2, '需求澄清'), false);
});

test('搜索「回滚」：命中 h2 与 h4 两场会议，其余两场不可见', () => {
  const ids = visibleMeetings(HISTORY, '回滚').map((m) => m.id);
  assert.deepEqual(ids, ['h2', 'h4']);
  assert.equal(visibleMeetings(HISTORY, '').length, 4);
  assert.equal(visibleMeetings(HISTORY, '不存在的关键词').length, 0);
});

test('搜索「回滚」：h2 的 6 条发言中 5 条命中，h4 的 5 条中 1 条命中', () => {
  const h2 = HISTORY.find((m) => m.id === 'h2');
  const lines2 = visibleLines(h2, '回滚', nameOf);
  assert.equal(lines2.length, 5);
  assert.ok(lines2.every((l) => l.text.includes('回滚')));

  const h4 = HISTORY.find((m) => m.id === 'h4');
  const lines4 = visibleLines(h4, '回滚', nameOf);
  assert.equal(lines4.length, 1);
  assert.ok(lines4[0].text.includes('48 小时回滚'));
});

test('发言记录搜索可匹配发言人名（含「我方 · 林知远」显示名）与时间', () => {
  const h1 = HISTORY.find((m) => m.id === 'h1');
  const byUs = visibleLines(h1, '林知远', displayName);
  assert.ok(byUs.length >= 1);
  assert.ok(byUs.every((l) => l.who === 'us'));
  const byTime = visibleLines(h1, '10:08', displayName);
  assert.equal(byTime.length, 1);
  assert.equal(byTime[0].who, 'li');
  const byKey = visibleLines(h1, '待办', displayName);
  assert.equal(byKey.length, 1);
  assert.equal(byKey[0].key, '待办');
});

test('lineMatches 与 historyLineText：单条记录字段拼接完整', () => {
  const line = { t: '15:46', who: 'li', text: '理论上 4 小时能回滚，但需要保留旧库只读，停机窗口要预留 48 小时。', key: '关键风险' };
  const text = historyLineText(line, '李敏');
  assert.ok(text.includes('15:46') && text.includes('李敏') && text.includes('关键风险'));
  assert.equal(lineMatches(line, '李敏', '关键风险'), true);
  assert.equal(lineMatches(line, '李敏', '张明远'), false);
  assert.equal(lineMatches(line, '李敏', ''), true);
});

test('speakerIdsInMeeting：按首次出现顺序去重返回参会人', () => {
  const h1 = HISTORY.find((m) => m.id === 'h1');
  assert.deepEqual(speakerIdsInMeeting(h1), ['zhang', 'li', 'us']);
  const h2 = HISTORY.find((m) => m.id === 'h2');
  assert.deepEqual(speakerIdsInMeeting(h2), ['li', 'us', 'b']);
  assert.deepEqual(speakerIdsInMeeting(undefined), []);
});

test('全局搜索覆盖其它面板数据：洞察与立论问题可按同一关键词过滤', () => {
  const insightHits = INSIGHTS.filter((it) => matchesText(`${it.title} ${it.meta} ${it.detail}`, '回滚'));
  assert.ok(insightHits.length >= 1 && insightHits.length < INSIGHTS.length);
  assert.ok(insightHits.some((it) => it.title.includes('回滚')));

  const argueHits = ARGUE.filter((it) =>
    matchesText(`${it.side.no} ${it.side.tag} ${it.side.b} ${it.side.small}`, '预算')
  );
  assert.deepEqual(argueHits.map((it) => it.q), ['1']);

  const allArgue = ARGUE.filter((it) => matchesText(`${it.side.no} ${it.side.tag} ${it.side.b} ${it.side.small}`, ''));
  assert.equal(allArgue.length, 3);
});
