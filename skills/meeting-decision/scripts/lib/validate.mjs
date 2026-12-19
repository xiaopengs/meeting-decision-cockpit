// meeting-decision · patch 校验器（与宿主校验器同规则，零依赖）
// 用法：import { validatePatches } from './validate.mjs'

export const DOMAINS = ['topics', 'claims', 'stances', 'consensus', 'insights', 'todos', 'rebuttals', 'summary'];
const MAX_CITATIONS = 6;
const ID_POOL = { topics: 'topic', claims: 'claim', consensus: 'consensus', insights: 'insight', todos: 'todo' };
const MAX_SOURCE_CHARS = 800; // 单条引用原文参与数字比对的长度上限

const len = (s) => Array.from(String(s)).length;
const isStr = (v) => typeof v === 'string';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function collectUtterances(task) {
  const map = new Map();
  const add = (u) => {
    if (u && isStr(u.id) && isStr(u.text)) map.set(u.id, { speakerId: u.speakerId || '', text: u.text });
  };
  (task?.delta?.utterances || []).forEach(add);
  (task?.digest?.utterances || []).forEach(add);
  if (isObj(task?.sources)) {
    for (const [id, v] of Object.entries(task.sources)) {
      if (isStr(v)) map.set(id, { speakerId: '', text: v });
      else if (isObj(v) && isStr(v.text)) map.set(id, { speakerId: v.speakerId || '', text: v.text });
    }
  }
  return map;
}

function topicIdsOf(task) {
  const ids = new Set(((task?.digest?.topics) || []).map((t) => t && t.id).filter(isStr));
  ((task?.digest?.ids?.topic) || []).forEach((id) => ids.add(id));
  return ids;
}

function speakerIdsOf(task) {
  return new Set(((task?.meeting?.participants) || []).map((p) => p && p.id).filter(isStr));
}

// 文本字段里的阿拉伯数字 → 必须能在被引用的原文里逐字找到
const SKIP_KEYS = new Set(['dueIso', 'turnId', 'topicId', 'speakerId', 'owner', 'who', 'mergedInto', 'status', 'kind', 'severity', 'attitude', 'label', 'op', 'domain', 'entityId', 'id', 'taskId']);

function walkText(value, fn, key) {
  if (isStr(value)) {
    if (!SKIP_KEYS.has(key)) fn(value);
  } else if (Array.isArray(value)) {
    value.forEach((v) => walkText(v, fn, key));
  } else if (isObj(value)) {
    for (const [k, v] of Object.entries(value)) walkText(v, fn, k);
  }
}

function numbersIn(text) {
  return String(text).match(/\d+(?:\.\d+)?/g) || [];
}

