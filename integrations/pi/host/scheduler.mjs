// 调度外骨骼（确定性）：稳定窗去抖 → 微批 → 任务路由 → 优先级队列。
// 不调用模型；同一批字幕 + 同一黑板摘要 → 必然产生同一组任务（可回放）。

import { analyzeUtterance, TRIGGER_SIGNALS, hasAny } from './rules.mjs';

export const MAX_PATCHES_BY_TYPE = {
  topics: 3,
  claims: 6,
  stances: 4,
  consensus: 3,
  insights: 2,
  todos: 3,
  rebuttals: 1,
  summary: 1,
};

export const SCHEDULER_DEFAULTS = {
  stableWindowMs: 1500,
  microBatchMs: 1000,
  concurrency: 3,
  tokenBudget: 300000,
  maxRejects: 3,
  taskTimeoutMs: 2500,
  thinking: 'medium',
};

const PRIORITY = {
  topics: 1,
  stances: 1,
  claims: 2,
  todos: 1,
  insights: 3,
  consensus: 3,
  rebuttals: 4,
  summary: 4,
};

function cjkBigrams(text) {
  const out = new Set();
  const runs = String(text || '').match(/[\u4e00-\u9fff]+/g) || [];
  for (const run of runs) {
    for (let i = 0; i < run.length - 1; i += 1) out.add(run.slice(i, i + 2));
  }
  return out;
}

/**
 * 议题路由：优先用会议配置的关键词提示（topicHints），否则退回字面 bigram 重叠。
 * @param {string} text
 * @param {{id:string,title?:string,question?:string}[]} topics
 * @param {{topicId:string, keywords:string[]}[]} hints
 */
export function routeTopic(text, topics, hints = []) {
  const s = String(text || '');
  const order = new Map((topics || []).map((t, i) => [t.id, i]));
  const score = new Map();
  for (const h of hints || []) {
    if (!order.has(h.topicId)) continue;
    const hits = (h.keywords || []).filter((k) => k && s.includes(k)).length;
    if (hits > 0) score.set(h.topicId, (score.get(h.topicId) || 0) + hits);
  }
  if (score.size === 0 && Array.isArray(topics)) {
    const grams = cjkBigrams(s);
    const nums = new Set(s.match(/\d+/g) || []);
    for (const t of topics) {
      const tg = cjkBigrams(`${t.title || ''} ${t.question || ''}`);
      let hits = 0;
      for (const g of grams) if (tg.has(g)) hits += 1;
      for (const n of tg) if (/^\d{2,}$/.test(n) && nums.has(n)) hits += 2;
      const tNums = new Set(`${t.title || ''} ${t.question || ''}`.match(/\d+/g) || []);
      for (const n of nums) if (tNums.has(n)) hits += 2;
      if (hits > 0) score.set(t.id, (score.get(t.id) || 0) + hits);
    }
  }
  if (score.size === 0) return undefined;
  let best = null;
  let bestScore = -1;
  for (const [id, sc] of score.entries()) {
    const idx = order.get(id) ?? Number.MAX_SAFE_INTEGER;
    if (sc > bestScore || (sc === bestScore && best !== null && idx < (order.get(best) ?? Number.MAX_SAFE_INTEGER))) {
      best = id;
      bestScore = sc;
    }
  }
  return best || undefined;
}

export class Scheduler {
  constructor({ topics = [], topicHints = [], config = {} } = {}) {
    this.topics = topics;
    this.topicHints = topicHints;
    this.config = { ...SCHEDULER_DEFAULTS, ...config };
    this.buffer = [];
    this.lastBatch = [];
    this.lastIngestAt = -Infinity;
    this.seq = 0;
    this.queue = [];
    this.flushes = [];
    this.ingested = [];
  }

  ingest(u, now) {
    const { signals, injection } = analyzeUtterance(u.text);
    const item = {
      id: u.id,
      speakerId: u.speakerId,
      startMs: u.startMs,
      text: u.text,
      signals,
      injection,
    };
    this.buffer.push(item);
    this.ingested.push(item);
    this.lastIngestAt = now;
    return item;
  }

