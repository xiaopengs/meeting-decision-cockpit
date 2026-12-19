#!/usr/bin/env node
// 离线校验：node scripts/validate_patch.mjs <task.json> <patches.json> [--json]
import { readFileSync } from 'node:fs';
import { validatePatches } from './lib/validate.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const files = args.filter((a) => !a.startsWith('--'));

if (files.length < 2) {
  console.error('用法：node scripts/validate_patch.mjs <task.json> <patches.json> [--json]');
  process.exit(2);
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`读取失败 ${path}: ${err.message}`);
    process.exit(2);
  }
}

const task = readJson(files[0]);
const patches = readJson(files[1]);
const report = validatePatches(task, patches);

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const count = Array.isArray(patches) ? patches.length : (Array.isArray(patches?.patches) ? patches.patches.length : 0);
  if (report.ok) {
    console.log(`✅ 通过 · ${report.acceptedCount}/${count} 条 patch 可被宿主接受`);
  } else {
    console.log(`❌ 未通过 · ${report.errors.length} 个错误（整批原子，不会部分落库）`);
    for (const e of report.errors) {
      const at = e.index >= 0 ? `patch[${e.index}]` : 'task';
      console.log(`  - ${at} ${e.code}: ${e.message}`);
    }
  }
  for (const w of report.warnings) console.log(`  ! ${w}`);
}
process.exit(report.ok ? 0 : 1);
