import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_MEETING_KEY,
  MEETING_STORAGE_KEY,
  MEETING_TYPES,
  SEED_MEETING,
  appendCreatedMeeting,
  asrSnapshot,
  agentSnapshot,
  colsToHistoryLines,
  createMeeting,
  fmtDuration,
  loadCreatedMeetings,
  loadCurrentMeetingId,
  meetingEyebrow,
  meetingToHistoryItem,
  normalizeMeetingInput,
  parseParticipants,
  saveCreatedMeetings,
  saveCurrentMeetingId,
  validateMeetingInput,
} from '../src/core/meetingSetup.js';
import { DEFAULT_AGENT_SETTINGS } from '../src/core/agentSettings.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

const INPUT = {
  title: 'Q4 数据中台选型首次沟通会',
  project: 'Q4 数据中台选型',
  type: '需求澄清',
  date: '2026-12-22',
  time: '10:30',
  participants: '林知远，张明远、李敏',
};

test('会议类型与输入归一化：参会人支持逗号 / 顿号 / 分号 / 换行分隔', () => {
  assert.ok(MEETING_TYPES.includes('商务谈判') && MEETING_TYPES.includes('需求澄清'));
  const v = normalizeMeetingInput({ title: '  周会  ', type: '不存在', participants: 'A, B；C\nD' });
  assert.equal(v.title, '周会');
  assert.equal(v.type, '商务谈判');
  assert.deepEqual(v.participants, ['A', 'B', 'C', 'D']);
  assert.deepEqual(parseParticipants('林知远、张明远，李敏'), ['林知远', '张明远', '李敏']);
  assert.deepEqual(parseParticipants([' 甲 ', '', '乙']), ['甲', '乙']);
});

test('validateMeetingInput：标题 / 日期 / 时间 / 参会人校验', () => {
  const empty = validateMeetingInput({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.title);
  assert.ok(empty.errors.date);
  assert.ok(empty.errors.time);

  const bad = validateMeetingInput({ title: 'x', project: 'p'.repeat(31), date: '2026-02-31', time: '25:00', participants: new Array(13).fill('人') });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.title, /2–40/);
  assert.match(bad.errors.project, /30/);
  assert.match(bad.errors.date, /有效/);
  assert.match(bad.errors.time, /HH:mm/);
  assert.match(bad.errors.participants, /12/);

  const good = validateMeetingInput(INPUT);
  assert.equal(good.ok, true);
  assert.deepEqual(good.errors, {});
  assert.deepEqual(good.value.participants, ['林知远', '张明远', '李敏']);
});

test('asrSnapshot / agentSnapshot：保存模型标签但不含任何凭证', () => {
  const local = asrSnapshot({ engine: 'local' });
  assert.equal(local.label, '本地离线 ASR');
  const tc = asrSnapshot({ engine: 'tencent', appId: '1259228442', secretId: 'AKIDabcdefghijklmnop', secretKey: 'supersecretkey123456', model: '16k_zh_large' });
  assert.equal(tc.label, '腾讯云 ASR · 16k_zh_large');
  assert.equal(JSON.stringify(tc).includes('supersecretkey'), false);
  const uni = asrSnapshot({ engine: 'unisound', uniApiKey: 'uni-secret-key', uniModel: 'u2-asr', uniLanguage: 'zh-CN' });
  assert.equal(uni.label, '云知声 ASR · u2-asr · zh-CN');
  assert.equal(JSON.stringify(uni).includes('uni-secret-key'), false);

  const off = agentSnapshot({ enabled: false });
  assert.equal(off.label, '不启用（仅本地规则）');
  const ds = agentSnapshot({ enabled: true, provider: 'deepseek', model: 'deepseek-v4-flash', apiKey: 'sk-1234567890' });
  assert.equal(ds.label, 'DeepSeek 开放平台 · deepseek-v4-flash');
  assert.equal(JSON.stringify(ds).includes('sk-1234567890'), false);
  assert.equal(ds.apiKey, undefined);
});

