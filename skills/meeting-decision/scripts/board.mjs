#!/usr/bin/env node
// 本地黑板演练（无宿主时测试 skill 与校验器）
//   node scripts/board.mjs show   <state.json> [domain]
//   node scripts/board.mjs digest <state.json>
//   node scripts/board.mjs apply  <state.json> <task.json> <patches.json>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { validatePatches, DOMAINS } from './lib/validate.mjs';

const [cmd, ...rest] = process.argv.slice(2);

function die(msg, code = 2) { console.error(msg); process.exit(code); }
function readJson(p) { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { die(`读取失败 ${p}: ${e.message}`); } }

function emptyState() {
  const domains = {};
  for (const d of DOMAINS) domains[d] = {};
  return { version: 0, meetingId: null, domains, utterances: {} };
}
function loadState(p) {
  if (!existsSync(p)) return emptyState();
  return Object.assign(emptyState(), readJson(p));
}

if (cmd === 'show') {
  const state = loadState(rest[0] || die('缺少 state.json'));
  const domain = rest[1];
  if (domain) {
    if (!DOMAINS.includes(domain)) die(`未知 domain：${domain}`);
    console.log(JSON.stringify({ domain, version: state.version, items: state.domains[domain] }, null, 2));
  } else {
    const summary = {};
    for (const d of DOMAINS) summary[d] = Object.keys(state.domains[d]).length;
    console.log(JSON.stringify({ meetingId: state.meetingId, version: state.version, counts: summary }, null, 2));
  }
} else if (cmd === 'digest') {
  const state = loadState(rest[0] || die('缺少 state.json'));
  const lockFile = process.argv[5];
  const locked = lockFile && existsSync(lockFile) ? readJson(lockFile) : [];
  const digest = {
    version: state.version,
    topics: Object.values(state.domains.topics).map((t) => ({ id: t.entityId, title: t.value?.title, question: t.value?.question })),
    stanceBrief: Object.values(state.domains.stances).map((s) => {
      const [topicId, speakerId] = s.entityId.split(':');
      return { topicId, speakerId, score: s.value?.score ?? null };
    }),
    locked,
  };
  console.log(JSON.stringify(digest, null, 2));
} else if (cmd === 'apply') {
  const [statePath, taskPath, patchPath] = rest;
  if (!statePath || !taskPath || !patchPath) die('用法：board.mjs apply <state.json> <task.json> <patches.json>');
  const state = loadState(statePath);
  const task = readJson(taskPath);
  const input = readJson(patchPath);
  const report = validatePatches(task, input);
  if (!report.ok) {
    console.log(JSON.stringify({ accepted: false, acceptedCount: 0, results: report.errors.map((e) => ({ index: e.index, ok: false, code: e.code, message: e.message })), stateVersion: state.version }, null, 2));
    process.exit(1);
  }
  const patches = Array.isArray(input) ? input : input.patches;
  for (const p of patches) {
    if (p.op === 'retract') delete state.domains[p.domain][p.entityId];
    else state.domains[p.domain][p.entityId] = { entityId: p.entityId, value: p.value, confidence: p.confidence, citations: p.citations, note: p.note || '', updatedVersion: state.version + 1 };
  }
  state.version += 1;
  state.meetingId = task.meeting?.id || state.meetingId;
  for (const u of task.delta?.utterances || []) state.utterances[u.id] = { speakerId: u.speakerId, text: u.text, startMs: u.startMs };
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
  console.log(JSON.stringify({ accepted: true, acceptedCount: patches.length, results: patches.map((_, index) => ({ index, ok: true })), stateVersion: state.version }, null, 2));
} else {
  die('用法：board.mjs <show|digest|apply> ...');
}
