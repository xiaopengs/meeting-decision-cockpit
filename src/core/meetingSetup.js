/* 新建会议：输入归一化 / 校验 / 会议档案记录 / 本地持久化 / 历史会议视图适配
 *
 * 设计要点：
 *   - 每场会议由「会议信息 + ASR 快照 + 大模型快照」组成，凭证（SecretKey / API Key）
 *     只保存在全局设置中，绝不写入会议记录
 *   - 新创建的会议初始为 live（进行中），出现在历史会议列表首位，持久化到 localStorage
 *   - 纯函数无 DOM 依赖，可被 tests/meetingSetup.test.mjs 直接单测
 */
import { normalizeAsrSettings } from './asrSettings.js';
import { agentProviderLabel, normalizeAgentSettings } from './agentSettings.js';

export const MEETING_STORAGE_KEY = 'meeting-cockpit.meetings.v1';
export const CURRENT_MEETING_KEY = 'meeting-cockpit.current-meeting.v1';

export const MEETING_TYPES = ['商务谈判', '技术评审', '需求澄清', '项目例会', '方案汇报', '其他'];

export const SEED_MEETING = {
  id: 'seed-demo',
  title: 'Q3 ERP 重构项目 · 商务与技术终审会',
  project: 'Q3 ERP 重构项目',
  type: '商务谈判',
  date: '2026-12-20',
  time: '14:00',
  status: 'seed',
};

const pad2 = (n) => String(n).padStart(2, '0');