  due(now) {
    return this.buffer.length > 0 && now - this.lastIngestAt >= this.config.stableWindowMs;
  }

  /** 推进模拟时钟：稳定窗静默后自动 flush */
  advanceTo(now) {
    if (this.due(now)) return this.flush('debounce', now);
    return [];
  }

  nextId() {
    this.seq += 1;
    return `t_${String(this.seq).padStart(4, '0')}`;
  }

  makeTask(type, focus, delta, simNow, reason) {
    const id = this.nextId();
    const task = {
      id,
      type,
      priority: PRIORITY[type] ?? 2,
      deadlineMs: this.config.taskTimeoutMs,
      focus: focus || {},
      delta,
      maxPatches: MAX_PATCHES_BY_TYPE[type] || 6,
      simNow,
      reason,
    };
    this.queue.push(task);
    return task;
  }

  flush(reason = 'manual', now = this.lastIngestAt) {
    const batch = this.buffer;
    if (batch.length === 0) return [];
    this.buffer = [];
    this.lastBatch = batch;
    const active = batch.filter((u) => !u.injection);
    const tasks = [];
    const simNow = now;

    if (this.seq === 0) {
      tasks.push(this.makeTask('topics', {}, batch, simNow, 'first-flush'));
    }

    const speakers = [];
    for (const u of active) {
      if (!speakers.includes(u.speakerId)) speakers.push(u.speakerId);
    }
    for (const sp of speakers) {
      const mine = active.filter((u) => u.speakerId === sp);
      const substantive = mine.filter((u) => hasAny(u.signals, TRIGGER_SIGNALS));
      if (!substantive.length) continue;
      tasks.push(this.makeTask('claims', { speakerId: sp }, substantive, simNow, 'claims'));

      const decided = substantive.filter((u) => u.signals.includes('decision'));
      if (decided.length) {
        const routed = routeTopic(decided.map((u) => u.text).join(' '), this.topics, this.topicHints);
        const focus = { speakerId: sp };
        if (routed) focus.topicId = routed;
        tasks.push(this.makeTask('stances', focus, decided, simNow, 'decision'));
      }
    }

    if (active.some((u) => u.signals.includes('commitment'))) {
      tasks.push(this.makeTask('todos', {}, active, simNow, 'commitment'));
    }

    const hasTimeOrNum = active.some((u) => u.signals.includes('number') || u.signals.includes('date'));
    const hasDisagreement = active.some((u) => u.signals.includes('disagreement'));
    if (hasTimeOrNum && hasDisagreement) {
      tasks.push(this.makeTask('insights', {}, active, simNow, 'conflict'));
    }

    this.flushes.push({ reason, simNow, utteranceIds: batch.map((u) => u.id), taskIds: tasks.map((t) => t.id) });
    return tasks;
  }

  /** 会后低频任务：共识判定、立论四象限（主议题）、纪要复盘 */
  finalTasks(mainTopicId) {
    if (this.seq === 0 || this.lastBatch.length === 0) return [];
    const simNow = this.lastIngestAt + this.config.stableWindowMs;
    return [
      this.makeTask('consensus', {}, this.lastBatch, simNow, 'finish'),
      this.makeTask('rebuttals', mainTopicId ? { topicId: mainTopicId } : {}, this.lastBatch, simNow, 'finish'),
      this.makeTask('summary', {}, this.lastBatch, simNow, 'finish'),
    ];
  }

  drain() {
    const q = this.queue;
    this.queue = [];
    return q;
  }
}

/** 把任务按优先级排序（数值小优先；同优先级按生成顺序） */
export function orderTasks(tasks) {
  let seq = 1;
  return tasks
    .map((t) => ({ ...t, _ord: seq++ }))
    .sort((a, b) => a.priority - b.priority || a._ord - b._ord)
    .map(({ _ord, ...t }) => t);
}
