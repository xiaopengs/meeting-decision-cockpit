/* 人物 X 档案（纯逻辑，无 DOM 依赖，可被 Node 直接单测）
 *
 * 设计要点：
 * - 会议不再预设发言人。一份会议里出现哪些说话人，只由「本场声纹簇」和「X 档案声纹库」的匹配结果决定：
 *   命中已录入声纹的档案 → 显示实名与声纹置信度；未命中 → 临时显示「未知发言人 N」，等待用户绑定或新建档案。
 * - 每份 X 档案记录人物身份背景（关系 / 职务 / 单位 / 背景描述）、性格、观点主张与声纹。
 * - 声纹在仿真环境里用 template（声纹模板标识，对应本场声纹簇）表示；真实接入后替换为 192 维 embedding 余弦匹配。
 */

export const XFILE_STORAGE_KEY = 'meeting-cockpit.xfiles.v1';
export const XFILE_RELATIONS = ['我方', '客户方', '竞品', '其他'];

/** 仿真环境里声纹录入默认置信度 */
export const VOICE_ENROLL_CONF = '97.2%';

/** 头像 / 主题配色（与 cockpit.css 的 .av-* / .blk.* 对应） */
export const XFILE_TONES = [
  { avCls: 'av-us', color: '#15171a', frost: 'linear-gradient(180deg,#e6f6ff,#9bd4f6)', dot: '#15171a', frostDot: '#d5efff' },
  { avCls: 'av-zhang', color: '#c3c9cf', frost: 'linear-gradient(180deg,#c3d9ec,#789dbe)', dot: '#c3c9cf', frostDot: '#7f9fbd' },
  { avCls: 'av-li', color: '#8dbdb0', frost: 'linear-gradient(180deg,#b6e4ef,#63b9ce)', dot: '#8dbdb0', frostDot: '#79c6d7' },
  { avCls: 'av-b', color: '#c4b1e9', frost: 'linear-gradient(180deg,#c9d0ff,#8693e6)', dot: '#c4b1e9', frostDot: '#a8b4f2' },
  { avCls: 'av-c', color: '#e9a6bd', frost: 'linear-gradient(180deg,#ffd3e2,#e58cae)', dot: '#e9a6bd', frostDot: '#f0a2c5' },
  { avCls: 'av-d', color: '#9fd3b5', frost: 'linear-gradient(180deg,#c8f0dd,#7fc7a8)', dot: '#9fd3b5', frostDot: '#8fd0b6' },
];

