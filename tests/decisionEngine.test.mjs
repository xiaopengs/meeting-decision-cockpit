import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SubtitleSegmenter,
  cosineSimilarity,
  matchVoiceprint,
  updateVoiceprintCentroid,
  mergeMindmapBranches,
  projectCubePoint,
  detectLoopholeHeuristic,
} from '../src/core/decisionEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('SubtitleSegmenter: 静音超阈值与句末标点自动定稿断句', () => {
  const seg = new SubtitleSegmenter({ silenceThresholdMs: 650 });

  const r1 = seg.pushChunk({
    track: 'system_loopback',
    speakerId: 'p_zhang',
    speakerName: '张明远',
    confidence: 94,
    text: '我们今年 IT 预算非常紧',
    timestampMs: 1000,
    silenceMs: 100,
  });
  assert.equal(r1.finalized, null);
  assert.equal(r1.interim.isFinal, false);

  const r2 = seg.pushChunk({
    track: 'system_loopback',
    speakerId: 'p_zhang',
    speakerName: '张明远',
    confidence: 94,
    text: '我们今年 IT 预算非常紧，必须压缩两成。',
    timestampMs: 2400,
    silenceMs: 300,
  });
  assert.ok(r2.finalized);
  assert.equal(r2.finalized.isFinal, true);
  assert.equal(r2.interim, null);
});

test('SubtitleSegmenter: 说话人切换时强制结算前一条草稿字幕', () => {
  const seg = new SubtitleSegmenter();
  seg.pushChunk({
    track: 'system_loopback',
    speakerId: 'p_zhang',
    speakerName: '张明远',
    confidence: 92,
    text: '九月底前必须上线',
    timestampMs: 1000,
    silenceMs: 0,
  });

  const switched = seg.pushChunk({
    track: 'microphone',
    speakerId: 'p_me',
    speakerName: '我方（主讲）',
    confidence: 100,
    text: '时间点我们完全可以保底',
    timestampMs: 1800,
    silenceMs: 0,
  });

  assert.ok(switched.finalized);
  assert.equal(switched.finalized.speakerName, '张明远');
  assert.equal(switched.interim.speakerName, '我方（主讲）');
});

test('Voiceprint: 三级置信度判决 (>=0.78 命中 / 0.65-0.77 疑似 / <0.65 未知)', () => {
  const profiles = [
    { id: 'p_zhang', name: '张明远', embedding: [1, 0, 0] },
    { id: 'p_li', name: '李敏', embedding: [0, 1, 0] },
  ];

  const hit = matchVoiceprint([0.98, 0.15, 0], profiles);
  assert.equal(hit.status, 'matched');
  assert.equal(hit.profileId, 'p_zhang');
  assert.ok(hit.confidence >= 95);

  const cand = matchVoiceprint([0.7, 0.7, 0], profiles);
  assert.equal(cand.status, 'candidate');

  const unk = matchVoiceprint([0, 0, 1], profiles);
  assert.equal(unk.status, 'unknown');
  assert.equal(unk.profileId, null);
});

test('Voiceprint: 质心增量更新后保持单位长度 (L2 归一化)', () => {
  const updated = updateVoiceprintCentroid([1, 0, 0], 4, [0.6, 0.8, 0]);
  const norm = Math.sqrt(updated.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(norm - 1.0) < 1e-6);
  assert.ok(cosineSimilarity(updated, [1, 0, 0]) > 0.9);
});

test('Mindmap: AI 增量刷新严格保护 locked=true 的人工编辑节点不被覆盖', () => {
  const current = [
    {
      id: 'gist',
      title: '主要大意与分歧',
      nodes: [
        { id: 'n_locked', text: '【人工锁定】首期底线 180 万绝不让步', locked: true },
        { id: 'n_auto', text: '旧 AI 总结节点', locked: false },
      ],
    },
  ];

  const incoming = [
    {
      id: 'gist',
      title: '主要大意与分歧',
      nodes: [
        { id: 'n_locked', text: 'AI 试图覆写的内容', locked: false },
        { id: 'n_auto', text: '新 AI 总结节点', locked: false },
        { id: 'n_new', text: 'AI 新增待跟进分歧', locked: false },
      ],
    },
  ];

  const merged = mergeMindmapBranches(current, incoming);
  const gistNodes = merged[0].nodes;
  const lockedNode = gistNodes.find((n) => n.id === 'n_locked');
  const autoNode = gistNodes.find((n) => n.id === 'n_auto');
  const addedNode = gistNodes.find((n) => n.id === 'n_new');

  assert.equal(lockedNode.text, '【人工锁定】首期底线 180 万绝不让步');
  assert.equal(lockedNode.locked, true);
  assert.equal(autoNode.text, '新 AI 总结节点');
  assert.equal(addedNode.text, 'AI 新增待跟进分歧');
});

