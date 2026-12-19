// 把一次任务组装成 Pi prompt：强制 /skill:meeting-decision 展开 + 信封 + 按 task.type 附带参考片段。
// 为什么必须 /skill:：Pi 的渐进披露靠模型自己读 SKILL.md；本集成关闭了 read/bash 工具，
// 若不显式展开，模型只拿到「可用 skill 名称」，拿不到正文，也不会调用黑板工具。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../../..');
export const DEFAULT_SKILL_DIR = path.join(REPO_ROOT, 'skills/meeting-decision');
export const DEFAULT_EXTENSION = path.join(REPO_ROOT, 'integrations/pi/meeting-board.ts');

const cache = new Map();
function readCached(file) {
  if (!cache.has(file)) cache.set(file, readFileSync(file, 'utf8'));
  return cache.get(file);
}

/** 提取 Markdown 中某个 `## ` 标题开始的章节（到下一个同级或更高级标题为止） */
export function extractSection(markdown, includeTest) {
  const lines = String(markdown || '').split(/\r?\n/);
  const out = [];
  let inside = false;
  for (const line of lines) {
    const m = /^(#{1,2})\s+(.*)$/.exec(line);
    if (m) {
      if (inside) {
        if (m[1].length <= 2) break;
      } else if (includeTest(m[2], line)) {
        inside = true;
        out.push(line);
        continue;
      }
    }
    if (inside) out.push(line);
  }
  return out.join('\n').trim();
}

const SCHEMA_TITLES = {
  topics: /`topics`/,
  claims: /`claims`/,
  stances: /`stances`/,
  consensus: /`consensus`/,
  insights: /`insights`/,
  todos: /`todos`/,
  rebuttals: /`rebuttals`/,
  summary: /`summary`/,
};

const PLAYBOOK_TITLES = {
  topics: /^topics/,
  claims: /^claims/,
  stances: /^stances/,
  consensus: /^consensus/,
  insights: /^insights/,
  todos: /^todos/,
  rebuttals: /^rebuttals/,
  summary: /^summary/,
};

export function loadTaskReference(taskType, skillDir = DEFAULT_SKILL_DIR) {
  const refs = path.join(skillDir, 'references');
  const schemas = readCached(path.join(refs, 'schemas.md'));
  const playbooks = readCached(path.join(refs, 'playbooks.md'));
  const houseRules = readCached(path.join(refs, 'house-rules.md'));
  const schemaRe = SCHEMA_TITLES[taskType];
  const playRe = PLAYBOOK_TITLES[taskType];
  const schemaSection = schemaRe ? extractSection(schemas, (title) => schemaRe.test(title)) : '';
  const playSection = playRe ? extractSection(playbooks, (title) => playRe.test(title)) : '';
  const parts = [];
  if (schemaSection) parts.push(`### 本次任务的数据结构（references/schemas.md）\n${schemaSection}`);
  if (playSection) parts.push(`### 本次任务的方法（references/playbooks.md）\n${playSection}`);
  parts.push(`### 判定细则（references/house-rules.md）\n${houseRules.trim()}`);
  return parts.join('\n\n');
}

export function buildSkillPrompt(envelope, { skillDir = DEFAULT_SKILL_DIR, withReference = true } = {}) {
  const json = JSON.stringify(envelope);
  const reference = withReference ? loadTaskReference(envelope.task.type, skillDir) : '';
  // 注意 `/skill:meeting-decision` 后必须有一个空格，Pi 用第一个空格切分 skill 名与 args
  const lines = [
    `/skill:meeting-decision `,
    '',
    '<meeting_task>',
    json,
    '</meeting_task>',
  ];
  if (reference) {
    lines.push('', '<task_reference>', reference, '</task_reference>');
  }
  return lines.join('\n');
}

/** 从 prompt 文本中取回信封（mock LLM / 测试用） */
export function parseEnvelopeFromPrompt(text) {
  const m = /<meeting_task>\s*([\s\S]*?)\s*<\/meeting_task>/.exec(String(text || ''));
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}