/** 未识别说话人的临时形象（「未知发言人 N」） */
export const UNKNOWN_IDENTITY = {
  av: '?',
  avCls: 'av-unknown',
  color: '#b8c0c8',
  frost: 'linear-gradient(180deg,#dfe3e7,#a7b0b8)',
  dot: '#b8c0c8',
  frostDot: '#9aa4ad',
};

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** 解析标签列表（性格）：支持数组或字符串，按 、，,;；/ 与换行切分，去重并限量 */
export function parseTagList(raw, max = 12, maxLen = 16) {
  const parts = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[、，,;；/\n]+/);
  const out = [];
  for (const p of parts) {
    const t = str(p).slice(0, maxLen);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** 解析观点主张：按换行或分号切分（保留条目内部的顿号/逗号），去重并限量 */
export function parseViewpoints(raw, max = 12, maxLen = 60) {
  const parts = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[\n;；]+/);
  const out = [];
  for (const p of parts) {
    const t = str(p).slice(0, maxLen);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** 归一化档案输入（表单 → 可存储结构） */
export function normalizeXFileInput(raw) {
  const r = raw || {};
  return {
    name: str(r.name).slice(0, 20),
    relation: XFILE_RELATIONS.includes(r.relation) ? r.relation : '客户方',
    role: str(r.role).slice(0, 30),
    org: str(r.org).slice(0, 30),
    background: str(r.background).slice(0, 300),
    personality: parseTagList(r.personality),
    viewpoints: parseViewpoints(r.viewpoints),
  };
}

/** 校验档案输入：返回字段级错误（空对象表示通过） */
export function validateXFileInput(raw) {
  const v = normalizeXFileInput(raw);
  const errors = {};
  /* 用原始输入校验长度，避免被 normalize 截断后漏判 */
  const nameLen = Array.from(str((raw || {}).name)).length;
  if (nameLen === 0) errors.name = '请输入姓名';
  else if (nameLen < 2) errors.name = '姓名至少 2 个字';
  else if (nameLen > 20) errors.name = '姓名不能超过 20 个字';
  if (!XFILE_RELATIONS.includes((raw || {}).relation)) errors.relation = '请选择人物关系';
  return errors;
}

/** 为档案分配头像配色：我方固定 0，竞品固定 3，客户方 1/2 交替，其他 4/5 交替 */
export function nextTone(relation, existing = []) {
  const same = (existing || []).filter((p) => p && p.relation === relation).length;
  if (relation === '我方') return 0;
  if (relation === '竞品') return 3;
  if (relation === '客户方') return same % 2 === 0 ? 1 : 2;
  return same % 2 === 0 ? 4 : 5;
}

/** 新建档案记录（不含声纹；声纹由 enrollXFileVoice 单独录入） */
export function createXFile(raw, options = {}) {
  const v = normalizeXFileInput(raw);
  const now = options.now || Date.now();
  const id = options.id || `xf-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const tone = typeof options.tone === 'number' ? ((options.tone % 6) + 6) % 6 : nextTone(v.relation, options.existing || []);
  return { id, ...v, voice: null, tone, createdAt: now, updatedAt: now };
}

/** 归一化已存储记录（容错：字段缺失回退默认、非法类型丢弃） */
export function normalizeXFileRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = str(raw.id);
  const name = str(raw.name).slice(0, 20);
  if (!id || !name) return null;
  const v = normalizeXFileInput(raw);
  const voiceRaw = raw.voice && typeof raw.voice === 'object' ? raw.voice : null;
  const voice = voiceRaw && voiceRaw.enrolled
    ? {
        enrolled: true,
        samples: Math.max(1, Number(voiceRaw.samples) || 1),
        conf: str(voiceRaw.conf) || VOICE_ENROLL_CONF,
        template: str(voiceRaw.template) || null,
        updatedAt: Number(voiceRaw.updatedAt) || Number(raw.updatedAt) || 0,
      }
    : null;
  const tone = Number.isInteger(raw.tone) && raw.tone >= 0 && raw.tone < 6 ? raw.tone : nextTone(v.relation, []);
  return {
    id,
    ...v,
    relation: XFILE_RELATIONS.includes(raw.relation) ? raw.relation : '客户方',
    voice,
    tone,
    createdAt: Number(raw.createdAt) || 0,
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

/** 从 localStorage 读取档案库（损坏条目丢弃、异常时返回空数组） */
export function loadXFiles(storage) {
  let store = storage;
  if (!store) {
    try {
      store = typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      store = null;
    }
  }
  if (!store) return [];
  try {
    const raw = store.getItem(XFILE_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map(normalizeXFileRecord).filter(Boolean);
  } catch {
    return [];
  }
}

/** 写入 localStorage（不可用时静默降级） */
export function saveXFiles(list, storage) {
  let store = storage;
  if (!store) {
    try {
      store = typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      store = null;
    }
  }
  if (!store) return false;
  try {
    store.setItem(XFILE_STORAGE_KEY, JSON.stringify(list || []));
    return true;
  } catch {
    return false;
  }
}

/** 新增或更新档案（按 id 覆盖；不存在则追加到末尾），不修改入参 */
export function upsertXFile(list, record) {
  const cur = list || [];
  const idx = cur.findIndex((p) => p.id === record.id);
  if (idx === -1) return [...cur, record];
  const next = cur.slice();
  next[idx] = record;
  return next;
}

/** 删除档案，不修改入参 */
export function deleteXFile(list, id) {
  return (list || []).filter((p) => p.id !== id);
}

/**
 * 录入 / 更新声纹：样本数 +1。
 * template 为声纹模板标识（对应本场声纹簇）：绑定未知发言人时传入簇 id；在档案里直接录入时保留原模板或使用档案自身模板。
 */
export function enrollXFileVoice(record, options = {}) {
  if (!record) return record;
  const prev = record.voice;
  const now = options.now || Date.now();
  const template = options.template !== undefined ? options.template : prev && prev.template ? prev.template : null;
  return {
    ...record,
    voice: {
      enrolled: true,
      samples: (prev && prev.samples ? prev.samples : 0) + 1,
      conf: options.conf || (prev && prev.conf) || VOICE_ENROLL_CONF,
      template,
      updatedAt: now,
    },
    updatedAt: now,
  };
}

/** 声纹状态文案 */
export function xfileVoiceLabel(record) {
  const v = record && record.voice;
  if (!v || !v.enrolled) return '未录入声纹';
  return `已录入声纹 · ${v.samples} 段样本 · ${v.conf}`;
}

/** 头像字符：姓名首字（中文取首字，英文取首字母大写） */
export function xfileAvatarChar(name) {
  const chars = Array.from(str(name));
  if (!chars.length) return '?';
  return chars[0].toUpperCase();
}

/** 档案 → 本场发言人对象（命中声纹时） */
export function speakerFromXFile(profile, clusterId) {
  const tone = XFILE_TONES[(Number(profile.tone) || 0) % 6];
  return {
    id: clusterId,
    profileId: profile.id,
    name: profile.name,
    title: profile.relation === '我方' ? `我方 · ${profile.name}` : profile.name,
    av: xfileAvatarChar(profile.name),
    avCls: tone.avCls,
    color: tone.color,
    frost: tone.frost,
    dot: tone.dot,
    frostDot: tone.frostDot,
    conf: (profile.voice && profile.voice.conf) || '95%',
    role: profile.role || profile.relation,
    relation: profile.relation,
    bound: true,
    unknown: false,
  };
}

/** 未命中声纹的声纹簇 → 「未知发言人 N」 */
export function unknownSpeaker(clusterId, index) {
  const name = `未知发言人 ${index}`;
  return {
    id: clusterId,
    profileId: null,
    name,
    title: name,
    av: UNKNOWN_IDENTITY.av,
    avCls: UNKNOWN_IDENTITY.avCls,
    color: UNKNOWN_IDENTITY.color,
    frost: UNKNOWN_IDENTITY.frost,
    dot: UNKNOWN_IDENTITY.dot,
    frostDot: UNKNOWN_IDENTITY.frostDot,
    conf: '—',
    role: '待建档 · 声纹未匹配',
    relation: '',
    bound: false,
    unknown: true,
  };
}

/** 从本场时间轴/字幕列里按出现顺序取声纹簇 id（segs 的发言人 id） */
export function clusterOrderFromCols(cols) {
  const out = [];
  (cols || []).forEach((c) => {
    ((c && c.segs) || []).forEach((seg) => {
      const id = seg && seg[0];
      if (id && !out.includes(id)) out.push(id);
    });
  });
  return out;
}

/**
 * 本场发言人注册表 = X 档案声纹匹配结果 + 未匹配的临时「未知发言人 N」。
 * 不再有预设发言人：没有声纹簇就没有发言人；没有任何已录入声纹的档案时，全部声纹簇都是未知发言人。
 */
export function buildSessionSpeakers(profiles, clusterIds) {
  const registry = {};
  const order = [];
  let unknownSeq = 0;
  (clusterIds || []).forEach((id) => {
    if (!id || registry[id]) return;
    const hit = (profiles || []).find((p) => p && p.voice && p.voice.enrolled && p.voice.template === id);
    if (hit) {
      registry[id] = speakerFromXFile(hit, id);
    } else {
      unknownSeq += 1;
      registry[id] = unknownSpeaker(id, unknownSeq);
    }
    order.push(id);
  });
  return { registry, order };
}

/** 演示模式专用的示例 X 档案（不写入用户档案库；退出演示即丢弃） */
export const DEMO_XFILES = [
  {
    id: 'demo-lin',
    name: '林知远',
    relation: '我方',
    role: '我方 · 主讲',
    org: '我方团队',
    background: '我方商务与技术总负责人，本次 Q3 ERP 重构项目的主讲人，对报价底线与交付范围有最终决定权。',
    personality: ['稳健', '数据驱动', '守价坚定'],
    viewpoints: ['首年预算不低于 180 万，不降价换范围', '范围与价格分开谈，先对清单再谈总价', '三期迁移不进首期，可用分期交付换让价空间'],
    voice: { enrolled: true, samples: 3, conf: '99%', template: 'us', updatedAt: 0 },
    tone: 0,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'demo-zhang',
    name: '张明远',
    relation: '客户方',
    role: '客户方 · 决策人',
    org: '华辰制造',
    background: '华辰制造信息化分管副总，本轮采购的最终决策人；对上线时间极其敏感，习惯用竞品报价压价。',
    personality: ['结果导向', '时间敏感', '强势压价'],
    viewpoints: ['9 月底核心报表必须上线，时间不能再让', '按总价比价：竞品 140 万全包', '先定范围，价格下周再谈一轮'],
    voice: { enrolled: true, samples: 2, conf: '94%', template: 'zhang', updatedAt: 0 },
    tone: 1,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'demo-li',
    name: '李敏',
    relation: '客户方',
    role: '客户方 · 架构师',
    org: '华辰制造',
    background: '华辰制造信息架构师，负责老 ERP 数据迁移与技术评审，最清楚历史脏数据的量级和迁移风险。',
    personality: ['谨慎', '重实施细节', '风险意识强'],
    viewpoints: ['分阶段灰度更稳妥，一期先上核心报表', '老 ERP 脏数据量级尚未评估，需要一天时间', '历史遗留字段迁移清单要在上线前确认'],
    voice: { enrolled: true, samples: 2, conf: '97%', template: 'li', updatedAt: 0 },
    tone: 2,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'demo-wang',
    name: '王蕾',
    relation: '竞品',
    role: '竞品 · 市场总监',
    org: '竞品厂商',
    background: '竞品厂商对接人，主推 140 万全包方案（含三期迁移）；档案已建立但尚未录入声纹，会议中会以「未知发言人」出现。',
    personality: ['进攻性强', '善用价格锚点'],
    viewpoints: ['140 万包含三期迁移，签约两周即可启动', '用低价全包锚定客户预算上限'],
    voice: null,
    tone: 3,
    createdAt: 0,
    updatedAt: 0,
  },
];

/** 演示档案深拷贝（演示中绑定 / 录入只改副本，不污染常量与用户档案库） */
export function cloneDemoXFiles() {
  return DEMO_XFILES.map((p) => ({
    ...p,
    personality: p.personality.slice(),
    viewpoints: p.viewpoints.slice(),
    voice: p.voice ? { ...p.voice } : null,
  }));
}