test('createMeeting：生成的会议记录字段完整、状态为 live、凭证不落库', () => {
  const res = createMeeting(
    INPUT,
    {
      asr: { engine: 'tencent', appId: '1259228442', secretId: 'AKIDabcdefghijklmnop', secretKey: 'supersecretkey123456', model: '16k_zh' },
      agent: { ...DEFAULT_AGENT_SETTINGS, provider: 'llamacpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'qwen3-8b' },
    },
    { now: new Date('2026-12-21T02:00:00Z'), suffix: 'a1b2' }
  );
  assert.equal(res.ok, true);
  const m = res.meeting;
  assert.equal(m.id, 'mtg-20261222-a1b2');
  assert.equal(m.title, INPUT.title);
  assert.equal(m.project, INPUT.project);
  assert.equal(m.type, '需求澄清');
  assert.equal(m.date, '2026-12-22');
  assert.equal(m.week, '周二');
  assert.equal(m.fullDate, '2026年12月22日');
  assert.equal(m.time, '10:30');
  assert.equal(m.status, 'live');
  assert.deepEqual(m.participants, ['林知远', '张明远', '李敏']);
  assert.equal(m.asr.engine, 'tencent');
  assert.equal(m.asr.label, '腾讯云 ASR · 16k_zh');
  assert.equal(m.agent.provider, 'llamacpp');
  assert.equal(m.agent.providerLabel, '本地 llama.cpp（OpenAI 兼容）');
  assert.equal(m.agent.model, 'qwen3-8b');
  assert.deepEqual(m.lines, []);
  const dump = JSON.stringify(m);
  assert.equal(dump.includes('supersecretkey'), false);
  assert.equal(dump.includes('apiKey'), false);
  assert.equal(dump.includes('secretKey'), false);

  const bad = createMeeting({ title: '' }, {}, {});
  assert.equal(bad.ok, false);
  assert.equal(bad.meeting, null);
  assert.ok(bad.errors.title);
});

test('持久化：保存 / 读取 / 追加去重 / 当前会议 id，损坏数据安全回退', () => {
  const store = memoryStorage();
  assert.deepEqual(loadCreatedMeetings(store), []);
  assert.equal(loadCurrentMeetingId(store), '');

  const a = createMeeting(INPUT, { asr: { engine: 'local' }, agent: { enabled: false } }, { suffix: 'aaaa' }).meeting;
  const b = createMeeting({ ...INPUT, title: '第二场会议' }, { asr: { engine: 'local' }, agent: { ...DEFAULT_AGENT_SETTINGS, model: 'x', apiKey: 'sk-12345678' } }, { suffix: 'bbbb' }).meeting;
  let list = saveCreatedMeetings(appendCreatedMeeting([], a), store);
  list = saveCreatedMeetings(appendCreatedMeeting(list, b), store);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, b.id, '新会议排在最前');
  assert.equal(loadCreatedMeetings(store).length, 2);
  assert.equal(loadCreatedMeetings(store)[0].title, '第二场会议');

  /* 同 id 追加应替换而非重复 */
  const replaced = appendCreatedMeeting(list, { ...a, title: '改名后的会议' });
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].title, '改名后的会议');

  saveCurrentMeetingId(a.id, store);
  assert.equal(loadCurrentMeetingId(store), a.id);
  saveCurrentMeetingId('', store);
  assert.equal(loadCurrentMeetingId(store), '');
  assert.equal(store._map.has(CURRENT_MEETING_KEY), false);

  store.setItem(MEETING_STORAGE_KEY, '{not json');
  assert.deepEqual(loadCreatedMeetings(store), []);
  store.setItem(MEETING_STORAGE_KEY, JSON.stringify([{ id: 123 }, { id: 'ok', title: '合法记录', date: '2026-12-22', time: '10:00' }]));
  const loaded = loadCreatedMeetings(store);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'ok');
  assert.equal(loaded[0].status, 'live');
});

test('meetingEyebrow / fmtDuration / colsToHistoryLines / meetingToHistoryItem', () => {
  assert.equal(meetingEyebrow(SEED_MEETING), 'Q3 ERP 重构项目 · 商务与技术终审会');
  assert.equal(
    meetingEyebrow({ id: 'mtg-1', project: 'Q4 数据中台选型', type: '需求澄清', title: '首次沟通会' }),
    'Q4 数据中台选型 · 需求澄清 · 首次沟通会'
  );
  assert.equal(meetingEyebrow({ id: 'mtg-2', project: '', type: '项目例会', title: '周会' }), '项目例会 · 周会');
  assert.equal(fmtDuration(0), '00:00:00');
  assert.equal(fmtDuration(42 * 60 + 31), '00:42:31');

  const lines = colsToHistoryLines([
    { t: '00:00', w: '我方', segs: [['us', 1]], q: '会议已创建' },
    { t: '00:02', w: '张明远', segs: [['zhang', 2]], q: '先看需求范围' },
  ]);
  assert.deepEqual(lines, [
    { t: '00:00', who: 'us', text: '会议已创建' },
    { t: '00:02', who: 'zhang', text: '先看需求范围' },
  ]);

  const m = createMeeting(INPUT, { asr: { engine: 'unisound', uniApiKey: 'uni-secret-key' }, agent: { ...DEFAULT_AGENT_SETTINGS, model: 'deepseek-v4-flash', apiKey: 'sk-12345678' } }, { suffix: 'cccc' }).meeting;
  const item = meetingToHistoryItem(m, lines, 125);
  assert.equal(item.id, m.id);
  assert.equal(item.tag, '进行中');
  assert.equal(item.tagCls, 'tag-mint');
  assert.equal(item.date, '12-22');
  assert.equal(item.week, '周二');
  assert.equal(item.dur, '00:02:05');
  assert.equal(item.asrLabel, '云知声 ASR · u2-asr · zh-CN');
  assert.equal(item.agentLabel, 'DeepSeek 开放平台 · deepseek-v4-flash');
  assert.equal(item.lines.length, 2);
  assert.equal(item.lines[0].who, 'us');
  assert.equal(item.status, 'live');
  assert.equal(meetingToHistoryItem(null), null);
});
