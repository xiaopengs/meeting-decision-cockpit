// 会议黑板（单一写入者）：8 个域 + 版本号 + 已听字幕。写入只接受已通过校验器的整批 patch。
import { DOMAINS } from '../../../skills/meeting-decision/scripts/lib/validate.mjs';

const READ_DEFAULT_LIMIT = 20;
const READ_MAX_LIMIT = 40;
const READ_MAX_CHARS = 6000;

function emptyDomains() {
  const d = {};
  for (const name of DOMAINS) d[name] = {};
  return d;
}

function itemMatchesTopic(domain, entityId, value, topicId) {
  switch (domain) {
    case 'topics':
      return entityId === topicId;
    case 'stances':
      return String(entityId).startsWith(`${topicId}:`);
    case 'claims':
    case 'consensus':
      return value?.topicId === topicId;
    case 'rebuttals':
      return entityId === topicId;
    case 'insights':
      return value?.topicId === topicId;
    default:
      return false;
  }
}

export class Board {
  constructor({ version = 0, meetingId = null, idPool = {}, locked = [], seed = {} } = {}) {
    this.version = version;
    this.meetingId = meetingId;
    this.domains = emptyDomains();
    this.utterances = new Map();
    this.utteranceOrder = [];
    this.idPool = {
      topic: [...(idPool.topic || [])],
      claim: [...(idPool.claim || [])],
      insight: [...(idPool.insight || [])],
      todo: [...(idPool.todo || [])],
      consensus: [...(idPool.consensus || [])],
    };
    this.locked = new Set(locked || []);
    for (const [domain, entries] of Object.entries(seed || {})) {
      if (!DOMAINS.includes(domain)) continue;
      for (const [entityId, value] of Object.entries(entries || {})) {
        this.domains[domain][entityId] = {
          entityId,
          domain,
          value,
          confidence: 1,
          citations: [],
          note: 'seed',
          updatedVersion: version,
        };
      }
    }
  }

  ingestUtterances(list) {
    for (const raw of list || []) {
      const u = {
        id: raw.id,
        speakerId: raw.speakerId,
        startMs: raw.startMs,
        text: raw.text,
        signals: raw.signals || [],
        injection: !!raw.injection,
      };
      if (!this.utterances.has(u.id)) this.utteranceOrder.push(u.id);
      this.utterances.set(u.id, u);
    }
  }

  heardUtterances() {
    return this.utteranceOrder.map((id) => this.utterances.get(id));
  }

  sourcesSnapshot() {
    const out = {};
    for (const u of this.heardUtterances()) out[u.id] = { speakerId: u.speakerId, text: u.text };
    return out;
  }

  lock(target) {
    this.locked.add(target);
  }

  unlock(target) {
    this.locked.delete(target);
  }

  domainItems(domain) {
    return Object.values(this.domains[domain] || {});
  }

  digest() {
    const topics = this.domainItems('topics').map((t) => ({
      id: t.entityId,
      title: t.value?.title || '',
      question: t.value?.question || '',
    }));
    const stanceBrief = this.domainItems('stances').map((s) => {
      const [topicId, speakerId] = String(s.entityId).split(':');
      return { topicId, speakerId, score: s.value?.score ?? null };
    });
    return {
      version: this.version,
      topics,
      stanceBrief,
      locked: [...this.locked],
      ids: {
        topic: [...this.idPool.topic],
        claim: [...this.idPool.claim],
        insight: [...this.idPool.insight],
        todo: [...this.idPool.todo],
        consensus: [...this.idPool.consensus],
      },
    };
  }

  read(params = {}) {
    const { domain, topicId, utteranceIds, sinceVersion, limit } = params || {};
    const lim = Math.min(READ_MAX_LIMIT, Math.max(1, Number.isInteger(limit) ? limit : READ_DEFAULT_LIMIT));
    let items = [];
    if (domain !== undefined && domain !== null) {
      if (!DOMAINS.includes(domain)) {
        return { version: this.version, items: [], utterances: [], truncated: false, error: 'BAD_DOMAIN', message: `未知 domain：${domain}` };
      }
      items = this.domainItems(domain).filter((it) => {
        if (topicId && !itemMatchesTopic(domain, it.entityId, it.value, topicId)) return false;
        if (sinceVersion !== undefined && sinceVersion !== null && !(it.updatedVersion > sinceVersion)) return false;
        return true;
      });
      items = items.slice(-lim).map((it) => ({
        entityId: it.entityId,
        domain: it.domain,
        value: it.value,
        updatedVersion: it.updatedVersion,
      }));
    }

    const utterances = [];
    if (Array.isArray(utteranceIds)) {
      for (const id of utteranceIds.slice(0, 20)) {
        const u = this.utterances.get(id);
        if (u) utterances.push({ id: u.id, speakerId: u.speakerId, startMs: u.startMs, text: u.text });
      }
    } else if (domain === undefined || domain === null) {
      const recent = this.heardUtterances().slice(-lim);
      for (const u of recent) utterances.push({ id: u.id, speakerId: u.speakerId, startMs: u.startMs, text: u.text });
    }

    const result = { version: this.version, items, utterances, truncated: false };
    let over = false;
    while (JSON.stringify(result).length > READ_MAX_CHARS && (result.utterances.length || result.items.length)) {
      over = true;
      if (result.utterances.length >= result.items.length && result.utterances.length > 0) result.utterances.shift();
      else if (result.items.length > 0) result.items.shift();
    }
    if (over) result.truncated = true;
    return result;
  }

  applyValidated(patches) {
    const nextVersion = this.version + 1;
    for (const p of patches) {
      if (p.op === 'retract') {
        delete this.domains[p.domain][p.entityId];
      } else {
        this.domains[p.domain][p.entityId] = {
          entityId: p.entityId,
          domain: p.domain,
          value: p.value,
          confidence: p.confidence,
          citations: p.citations,
          note: p.note || '',
          updatedVersion: nextVersion,
        };
      }
    }
    this.version = nextVersion;
    return nextVersion;
  }

  counts() {
    const out = {};
    for (const d of DOMAINS) out[d] = Object.keys(this.domains[d]).length;
    return out;
  }

  toJSON() {
    const domains = {};
    for (const d of DOMAINS) domains[d] = this.domains[d];
    return {
      version: this.version,
      meetingId: this.meetingId,
      domains,
      idPool: this.idPool,
      locked: [...this.locked],
      utterances: this.heardUtterances(),
    };
  }

  static fromJSON(data) {
    const b = new Board({
      version: data.version || 0,
      meetingId: data.meetingId || null,
      idPool: data.idPool || {},
      locked: data.locked || [],
    });
    for (const d of DOMAINS) b.domains[d] = data.domains?.[d] || {};
    b.ingestUtterances(data.utterances || []);
    return b;
  }
}
