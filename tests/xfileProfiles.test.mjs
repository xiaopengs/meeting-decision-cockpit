// 人物 X 档案与声纹识别纯逻辑测试 —— 直接测 React 应用使用的 src/core/xfileProfiles.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  XFILE_STORAGE_KEY,
  XFILE_RELATIONS,
  VOICE_ENROLL_CONF,
  DEMO_XFILES,
  parseTagList,
  parseViewpoints,
  normalizeXFileInput,
  validateXFileInput,
  nextTone,
  createXFile,
  normalizeXFileRecord,
  loadXFiles,
  saveXFiles,
  upsertXFile,
  deleteXFile,
  enrollXFileVoice,
  xfileVoiceLabel,
  xfileAvatarChar,
  speakerFromXFile,
  unknownSpeaker,
  clusterOrderFromCols,
  buildSessionSpeakers,
  cloneDemoXFiles,
} from '../src/core/xfileProfiles.js';
import { speakerById, speakerOfCol, ARCHIVE_SPEAKERS, SPEAKER_ORDER, SPEAKERS } from '../src/core/speakerRegistry.js';

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    _dump: () => Object.fromEntries(map.entries()),
  };
}

test('档案库初始为空：没有预设人物，也没有预设发言人', () => {
  assert.deepEqual(loadXFiles(memStorage()), []);
  assert.equal(XFILE_RELATIONS.includes('我方') && XFILE_RELATIONS.includes('客户方'), true);
  const empty = buildSessionSpeakers([], []);
  assert.deepEqual(empty, { registry: {}, order: [] });
  assert.deepEqual(clusterOrderFromCols([]), []);
  assert.deepEqual(clusterOrderFromCols(null), []);
});

test('档案库损坏容错：非 JSON / 非数组 / 含无效条目', () => {
  assert.deepEqual(loadXFiles(memStorage({ [XFILE_STORAGE_KEY]: '{bad json' })), []);
  assert.deepEqual(loadXFiles(memStorage({ [XFILE_STORAGE_KEY]: '{"a":1}' })), []);
  const mixed = JSON.stringify([{ id: 'x1', name: '陈工', relation: '客户方' }, null, { id: '', name: 'a' }, { name: '无 id' }]);
  const list = loadXFiles(memStorage({ [XFILE_STORAGE_KEY]: mixed }));
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '陈工');
});

test('parseTagList：性格标签按顿号/逗号/分号/斜杠切分，去重、去空、限量', () => {
  assert.deepEqual(parseTagList('稳健、数据驱动, 守价；稳健 / 果断'), ['稳健', '数据驱动', '守价', '果断']);
  assert.deepEqual(parseTagList(['谨慎', '谨慎', ' 风险意识强 ']), ['谨慎', '风险意识强']);
  assert.deepEqual(parseTagList(''), []);
  const many = parseTagList(Array.from({ length: 20 }, (_, i) => `标签${i}`));
  assert.equal(many.length, 12);
  assert.equal(parseTagList('很长的标签名称超过十六个字限制需要被截断')[0].length, 16);
});

test('parseViewpoints：观点主张按换行/分号切分，保留条目内部的逗号与顿号', () => {
  assert.deepEqual(parseViewpoints('首年预算不低于 180 万，不降价换范围\n先对范围，再谈价格；三期不进首期'), [
    '首年预算不低于 180 万，不降价换范围',
    '先对范围，再谈价格',
    '三期不进首期',
  ]);
  assert.deepEqual(parseViewpoints(['A 观点', 'A 观点', ' ']), ['A 观点']);
});

test('validateXFileInput：姓名必填 2–20 字，关系必须合法', () => {
  assert.equal(validateXFileInput({ name: '', relation: '客户方' }).name, '请输入姓名');
  assert.equal(validateXFileInput({ name: '王', relation: '客户方' }).name, '姓名至少 2 个字');
  assert.equal(validateXFileInput({ name: '一二三四五六七八九十一二三四五六七八九十一', relation: '我方' }).name, '姓名不能超过 20 个字');
  assert.equal(validateXFileInput({ name: '王蕾', relation: '路人' }).relation, '请选择人物关系');
  assert.equal(validateXFileInput({ name: '王蕾' }).relation, '请选择人物关系');
  assert.deepEqual(validateXFileInput({ name: '王蕾', relation: '竞品' }), {});
});