export function parseParticipants(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim()).filter(Boolean);
  return String(raw || '')
    .split(/[,，、;；\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function isValidDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTimeStr(s) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
}

export function normalizeMeetingInput(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const type = MEETING_TYPES.includes(r.type) ? r.type : '商务谈判';
  return {
    title: typeof r.title === 'string' ? r.title.trim() : '',
    project: typeof r.project === 'string' ? r.project.trim() : '',
    type,
    date: typeof r.date === 'string' ? r.date.trim() : '',
    time: typeof r.time === 'string' ? r.time.trim() : '',
    participants: parseParticipants(r.participants),
  };
}

export function validateMeetingInput(raw) {
  const v = normalizeMeetingInput(raw);
  const errors = {};
  if (v.title.length < 2) errors.title = '请输入会议标题（2–40 字）';
  else if (v.title.length > 40) errors.title = '会议标题最多 40 字';
  if (v.project.length > 30) errors.project = '项目名称最多 30 字';
  if (v.participants.length > 12) errors.participants = '参会人最多 12 位';
  else if (v.participants.some((p) => p.length > 20)) errors.participants = '单个参会人名称最多 20 字';
  if (!isValidDateStr(v.date)) errors.date = '请选择有效的会议日期';
  if (!isValidTimeStr(v.time)) errors.time = '请填写 HH:mm 格式的开始时间';
  return { ok: Object.keys(errors).length === 0, errors, value: v };
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function dateMeta(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return {
    md: `${pad2(m || 1)}-${pad2(d || 1)}`,
    week: WEEK[dt.getDay()] || '',
    fullDate: `${y}年${m || 1}月${d || 1}日`,
  };
}

/** ASR 配置快照（不含 SecretKey / API Key） */
export function asrSnapshot(raw) {
  const s = normalizeAsrSettings(raw);
  if (s.engine === 'tencent') {
    return {
      engine: 'tencent',
      model: s.model,
      region: s.region,
      label: `腾讯云 ASR · ${s.model}`,
    };
  }
  if (s.engine === 'unisound') {
    return {
      engine: 'unisound',
      model: s.uniModel,
      language: s.uniLanguage,
      label: `云知声 ASR · ${s.uniModel} · ${s.uniLanguage}`,
    };
  }
  return { engine: 'local', model: 'offline', label: '本地离线 ASR' };
}

/** 大模型配置快照（不含 API Key） */
export function agentSnapshot(raw) {
  const a = normalizeAgentSettings(raw);
  if (!a.enabled) {
    return { enabled: false, label: '不启用（仅本地规则）' };
  }
  const providerLabel = agentProviderLabel(a.provider);
  return {
    enabled: true,
    provider: a.provider,
    providerLabel,
    model: a.model,
    baseUrl: a.baseUrl,
    thinking: a.thinking,
    label: `${providerLabel} · ${a.model}`,
  };
}

function shortId(now) {
  return Math.random().toString(36).slice(2, 6) || '0000';
}

/**
 * 创建会议记录：会议信息校验失败时返回 { ok:false, errors }，不抛异常。
 * config: { asr?, agent? }；options: { now?, suffix? }
 */
export function createMeeting(input, config = {}, options = {}) {
  const checked = validateMeetingInput(input);
  if (!checked.ok) return { ok: false, errors: checked.errors, meeting: null };
  const v = checked.value;
  const now = options.now instanceof Date ? options.now : new Date();
  const meta = dateMeta(v.date);
  const suffix = options.suffix || shortId(now);
  const asr = asrSnapshot(config.asr);
  const agent = agentSnapshot(config.agent);
  const meeting = {
    id: `mtg-${v.date.replace(/-/g, '')}-${suffix}`,
    title: v.title,
    project: v.project,
    type: v.type,
    date: v.date,
    week: meta.week,
    fullDate: meta.fullDate,
    time: v.time,
    dur: '00:00:00',
    status: 'live',
    createdAt: now.toISOString(),
    participants: v.participants,
    asr,
    agent,
    lines: [],
  };
  return { ok: true, errors: {}, meeting };
}

export function normalizeMeetingRecord(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
  const date = isValidDateStr(raw.date) ? raw.date : '2026-01-01';
  const meta = dateMeta(date);
  const asr = raw.asr && typeof raw.asr === 'object' ? raw.asr : asrSnapshot(null);
  const agent = raw.agent && typeof raw.agent === 'object' ? raw.agent : agentSnapshot({ enabled: false });
  return {
    id: raw.id,
    title: raw.title,
    project: typeof raw.project === 'string' ? raw.project : '',
    type: MEETING_TYPES.includes(raw.type) ? raw.type : '其他',
    date,
    week: meta.week,
    fullDate: meta.fullDate,
    time: isValidTimeStr(raw.time) ? raw.time : '00:00',
    dur: typeof raw.dur === 'string' ? raw.dur : '00:00:00',
    status: raw.status === 'archived' ? 'archived' : 'live',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    participants: parseParticipants(raw.participants),
    asr: {
      engine: asr.engine || 'local',
      model: asr.model || '',
      label: asr.label || '本地离线 ASR',
      region: asr.region,
      language: asr.language,
    },
    agent: {
      enabled: agent.enabled !== false,
      provider: agent.provider,
      providerLabel: agent.providerLabel,
      model: agent.model,
      baseUrl: agent.baseUrl,
      thinking: agent.thinking,
      label: agent.label || '不启用（仅本地规则）',
    },
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => ({
          t: String((l && l.t) || '00:00'),
          who: String((l && l.who) || 'us'),
          text: String((l && l.text) || ''),
          ...(l && l.key ? { key: String(l.key) } : {}),
        }))
      : [],
  };
}

export function loadCreatedMeetings(storage) {
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (!store) return [];
  try {
    const arr = JSON.parse(store.getItem(MEETING_STORAGE_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr.map(normalizeMeetingRecord).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveCreatedMeetings(list, storage) {
  const clean = (Array.isArray(list) ? list : []).map(normalizeMeetingRecord).filter(Boolean);
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (store) {
    try {
      store.setItem(MEETING_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      /* 存储不可用时静默降级 */
    }
  }
  return clean;
}

export function appendCreatedMeeting(list, meeting) {
  const clean = normalizeMeetingRecord(meeting);
  const rest = (Array.isArray(list) ? list : []).filter((m) => m && m.id !== (clean && clean.id));
  return clean ? [clean, ...rest] : rest;
}

export function loadCurrentMeetingId(storage) {
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (!store) return '';
  try {
    return store.getItem(CURRENT_MEETING_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCurrentMeetingId(id, storage) {
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (!store) return;
  try {
    if (id) store.setItem(CURRENT_MEETING_KEY, id);
    else store.removeItem(CURRENT_MEETING_KEY);
  } catch {
    /* ignore */
  }
}

/** 顶部 eyebrow 文案：演示会议沿用原标题，新建会议拼接 项目 · 类型 · 标题 */
export function meetingEyebrow(meeting) {
  if (!meeting || meeting.id === SEED_MEETING.id) return 'Q3 ERP 重构项目 · 商务与技术终审会';
  const parts = [meeting.project, meeting.type, meeting.title].filter(Boolean);
  return parts.join(' · ');
}

export function fmtDuration(secs) {
  const n = Math.max(0, Math.floor(Number(secs) || 0));
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = n % 60;
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':');
}

/** 实时时间轴列 → 历史发言记录行（发言人取自列首段的发言人 id） */
export function colsToHistoryLines(cols) {
  return (cols || []).map((c) => ({
    t: c.t,
    who: (c.segs && c.segs[0] && c.segs[0][0]) || 'us',
    text: c.q,
  }));
}

/** 会议记录 → 历史会议面板可渲染的条目（与 data.ts 的 HISTORY 同构，附带配置快照） */
export function meetingToHistoryItem(record, liveLines, liveSecs) {
  const r = normalizeMeetingRecord(record);
  if (!r) return null;
  const live = r.status === 'live';
  return {
    id: r.id,
    date: r.date ? r.date.slice(5) : '',
    week: r.week,
    fullDate: r.fullDate,
    time: r.time,
    dur: live && typeof liveSecs === 'number' ? fmtDuration(liveSecs) : r.dur,
    title: r.title,
    tag: live ? '进行中' : '已归档',
    tagCls: live ? 'tag-mint' : 'tag-gray',
    project: r.project,
    type: r.type,
    status: r.status,
    asrLabel: r.asr.label,
    asrEngine: r.asr.engine,
    agentLabel: r.agent.label,
    agentModel: r.agent.enabled ? r.agent.model : '',
    participants: r.participants,
    lines: live && Array.isArray(liveLines) ? liveLines : r.lines,
  };
}
