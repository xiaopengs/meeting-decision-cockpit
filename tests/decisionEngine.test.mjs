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
    'var DEMO_XFILES',
    'function buildSessionSpeakers(',
    'function computeShares()',
    'function renderShare()',
    'function renderWhoChips()',
    'function addStanceColumn(',
    'id="xfileDrawer"',
    'id="xfileSection"',
    'id="railXfile"',
    'id="shareEmpty"',
    'var HISTORY = [',
    'function applySearch()',
  ]) {
    assert.ok(protoHtml.includes(needle), `原型缺少面板联动/历史会议要素: ${needle}`);
  }
  // v8：移除「预设发言人 + 声纹采样绑定」旧模型
  for (const gone of ['id="voiceSampleBtn"', '参会人与声纹', 'var NEW_SPEAKERS', 'function onSpeakerBorn(', 'resetRegistryToSeed']) {
    assert.ok(!protoHtml.includes(gone), `原型应已移除旧预设发言人模型: ${gone}`);
  }
  // 搜索框已收进历史会议面板（标题行与顶栏不再有搜索框）
  const headStart = protoHtml.indexOf('<section class="headrow">');
  const headEnd = protoHtml.indexOf('</section>', headStart);
  const searchAt = protoHtml.indexOf('id="searchInput"');
  assert.ok(headStart > 0 && headEnd > headStart, '缺少标题行结构');
  assert.ok(!protoHtml.slice(headStart, headEnd).includes('search'), '标题行中不应再有搜索框');
  const histStart = protoHtml.indexOf('data-panel="history"');
  const wizardAt = protoHtml.indexOf('<!-- ===== new meeting wizard ===== -->');
  assert.ok(histStart > 0 && searchAt > histStart && searchAt < wizardAt, '搜索框应位于历史会议面板内');
  assert.ok(protoHtml.includes('class="search histSearch"'), '历史会议面板应包含搜索框容器');

  // mock 演示收进顶栏按钮；决策准备度与声纹识别准确率及推演弹窗入口已移除
  assert.ok(protoHtml.includes('id="demoBtn"'), '顶栏应包含「演示」按钮');
  for (const gone of ['决策准备度', '声纹识别准确率', 'id="openModal"', 'id="modal"']) {
    assert.ok(!protoHtml.includes(gone), `原型应已移除: ${gone}`);
  }

  // React 工程同步：演示按钮、历史会议内搜索、移除准备度/准确率与弹窗
  const cockpitTsx = fs.readFileSync(path.join(projectRoot, 'src/cockpit/MeetingCockpit.tsx'), 'utf-8');
  const historyTsx = fs.readFileSync(path.join(projectRoot, 'src/cockpit/HistoryPanel.tsx'), 'utf-8');
  assert.ok(cockpitTsx.includes('id="demoBtn"'), 'React 版应包含「演示」按钮');
  assert.ok(!/决策准备度|声纹识别准确率|openModal|InsightModal/.test(cockpitTsx), 'React 版应已移除准备度/准确率/推演弹窗');
  assert.ok(historyTsx.includes('id="searchInput"') && historyTsx.includes('histSearch'), 'React 版搜索框应位于历史会议面板内');
  assert.ok(!fs.existsSync(path.join(projectRoot, 'src/cockpit/InsightModal.tsx')), 'InsightModal 组件应已删除');

  // v8：人物 X 档案（声纹自动识别，不再预设发言人）双端同步
  const drawerTsx = path.join(projectRoot, 'src/cockpit/XFileDrawer.tsx');
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/xfileProfiles.js')), '缺少 X 档案领域模块 xfileProfiles.js');
  assert.ok(fs.existsSync(drawerTsx), '缺少 X 档案抽屉组件 XFileDrawer.tsx');
  const drawerSrc = fs.readFileSync(drawerTsx, 'utf-8');
  for (const needle of ['id="xfileDrawer"', 'id="xfList"', 'id="xfName"', 'id="xfBackground"', 'id="xfPersonality"', 'id="xfViewpoints"', 'id="xfEnroll"', 'id="xfSave"']) {
    assert.ok(drawerSrc.includes(needle), `X 档案抽屉缺少要素: ${needle}`);
  }
  assert.ok(cockpitTsx.includes('xfileProfiles') && cockpitTsx.includes('buildSessionSpeakers'), 'React 版应由 X 档案声纹派生本场发言人');
  assert.ok(cockpitTsx.includes('id="railXfile"'), 'React 侧栏应包含 X 档案入口');
  assert.ok(!/voiceSampleBtn|SEED_REGISTRY|SEED_ORDER/.test(cockpitTsx), 'React 版应已移除预设发言人注册表与声纹采样');
  const liveTsx = fs.readFileSync(path.join(projectRoot, 'src/cockpit/LivePanel.tsx'), 'utf-8');
  assert.ok(liveTsx.includes('data-bind-who') && liveTsx.includes('未识别 · 点击建档'), '实时字幕应支持未知发言人点击建档');
  const shareTsx = fs.readFileSync(path.join(projectRoot, 'src/cockpit/SharePanel.tsx'), 'utf-8');
  assert.ok(shareTsx.includes('id="shareEmpty"') && shareTsx.includes('尚未识别到发言人'), '发言分布应包含未识别空态');
});