test('normalizeXFileInput：截断超长字段并给出默认关系', () => {
  const v = normalizeXFileInput({ name: '  王蕾  ', relation: '不存在', role: 'x'.repeat(50), background: 'b'.repeat(400), personality: '强势、进攻', viewpoints: '低价锚定\n两周上线' });
  assert.equal(v.name, '王蕾');
  assert.equal(v.relation, '客户方');
  assert.equal(v.role.length, 30);
  assert.equal(v.background.length, 300);
  assert.deepEqual(v.personality, ['强势', '进攻']);
  assert.deepEqual(v.viewpoints, ['低价锚定', '两周上线']);
});

test('createXFile：生成档案记录，头像配色按关系分配（我方 0 / 客户方 1,2 / 竞品 3 / 其他 4,5）', () => {
  const a = createXFile({ name: '林知远', relation: '我方' }, { now: 100, id: 'xf-lin' });
  assert.equal(a.id, 'xf-lin');
  assert.equal(a.tone, 0);
  assert.equal(a.voice, null);
  assert.equal(a.createdAt, 100);
  assert.deepEqual(a.personality, []);
  assert.deepEqual(a.viewpoints, []);
  assert.equal(nextTone('客户方', [a]), 1);
  assert.equal(nextTone('客户方', [a, { relation: '客户方' }]), 2);
  assert.equal(nextTone('客户方', [a, { relation: '客户方' }, { relation: '客户方' }]), 1);
  assert.equal(nextTone('竞品', [a]), 3);
  assert.equal(nextTone('其他', []), 4);
  assert.equal(nextTone('其他', [{ relation: '其他' }]), 5);
});

test('持久化：saveXFiles → loadXFiles 往返一致，upsert / delete 不改入参', () => {
  const st = memStorage();
  const p1 = createXFile({ name: '张明远', relation: '客户方', role: '客户方 · 决策人', background: '分管副总', personality: '强势、时间敏感', viewpoints: '9 月底上线\n按总价比价' }, { id: 'xf-zhang', now: 1 });
  const p2 = createXFile({ name: '李敏', relation: '客户方', role: '客户方 · 架构师' }, { id: 'xf-li', now: 2, existing: [p1] });
  assert.equal(p2.tone, 2);
  let list = [];
  list = upsertXFile(list, p1);
  list = upsertXFile(list, p2);
  assert.equal(list.length, 2);
  assert.equal(saveXFiles(list, st), true);
  const loaded = loadXFiles(st);
  assert.deepEqual(loaded, list);
  assert.deepEqual(loaded[0].personality, ['强势', '时间敏感']);
  assert.deepEqual(loaded[0].viewpoints, ['9 月底上线', '按总价比价']);
  /* 更新同 id 覆盖而非追加 */
  const edited = { ...p1, background: '改过的背景' };
  const next = upsertXFile(list, edited);
  assert.equal(next.length, 2);
  assert.equal(next[0].background, '改过的背景');
  assert.equal(list[0].background, '分管副总'); /* 原数组未被修改 */
  const removed = deleteXFile(next, 'xf-li');
  assert.deepEqual(removed.map((p) => p.id), ['xf-zhang']);
  assert.equal(next.length, 2);
});

test('normalizeXFileRecord：非法声纹回退 null，非法 tone 重新按关系分配', () => {
  const rec = normalizeXFileRecord({ id: 'x1', name: '王蕾', relation: '竞品', voice: { enrolled: false, samples: 9 }, tone: 99 });
  assert.equal(rec.voice, null);
  assert.equal(rec.tone, 3);
  assert.equal(rec.relation, '竞品');
  assert.equal(normalizeXFileRecord(null), null);
  assert.equal(normalizeXFileRecord({ id: 'x', name: '' }), null);
  const withVoice = normalizeXFileRecord({ id: 'x2', name: '林知远', relation: '我方', voice: { enrolled: true, samples: 0, conf: '' } });
  assert.equal(withVoice.voice.samples, 1);
  assert.equal(withVoice.voice.conf, VOICE_ENROLL_CONF);
  assert.equal(withVoice.voice.template, null);
});