function checkDomain(domain, value, patch, ctx, fail) {
  const need = (cond, msg) => { if (!cond) fail('BAD_SCHEMA', msg); };
  const strField = (v, key, max, optional) => {
    if (optional && (v === undefined || v === null)) return;
    need(isStr(v) && len(v) >= 1 && len(v) <= max, `${key} 必须是 1–${max} 字的字符串`);
  };
  const participant = (id, key) => need(isStr(id) && ctx.speakers.has(id), `${key} 必须是 meeting.participants 中的 id（收到 ${JSON.stringify(id)}）`);
  const topicRef = (id, key) => need(isStr(id) && ctx.topics.has(id), `${key} 必须是已有议题或 digest.ids.topic 中的 id`);

  switch (domain) {
    case 'topics': {
      strField(value.title, 'title', 28);
      strField(value.question, 'question', 40);
      need(['open', 'decided', 'parked'].includes(value.status), 'status 必须是 open / decided / parked');
      if (value.mergedInto !== undefined) topicRef(value.mergedInto, 'mergedInto');
      need(ctx.topics.has(patch.entityId), `topics 的 entityId 必须取自已有议题或 digest.ids.topic`);
      break;
    }
    case 'claims': {
      participant(value.speakerId, 'speakerId');
      topicRef(value.topicId, 'topicId');
      strField(value.claim, 'claim', 48);
      ['premise', 'evidence', 'ask', 'turnId'].forEach((k) => { if (value[k] !== undefined && value[k] !== null) strField(value[k], k, 80, true); });
      need(['supportive', 'opposed', 'neutral', 'conditional'].includes(value.attitude), 'attitude 必须是 supportive / opposed / neutral / conditional');
      break;
    }
    case 'stances': {
      need(/^[^:]+:[^:]+$/.test(patch.entityId), 'stances 的 entityId 必须形如 <topicId>:<speakerId>');
      const [tp, sp] = patch.entityId.split(':');
      topicRef(tp, 'entityId.topicId');
      participant(sp, 'entityId.speakerId');
      const sc = value.score;
      const scoreOk = sc === null || (typeof sc === 'number' && sc >= -1 && sc <= 1);
      need(scoreOk, 'score 必须是 -1…1 的数字或 null');
      need(['支持', '偏支持', '中立', '偏反对', '反对', '倾向未明'].includes(value.label), 'label 取值不合法');
      if (sc === null) need(value.label === '倾向未明', 'score 为 null 时 label 必须是「倾向未明」');
      strField(value.proposal, 'proposal', 30);
      need(typeof value.changed === 'boolean', 'changed 必须是布尔值');
      break;
    }
    case 'consensus': {
      topicRef(value.topicId, 'topicId');
      need(['agreed', 'disagreement', 'blocker'].includes(value.kind), 'kind 必须是 agreed / disagreement / blocker');
      strField(value.text, 'text', 60);
      ['supporters', 'opponents'].forEach((k) => {
        const arr = value[k];
        need(Array.isArray(arr), `${k} 必须是数组`);
        if (Array.isArray(arr)) arr.forEach((id) => participant(id, `${k}[]`));
      });
      break;
    }
    case 'insights': {
      need(['number', 'conflict', 'deadline', 'owner', 'risk'].includes(value.kind), 'kind 取值不合法');
      need(['high', 'medium', 'low'].includes(value.severity), 'severity 必须是 high / medium / low');
      strField(value.title, 'title', 22);
      strField(value.detail, 'detail', 80);
      strField(value.suggestion, 'suggestion', 40);
      if (value.severity === 'high') need(patch.citations.length >= 2, 'severity=high 需要至少 2 条依据（citations）');
      break;
    }
    case 'todos': {
      need(value.owner === null || (isStr(value.owner) && ctx.speakers.has(value.owner)), 'owner 必须是参会人 id 或 null');
      strField(value.action, 'action', 36);
      need(value.dueText === null || value.dueText === undefined || (isStr(value.dueText) && len(value.dueText) <= 30), 'dueText 必须是字符串或 null');
      const iso = value.dueIso;
      need(iso === null || iso === undefined || (isStr(iso) && /^\d{4}-\d{2}-\d{2}$/.test(iso)), 'dueIso 必须是 YYYY-MM-DD 或 null');
      need(value.status === 'open', 'status 只能写 open');
      break;
    }
    case 'rebuttals': {
      topicRef(patch.entityId, 'entityId(topicId)');
      const oe = value.ourEntry;
      need(isObj(oe), 'ourEntry 必须是对象');
      if (isObj(oe)) {
        strField(oe.headline, 'ourEntry.headline', 22);
        strField(oe.script, 'ourEntry.script', 80);
        strField(oe.why, 'ourEntry.why', 40);
        need(Array.isArray(oe.tags) && oe.tags.length >= 1 && oe.tags.length <= 3 && oe.tags.every((t) => isStr(t) && len(t) <= 6), 'ourEntry.tags 需 1–3 个短标签');
      }
      const alts = value.alternatives;
      need(Array.isArray(alts) && alts.length <= 2, 'alternatives 需为 0–2 条数组');
      if (Array.isArray(alts)) alts.forEach((a) => {
        need(isObj(a), 'alternatives[] 必须是对象');
        if (!isObj(a)) return;
        participant(a.who, 'alternatives[].who');
        strField(a.label, 'alternatives[].label', 8);
        strField(a.script, 'alternatives[].script', 60);
        strField(a.why, 'alternatives[].why', 30);
      });
      const tl = value.theirLogic;
      need(isObj(tl), 'theirLogic 必须是对象');
      if (isObj(tl)) {
        participant(tl.speakerId, 'theirLogic.speakerId');
        strField(tl.premise, 'theirLogic.premise', 40);
        strField(tl.inference, 'theirLogic.inference', 40);
        strField(tl.conclusion, 'theirLogic.conclusion', 40);
      }
      const lp = value.loopholes;
      need(Array.isArray(lp) && lp.length >= 1 && lp.length <= 2, 'loopholes 需为 1–2 条数组');
      if (Array.isArray(lp)) lp.forEach((l) => {
        need(isObj(l), 'loopholes[] 必须是对象');
        if (!isObj(l)) return;
        strField(l.text, 'loopholes[].text', 40);
        strField(l.ask, 'loopholes[].ask', 30);
        need(['high', 'medium', 'low'].includes(l.severity), 'loopholes[].severity 取值不合法');
      });
      break;
    }
    case 'summary': {
      strField(value.chapter, 'chapter', 30);
      const list = (k, max, itemMax) => {
        const arr = value[k];
        need(Array.isArray(arr) && arr.length <= max, `${k} 需为 0–${max} 条数组`);
        if (!Array.isArray(arr)) return;
        arr.forEach((it) => {
          if (k === 'nextAgenda') need(isStr(it) && len(it) <= 30, 'nextAgenda[] 需为 ≤30 字的字符串');
          else {
            need(isObj(it) && isStr(it.text) && len(it.text) <= 50, `${k}[].text 需为 ≤50 字字符串`);
            if (isObj(it)) topicRef(it.topicId, `${k}[].topicId`);
          }
        });
      };
      list('decisions', 6);
      list('openItems', 6);
      const na = value.nextAgenda;
      need(Array.isArray(na) && na.length <= 5, 'nextAgenda 需为 0–5 条数组');
      if (Array.isArray(na)) na.forEach((it) => need(isStr(it) && len(it) <= 30, 'nextAgenda[] 需为 ≤30 字的字符串'));
      break;
    }
  }
}

