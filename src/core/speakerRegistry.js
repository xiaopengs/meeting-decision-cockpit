/* 发言人注册表与发言分布计算（纯逻辑，无 DOM 依赖，可被 Node 直接单测）
 *
 * 设计要点：SPEAKERS 是全站唯一数据源。实时字幕、时间轴色块、发言分布、
 * 筛选 chips、观点立场矩阵列、声纹名单都从这份注册表 + SPEAKER_ORDER 派生；
 * 新增参会人时只需要注册（不可变返回新对象），各面板随之更新。
 */

/** 初始 4 位已识别参会人（发言人B 待绑定） */
export const SPEAKERS = {
  us: {
    id: 'us', name: '我方', title: '我方 · 林知远', av: '林', avCls: 'av-us',
    color: '#15171a', frost: 'linear-gradient(180deg,#e6f6ff,#9bd4f6)', dot: '#15171a', frostDot: '#d5efff',
    conf: '99%', role: '我方 · 主讲', bound: true,
  },
  zhang: {
    id: 'zhang', name: '张明远', title: '张明远', av: '张', avCls: 'av-zhang',
    color: '#c3c9cf', frost: 'linear-gradient(180deg,#c3d9ec,#789dbe)', dot: '#c3c9cf', frostDot: '#7f9fbd',
    conf: '94%', role: '客户方 · 决策人', bound: true,
  },
  li: {
    id: 'li', name: '李敏', title: '李敏', av: '李', avCls: 'av-li',
    color: '#8dbdb0', frost: 'linear-gradient(180deg,#b6e4ef,#63b9ce)', dot: '#8dbdb0', frostDot: '#79c6d7',
    conf: '97%', role: '客户方 · 架构师', bound: true,
  },
  b: {
    id: 'b', name: '发言人B', title: '发言人B', av: 'B', avCls: 'av-b',
    color: '#c4b1e9', frost: 'linear-gradient(180deg,#c9d0ff,#8693e6)', dot: '#c4b1e9', frostDot: '#a8b4f2',
    conf: '97%', role: '竞品关联', bound: false,
  },
};

/** 面板展示顺序（新增参会人追加在末尾） */
export const SPEAKER_ORDER = ['us', 'zhang', 'li', 'b'];

/** 采样新增的参会人：每次采样绑定一位，并带一句现场发言用于联动演示 */
export const NEW_SPEAKERS = [
  {
    id: 'c', name: '发言人C', title: '发言人C', av: 'C', avCls: 'av-c',
    color: '#e9a6bd', frost: 'linear-gradient(180deg,#ffd3e2,#e58cae)', dot: '#e9a6bd', frostDot: '#f0a2c5',
    conf: '96.4%', role: '新参会人', bound: true,
    line: '我这边补充一点：历史遗留字段的迁移清单，需要在上线前一起确认。',
  },
  {
    id: 'd', name: '发言人D', title: '发言人D', av: 'D', avCls: 'av-d',
    color: '#9fd3b5', frost: 'linear-gradient(180deg,#c8f0dd,#7fc7a8)', dot: '#9fd3b5', frostDot: '#8fd0b6',
    conf: '95.8%', role: '新参会人', bound: true,
    line: '接口联调由我这边跟进，测试环境今天下班前可以开通。',
  },
];

/** 绑定未识别说话人（发言人B）时的声纹置信度 */
export const BOUND_CONF = '97.2%';

/** 时间轴最多保留的列数 */
export const MAX_COLS = 21;

export function speakerById(registry, order, id) {
  return registry[id] || registry[order[0]] || registry.us;
}

export function speakerByName(registry, order, name) {
  for (let i = 0; i < order.length; i += 1) {
    const sp = registry[order[i]];
    if (sp && (sp.name === name || sp.title === name)) return sp;
  }
  return registry[order[0]] || registry.us;
}

/**
 * 按字幕段的发言权重实时派生各发言人的占比（整数百分比，总和恒为 100）。
 * 采用最大余数法：先取整，再按余数从大到小把剩余百分点逐一分给各人；
 * 余数相同按 SPEAKER_ORDER 顺序，保证结果确定、可测。
 */
export function computeShares(cols, order) {
  const weights = {};
  let total = 0;
  order.forEach((id) => { weights[id] = 0; });
  (cols || []).forEach((c) => {
    ((c && c.segs) || []).forEach((seg) => {
      const id = seg[0];
      const w = Number(seg[1]) || 0;
      if (weights[id] == null) weights[id] = 0;
      weights[id] += w;
      total += w;
    });
  });
  const out = {};
  if (total <= 0) {
    order.forEach((id) => { out[id] = 0; });
    return out;
  }
  let used = 0;
  const rest = [];
  order.forEach((id) => {
    const raw = (weights[id] / total) * 100;
    const base = Math.floor(raw);
    out[id] = base;
    used += base;
    rest.push({ id, rem: raw - base });
  });
  rest.sort((a, b) => (b.rem - a.rem) || (order.indexOf(a.id) - order.indexOf(b.id)));
  for (let i = 0; i < 100 - used && rest.length; i += 1) {
    out[rest[i % rest.length].id] += 1;
  }
  return out;
}

/** 注册一位新参会人：返回新的注册表与顺序（不修改入参） */
export function registerSpeaker(registry, order, sp) {
  return {
    registry: { ...registry, [sp.id]: sp },
    order: order.includes(sp.id) ? order.slice() : [...order, sp.id],
  };
}

/** 绑定声纹后更新置信度与绑定状态 */
export function bindSpeaker(registry, id, conf) {
  const prev = registry[id];
  if (!prev) return registry;
  return { ...registry, [id]: { ...prev, bound: true, conf } };
}

/**
 * 新发言人现场发言：追加一列字幕/时间轴（时间自动 +2 分钟，超出上限从头截断）。
 * 返回新列与新的 cols，不修改入参。
 */
export function appendSpeakerCol(cols, sp, maxCols = MAX_COLS) {
  const list = cols || [];
  const last = list[list.length - 1];
  const t = addMin(last ? last.t : '14:00', 2);
  const col = { t, w: sp.name, segs: [[sp.id, 2]], q: sp.line || '', speakerId: sp.id };
  const next = [...list, col];
  if (next.length > maxCols) next.shift();
  return { cols: next, col };
}

/** HH:MM 加分钟（跨小时/跨天回绕） */
export function addMin(t, d) {
  const p = String(t).split(':');
  let h = parseInt(p[0], 10);
  let m = parseInt(p[1], 10) + d;
  h += Math.floor(m / 60);
  m = ((m % 60) + 60) % 60;
  h = ((h % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
