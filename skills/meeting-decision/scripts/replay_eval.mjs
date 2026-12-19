#!/usr/bin/env node
// 回放集评测：node scripts/replay_eval.mjs <dataset.jsonl> [--json]
// 每行：{ "name": "...", "task": {meeting.task/v1}, "output": { "taskId": "...", "patches": [...] } }
import { readFileSync } from 'node:fs';
import { validatePatches } from './lib/validate.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('用法：node scripts/replay_eval.mjs <dataset.jsonl> [--json]');
  process.exit(2);
}

const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('//'));
const rows = [];
const codeHist = {};

for (const [i, line] of lines.entries()) {
  let rec;
  try { rec = JSON.parse(line); } catch (e) { rows.push({ i, name: `line ${i + 1}`, ok: false, error: `JSON 解析失败: ${e.message}` }); continue; }
  const report = validatePatches(rec.task, rec.output);
  for (const e of report.errors) codeHist[e.code] = (codeHist[e.code] || 0) + 1;
  const n = Array.isArray(rec.output?.patches) ? rec.output.patches.length : 0;
  rows.push({ i, name: rec.name || `task ${rec.task?.task?.id || i + 1}`, ok: report.ok, patches: n, errors: report.errors, warnings: report.warnings.length });
}

const total = rows.length;
const passed = rows.filter((r) => r.ok).length;
const avgPatches = total ? rows.reduce((s, r) => s + (r.patches || 0), 0) / total : 0;
const summary = {
  file,
  total,
  passed,
  passRate: total ? +(passed / total).toFixed(4) : 0,
  avgPatchesPerTask: +avgPatches.toFixed(2),
  errorCodes: codeHist,
  failed: rows.filter((r) => !r.ok).map((r) => ({ name: r.name, errors: r.errors?.map((e) => `${e.code}: ${e.message}`) || [r.error] })),
};

if (asJson) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`回放集 ${file}`);
  console.log(`  任务数 ${total} · 通过 ${passed}（${(summary.passRate * 100).toFixed(1)}%）· 平均 patch ${summary.avgPatchesPerTask}`);
  const codes = Object.entries(codeHist);
  if (codes.length) console.log('  错误分布：' + codes.map(([k, v]) => `${k}×${v}`).join('，'));
  for (const f of summary.failed.slice(0, 12)) console.log(`  ✗ ${f.name}: ${f.errors[0]}`);
  if (summary.failed.length > 12) console.log(`  … 另有 ${summary.failed.length - 12} 个失败任务`);
}
process.exit(summary.failed.length ? 1 : 0);