/**
 * @param {object} task meeting.task/v1 信封
 * @param {Array|object} input patch 数组，或 { taskId, patches }
 * @returns {{ok:boolean, acceptedCount:number, errors:Array, warnings:string[]}}
 */
export function validatePatches(task, input) {
  const errors = [];
  const warnings = [];
  const patches = Array.isArray(input) ? input : (input && Array.isArray(input.patches) ? input.patches : null);

  if (!isObj(task)) {
    return { ok: false, acceptedCount: 0, errors: [{ index: -1, code: 'BAD_SCHEMA', message: '缺少 task 信封' }], warnings };
  }
  if (task.schema !== 'meeting.task/v1') warnings.push(`task.schema 不是 meeting.task/v1（收到 ${JSON.stringify(task.schema)}）`);
  if (!isStr(task.task?.id)) errors.push({ index: -1, code: 'STALE_TASK', message: '信封缺少 task.id' });
  if (!Array.isArray(task.delta?.utterances)) errors.push({ index: -1, code: 'BAD_SCHEMA', message: '信封缺少 delta.utterances' });
  if (!patches) {
    errors.push({ index: -1, code: 'BAD_SCHEMA', message: '提交内容必须包含 patches 数组' });
    return { ok: false, acceptedCount: 0, errors, warnings };
  }
  if (!Array.isArray(input) && isStr(task.task?.id) && isStr(input.taskId) && input.taskId !== task.task.id) {
    errors.push({ index: -1, code: 'STALE_TASK', message: `taskId ${input.taskId} 与当前任务 ${task.task.id} 不一致` });
  }

  const maxPatches = Number.isInteger(task.constraints?.maxPatches) ? task.constraints.maxPatches : 6;
  if (patches.length > maxPatches) {
    errors.push({ index: -1, code: 'TOO_MANY', message: `patch 数量 ${patches.length} 超过上限 ${maxPatches}` });
  }

  const utterances = collectUtterances(task);
  const locked = new Set(Array.isArray(task.digest?.locked) ? task.digest.locked : []);
  const ctx = {
    utterances,
    speakers: speakerIdsOf(task),
    topics: topicIdsOf(task),
    ids: task.digest?.ids || {},
  };

  patches.forEach((p, index) => {
    const fail = (code, message) => errors.push({ index, code, message });
    if (!isObj(p)) { fail('BAD_SCHEMA', 'patch 必须是对象'); return; }
    if (!['upsert', 'retract'].includes(p.op)) { fail('BAD_SCHEMA', 'op 必须是 upsert 或 retract'); return; }
    if (!DOMAINS.includes(p.domain)) { fail('BAD_SCHEMA', `未知 domain：${JSON.stringify(p.domain)}`); return; }
    if (!isStr(p.entityId) || !p.entityId.trim()) { fail('BAD_SCHEMA', 'entityId 必须是非空字符串'); return; }

    if (locked.has(p.domain) || locked.has(p.entityId)) {
      fail('LOCKED', `${p.entityId}（${p.domain}）已被人工锁定，不能写入`);
    }
    if (!Array.isArray(p.citations) || p.citations.length === 0) {
      fail('BAD_CITATION', 'citations 必须是非空数组');
    } else {
      if (p.citations.length > MAX_CITATIONS) fail('BAD_CITATION', `citations 最多 ${MAX_CITATIONS} 个`);
      const bad = p.citations.find((id) => !isStr(id) || !utterances.has(id));
      if (bad !== undefined) fail('BAD_CITATION', `citations 中的 ${JSON.stringify(bad)} 不在本任务的原文范围里`);
    }
    if (typeof p.confidence !== 'number' || Number.isNaN(p.confidence) || p.confidence < 0 || p.confidence > 1) {
      fail('CONFIDENCE_RANGE', 'confidence 必须是 0–1 的数字');
    } else if (p.confidence < 0.5) {
      warnings.push(`patch[${index}] confidence=${p.confidence} < 0.5，按规则本不应提交`);
    }

    if (p.op === 'retract') return;
    if (!isObj(p.value)) { fail('BAD_SCHEMA', 'upsert 必须带 value 对象'); return; }

    // id 池约束（新实体只能用宿主给的 id）
    const poolKey = ID_POOL[p.domain];
    const pool = poolKey ? ctx.ids[poolKey] : null;
    if (['claims', 'consensus', 'insights', 'todos'].includes(p.domain)) {
      if (!Array.isArray(pool) || !pool.includes(p.entityId)) {
        fail('UNKNOWN_ENTITY', `${p.domain} 的 entityId ${p.entityId} 不在 digest.ids.${poolKey} 中`);
      }
    }
    if (p.domain === 'summary') {
      const okId = p.entityId === task.meeting?.id || p.entityId === task.focus?.snapshotId;
      if (!okId) fail('UNKNOWN_ENTITY', `summary 的 entityId 应为 meeting.id 或 focus.snapshotId`);
    }

    const before = errors.length;
    checkDomain(p.domain, p.value, p, ctx, fail);

    // 数字逐字校验（仅在引用原文可用时）
    if (Array.isArray(p.citations) && p.citations.length) {
      const cited = p.citations.filter((id) => utterances.has(id)).map((id) => utterances.get(id).text).join('\n').slice(0, MAX_SOURCE_CHARS * MAX_CITATIONS);
      if (cited) {
        walkText(p.value, (text) => {
          for (const num of numbersIn(text)) {
            if (!cited.includes(num)) {
              fail('NUMBER_MISMATCH', `文本中的数字「${num}」在被引用的原文里找不到：${text.slice(0, 40)}`);
              break;
            }
          }
        });
      }
    }
    void before;
  });

  return { ok: errors.length === 0, acceptedCount: errors.length === 0 ? patches.length : 0, errors, warnings };
}