test('3D Stance Cube: 透视投影输出有限坐标且左右立场映射正确', () => {
  const cam = { yaw: 0, pitch: 0, cx: 200, cy: 150, scale: 80 };
  const opp = projectCubePoint({ x: -0.8, y: 0.9, z: 0 }, cam);
  const sup = projectCubePoint({ x: 0.8, y: 0.9, z: 0 }, cam);

  assert.ok(Number.isFinite(opp.sx) && Number.isFinite(opp.sy));
  assert.ok(sup.sx > opp.sx, '支持方 X 投影应位于反对方右侧');
});

test('Loophole Heuristic: 识别空口竞品低价与范围工期矛盾，且不误报我方发言', () => {
  const flaw1 = detectLoopholeHeuristic({
    track: 'system_loopback',
    text: '另一家竞品报价只要 140 万就能全做',
  });
  assert.equal(flaw1?.severity, '数据缺口');

  const flaw2 = detectLoopholeHeuristic({
    track: 'system_loopback',
    text: '把三期数据迁移免费打包进来，你们多加人月底前上线',
  });
  assert.equal(flaw2?.severity, '逻辑矛盾');

  const selfLine = detectLoopholeHeuristic({
    track: 'microphone',
    text: '另一家竞品报价只要 140 万',
  });
  assert.equal(selfLine, null);
});

test('Project Integrity: 校验原型 HTML、设计文档与 Tauri Rust 核心文件均完整存在', () => {
  const requiredFiles = [
    'README.md',
    'docs/PRD_UX_DESIGN.md',
    'docs/TECH_ARCHITECTURE.md',
    'docs/DATABASE_SCHEMA.sql',
    'prototype/meeting_decision_cockpit.html',
    'src-tauri/Cargo.toml',
    'src-tauri/tauri.conf.json',
    'src-tauri/capabilities/default.json',
    'src-tauri/src/lib.rs',
    'src-tauri/src/audio_capture.rs',
    'src-tauri/src/privacy.rs',
    'src-tauri/src/voiceprint.rs',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(projectRoot, rel)), `缺少关键文件: ${rel}`);
  }
  const protoHtml = fs.readFileSync(
    path.join(projectRoot, 'prototype/meeting_decision_cockpit.html'),
    'utf-8'
  );
  assert.ok(protoHtml.includes('现场节奏'));
  assert.ok(protoHtml.includes('实时字幕'));
  assert.ok(protoHtml.includes('观点立场'));
  assert.ok(protoHtml.includes('观点立场矩阵'));
  assert.ok(protoHtml.includes('共识脑图'));
  assert.ok(protoHtml.includes('待办与责任人'));
  for (const needle of [
    '<html lang="zh-CN" data-theme="frost">',
    'html[data-theme="frost"]',
    'id="themeToggle"',
    'class="frostScene"',
    'class="frostPhoto"',
    'url("data:image/jpeg;base64,',
    'data-theme-set="mist"',
    'data-theme-set="frost"',
    "savedTheme = localStorage.getItem(THEME_KEY) || 'frost'",
    'var THEME_KEY',
    'mdc-theme',
    'id="i-snow"',
    'id="i-sun"',
  ]) {
    assert.ok(protoHtml.includes(needle), `原型缺少主题要素: ${needle}`);
  }
  for (const needle of [
    'data-panel="history"',
    'data-tab="history"',
    'data-go="history"',
    'id="historyList"',
    'id="historyDetail"',
    'id="shareBody"',
    'id="liveFilters"',
    'id="voiceRoster"',
    'id="stanceCount"',
    'repeat(var(--st-cols,4)',
    'var SPEAKERS = {',
    'var SPEAKER_ORDER',
    'var NEW_SPEAKERS',
    'function computeShares()',
    'function renderShare()',
    'function renderWhoChips()',
    'function addStanceColumn(',
    'function onSpeakerBorn(',
    'var HISTORY = [',
    'function applySearch()',
  ]) {
    assert.ok(protoHtml.includes(needle), `原型缺少面板联动/历史会议要素: ${needle}`);
  }
  // 搜索框须位于标题行内、与「会议决策系统」标题同行右侧
  const headStart = protoHtml.indexOf('<section class="headrow">');
  const headEnd = protoHtml.indexOf('</section>', headStart);
  const searchAt = protoHtml.indexOf('id="searchInput"');
  assert.ok(headStart > 0 && searchAt > headStart && searchAt < headEnd, '搜索框应位于标题行内（与会议决策系统标题平行）');
  const headHtml = protoHtml.slice(headStart, headEnd);
  assert.ok(headHtml.indexOf('<h1>会议决策系统</h1>') < headHtml.indexOf('id="searchInput"'), '搜索框应位于会议决策系统标题右侧');
  const topbarStart = protoHtml.indexOf('<header class="topbar">');
  const topbarEnd = protoHtml.indexOf('</header>', topbarStart);
  assert.ok(protoHtml.indexOf('id="searchInput"') > topbarEnd, '顶栏中不应再保留搜索框');
});