test('enrollXFileVoice：样本数递增、保留或更新声纹模板，状态文案同步', () => {
  const base = createXFile({ name: '王蕾', relation: '竞品' }, { id: 'xf-w', now: 10 });
  assert.equal(xfileVoiceLabel(base), '未录入声纹');
  const e1 = enrollXFileVoice(base, { template: 'b', now: 20 });
  assert.deepEqual(e1.voice, { enrolled: true, samples: 1, conf: VOICE_ENROLL_CONF, template: 'b', updatedAt: 20 });
  assert.equal(base.voice, null); /* 不修改入参 */
  assert.equal(xfileVoiceLabel(e1), `已录入声纹 · 1 段样本 · ${VOICE_ENROLL_CONF}`);
  const e2 = enrollXFileVoice(e1, { now: 30 });
  assert.equal(e2.voice.samples, 2);
  assert.equal(e2.voice.template, 'b'); /* 默认保留原模板 */
  assert.equal(e2.voice.conf, VOICE_ENROLL_CONF);
  const e3 = enrollXFileVoice(e1, { template: 'us', conf: '98.1%', now: 40 });
  assert.equal(e3.voice.template, 'us');
  assert.equal(e3.voice.conf, '98.1%');
});

test('声纹自动识别：命中已录入声纹的档案 → 实名 + 置信度；未命中 → 未知发言人 N', () => {
  const demo = cloneDemoXFiles();
  const clusters = ['us', 'zhang', 'li', 'b'];
  const { registry, order } = buildSessionSpeakers(demo, clusters);
  assert.deepEqual(order, clusters);
  assert.equal(registry.us.name, '林知远');
  assert.equal(registry.us.conf, '99%');
  assert.equal(registry.us.profileId, 'demo-lin');
  assert.equal(registry.us.unknown, false);
  assert.equal(registry.us.av, '林');
  assert.equal(registry.us.avCls, 'av-us');
  assert.equal(registry.zhang.name, '张明远');
  assert.equal(registry.li.name, '李敏');
  /* 王蕾档案存在但未录入声纹 → b 簇是未识别的「未知发言人 1」 */
  assert.equal(registry.b.unknown, true);
  assert.equal(registry.b.name, '未知发言人 1');
  assert.equal(registry.b.profileId, null);
  assert.equal(registry.b.bound, false);
  assert.equal(registry.b.avCls, 'av-unknown');
  assert.equal(registry.b.role, '待建档 · 声纹未匹配');
});

test('未知发言人按未匹配顺序编号；绑定声纹（template=簇 id）后自动变成实名', () => {
  const demo = cloneDemoXFiles();
  /* 去掉张明远声纹：us 命中，zhang 与 b 未命中 → 未知发言人 1 / 2 */
  const noZhang = demo.map((p) => (p.id === 'demo-zhang' ? { ...p, voice: null } : p));
  const r1 = buildSessionSpeakers(noZhang, ['zhang', 'us', 'b']).registry;
  assert.equal(r1.zhang.name, '未知发言人 1');
  assert.equal(r1.us.name, '林知远');
  assert.equal(r1.b.name, '未知发言人 2');

  /* 把 b 簇声纹录给王蕾（绑定）→ 王蕾被识别，其余不变 */
  const bound = demo.map((p) => (p.id === 'demo-wang' ? enrollXFileVoice(p, { template: 'b' }) : p));
  const r2 = buildSessionSpeakers(bound, ['us', 'zhang', 'li', 'b']).registry;
  assert.equal(r2.b.name, '王蕾');
  assert.equal(r2.b.unknown, false);
  assert.equal(r2.b.profileId, 'demo-wang');
  assert.equal(r2.b.conf, VOICE_ENROLL_CONF);
  assert.equal(r2.b.role, '竞品 · 市场总监');
  assert.equal(r2.us.name, '林知远');
});

