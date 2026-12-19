#!/usr/bin/env node
// 命令行入口：
//   node integrations/pi/host/cli.mjs run [--meeting <fixture.json>] [--out <dir>] [--workers 3]
//        [--timeout 2500] [--budget 600000] [--real] [--keep]
//   --real 时读环境变量 MEETING_MODEL_BASE_URL / MEETING_MODEL_ID / MEETING_MODEL_KEY（可选 MEETING_MODEL_PROVIDER）
//   默认使用 mock 模型（验证接线，不代表模型质量）。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMeeting } from './runner.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith('--') ? args[0] : 'run';
const rest = cmd === 'run' && args[0] === 'run' ? args.slice(1) : args;

function has(name) {
  return rest.includes(`--${name}`);
}
function opt(name, fallback) {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 && rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : fallback;
}

if (cmd !== 'run' || has('help')) {
  console.log('用法：node integrations/pi/host/cli.mjs run [--meeting fixture.json] [--out dir] [--workers 3] [--timeout 2500] [--budget 600000] [--real] [--keep]');
  process.exit(cmd === 'run' && has('help') ? 0 : cmd === 'run' ? 0 : 2);
}

const meetingPath = path.resolve(opt('meeting', path.join(HERE, 'fixtures/meeting-q3-erp.json')));
const outDir = opt('out', '') ? path.resolve(opt('out', '')) : null;
const useMock = !has('real');

function num(name, fallback) {
  const v = opt(name, '');
  if (v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} 需要数字`);
  return n;
}

const options = {
  fixturePath: meetingPath,
  outDir,
  useMock,
  workers: num('workers', 3),
  taskTimeoutMs: num('timeout', 2500),
  budgetTokens: num('budget', 600000),
  keepWork: has('keep'),
};

try {
  const { report, artifacts } = await runMeeting(options);
  const m = report.metrics;
  console.log(`会议：${meetingPath} · 模式 ${report.mode} · workers=${report.config.workers}`);
  console.log(`启动：${report.startup.commands.map((c) => c.name).join(', ') || '无命令'} · 模型 ${report.startup.model}`);
  console.log(`工具面（模型请求中看到的工具）：${report.toolSurfaceSeen.join(', ') || '（真实模式未抓包）'}`);
  console.log(`任务 ${m.taskTotal} 个：${Object.entries(m.byStatus).map(([k, v]) => `${k}×${v}`).join(' · ')}`);
  console.log(`入库 patch ${m.acceptedPatches} 条 · 被拒提案 ${m.rejectedProposals} 次 ${JSON.stringify(m.rejectCodes)}`);
  console.log(`tokens：${JSON.stringify(m.tokens)} · 预算占用 ${m.budgetUsedPct}%`);
  console.log(`延迟(ms)：p50 ${m.latencyMs.p50} · p95 ${m.latencyMs.p95} · max ${m.latencyMs.max} · 峰值并发 ${m.peakInFlight}`);
  console.log(`黑板 v${m.boardVersion}：${JSON.stringify(m.boardCounts)} · 出处审计 ${m.provenance.allCited ? '全部可定位' : '存在孤立条目'}`);
  if (artifacts) {
    console.log(`产物：${artifacts.reportPath}`);
    console.log(`      ${artifacts.boardPath}`);
    console.log(`      ${artifacts.viewPath}`);
  }
} catch (err) {
  console.error(`运行失败：${err?.stack || err}`);
  process.exit(1);
}