test('clusterOrderFromCols：按时间轴里声纹簇首次出现顺序取 order（demo 为 us,zhang,li,b）', () => {
  const cols = [
    { segs: [['zhang', 2], ['us', 1]] },
    { segs: [['us', 2]] },
    { segs: [['li', 2], ['b', 1]] },
    { segs: [['b', 1], ['zhang', 1]] },
  ];
  assert.deepEqual(clusterOrderFromCols(cols), ['zhang', 'us', 'li', 'b']);
});

test('DEMO_XFILES：4 份示例档案，3 份已录入声纹（us/zhang/li），王蕾未录入；clone 深拷贝互不影响', () => {
  assert.equal(DEMO_XFILES.length, 4);
  const enrolled = DEMO_XFILES.filter((p) => p.voice && p.voice.enrolled);
  assert.deepEqual(enrolled.map((p) => p.voice.template), ['us', 'zhang', 'li']);
  const wang = DEMO_XFILES.find((p) => p.name === '王蕾');
  assert.equal(wang.voice, null);
  for (const p of DEMO_XFILES) {
    assert.ok(p.background.length > 10, `${p.name} 需要身份背景`);
    assert.ok(p.personality.length >= 2, `${p.name} 需要性格`);
    assert.ok(p.viewpoints.length >= 2, `${p.name} 需要观点主张`);
  }
  const clone = cloneDemoXFiles();
  clone[0].personality.push('被修改');
  clone[0].voice.conf = '0%';
  assert.equal(DEMO_XFILES[0].personality.includes('被修改'), false);
  assert.equal(DEMO_XFILES[0].voice.conf, '99%');
  assert.notEqual(clone[0].voice, DEMO_XFILES[0].voice);
});

test('speakerFromXFile / unknownSpeaker / xfileAvatarChar：头像与身份字段齐全', () => {
  assert.equal(xfileAvatarChar('林知远'), '林');
  assert.equal(xfileAvatarChar('alice'), 'A');
  assert.equal(xfileAvatarChar(''), '?');
  const sp = speakerFromXFile(cloneDemoXFiles()[0], 'us');
  assert.equal(sp.title, '我方 · 林知远');
  assert.equal(sp.relation, '我方');
  assert.equal(sp.bound, true);
  assert.ok(sp.color && sp.frost && sp.dot && sp.frostDot);
  const uk = unknownSpeaker('x', 3);
  assert.equal(uk.name, '未知发言人 3');
  assert.equal(uk.unknown, true);
});

test('归档兜底：本场没有发言人时，历史会议 / 待办仍可解析出名称与头像，未知 id 不崩溃', () => {
  assert.equal(ARCHIVE_SPEAKERS.zhang.name, '张明远');
  assert.deepEqual(SPEAKER_ORDER, ['us', 'zhang', 'li', 'b']);
  assert.equal(SPEAKERS.us.name, '我方');
  assert.equal(speakerById({}, [], 'zhang').name, '张明远');
  assert.equal(speakerById({}, [], 'us').avCls, 'av-us');
  const missing = speakerById({}, [], 'nobody');
  assert.equal(missing.unknown, true);
  assert.equal(missing.name, '未知发言人');
  /* 本场注册表优先于归档映射 */
  const live = buildSessionSpeakers(cloneDemoXFiles(), ['us']).registry;
  assert.equal(speakerById(live, ['us'], 'us').name, '林知远');
  /* 按列取发言人：以 segs[0][0] 的声纹簇 id 为准（未知发言人绑定后可刷新名称） */
  const bound = cloneDemoXFiles().map((p) => (p.id === 'demo-wang' ? enrollXFileVoice(p, { template: 'b' }) : p));
  const reg = buildSessionSpeakers(bound, ['b']).registry;
  assert.equal(speakerOfCol({ w: '发言人B', segs: [['b', 2]] }, reg, ['b']).name, '王蕾');
});
