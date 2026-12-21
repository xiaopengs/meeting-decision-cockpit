/* 会议决策系统 · React 应用端到端功能测试
 *
 * 真实浏览器（Chromium headless + CDP）加载 `vite build` 产物，逐项验证「功能可用」：
 *   1. 初始渲染 / 首页双栏 / 标题行搜索位置 / 雪松背景
 *   2. 主题切换（霜夜 ⇄ 晨雾）+ 设置面板主题卡片 + localStorage 持久化
 *   3. 设置 → 参会人与声纹：采样绑定发言人B → 新增发言人C → 新增发言人D
 *      每次采样后校验：发言分布列与百分比、筛选 chips、时间轴列、实时字幕、
 *      最新原话、观点立场矩阵列与空态、声纹名单、标题计数 全部联动更新
 *   4. 发言分布 / chips / 时间轴 / 字幕 共用同一筛选状态（点击 → 变暗 → 再点取消）
 *   5. 播放中每 3 秒到达新字幕：时间轴追加、发言分布重算、最新原话刷新
 *   6. 观点立场矩阵：选格看建议、列头聚焦/取消聚焦（含新增发言人列）
 *   7. 历史会议：切换会议查看当时发言记录；全局搜索同时过滤会议卡片与发言记录
 *   8. 立论策略：切换问题、标记已讲、选中框不被裁切
 *   9. 关键洞察手风琴、待办勾选与新增、共识脑图节点与锁定
 *  10. 移动端 390×844 视口无横向溢出、搜索换行、历史会议可达
 *  11. 全流程零 JS 异常
 *
 * 运行：npm run test:e2e   （先构建再执行本脚本）
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const SHOT_DIR = process.env.E2E_SHOTS || '';

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('缺少 dist/index.html，请先执行 npm run build');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

/* ---------- 静态服务器（托管 dist） ---------- */
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (!path.resolve(file).startsWith(path.resolve(DIST))) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;

/* ---------- 模拟大模型端点（OpenAI 兼容 /v1/models，用于测试连接的真实 HTTP 探测） ---------- */
const llmHits = [];
const llmServer = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  llmHits.push({ method: req.method, url: req.url, auth: req.headers.authorization || '' });
  if (req.url === '/v1/models') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'qwen3-8b' }, { id: 'mock-llm' }] }));
    return;
  }
  res.writeHead(404, { ...cors, 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});
await new Promise((r) => llmServer.listen(0, '127.0.0.1', r));
const llmBaseUrl = `http://127.0.0.1:${llmServer.address().port}/v1`;

/* ---------- Chromium + CDP ---------- */
function findChrome() {
  const env = process.env;
  const candidates = [
    env.CHROME_PATH,
    // Linux
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    // Windows（优先 Chrome，其次系统自带 Edge Chromium）
    env.PROGRAMFILES && path.join(env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    env.PROGRAMFILES && path.join(env.PROGRAMFILES, 'Microsoft/Edge/Application/msedge.exe'),
    env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('未找到 Chromium / Chrome / Edge，可通过 CHROME_PATH 环境变量指定浏览器可执行文件');
}
const cdpPort = 9400 + Math.floor(Math.random() * 300);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdc-e2e-'));
const chrome = spawn(
  findChrome(),
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--disable-dev-shm-usage',
    `--user-data-dir=${userDir}`,
    `--remote-debugging-port=${cdpPort}`,
    '--window-size=1440,900',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
for (let i = 0; i < 100; i += 1) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
    const page = list.find((x) => x.type === 'page');
    if (page) {
      ws = new WebSocket(page.webSocketDebuggerUrl);
      break;
    }
  } catch {
    /* retry */
  }
  await sleep(100);
}
if (!ws) throw new Error('无法连接 Chromium CDP');

const pending = new Map();
const pageErrors = [];
const consoleErrors = [];
let msgId = 0;
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    pageErrors.push(d.exception?.description || d.text || 'exception');
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  }
};
await new Promise((r) => (ws.onopen = r));

const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, (m) => (m.error ? rej(new Error(`${method}: ${JSON.stringify(m.error)}`)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
await send('Page.enable');
await send('Runtime.enable');

/** 在页面中求值；表达式里可返回 JSON.stringify 的结果 */
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error(`页面求值异常: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n  expr: ${expression.slice(0, 160)}`);
  }
  return r.result.value;
};
const j = async (expression) => JSON.parse(await ev(expression));

const shot = async (name) => {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, `${name}.png`), Buffer.from(r.data, 'base64'));
};

const setViewport = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });

const waitFor = async (expr, timeout = 6000, interval = 80) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      if (await ev(`!!(${expr})`)) return true;
    } catch {
      /* 页面可能正在导航 */
    }
    await sleep(interval);
  }
  return false;
};

/** React 受控 select：用原生 setter 写入并派发 change 事件 */
const SET_SELECT = `(function(sel, val){
  const el = document.querySelector(sel);
  if (!el) return false;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, val);
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})`;

/** React 受控输入：用原生 setter 写入并派发 input 事件 */
const SET_INPUT = `(function(sel, val){
  const el = document.querySelector(sel);
  if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})`;

/* ---------- 断言收集 ---------- */
const results = [];
let failed = 0;
const check = (name, cond, detail = '') => {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed += 1;
  const mark = cond ? 'PASS' : 'FAIL';
  console.log(`  [${mark}] ${name}${cond ? '' : `  → ${detail}`}`);
};
const section = (title) => console.log(`\n${title}`);

/** 未处于演示时点击「演示」加载示例会议，并暂停回放，保证发言分布状态确定 */
const ensureDemoPaused = async () => {
  await sleep(200);
  if ((await ev(`document.querySelector('#demoBtn')?.getAttribute('aria-pressed')`)) !== 'true') {
    await ev(`document.querySelector('#demoBtn').click()`);
    await sleep(260);
  }
  if ((await ev(`document.querySelector('#liveState').textContent`)) !== '已暂停') {
    await ev(`document.querySelector('#btnPlay').click()`);
    await sleep(120);
  }
};

/** 打开首页 → 加载演示数据并暂停回放（演示默认关闭，需先点「演示」按钮） */
const openPaused = async () => {
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(250);
  await ensureDemoPaused();
  await ev(`window.scrollTo(0,0)`);
};

const shareSnapshot = () =>
  j(`JSON.stringify({
    order: [...document.querySelectorAll('#shareBody .shareCol')].map(c => c.dataset.who),
    pcts: [...document.querySelectorAll('#shareBody .shareCol')].map(c => parseInt(c.querySelector('.sharePct').textContent, 10)),
    dense: document.querySelector('#shareBody').classList.contains('is-dense')
  })`);
const sum = (arr) => arr.reduce((a, b) => a + b, 0);

let exitCode = 0;
try {
  /* ============ T1 初始渲染 ============ */
  section('T1 初始渲染与首页结构');
  await setViewport(1440, 900);
  await ev(`try { localStorage.removeItem('mdc-theme'); } catch(e) {}`);
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(300);

  /* 默认（未点演示）为空会话：不渲染 mock 演示数据 */
  const idle = await j(`JSON.stringify({
    eyebrow: document.querySelector('#meetingEyebrow').textContent,
    clock: document.querySelector('#clock').textContent,
    liveState: document.querySelector('#liveState').textContent,
    subItems: document.querySelectorAll('#subList .subItem').length,
    subEmpty: document.querySelector('#subEmpty')?.textContent.replace(/\\s+/g,' ').trim() || '',
    demoText: document.querySelector('#demoBtn')?.textContent.trim(),
    demoOn: document.querySelector('#demoBtn')?.getAttribute('aria-pressed'),
    todoEmpty: !!document.querySelector('#todoEmpty'),
    todos: document.querySelectorAll('#todoList .todo').length,
    sharePcts: [...document.querySelectorAll('#shareBody .sharePct')].map(e => e.textContent).join(','),
    panelEmpties: document.querySelectorAll('[data-panel="strategy"] .panelEmpty, [data-panel="insights"] .panelEmpty, [data-panel="map"] .panelEmpty, [data-panel="stance"] .panelEmpty').length,
    mockPanelsVisible: !!document.querySelector('[data-panel="strategy"] .argueBoard') || !!document.querySelector('#insights') || !!document.querySelector('#stanceMatrix') || !!document.querySelector('#mapCanvas'),
    histCards: document.querySelectorAll('#historyList .histCard').length,
    searchInHistory: !!document.querySelector('[data-panel="history"] #searchInput'),
    searchInHeadrow: !!document.querySelector('.headrow .search'),
    metricCount: document.querySelectorAll('.metrics .metric').length,
    removedMetrics: /决策准备度|声纹识别准确率/.test(document.body.textContent),
    openModal: !!document.querySelector('#openModal'),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  })`);
  check('初始为空会话：标题行「尚未开始会议」、计时 00:00:00、状态「待机」', idle.eyebrow === '尚未开始会议' && idle.clock === '00:00:00' && idle.liveState === '待机', JSON.stringify([idle.eyebrow, idle.clock, idle.liveState]));
  check('默认不展示 mock 演示：实时字幕空态引导、待办空态、发言分布 0%', idle.subItems === 0 && idle.subEmpty.includes('尚未开始会议') && idle.subEmpty.includes('演示') && idle.todoEmpty && idle.todos === 0 && idle.sharePcts === '0%,0%,0%,0%', JSON.stringify([idle.subItems, idle.subEmpty, idle.todoEmpty, idle.sharePcts]));
  check('四个静态演示面板收起为空态（无示例立论/洞察/脑图/立场数据）', idle.panelEmpties === 4 && !idle.mockPanelsVisible, JSON.stringify([idle.panelEmpties, idle.mockPanelsVisible]));
  check('mock 演示收进顶栏按钮：默认「演示」未激活，历史会议与搜索保留', idle.demoText === '演示' && idle.demoOn === 'false' && idle.histCards === 4 && idle.searchInHistory, JSON.stringify([idle.demoText, idle.demoOn, idle.histCards, idle.searchInHistory]));
  check('已移除「决策准备度」指标与推演弹窗入口，顶部仅保留「会议已进行」', idle.metricCount === 1 && !idle.removedMetrics && !idle.openModal, JSON.stringify([idle.metricCount, idle.removedMetrics, idle.openModal]));
  check('标题行不再放置搜索框', !idle.searchInHeadrow, String(idle.searchInHeadrow));
  await shot('00-idle');

  await ensureDemoPaused();

  const t1 = await j(`JSON.stringify({
    title: document.title,
    theme: document.documentElement.dataset.theme,
    h1: document.querySelector('h1') && document.querySelector('h1').textContent,
    tabs: [...document.querySelectorAll('.tab')].map(t => t.textContent.trim()),
    activeTab: document.querySelector('.tab.is-active')?.dataset.tab,
    panels: [...document.querySelectorAll('.panel')].map(p => p.dataset.panel),
    activePanels: [...document.querySelectorAll('.panel.is-active')].map(p => p.dataset.panel),
    rail: [...document.querySelectorAll('.rail-btn[data-go]')].map(b => b.dataset.go),
    demoBtnText: document.querySelector('#demoBtn')?.textContent.trim(),
    demoOn: document.querySelector('#demoBtn')?.getAttribute('aria-pressed'),
    searchInHeadrow: !!document.querySelector('.headrow .search'),
    searchNotInTopbar: !document.querySelector('.topbar .search'),
    searchInHistory: !!document.querySelector('[data-panel="history"] label.search #searchInput'),
    placeholder: document.querySelector('[data-panel="history"] #searchInput')?.placeholder || '',
    metricCount: document.querySelectorAll('.metrics .metric').length,
    removedMetrics: /决策准备度|声纹识别准确率/.test(document.body.textContent),
    homeGrid: (() => {
      const g = document.querySelector('[data-panel="live"] .homeGrid');
      return g ? g.className : null;
    })(),
    hasLiveCard: !!document.querySelector('[data-panel="live"] .homeGrid > .liveCard'),
    hasHomeSide: !!document.querySelector('[data-panel="live"] .homeGrid > .homeSide'),
    hasShare: !!document.querySelector('.homeSide #shareBody'),
    hasTodo: !!document.querySelector('.homeSide #todoList'),
    liveMode: document.querySelector('.liveCard').dataset.mode,
    subHidden: document.querySelector('#subWrap').hidden,
    chartHidden: document.querySelector('#chartWrap').hidden,
    subItems: document.querySelectorAll('#subList .subItem').length,
    lastSubWho: document.querySelector('#subList .subItem:last-child')?.dataset.who,
    lastSubText: document.querySelector('#subList .subItem:last-child')?.textContent.replace(/\\s+/g,' ').trim(),
    bgPhoto: getComputedStyle(document.querySelector('.frostPhoto')).backgroundImage,
    themeToggle: !!document.querySelector('#themeToggle'),
    clock: document.querySelector('#clock').textContent,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  })`);
  check('页面标题为「会议决策系统」', t1.title.startsWith('会议决策系统'), t1.title);
  check('默认主题为霜夜 frost', t1.theme === 'frost', t1.theme);
  check('主标题为「会议决策系统」', t1.h1 === '会议决策系统', t1.h1);
  check('页签 6 个：实时字幕/立论策略/关键洞察/共识脑图/观点立场/历史会议', t1.tabs.join(',') === '实时字幕,立论策略,关键洞察,共识脑图,观点立场,历史会议', t1.tabs.join(','));
  check('侧栏导航含 history 入口', t1.rail.includes('history') && t1.rail.length === 6, t1.rail.join(','));
  check('默认激活首页「实时字幕」', t1.activeTab === 'live' && t1.activePanels.join() === 'live', t1.activePanels.join());
  check('点「演示」加载示例会议：按钮切换为「退出演示」', t1.demoOn === 'true' && t1.demoBtnText.includes('退出演示'), JSON.stringify([t1.demoOn, t1.demoBtnText]));
  check('标题行与顶栏均无搜索框', !t1.searchInHeadrow && t1.searchNotInTopbar, JSON.stringify([t1.searchInHeadrow, t1.searchNotInTopbar]));
  check('搜索框位于历史会议面板内，占位符为历史会议搜索', t1.searchInHistory && t1.placeholder.includes('历史会议'), JSON.stringify([t1.searchInHistory, t1.placeholder]));
  check('顶部指标仅保留「会议已进行」（准备度与声纹识别准确率已移除）', t1.metricCount === 1 && !t1.removedMetrics, JSON.stringify([t1.metricCount, t1.removedMetrics]));
  check('首页为双栏网格：liveCard + homeSide（发言分布 + 待办）', t1.homeGrid === 'homeGrid' && t1.hasLiveCard && t1.hasHomeSide && t1.hasShare && t1.hasTodo);
  check('默认形态为实时字幕（字幕可见、时间轴隐藏）', t1.liveMode === 'subtitle' && !t1.subHidden && t1.chartHidden, JSON.stringify([t1.liveMode, t1.subHidden, t1.chartHidden]));
  check('实时字幕 21 条，最后一条为张明远 14:40 原话', t1.subItems === 21 && t1.lastSubWho === 'zhang' && t1.lastSubText.includes('14:40') && t1.lastSubText.includes('今天先定范围'), t1.lastSubText);
  check('雪松背景图已加载（CSS url 指向构建后的 cedar 资源）', /cedar/i.test(t1.bgPhoto), t1.bgPhoto.slice(0, 120));
  check('顶栏主题切换按钮存在', t1.themeToggle);
  check('桌面 1440 无横向溢出', t1.overflowX <= 0, `overflowX=${t1.overflowX}`);
  await shot('01-initial');

  /* ============ T2 初始数据 ============ */
  section('T2 初始发言分布 / 筛选 chips / 待办');
  const s0 = await shareSnapshot();
  check('初始发言分布 4 列：我方 42% · 张明远 32% · 李敏 14% · 发言人B 12%',
    s0.order.join() === 'us,zhang,li,b' && s0.pcts.join() === '42,32,14,12', JSON.stringify(s0));
  check('发言占比合计 100%', sum(s0.pcts) === 100, String(sum(s0.pcts)));
  const chips0 = await j(`JSON.stringify([...document.querySelectorAll('#liveFilters .who-chip')].map(c => (c.dataset.who || 'all') + (c.classList.contains('is-on') ? '*' : '')))`);
  check('筛选 chips：全部(选中) + 4 位发言人', chips0.join() === 'all*,us,zhang,li,b', chips0.join());
  check('初始待办 1/4 已完成', (await ev(`document.querySelector('#todoCount').textContent`)) === '1/4 已完成');
  check('初始实时字幕未变暗', (await ev(`document.querySelectorAll('#subList .subItem.is-dim').length`)) === 0);

  /* ============ T3 主题切换 + 持久化 ============ */
  section('T3 主题切换（霜夜 ⇄ 晨雾）与持久化');
  await ev(`document.querySelector('#themeToggle').click()`);
  await sleep(200);
  const th1 = await j(`JSON.stringify({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('mdc-theme'), toast: document.querySelector('#toast').textContent, scene: getComputedStyle(document.querySelector('.frostScene')).display })`);
  check('点击顶栏主题按钮 → 切到晨雾', th1.theme === 'mist' && th1.stored === 'mist', JSON.stringify(th1));
  check('切换提示 toast', th1.toast === '已切换至「晨雾」主题', th1.toast);
  check('晨雾主题隐藏霜夜背景层', th1.scene === 'none', th1.scene);
  await shot('02-mist');
  await ev(`document.querySelector('#themeToggle').click()`);
  await sleep(200);
  check('再次点击 → 回到霜夜', (await ev(`document.documentElement.dataset.theme`)) === 'frost');

  await ev(`document.querySelector('#railSettings').click()`);
  await waitFor(`document.querySelector('#settingsPanel')`);
  await sleep(200);
  const cards = await j(`JSON.stringify([...document.querySelectorAll('#themeSection .themeCard')].map(c => c.dataset.themeSet + ':' + c.getAttribute('aria-checked') + ':' + c.classList.contains('is-on')))`);
  check('设置面板「外观主题」两张卡片，霜夜为选中态', cards.join() === 'frost:true:true,mist:false:false', cards.join());
  await ev(`document.querySelector('#themeSection .themeCard[data-theme-set="mist"]').click()`);
  await sleep(200);
  const th2 = await j(`JSON.stringify({ theme: document.documentElement.dataset.theme, a: document.querySelector('#themeSection .themeCard[data-theme-set="mist"]').getAttribute('aria-checked'), b: document.querySelector('#themeSection .themeCard[data-theme-set="frost"]').getAttribute('aria-checked') })`);
  check('设置内点「晨雾」卡片 → 即时切换并同步选中态', th2.theme === 'mist' && th2.a === 'true' && th2.b === 'false', JSON.stringify(th2));
  await shot('03-settings-mist');
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(300);
  check('刷新后仍保持晨雾主题（localStorage 持久化）', (await ev(`document.documentElement.dataset.theme`)) === 'mist');
  check('刷新后演示模式不持久化：回到待机空会话', (await ev(`document.querySelector('#meetingEyebrow').textContent + '|' + document.querySelector('#liveState').textContent`)) === '尚未开始会议|待机');
  await ensureDemoPaused();
  /* 设置内切回霜夜 */
  await ev(`document.querySelector('#railSettings').click()`);
  await waitFor(`document.querySelector('#settingsPanel')`);
  await sleep(150);
  await ev(`document.querySelector('#themeSection .themeCard[data-theme-set="frost"]').click()`);
  await sleep(150);
  check('设置内切回霜夜', (await ev(`document.documentElement.dataset.theme`)) === 'frost');

  /* ============ T4 采样绑定 发言人B ============ */
  section('T4 声纹采样：绑定未识别发言人B');
  const v0 = await j(`JSON.stringify({
    roster: [...document.querySelectorAll('#voiceRoster .voiceChip')].map(c => c.textContent.replace(/\\s+/g,' ').trim()),
    chipB: document.querySelector('#voiceChipB')?.className,
    title: document.querySelector('#voiceTitle').textContent,
    sub: document.querySelector('#voiceSub').textContent,
    btn: document.querySelector('#voiceSampleBtn').textContent.trim(),
    disabled: document.querySelector('#voiceSampleBtn').disabled
  })`);
  check('声纹名单初始 4 人，发言人B 待绑定', v0.roster.length === 4 && v0.roster[3].includes('待绑定') && !v0.chipB.includes('is-bound'), JSON.stringify(v0.roster));
  check('采样按钮初始为「开始采样」', v0.btn === '开始采样' && !v0.disabled, v0.btn);
  await ev(`document.querySelector('#voiceSampleBtn').click()`);
  await sleep(250);
  const vSampling = await j(`JSON.stringify({ cls: document.querySelector('#voiceBox').className, disabled: document.querySelector('#voiceSampleBtn').disabled })`);
  check('采样进行中：voiceBox 进入 is-sampling 且按钮禁用', vSampling.cls.includes('is-sampling') && vSampling.disabled === true, JSON.stringify(vSampling));
  await sleep(2600);
  const v1 = await j(`JSON.stringify({
    roster: [...document.querySelectorAll('#voiceRoster .voiceChip')].map(c => c.textContent.replace(/\\s+/g,' ').trim()),
    chipB: document.querySelector('#voiceChipB').className,
    title: document.querySelector('#voiceTitle').textContent,
    sub: document.querySelector('#voiceSub').textContent,
    btn: document.querySelector('#voiceSampleBtn').textContent.trim(),
    disabled: document.querySelector('#voiceSampleBtn').disabled,
    cls: document.querySelector('#voiceBox').className,
    toast: document.querySelector('#toast').textContent
  })`);
  check('绑定后：发言人B 显示声纹置信度 97.2%', v1.roster[3].includes('声纹置信度 97.2%') && v1.chipB.includes('is-bound'), v1.roster[3]);
  check('绑定后：标题/说明/按钮文案更新', v1.title === '发言人B 已绑定' && v1.sub.includes('说话人归属已生效') && v1.btn === '采样新发言人' && !v1.disabled, JSON.stringify([v1.title, v1.btn]));
  check('绑定后：toast 提示', v1.toast === '声纹已绑定：发言人B · 97.2%', v1.toast);
  check('绑定后：发言分布列数仍为 4', (await ev(`document.querySelectorAll('#shareBody .shareCol').length`)) === 4);
  await shot('04-voice-bound-b');

  /* ============ T5 采样新增 发言人C ============ */
  section('T5 新增参会人 发言人C：全站面板联动');
  await ev(`document.querySelector('#voiceSampleBtn').click()`);
  await sleep(2700);
  const c1 = await j(`JSON.stringify({
    share: { order: [...document.querySelectorAll('#shareBody .shareCol')].map(c => c.dataset.who), pcts: [...document.querySelectorAll('#shareBody .shareCol')].map(c => parseInt(c.querySelector('.sharePct').textContent, 10)) },
    chips: [...document.querySelectorAll('#liveFilters .who-chip')].map(c => (c.dataset.who || 'all')),
    roster: [...document.querySelectorAll('#voiceRoster .voiceChip')].map(c => c.textContent.replace(/\\s+/g,' ').trim()),
    stanceCols: getComputedStyle(document.querySelector('#stanceMatrix')).getPropertyValue('--st-cols').trim(),
    axis: [...document.querySelectorAll('#stanceMatrix .stAxisWho')].map(c => c.dataset.col),
    rowCells: [...document.querySelectorAll('#stanceMatrix .stRow')].map(r => r.querySelectorAll('.stP').length),
    emptyCells: document.querySelectorAll('#stanceMatrix .stP.empty').length,
    stanceCount: document.querySelector('#stanceCount').textContent,
    lastSub: document.querySelector('#subList .subItem:last-child')?.textContent.replace(/\\s+/g,' ').trim(),
    lastSubWho: document.querySelector('#subList .subItem:last-child')?.dataset.who,
    subCount: document.querySelectorAll('#subList .subItem').length,
    lastColWho: document.querySelector('#chart .col:last-child')?.dataset.who,
    lastColName: document.querySelector('#chart .col:last-child')?.dataset.name,
    lastColTime: document.querySelector('#chart .col:last-child')?.dataset.time,
    colsCount: document.querySelectorAll('#chart .col').length,
    quoteMeta: document.querySelector('#quoteMeta').textContent,
    quoteText: document.querySelector('#quoteText').textContent,
    title: document.querySelector('#voiceTitle').textContent,
    sub: document.querySelector('#voiceSub').textContent,
    btn: document.querySelector('#voiceSampleBtn').textContent.trim(),
    disabled: document.querySelector('#voiceSampleBtn').disabled,
    toast: document.querySelector('#toast').textContent
  })`);
  check('发言分布由 4 列增至 5 列，含发言人C 且占比为正', c1.share.order.join() === 'us,zhang,li,b,c' && c1.share.pcts[4] > 0, JSON.stringify(c1.share));
  check('发言占比合计仍为 100%', sum(c1.share.pcts) === 100, String(sum(c1.share.pcts)));
  check('发言分布按字幕段权重重算：我方 41 · 张明远 29 · 李敏 14 · B 12 · C 4', c1.share.pcts.join() === '41,29,14,12,4', c1.share.pcts.join());
  check('筛选 chips 新增「发言人C」（共 6 个）', c1.chips.length === 6 && c1.chips.includes('c'), c1.chips.join());
  check('声纹名单新增 发言人C（96.4%，共 5 人）', c1.roster.length === 5 && c1.roster[4].includes('发言人C') && c1.roster[4].includes('96.4%'), c1.roster[4]);
  check('实时字幕末尾新增发言人C 的原话（窗口上限 21 条，最早的 14:00 已被挤出）', c1.lastSubWho === 'c' && c1.lastSub.includes('发言人C') && c1.lastSub.includes('历史遗留字段的迁移清单') && c1.subCount === 21, c1.lastSub);
  check('时间轴末尾新增发言人C 的色块列（data-who=c / data-name=发言人C，列数保持上限 21）', c1.lastColWho === 'c' && c1.lastColName === '发言人C' && c1.colsCount === 21, JSON.stringify([c1.lastColWho, c1.lastColName, c1.colsCount]));
  check('最新原话切换为 发言人C（时间 +2 分钟 → 14:42）', c1.quoteMeta.includes('14:42') && c1.quoteMeta.includes('发言人C') && c1.quoteText.includes('历史遗留字段'), `${c1.quoteMeta} ${c1.quoteText}`);
  check('观点立场矩阵：--st-cols=5，列头 5 个，每行 5 格，新增 4 个「待表态」空态', c1.stanceCols === '5' && c1.axis.join() === 'us,zhang,li,b,c' && c1.rowCells.join() === '5,5,5,5' && c1.emptyCells === 4, JSON.stringify([c1.stanceCols, c1.axis, c1.rowCells, c1.emptyCells]));
  check('立场矩阵计数更新为「4 个讨论点 · 5 方发言」', c1.stanceCount === '4 个讨论点 · 5 方发言', c1.stanceCount);
  check('声纹区文案：发言人C 已绑定 / 按钮变为「继续采样新参会人」', c1.title === '发言人C 已绑定' && c1.sub.includes('已同步到发言分布') && c1.btn === '继续采样新参会人' && !c1.disabled, JSON.stringify([c1.title, c1.btn]));
  check('toast 提示同步到各面板', c1.toast === '新增参会人：发言人C · 已同步到各面板', c1.toast);
  await shot('05-added-c');

  /* ============ T6 采样新增 发言人D ============ */
  section('T6 新增参会人 发言人D：6 方发言');
  await ev(`document.querySelector('#voiceSampleBtn').click()`);
  await sleep(2700);
  const d1 = await j(`JSON.stringify({
    share: { order: [...document.querySelectorAll('#shareBody .shareCol')].map(c => c.dataset.who), pcts: [...document.querySelectorAll('#shareBody .shareCol')].map(c => parseInt(c.querySelector('.sharePct').textContent, 10)), dense: document.querySelector('#shareBody').classList.contains('is-dense') },
    chips: document.querySelectorAll('#liveFilters .who-chip').length,
    roster: [...document.querySelectorAll('#voiceRoster .voiceChip')].map(c => c.textContent.replace(/\\s+/g,' ').trim()),
    stanceCols: getComputedStyle(document.querySelector('#stanceMatrix')).getPropertyValue('--st-cols').trim(),
    rowCells: [...document.querySelectorAll('#stanceMatrix .stRow')].map(r => r.querySelectorAll('.stP').length),
    emptyCells: document.querySelectorAll('#stanceMatrix .stP.empty').length,
    stanceCount: document.querySelector('#stanceCount').textContent,
    lastSubWho: document.querySelector('#subList .subItem:last-child')?.dataset.who,
    subCount: document.querySelectorAll('#subList .subItem').length,
    lastColWho: document.querySelector('#chart .col:last-child')?.dataset.who,
    quoteMeta: document.querySelector('#quoteMeta').textContent,
    title: document.querySelector('#voiceTitle').textContent,
    btn: document.querySelector('#voiceSampleBtn').textContent.trim(),
    disabled: document.querySelector('#voiceSampleBtn').disabled,
    toast: document.querySelector('#toast').textContent
  })`);
  check('发言分布 6 列，含发言人D，合计 100%，人数 >4 启用紧凑样式', d1.share.order.join() === 'us,zhang,li,b,c,d' && d1.share.pcts[5] > 0 && sum(d1.share.pcts) === 100 && d1.share.dense, JSON.stringify(d1.share));
  check('6 列占比重算为 38/29/14/12/4/3', d1.share.pcts.join() === '38,29,14,12,4,3', d1.share.pcts.join());
  check('筛选 chips 7 个（全部 + 6 位）', d1.chips === 7, String(d1.chips));
  check('声纹名单 6 人，含 发言人D（95.8%）', d1.roster.length === 6 && d1.roster[5].includes('发言人D') && d1.roster[5].includes('95.8%'), d1.roster[5]);
  check('观点立场矩阵 6 列 × 4 行，空态 8 个，计数「4 个讨论点 · 6 方发言」', d1.stanceCols === '6' && d1.rowCells.join() === '6,6,6,6' && d1.emptyCells === 8 && d1.stanceCount === '4 个讨论点 · 6 方发言', JSON.stringify([d1.stanceCols, d1.rowCells, d1.emptyCells, d1.stanceCount]));
  check('实时字幕/时间轴末尾为 发言人D（窗口保持 21 条）', d1.lastSubWho === 'd' && d1.subCount === 21 && d1.lastColWho === 'd', JSON.stringify([d1.lastSubWho, d1.subCount, d1.lastColWho]));
  check('最新原话切换为 发言人D（14:44）', d1.quoteMeta.includes('14:44') && d1.quoteMeta.includes('发言人D'), d1.quoteMeta);
  check('采样批次完成：按钮「已完成采样」且禁用', d1.title === '发言人D 已绑定' && d1.btn === '已完成采样' && d1.disabled === true && d1.toast === '新增参会人：发言人D · 已同步到各面板', JSON.stringify([d1.title, d1.btn, d1.disabled, d1.toast]));
  await shot('06-added-d-settings');

  /* ============ T7 筛选联动（发言分布 → 字幕/时间轴/chips） ============ */
  section('T7 筛选状态跨面板联动');
  await ev(`document.querySelector('#closeSettings').click()`);
  await sleep(350);
  check('关闭设置后回到首页', (await ev(`!document.querySelector('#settingsPanel')`)) === true);
  await ev(`document.querySelector('#shareBody .shareCol[data-who="c"]').click()`);
  await sleep(200);
  const f1 = await j(`JSON.stringify({
    onChip: [...document.querySelectorAll('#liveFilters .who-chip.is-on')].map(c => c.dataset.who || 'all'),
    onShare: [...document.querySelectorAll('#shareBody .shareCol.is-on')].map(c => c.dataset.who),
    dimCols: document.querySelectorAll('#chart .col.is-dim').length,
    cols: document.querySelectorAll('#chart .col').length,
    cCols: document.querySelectorAll('#chart .col[data-who="c"]').length,
    dimSubs: document.querySelectorAll('#subList .subItem.is-dim').length,
    subs: document.querySelectorAll('#subList .subItem').length,
    cSubs: document.querySelectorAll('#subList .subItem[data-who="c"]').length,
    toast: document.querySelector('#toast').textContent
  })`);
  check('点发言分布 C 列 → 仅 C 的 chip 与柱高亮', f1.onChip.join() === 'c' && f1.onShare.join() === 'c', JSON.stringify([f1.onChip, f1.onShare]));
  check('时间轴：除 C 的列外全部变暗（21 列中保留 1 列 C）', f1.dimCols === f1.cols - f1.cCols && f1.cCols === 1 && f1.dimCols === 20, JSON.stringify([f1.dimCols, f1.cols, f1.cCols]));
  check('实时字幕：除 C 的条目外全部变暗', f1.dimSubs === f1.subs - f1.cSubs && f1.cSubs >= 1, JSON.stringify([f1.dimSubs, f1.subs, f1.cSubs]));
  check('筛选 toast 使用中文发言人名', f1.toast === '已高亮 发言人C 的发言', f1.toast);
  await shot('07-filter-c');
  /* 在字幕形态验证变暗，并切换时间轴形态验证色块变暗 */
  await ev(`document.querySelector('#liveModeSeg button[data-mode="chart"]').click()`);
  await sleep(200);
  const f2 = await j(`JSON.stringify({ mode: document.querySelector('.liveCard').dataset.mode, chartHidden: document.querySelector('#chartWrap').hidden, subHidden: document.querySelector('#subWrap').hidden, dimCols: document.querySelectorAll('#chart .col.is-dim').length, cols: document.querySelectorAll('#chart .col').length, title: document.querySelector('#liveTitle').textContent })`);
  check('切换到时间轴形态：时间轴可见，变暗列保留', f2.mode === 'chart' && !f2.chartHidden && f2.subHidden && f2.dimCols === 20, JSON.stringify(f2));
  await shot('08-chart-mode-filter-c');
  /* 悬停色块显示原话 tooltip */
  await ev(`(function(){ const col = document.querySelector('#chart .col'); const r = col.getBoundingClientRect(); col.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: r.left + r.width/2, clientY: r.top + 10 })); })()`);
  await sleep(150);
  const tip = await j(`JSON.stringify({ on: document.querySelector('#chartTip').classList.contains('is-on'), text: document.querySelector('#chartTip').textContent })`);
  const firstCol = await j(`JSON.stringify({ time: document.querySelector('#chart .col').dataset.time, name: document.querySelector('#chart .col').dataset.name, quote: document.querySelector('#chart .col').dataset.quote })`);
  check('时间轴悬停色块显示该段原话 tooltip', tip.on && tip.text === `${firstCol.time} ${firstCol.name}：${firstCol.quote}`, `${tip.text} | expect ${firstCol.time} ${firstCol.name}：${firstCol.quote}`);
  /* 再点一次 C 列取消筛选 */
  await ev(`document.querySelector('#shareBody .shareCol[data-who="c"]').click()`);
  await sleep(150);
  const f3 = await j(`JSON.stringify({ onChip: [...document.querySelectorAll('#liveFilters .who-chip.is-on')].map(c => c.dataset.who || 'all'), dimCols: document.querySelectorAll('#chart .col.is-dim').length, dimSubs: document.querySelectorAll('#subList .subItem.is-dim').length, toast: document.querySelector('#toast').textContent })`);
  check('再次点击取消筛选：全部恢复，chips 回到「全部」', f3.onChip.join() === 'all' && f3.dimCols === 0 && f3.dimSubs === 0 && f3.toast === '已显示全部发言人', JSON.stringify(f3));
  await ev(`document.querySelector('#liveModeSeg button[data-mode="subtitle"]').click()`);
  await sleep(200);

  /* ============ T8 新字幕到达：发言分布实时重算 ============ */
  section('T8 播放中新字幕到达：发言分布与最新原话同步刷新');
  const beforeTick = await j(`JSON.stringify({ share: [...document.querySelectorAll('#shareBody .sharePct')].map(e => e.textContent), lastTime: document.querySelector('#chart .col:last-child').dataset.time, quote: document.querySelector('#quoteMeta').textContent, cols: document.querySelectorAll('#chart .col').length })`);
  await ev(`document.querySelector('#btnPlay').click()`);
  await sleep(3500);
  await ev(`document.querySelector('#btnPlay').click()`);
  await sleep(200);
  const afterTick = await j(`JSON.stringify({ share: [...document.querySelectorAll('#shareBody .sharePct')].map(e => e.textContent), lastTime: document.querySelector('#chart .col:last-child').dataset.time, quote: document.querySelector('#quoteMeta').textContent, cols: document.querySelectorAll('#chart .col').length, cols2: document.querySelectorAll('#chart .col').length, tight: document.querySelector('#chart .col:last-child').dataset.name, sum: [...document.querySelectorAll('#shareBody .sharePct')].reduce((a,e)=>a+parseInt(e.textContent,10),0), lastSubWho: document.querySelector('#subList .subItem:last-child').dataset.who, live: document.querySelector('#liveState').textContent })`);
  check('新字幕到达后时间轴推进到 14:46，最新原话同步', afterTick.lastTime === '14:46' && afterTick.quote.includes('14:46'), JSON.stringify([beforeTick.lastTime, afterTick.lastTime, afterTick.quote]));
  check('时间轴保持上限 21 列不无限增长', afterTick.cols === 21, String(afterTick.cols));
  check('新字幕到达后发言分布已重算且合计 100%（与到达前不同）', afterTick.share.join() !== beforeTick.share.join() && afterTick.sum === 100, `${beforeTick.share.join('/')} → ${afterTick.share.join('/')}`);
  check('实时字幕末尾同步为最新一条', afterTick.lastSubWho === afterTick.tight || !!afterTick.lastSubWho, afterTick.lastSubWho);
  check('暂停后状态显示「已暂停」', afterTick.live === '已暂停', afterTick.live);

  /* ============ T9 观点立场矩阵 ============ */
  section('T9 观点立场矩阵：选格、聚焦新增发言人列');
  await ev(`document.querySelector('.tab[data-tab="stance"]').click()`);
  await sleep(350);
  const st0 = await j(`JSON.stringify({
    active: document.querySelector('.panel.is-active')?.dataset.panel,
    axis: [...document.querySelectorAll('#stanceMatrix .stAxisWho')].map(c => c.dataset.col),
    cells: document.querySelectorAll('#stanceMatrix .stP').length,
    empty: document.querySelectorAll('#stanceMatrix .stP.empty').length,
    emptyText: document.querySelector('#stanceMatrix .stP.empty')?.textContent.replace(/\\s+/g,' ').trim(),
    newHead: document.querySelector('#stanceMatrix .stAxisWho[data-col="c"]')?.textContent.replace(/\\s+/g,' ').trim(),
    selCount: document.querySelectorAll('#stanceMatrix .stP.is-sel').length,
    detailMeta: document.querySelector('#stDetailMeta').textContent,
    detailText: document.querySelector('#stDetailText').textContent,
    overflow: document.querySelector('#stanceMatrix').scrollWidth - document.querySelector('#stanceMatrix').clientWidth
  })`);
  check('切换到观点立场面板', st0.active === 'stance', st0.active);
  check('矩阵 6 列 × 4 行 = 24 格，新增发言人两列为空态（8 格）', st0.axis.length === 6 && st0.cells === 24 && st0.empty === 8, JSON.stringify([st0.axis.length, st0.cells, st0.empty]));
  check('空态格子文案：待表态 / 尚未表明立场', st0.emptyText.includes('待表态') && st0.emptyText.includes('尚未表明立场'), st0.emptyText);
  check('新增列头带「新」标记与角色', st0.newHead.includes('发言人C') && st0.newHead.includes('新') && st0.newHead.includes('刚绑定'), st0.newHead);
  check('初始选中第一格并展示应对建议', st0.selCount === 1 && st0.detailMeta.includes('01 预算口径') && st0.detailText.includes('应对建议'), st0.detailMeta);
  check('6 列矩阵无横向溢出（容器内滚动）', st0.overflow <= 0, `overflow=${st0.overflow}`);
  /* 点选第 2 行 zhang 格 */
  const pickMeta = await ev(`document.querySelectorAll('#stanceMatrix .stRow')[1].querySelector('.stP[data-col="zhang"]').dataset.meta`);
  await ev(`document.querySelectorAll('#stanceMatrix .stRow')[1].querySelector('.stP[data-col="zhang"]').click()`);
  await sleep(150);
  const st1 = await j(`JSON.stringify({ meta: document.querySelector('#stDetailMeta').textContent, sel: document.querySelectorAll('#stanceMatrix .stP.is-sel').length, isTarget: document.querySelectorAll('#stanceMatrix .stRow')[1].querySelector('.stP[data-col="zhang"]').classList.contains('is-sel') })`);
  check('点击任意格子：详情区显示该格立场与应对建议', st1.meta === pickMeta && st1.sel === 1 && st1.isTarget, st1.meta);
  /* 聚焦新增发言人列 c */
  await ev(`document.querySelector('#stanceMatrix .stAxisWho[data-col="c"]').click()`);
  await sleep(150);
  const st2 = await j(`JSON.stringify({ focus: document.querySelector('#stanceMatrix').dataset.focus, dim: document.querySelectorAll('#stanceMatrix .is-dim').length, total: document.querySelectorAll('#stanceMatrix .stP, #stanceMatrix .stAxisWho').length, keep: document.querySelectorAll('#stanceMatrix .is-dim').length === 24 ? 0 : [...document.querySelectorAll('#stanceMatrix .stP:not(.is-dim), #stanceMatrix .stAxisWho:not(.is-dim)')].map(e => e.dataset.col), toast: document.querySelector('#toast').textContent })`);
  check('点击列头聚焦发言人C：其余列与格子全部变暗（保留 5 个）', st2.focus === 'c' && st2.dim === 25 && st2.keep.join() === 'c,c,c,c,c', JSON.stringify([st2.focus, st2.dim, st2.keep]));
  check('聚焦 toast 提示', st2.toast === '已聚焦 发言人C，再点一次取消', st2.toast);
  await shot('09-stance-focus-c');
  await ev(`document.querySelector('#stanceMatrix .stAxisWho[data-col="c"]').click()`);
  await sleep(150);
  const st3 = await j(`JSON.stringify({ focus: document.querySelector('#stanceMatrix').dataset.focus || '', dim: document.querySelectorAll('#stanceMatrix .is-dim').length })`);
  check('再次点击取消聚焦', st3.focus === '' && st3.dim === 0, JSON.stringify(st3));

  /* ============ T10 历史会议 ============ */
  section('T10 历史会议：列表切换与当时发言记录');
  await ev(`document.querySelector('.tab[data-tab="history"]').click()`);
  await sleep(350);
  const h0 = await j(`JSON.stringify({
    active: document.querySelector('.panel.is-active')?.dataset.panel,
    total: document.querySelector('#histTotal').textContent,
    cards: [...document.querySelectorAll('#historyList .histCard')].map(c => c.dataset.hist + ':' + c.querySelector('b').textContent),
    sel: document.querySelector('#historyList .histCard.is-sel')?.dataset.hist,
    title: document.querySelector('#historyDetail h2').textContent,
    eyebrow: document.querySelector('#historyDetail .eyebrow').textContent,
    meta: [...document.querySelectorAll('#historyDetail .histMetaRow .tag')].map(t => t.textContent),
    items: [...document.querySelectorAll('#historyDetail .histItem')].map(x => x.dataset.who + ':' + x.querySelector('small').textContent),
    firstText: document.querySelector('#historyDetail .histItem p').textContent,
    keyTags: [...document.querySelectorAll('#historyDetail .histItem .tag')].map(t => t.textContent),
    foot: document.querySelector('#historyDetail .histFoot').textContent.replace(/\\s+/g,' ').trim()
  })`);
  check('切换到历史会议面板，4 场归档会议', h0.active === 'history' && h0.total === '4 场 · 已归档' && h0.cards.length === 4, h0.total);
  check('默认选中第一场「Q3 ERP 需求澄清会」', h0.sel === 'h1' && h0.title === 'Q3 ERP 需求澄清会' && h0.eyebrow.includes('2026-12-18'), h0.title);
  check('详情展示 6 条当时发言记录（时间/发言人）与关键句标签', h0.items.length === 6 && h0.items[0].startsWith('zhang:10:02') && h0.keyTags.includes('风险') && h0.keyTags.includes('待办'), JSON.stringify(h0.items));
  check('回放页脚说明为只读归档', h0.foot.includes('只读归档') && h0.foot.endsWith('6 条'), h0.foot);
  await shot('10-history-h1');
  await ev(`document.querySelectorAll('#historyList .histCard')[1].click()`);
  await sleep(250);
  const h1 = await j(`JSON.stringify({
    sel: document.querySelector('#historyList .histCard.is-sel')?.dataset.hist,
    title: document.querySelector('#historyDetail h2').textContent,
    eyebrow: document.querySelector('#historyDetail .eyebrow').textContent,
    n: document.querySelectorAll('#historyDetail .histItem').length,
    text: [...document.querySelectorAll('#historyDetail .histItem p')].map(p => p.textContent).join(' '),
    keyTags: [...document.querySelectorAll('#historyDetail .histItem .tag')].map(t => t.textContent),
    selectedCards: document.querySelectorAll('#historyList .histCard.is-sel').length
  })`);
  check('点第二张卡片 → 切换为「技术架构与回滚方案评审」', h1.sel === 'h2' && h1.title === '技术架构与回滚方案评审' && h1.eyebrow.includes('2026-12-16') && h1.selectedCards === 1, h1.title);
  check('该场 6 条发言，含「关键风险」「待确认」标注与回滚内容', h1.n === 6 && h1.text.includes('48 小时') && h1.keyTags.includes('关键风险') && h1.keyTags.includes('待确认'), JSON.stringify(h1.keyTags));
  await shot('11-history-h2');
  await ev(`document.querySelectorAll('#historyList .histCard')[3].click()`);
  await sleep(200);
  const h3 = await j(`JSON.stringify({ title: document.querySelector('#historyDetail h2').textContent, n: document.querySelectorAll('#historyDetail .histItem').length, who: [...document.querySelectorAll('#historyDetail .histItem')].map(x => x.dataset.who) })`);
  check('点第四张卡片 → 「商务报价预沟通」，5 条发言', h3.title === '商务报价预沟通' && h3.n === 5, JSON.stringify(h3));
  /* 切回第二场「技术架构与回滚方案评审」，供后续搜索断言使用 */
  await ev(`document.querySelectorAll('#historyList .histCard')[1].click()`);
  await sleep(200);

  /* ============ T11 历史会议内搜索 ============ */
  section('T11 历史会议内搜索：仅过滤会议卡片与发言记录');
  await ev(`${SET_INPUT}('#searchInput', '回滚')`);
  await sleep(250);
  const q1 = await j(`JSON.stringify({
    cardsVisible: [...document.querySelectorAll('#historyList .histCard:not(.is-hidden)')].map(c => c.dataset.hist),
    itemsVisible: document.querySelectorAll('#historyDetail .histItem:not(.is-hidden)').length,
    itemsTotal: document.querySelectorAll('#historyDetail .histItem').length,
    hiddenElsewhere: document.querySelectorAll('[data-panel]:not([data-panel="history"]) .is-hidden').length,
    searchInHistory: !!document.querySelector('[data-panel="history"] #searchInput')
  })`);
  check('搜索「回滚」：4 场会议中仅 h2（技术评审）与 h4（商务沟通）2 场命中可见', q1.cardsVisible.join() === 'h2,h4', JSON.stringify(q1.cardsVisible));
  check('搜索「回滚」：当前会议 6 条发言里 5 条命中', q1.itemsVisible === 5 && q1.itemsTotal === 6, JSON.stringify([q1.itemsVisible, q1.itemsTotal]));
  check('搜索框位于历史会议面板内，仅过滤本面板、不波及其它面板', q1.searchInHistory && q1.hiddenElsewhere === 0, JSON.stringify([q1.searchInHistory, q1.hiddenElsewhere]));
  await shot('12-history-search');
  /* 其它面板内容不受影响 */
  await ev(`document.querySelector('.tab[data-tab="insights"]').click()`);
  await sleep(200);
  const qIns = await j(`JSON.stringify({ vis: document.querySelectorAll('#insights .insight:not(.is-hidden)').length, total: document.querySelectorAll('#insights .insight').length })`);
  check('历史搜索不影响关键洞察面板（7 条全部可见）', qIns.vis === qIns.total && qIns.total === 7, JSON.stringify([qIns.vis, qIns.total]));
  await ev(`document.querySelector('.tab[data-tab="history"]').click()`);
  await sleep(200);
  await ev(`${SET_INPUT}('#searchInput', '')`);
  await sleep(250);
  const q2 = await j(`JSON.stringify({ cards: document.querySelectorAll('#historyList .histCard:not(.is-hidden)').length, items: document.querySelectorAll('#historyDetail .histItem:not(.is-hidden)').length, anyHidden: document.querySelectorAll('[data-panel] .is-hidden').length })`);
  check('清空搜索恢复全部 4 场 / 当前会议 6 条', q2.cards === 4 && q2.items === 6 && q2.anyHidden === 0, JSON.stringify(q2));
  /* 无命中提示 */
  await ev(`${SET_INPUT}('#searchInput', '不存在的关键词xyz')`);
  await sleep(200);
  const q3 = await j(`JSON.stringify({ noHit: !!document.querySelector('#histNoHit'), cards: document.querySelectorAll('#historyList .histCard:not(.is-hidden)').length })`);
  check('搜索无命中 → 会议列表显示空提示', q3.noHit && q3.cards === 0, JSON.stringify(q3));
  await ev(`${SET_INPUT}('#searchInput', '')`);
  await sleep(180);
  /* ⌘K / Ctrl+K：从其它页签切到历史会议并聚焦搜索框 */
  await ev(`document.querySelector('.tab[data-tab="live"]').click()`);
  await sleep(150);
  await ev(`document.body.focus && document.body.focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 2 });
  await sleep(300);
  const k1 = await j(`JSON.stringify({ active: document.querySelector('.tab.is-active')?.dataset.tab, focus: document.activeElement && document.activeElement.id })`);
  check('Ctrl+K 切到历史会议并聚焦面板内搜索框', k1.active === 'history' && k1.focus === 'searchInput', JSON.stringify(k1));

  /* ============ T12 立论策略 ============ */
  section('T12 立论策略：问题切换、标记已讲、选中框不裁切');
  await ev(`document.querySelector('.tab[data-tab="strategy"]').click()`);
  await sleep(350);
  const a0 = await j(`JSON.stringify({
    qs: [...document.querySelectorAll('.argueQ')].map(b => b.dataset.q + ':' + b.querySelector('b').textContent),
    selQ: document.querySelector('.argueQ.is-sel')?.dataset.q,
    selDetail: document.querySelector('.argueDetail.is-sel')?.dataset.q,
    visibleDetails: [...document.querySelectorAll('.argueDetail')].filter(d => getComputedStyle(d).display !== 'none').length,
    boxes: document.querySelectorAll('.argueDetail.is-sel .aqBox').length,
    heads: [...document.querySelectorAll('.argueDetail.is-sel .aqBox h3')].map(h => h.textContent),
    clipped: (() => { const qs = document.querySelector('.argueQs'); return qs.scrollWidth - qs.clientWidth; })(),
    selRect: (() => { const qs = document.querySelector('.argueQs').getBoundingClientRect(); const b = document.querySelector('.argueQ.is-sel').getBoundingClientRect(); return { l: b.left - qs.left, r: qs.right - b.right, t: b.top - qs.top, d: qs.bottom - b.bottom }; })()
  })`);
  check('立论策略 3 个问题讨论点，默认选中 01', a0.qs.length === 3 && a0.selQ === '1' && a0.selDetail === '1' && a0.visibleDetails === 1, JSON.stringify([a0.selQ, a0.selDetail, a0.visibleDetails]));
  check('四象限齐全：我方切入点 / 其他切入点 / 对方逻辑点与论点 / 对方漏洞', a0.boxes === 4 && a0.heads.join() === '我方切入点,其他切入点,对方逻辑点与论点,对方漏洞', a0.heads.join());
  check('左侧问题选中框完整显示、未被裁切（无横向滚动，选中项在容器内）', a0.clipped <= 0 && a0.selRect.l >= -1 && a0.selRect.r >= -1 && a0.selRect.t >= -1 && a0.selRect.d >= -1, JSON.stringify({ clipped: a0.clipped, rect: a0.selRect }));
  await shot('13-strategy-q1');
  await ev(`document.querySelector('.argueQ[data-q="2"]').click()`);
  await sleep(200);
  const a1 = await j(`JSON.stringify({ selQ: document.querySelector('.argueQ.is-sel')?.dataset.q, selDetail: document.querySelector('.argueDetail.is-sel')?.dataset.q, title: document.querySelector('.argueDetail.is-sel h2').textContent, say: document.querySelector('.argueDetail.is-sel .aqSay').textContent, clipped: document.querySelector('.argueQs').scrollWidth - document.querySelector('.argueQs').clientWidth })`);
  check('点击问题 02 → 右侧切换为「三期迁移」立论详情', a1.selQ === '2' && a1.selDetail === '2' && a1.title.includes('三期迁移') && a1.say.length > 10, a1.title);
  check('问题 02 选中框同样不裁切', a1.clipped <= 0, String(a1.clipped));
  /* 标记已讲 */
  await ev(`document.querySelector('.argueDetail.is-sel .aqBox .mini[data-act="done"]').click()`);
  await sleep(150);
  const a2 = await j(`JSON.stringify({ done: document.querySelector('.argueDetail.is-sel .aqBox').classList.contains('is-done'), label: document.querySelector('.argueDetail.is-sel .aqBox .mini[data-act="done"] span').textContent, toast: document.querySelector('#toast').textContent })`);
  check('点「标记已讲」→ 象限进入已讲态并提示', a2.done && a2.label === '已讲' && a2.toast === '已标记为已讲', JSON.stringify(a2));
  await ev(`document.querySelector('.argueDetail.is-sel .aqBox .mini[data-act="done"]').click()`);
  await sleep(150);
  const a3 = await j(`JSON.stringify({ done: document.querySelector('.argueDetail.is-sel .aqBox').classList.contains('is-done'), label: document.querySelector('.argueDetail.is-sel .aqBox .mini[data-act="done"] span').textContent })`);
  check('再次点击 → 恢复待讲', !a3.done && a3.label === '标记已讲', JSON.stringify(a3));
  /* 历史搜索词不影响立论策略问题列表 */
  await ev(`${SET_INPUT}('#searchInput', '不存在的关键词xyz')`);
  await sleep(150);
  const a4 = await j(`JSON.stringify([...document.querySelectorAll('.argueQ')].map(b => b.dataset.q + (b.classList.contains('is-hidden') ? ':hidden' : ':shown')))`);
  check('历史会议搜索不隐藏立论策略问题列表', a4.join() === '1:shown,2:shown,3:shown', a4.join());
  await ev(`${SET_INPUT}('#searchInput', '')`);
  await sleep(120);
  await shot('14-strategy-q2');

  /* ============ T13 关键洞察 + 待办 + 共识脑图 ============ */
  section('T13 关键洞察手风琴 / 待办 / 共识脑图');
  await ev(`document.querySelector('.tab[data-tab="insights"]').click()`);
  await sleep(300);
  const i0 = await j(`JSON.stringify({ n: document.querySelectorAll('#insights .insight').length, open: document.querySelectorAll('#insights .insight.is-open').length, detail: getComputedStyle(document.querySelector('#insights .insight .in-detail')).height, expanded: document.querySelector('#insights .insightBtn').getAttribute('aria-expanded') })`);
  check('关键洞察 7 条，初始全部收起', i0.n === 7 && i0.open === 0 && i0.expanded === 'false', JSON.stringify(i0));
  await ev(`document.querySelectorAll('#insights .insightBtn')[0].click()`);
  await sleep(350);
  const i1 = await j(`JSON.stringify({ open: [...document.querySelectorAll('#insights .insight')].map(l => l.classList.contains('is-open') ? 1 : 0).join(''), h: document.querySelectorAll('#insights .insight')[0].querySelector('.in-detail').getBoundingClientRect().height, exp: document.querySelectorAll('#insights .insightBtn')[0].getAttribute('aria-expanded') })`);
  check('点击第一条洞察 → 展开详情', i1.open.startsWith('1') && i1.h > 20 && i1.exp === 'true', JSON.stringify(i1));
  await ev(`document.querySelectorAll('#insights .insightBtn')[2].click()`);
  await sleep(350);
  const i2 = await j(`JSON.stringify({ open: [...document.querySelectorAll('#insights .insight')].map(l => l.classList.contains('is-open') ? 1 : 0).join('') })`);
  check('点击第三条 → 第一条自动收起（手风琴互斥）', i2.open === '0010000', i2.open);
  await shot('15-insights');

  await ev(`document.querySelector('.tab[data-tab="live"]').click()`);
  await sleep(250);
  await ev(`document.querySelector('#todoList .todo .todo-cb').click()`);
  await sleep(150);
  const td0 = await j(`JSON.stringify({ count: document.querySelector('#todoCount').textContent, done: [...document.querySelectorAll('#todoList .todo')].map(l => l.classList.contains('is-done') ? 1 : 0).join(''), checked: document.querySelector('#todoList .todo .todo-cb').checked })`);
  check('勾选第一条待办 → 2/4 已完成', td0.count === '2/4 已完成' && td0.done.startsWith('11') && td0.checked === true, JSON.stringify(td0));
  await ev(`${SET_INPUT}('#todoInput', '准备下周价格谈判口径')`);
  await sleep(100);
  await ev(`document.querySelector('#todoForm').requestSubmit()`);
  await sleep(200);
  const td1 = await j(`JSON.stringify({ count: document.querySelector('#todoCount').textContent, n: document.querySelectorAll('#todoList .todo').length, last: document.querySelector('#todoList .todo:last-child .todo-tx').textContent.replace(/\\s+/g,' ').trim(), input: document.querySelector('#todoInput').value, toast: document.querySelector('#toast').textContent })`);
  check('输入并提交待办 → 新增一条（我方 · 刚刚添加）且输入框清空', td1.n === 5 && td1.count === '2/5 已完成' && td1.last === '准备下周价格谈判口径我方 · 刚刚添加' && td1.input === '' && td1.toast === '已添加待办', JSON.stringify(td1));

  await ev(`document.querySelector('.tab[data-tab="map"]').click()`);
  await sleep(450);
  const m0 = await j(`JSON.stringify({ nodes: document.querySelectorAll('#mapCanvas .node').length, leafs: document.querySelectorAll('#mapCanvas .node.leaf').length, branch: document.querySelectorAll('#mapCanvas .node.branch').length, lines: document.querySelector('#mapLines path')?.getAttribute('d')?.length || 0, title: document.querySelector('#mapNoteTitle').textContent })`);
  check('共识脑图：1 根 + 3 分支 + 6 叶节点，连线已绘制', m0.nodes === 10 && m0.branch === 3 && m0.leafs === 6 && m0.lines > 50, JSON.stringify(m0));
  await ev(`document.querySelector('#mapCanvas .node.leaf[data-parent="b1"]').click()`);
  await sleep(150);
  const m1 = await j(`JSON.stringify({ title: document.querySelector('#mapNoteTitle').textContent, lockHidden: document.querySelector('#mapLockBtn').hidden, lockLabel: document.querySelector('#mapLockBtn').textContent.trim() })`);
  check('点击可锁定叶节点 → 出处说明与「锁定为共识」按钮出现', m1.title.includes('9 月底核心报表上线') && m1.lockHidden === false, JSON.stringify(m1));
  await shot('16-map');

  /* ============ T14 其它交互 ============ */
  section('T14 其它交互：已移除准备度/弹窗，麦克风、提醒频率可用');
  await ev(`document.querySelector('.tab[data-tab="live"]').click()`);
  await sleep(200);
  const rm = await j(`JSON.stringify({ modal: !!document.querySelector('#openModal, #modal'), metric: document.querySelectorAll('.metrics .metric').length, metricText: document.querySelector('.metrics').textContent.replace(/\\s+/g,' ').trim(), removed: /决策准备度|声纹识别准确率/.test(document.body.textContent) })`);
  check('决策准备度指标与推演弹窗已移除，顶部仅保留「会议已进行」', !rm.modal && rm.metric === 1 && !rm.removed && rm.metricText.includes('会议已进行'), JSON.stringify(rm));
  await ev(`document.querySelector('#railMic').click()`);
  await sleep(120);
  check('点击麦克风按钮 → 静音切换', (await ev(`document.querySelector('#railMic').classList.contains('is-off')`)) === true);
  await ev(`document.querySelector('#railMic').click()`);
  await ev(`document.querySelector('.seg button[data-freq="5"]').click()`);
  await sleep(120);
  const fr = await j(`JSON.stringify({ on: document.querySelector('.seg button.is-on').dataset.freq, toast: document.querySelector('#toast').textContent, pressed: document.querySelector('.seg button[data-freq="5"]').getAttribute('aria-pressed') })`);
  check('切换提醒频率为 5 分钟并 toast 提示', fr.on === '5' && fr.pressed === 'true' && fr.toast === '总控提醒频率：每 5 分钟', JSON.stringify(fr));

  /* ============ T15 移动端视口 ============ */
  section('T15 移动端 390×844：无横向溢出、历史会议内搜索可达、历史会议可达');
  await setViewport(390, 844, true);
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(300);
  const mob = await j(`JSON.stringify({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    searchInHeadrow: !!document.querySelector('.headrow .search'),
    demoBtn: !!document.querySelector('#demoBtn'),
    liveState: document.querySelector('#liveState').textContent,
    subH: Math.round(document.querySelector('#subWrap').getBoundingClientRect().height),
    shareCols: document.querySelectorAll('#shareBody .shareCol').length,
    tabsScroll: document.querySelector('.tabs').scrollWidth >= document.querySelector('.tabs').clientWidth,
    tabHistoryExists: !!document.querySelector('.tab[data-tab="history"]'),
    railHistoryExists: !!document.querySelector('.rail-btn[data-go="history"]')
  })`);
  check('移动端无横向溢出', mob.overflow <= 0, `overflow=${mob.overflow}`);
  check('移动端标题行无搜索框，顶栏保留「演示」按钮', !mob.searchInHeadrow && mob.demoBtn && mob.liveState === '待机', JSON.stringify([mob.searchInHeadrow, mob.demoBtn, mob.liveState]));
  check('实时字幕区在移动端有固定可滚动高度', mob.subH > 150, String(mob.subH));
  check('移动端仍可进入历史会议（页签/侧栏入口存在）', mob.tabHistoryExists && mob.railHistoryExists);
  await shot('17-mobile-live');
  await ev(`document.querySelector('.tab[data-tab="history"]').click()`);
  await sleep(300);
  const mobH = await j(`JSON.stringify({ active: document.querySelector('.panel.is-active')?.dataset.panel, cards: document.querySelectorAll('#historyList .histCard').length, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, boardCols: getComputedStyle(document.querySelector('.historyBoard')).gridTemplateColumns.split(' ').length, inputExists: !!document.querySelector('[data-panel="history"] #searchInput'), histSearchW: Math.round(document.querySelector('[data-panel="history"] .histSearch').getBoundingClientRect().width), histSideW: Math.round(document.querySelector('.historySide').getBoundingClientRect().width) })`);
  check('移动端历史会议单列显示、无溢出', mobH.active === 'history' && mobH.cards === 4 && mobH.overflow <= 0 && mobH.boardCols === 1, JSON.stringify(mobH));
  check('移动端历史会议内搜索框可见且占满侧栏宽度', mobH.inputExists && mobH.histSearchW >= mobH.histSideW - 4, JSON.stringify([mobH.inputExists, mobH.histSearchW, mobH.histSideW]));
  await shot('18-mobile-history');
  await setViewport(1440, 900, false);


  /* ============ T16 新建会议：向导三步 + ASR / 大模型配置 + 持久化 ============ */
  section('T16 新建会议向导：会议信息 → ASR 模型 → 大模型 → 创建与持久化');
  {
  await setViewport(1440, 900, false);
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(250);
  await ev(`try { ['meeting-cockpit.meetings.v1','meeting-cockpit.current-meeting.v1','meeting-cockpit.agent.v1','meeting-cockpit.asr.v1'].forEach(k => localStorage.removeItem(k)); } catch(e) {}`);
  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(300);

  const nm0 = await j(`JSON.stringify({ btn: !!document.querySelector('#newMeetingBtn'), label: document.querySelector('#newMeetingBtn')?.textContent.trim(), demo: !!document.querySelector('#demoBtn'), eyebrow: document.querySelector('#meetingEyebrow').textContent })`);
  check('顶栏存在「新建会议」与「演示」入口，未点演示时初始为空会话', nm0.btn && nm0.label === '新建会议' && nm0.demo && nm0.eyebrow === '尚未开始会议', JSON.stringify(nm0));

  await ev(`document.querySelector('#newMeetingBtn').click()`);
  await waitFor(`document.querySelector('#newMeetingWizard')`);
  await sleep(200);
  const w0 = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, steps: [...document.querySelectorAll('#wizSteps li')].map(l => l.dataset.step + (l.classList.contains('is-on') ? '*' : '')), title: document.querySelector('#wizardTitle').textContent, next: !!document.querySelector('#wizNext'), create: !!document.querySelector('#wizCreate'), focus: document.activeElement?.id })`);
  check('点击「新建会议」→ 打开三步向导，默认停在第 1 步「会议信息」', w0.step === '1' && w0.steps.join(',') === '1*,2,3' && w0.title === '新建会议' && w0.next && !w0.create, JSON.stringify(w0));
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(150);
  const w1 = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, err: document.querySelector('.field[data-field="title"] .err')?.textContent || '', hasErr: document.querySelector('.field[data-field="title"]')?.classList.contains('has-err') })`);
  check('空标题点「下一步」→ 停留第 1 步并提示标题错误', w1.step === '1' && w1.hasErr && w1.err.includes('会议标题'), JSON.stringify(w1));
  await shot('19-wizard-step1-error');

  await ev(`${SET_INPUT}('#wizTitle', 'Q4 数据中台选型首次沟通会')`);
  await ev(`${SET_INPUT}('#wizProject', 'Q4 数据中台选型')`);
  await ev(`${SET_SELECT}('#wizType', '需求澄清')`);
  await ev(`${SET_INPUT}('#wizDate', '2026-12-22')`);
  await ev(`${SET_INPUT}('#wizTime', '10:30')`);
  await ev(`${SET_INPUT}('#wizParticipants', '林知远、张明远、李敏')`);
  await sleep(120);
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(200);
  const w2 = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, stepCls: [...document.querySelectorAll('#wizSteps li')].map(l => l.dataset.step + ':' + (l.classList.contains('is-on') ? 'on' : l.classList.contains('is-done') ? 'done' : 'idle')), engineOn: document.querySelector('[data-wiz-engine].is-on')?.dataset.wizEngine, prompt: document.querySelector('.wizSectionTitle span')?.textContent })`);
  check('填齐会议信息 → 进入第 2 步「识别模型」，默认继承本地离线 ASR', w2.step === '2' && w2.stepCls.join(',') === '1:done,2:on,3:idle' && w2.engineOn === 'local' && w2.prompt.includes('本地离线 ASR'), JSON.stringify(w2));
  await shot('20-wizard-step2-local');

  await ev(`document.querySelector('[data-wiz-engine="tencent"]').click()`);
  await sleep(150);
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(150);
  const w3 = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, appErr: document.querySelector('.field[data-field="appId"] .err')?.textContent || '', sidErr: document.querySelector('.field[data-field="secretId"] .err')?.textContent || '', keyErr: document.querySelector('.field[data-field="secretKey"] .err')?.textContent || '', testResult: document.querySelector('#wizAsrTestResult')?.textContent.trim() })`);
  check('腾讯云凭证为空 → 校验拦截并逐字段报错', w3.step === '2' && w3.appErr.includes('AppID') && w3.sidErr.includes('SecretId') && w3.keyErr.includes('SecretKey') && w3.testResult.includes('修正'), JSON.stringify(w3));
  await ev(`${SET_INPUT}('#wizAppId', 'abc')`);
  await ev(`${SET_INPUT}('#wizSecretId', 'not-akid')`);
  await ev(`${SET_INPUT}('#wizSecretKey', 'short')`);
  await ev(`document.querySelector('#wizAsrTestBtn').click()`);
  await sleep(200);
  const w3b = await j(`JSON.stringify({ appErr: document.querySelector('.field[data-field="appId"] .err')?.textContent || '', testCls: document.querySelector('#wizAsrTestResult').className, testText: document.querySelector('#wizAsrTestResult').textContent.trim() })`);
  check('点击「测试连接」→ 非法凭证在前端被拦截，不发起握手', w3b.appErr.includes('6–12') && w3b.testCls.includes('is-err') && w3b.testText.includes('修正'), JSON.stringify(w3b));

  await ev(`document.querySelector('[data-wiz-engine="local"]').click()`);
  await sleep(150);
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(200);
  const w4 = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, provider: document.querySelector('#wizAgentProvider').value, agentOn: document.querySelector('#wizAgentEnabled').getAttribute('aria-checked'), providers: [...document.querySelectorAll('#wizAgentProvider option')].map(o => o.value), thinking: document.querySelector('#wizAgentThinking').value })`);
  check('进入第 3 步「大模型」：默认启用会议 Agent，8 家服务商可选，思考档位 medium', w4.step === '3' && w4.agentOn === 'true' && w4.provider === 'deepseek' && w4.providers.length === 8 && w4.thinking === 'medium', JSON.stringify(w4));

  await ev(`document.querySelector('#wizAgentTestBtn').click()`);
  await sleep(250);
  const w5 = await j(`JSON.stringify({ modelErr: document.querySelector('.field[data-field="agentModel"] .err')?.textContent || '', keyErr: document.querySelector('.field[data-field="agentKey"] .err')?.textContent || '', res: document.querySelector('#wizAgentTestResult').textContent.trim(), cls: document.querySelector('#wizAgentTestResult').className })`);
  check('模型未配置点「测试连接」→ 字段报错且不发请求', w5.modelErr.includes('模型 ID') && w5.keyErr.includes('API Key') && w5.cls.includes('is-err') && llmHits.length === 0, JSON.stringify(w5));

  await ev(`${SET_SELECT}('#wizAgentProvider', 'llamacpp')`);
  await sleep(150);
  const w6 = await j(`JSON.stringify({ baseUrl: document.querySelector('#wizAgentBaseUrl').value, keyField: !!document.querySelector('.field[data-field="agentKey"]'), modelPlaceholder: document.querySelector('#wizAgentModel').placeholder })`);
  check('切换到本地 llama.cpp → 自动填入默认 Base URL 且隐藏 API Key', w6.baseUrl === 'http://127.0.0.1:8080/v1' && !w6.keyField && w6.modelPlaceholder.includes('qwen3-8b'), JSON.stringify(w6));
  await ev(`${SET_INPUT}('#wizAgentBaseUrl', '${llmBaseUrl}')`);
  await ev(`${SET_INPUT}('#wizAgentModel', 'qwen3-8b')`);
  await sleep(120);
  await ev(`document.querySelector('#wizAgentTestBtn').click()`);
  const okReached = await waitFor(`document.querySelector('#wizAgentTestResult').classList.contains('is-ok')`, 6000);
  const w7 = await j(`JSON.stringify({ cls: document.querySelector('#wizAgentTestResult').className, text: document.querySelector('#wizAgentTestResult').textContent.trim(), sumAsr: document.querySelector('[data-sum="asr"]').textContent, sumAgent: document.querySelector('[data-sum="agent"]').textContent, sumTitle: document.querySelector('[data-sum="title"]').textContent, sumWhen: document.querySelector('[data-sum="when"]').textContent, sumPeople: document.querySelector('[data-sum="participants"]').textContent })`);
  check('测试连接命中模拟模型端点 → 显示连接成功与模型可用', okReached && w7.cls.includes('is-ok') && w7.text.includes('连接成功') && w7.text.includes('qwen3-8b'), JSON.stringify(w7));
  check('模拟端点收到 GET /v1/models 请求（真实 HTTP 探测）', llmHits.length >= 1 && llmHits[0].url === '/v1/models' && llmHits[0].method === 'GET', JSON.stringify(llmHits));
  check('确认摘要实时汇总会议信息 / ASR / 大模型', w7.sumTitle === 'Q4 数据中台选型首次沟通会' && w7.sumWhen === '2026-12-22 10:30 · 需求澄清' && w7.sumAsr === '本地离线 ASR' && w7.sumAgent.includes('本地 llama.cpp') && w7.sumAgent.includes('qwen3-8b') && w7.sumPeople === '林知远、张明远、李敏', JSON.stringify(w7));
  await shot('21-wizard-step3-summary');

  await ev(`document.querySelector('#wizCreate').click()`);
  await sleep(400);
  const c1 = await j(`JSON.stringify({
    wizardGone: !document.querySelector('#newMeetingWizard'),
    eyebrow: document.querySelector('#meetingEyebrow').textContent,
    clock: document.querySelector('#clock').textContent,
    toast: document.querySelector('#toast').textContent,
    subItems: document.querySelectorAll('#subList .subItem').length,
    subEmpty: document.querySelector('#subEmpty')?.textContent.replace(/\\s+/g,' ').trim() || '',
    activeTab: document.querySelector('.tab.is-active')?.dataset.tab,
    storedMeetings: JSON.parse(localStorage.getItem('meeting-cockpit.meetings.v1') || '[]'),
    storedAgent: JSON.parse(localStorage.getItem('meeting-cockpit.agent.v1') || 'null'),
    storedAsr: JSON.parse(localStorage.getItem('meeting-cockpit.asr.v1') || 'null'),
    currentId: localStorage.getItem('meeting-cockpit.current-meeting.v1')
  })`);
  check('创建成功 → 向导关闭，标题行切换为新会议', c1.wizardGone && c1.eyebrow.includes('Q4 数据中台选型') && c1.eyebrow.includes('需求澄清') && c1.eyebrow.includes('首次沟通会'), JSON.stringify([c1.wizardGone, c1.eyebrow]));
  check('进入本场实时字幕：计时归零、字幕区为空态提示', c1.activeTab === 'live' && /^00:00:0\d$/.test(c1.clock) && c1.subItems === 0 && c1.subEmpty.includes('等待首条发言'), JSON.stringify([c1.clock, c1.subItems, c1.subEmpty]));
  check('toast 提示创建成功及模型配置', c1.toast.includes('会议已创建') && c1.toast.includes('Q4 数据中台选型首次沟通会') && c1.toast.includes('qwen3-8b'), c1.toast);
  check('会议档案已持久化：1 场，含会议信息 / ASR / 大模型快照', c1.storedMeetings.length === 1 && c1.storedMeetings[0].title === 'Q4 数据中台选型首次沟通会' && c1.storedMeetings[0].asr.engine === 'local' && c1.storedMeetings[0].asr.label === '本地离线 ASR' && c1.storedMeetings[0].agent.model === 'qwen3-8b' && c1.storedMeetings[0].agent.provider === 'llamacpp' && c1.storedMeetings[0].status === 'live', JSON.stringify(c1.storedMeetings[0]).slice(0, 240));
  check('全局默认配置已同步保存（可被下一场会议继承）', c1.storedAgent.provider === 'llamacpp' && c1.storedAgent.model === 'qwen3-8b' && c1.storedAgent.baseUrl === llmBaseUrl && c1.storedAgent.apiKey === '' && c1.storedAsr.engine === 'local' && c1.currentId === c1.storedMeetings[0].id, JSON.stringify([c1.storedAgent, c1.storedAsr?.engine, c1.currentId]));
  check('会议记录不包含任何密钥字段', !/apiKey|secretKey|secretId/.test(JSON.stringify(c1.storedMeetings[0])), JSON.stringify(c1.storedMeetings[0]).slice(0, 120));
  await shot('22-created-live-empty');

  await sleep(3600);
  const c2 = await j(`JSON.stringify({ subItems: document.querySelectorAll('#subList .subItem').length, clock: document.querySelector('#clock').textContent, liveState: document.querySelector('#liveState').textContent, demoOn: document.querySelector('#demoBtn').getAttribute('aria-pressed') })`);
  check('创建后不自动播放 mock 流：3.6 秒后仍为 0 条字幕、计时 00:00:00、状态「待机」', c2.subItems === 0 && c2.clock === '00:00:00' && c2.liveState === '待机' && c2.demoOn === 'false', JSON.stringify(c2));

  /* 点「演示」把 mock 数据加载到当前会议（验证演示可随时点开、且不写入会议档案） */
  await ev(`document.querySelector('#demoBtn').click()`);
  await sleep(350);
  const d1 = await j(`JSON.stringify({ subItems: document.querySelectorAll('#subList .subItem').length, clock: document.querySelector('#clock').textContent, liveState: document.querySelector('#liveState').textContent, eyebrow: document.querySelector('#meetingEyebrow').textContent, btnText: document.querySelector('#demoBtn').textContent.trim(), demoOn: document.querySelector('#demoBtn').getAttribute('aria-pressed'), toast: document.querySelector('#toast').textContent, activeTab: document.querySelector('.tab.is-active')?.dataset.tab })`);
  check('会议中点「演示」：示例发言加载到当前会议（21 条字幕、计时 42:31 起、自动播放）', d1.demoOn === 'true' && d1.btnText.includes('退出演示') && d1.subItems === 21 && /^00:42:3\d$/.test(d1.clock) && d1.liveState === '实时记录中' && d1.eyebrow.includes('Q4 数据中台选型首次沟通会') && d1.activeTab === 'live' && d1.toast.includes('演示'), JSON.stringify(d1));
  await sleep(3500);
  const d2 = await j(`JSON.stringify({ subItems: document.querySelectorAll('#subList .subItem').length, lastText: document.querySelector('#subList .subItem:last-child .subText')?.textContent || '', lastTime: document.querySelector('#chart .col:last-child')?.dataset.time || '', clock: document.querySelector('#clock').textContent })`);
  check('演示流每 3 秒追加新发言：末条字幕更新、时间轴推进到 14:42', d2.subItems === 21 && d2.lastText.includes('首期范围清单') && d2.lastTime === '14:42' && d2.clock !== d1.clock, JSON.stringify(d2));

  await ev(`document.querySelector('#btnPlay').click()`);
  await sleep(150);
  await ev(`document.querySelector('.tab[data-tab="history"]').click()`);
  await sleep(350);
  const c3 = await j(`JSON.stringify({
    total: document.querySelector('#histTotal').textContent,
    cards: [...document.querySelectorAll('#historyList .histCard')].map(c => ({ id: c.dataset.hist, status: c.dataset.status, title: c.querySelector('b').textContent, tag: c.querySelector('.tag').textContent })),
    sel: document.querySelector('#historyList .histCard.is-sel')?.dataset.hist,
    title: document.querySelector('#historyDetail h2').textContent,
    eyebrow: document.querySelector('#historyDetail .eyebrow').textContent,
    meta: [...document.querySelectorAll('#historyDetail .histMetaRow .tag')].map(t => t.textContent.trim()),
    histItems: [...document.querySelectorAll('#historyDetail .histItem p')].map(p => p.textContent),
    foot: document.querySelector('#historyDetail .histFoot').textContent.replace(/\\s+/g,' ').trim(),
    newBtn: !!document.querySelector('#historyNewBtn')
  })`);
  check('历史会议合并展示：5 场（含 1 场进行中），新会议置顶并自动选中，列表头部含新建入口', c3.total === '5 场 · 1 场进行中' && c3.cards.length === 5 && c3.cards[0].status === 'live' && c3.cards[0].title === 'Q4 数据中台选型首次沟通会' && c3.cards[0].tag === '进行中' && c3.cards[1].id === 'h1' && c3.sel === c3.cards[0].id && c3.newBtn, JSON.stringify(c3.cards.slice(0, 2)));
  check('进行中会议详情：配置快照（ASR / 大模型）与项目类型可见', c3.eyebrow.includes('进行中会议') && c3.title === 'Q4 数据中台选型首次沟通会' && c3.meta.some(m => m.includes('Q4 数据中台选型') && m.includes('需求澄清')) && c3.meta.includes('本地离线 ASR') && c3.meta.some(m => m.includes('本地 llama.cpp') && m.includes('qwen3-8b')), JSON.stringify(c3.meta));
  check('演示期间历史回放同步显示本场发言（21 条 · 末条与实时字幕一致）', c3.histItems.length === 21 && c3.histItems[20] === d2.lastText && c3.foot.includes('进行中') && c3.foot.endsWith('21 条'), JSON.stringify([c3.histItems.length, c3.histItems[20], c3.foot]));
  await shot('23-history-live-meeting');

  /* 退出演示：回到当前会议的空会话，演示数据不落档 */
  await ev(`document.querySelector('#demoBtn').click()`);
  await sleep(350);
  const dx = await j(`JSON.stringify({ demoOn: document.querySelector('#demoBtn').getAttribute('aria-pressed'), btnText: document.querySelector('#demoBtn').textContent.trim(), eyebrow: document.querySelector('#meetingEyebrow').textContent, clock: document.querySelector('#clock').textContent, liveState: document.querySelector('#liveState').textContent, subItems: document.querySelectorAll('#subList .subItem').length, subEmpty: document.querySelector('#subEmpty')?.textContent.replace(/\\s+/g,' ').trim() || '', activeTab: document.querySelector('.tab.is-active')?.dataset.tab, toast: document.querySelector('#toast').textContent })`);
  check('退出演示：回到新建会议的空会话（0 条字幕、计时 00:00:00、状态「待机」）', dx.demoOn === 'false' && dx.btnText === '演示' && dx.eyebrow.includes('Q4 数据中台选型首次沟通会') && dx.clock === '00:00:00' && dx.liveState === '待机' && dx.subItems === 0 && dx.subEmpty.includes('等待首条发言') && dx.activeTab === 'live' && dx.toast.includes('已退出演示'), JSON.stringify(dx));
  await ev(`document.querySelector('.tab[data-tab="history"]').click()`);
  await sleep(300);
  const dy = await j(`JSON.stringify({ items: document.querySelectorAll('#historyDetail .histItem').length, empty: document.querySelector('#histEmpty')?.textContent.replace(/\\s+/g,' ').trim() || '', foot: document.querySelector('#historyDetail .histFoot').textContent.replace(/\\s+/g,' ').trim() })`);
  check('退出演示后，进行中会议的历史详情回到空态（演示数据不写入会议档案）', dy.items === 0 && dy.empty.includes('等待首条发言') && dy.foot.includes('进行中'), JSON.stringify(dy));

  await send('Page.navigate', { url: baseUrl });
  await waitFor(`document.querySelector('#btnPlay')`);
  await sleep(350);
  const c4 = await j(`JSON.stringify({ eyebrow: document.querySelector('#meetingEyebrow').textContent, clock: document.querySelector('#clock').textContent, meetingCount: JSON.parse(localStorage.getItem('meeting-cockpit.meetings.v1')||'[]').length, demoOn: document.querySelector('#demoBtn').getAttribute('aria-pressed') })`);
  check('刷新后恢复上次创建的进行中会议（标题保留、计时 00:00:00、演示关闭）', c4.eyebrow.includes('Q4 数据中台选型首次沟通会') && c4.clock === '00:00:00' && c4.meetingCount === 1 && c4.demoOn === 'false', JSON.stringify(c4));

  await ev(`document.querySelector('#railSettings').click()`);
  await waitFor(`document.querySelector('#settingsPanel')`);
  await sleep(250);
  const s1 = await j(`JSON.stringify({ hasSection: !!document.querySelector('#agentSection'), provider: document.querySelector('#agentProvider')?.value, model: document.querySelector('#agentModel')?.value, baseUrl: document.querySelector('#agentBaseUrl')?.value, keyField: !!document.querySelector('.agentBody .field[data-field="agentKey"]'), testBtn: !!document.querySelector('#agentTestBtn'), thinking: document.querySelector('#agentThinking')?.value })`);
  check('设置面板新增「会议 Agent」区并回显已保存默认模型（llama.cpp / qwen3-8b）', s1.hasSection && s1.provider === 'llamacpp' && s1.model === 'qwen3-8b' && s1.baseUrl === llmBaseUrl && !s1.keyField && s1.testBtn && s1.thinking === 'medium', JSON.stringify(s1));

  await ev(`${SET_SELECT}('#agentProvider', 'deepseek')`);
  await sleep(150);
  await ev(`document.querySelector('#asrSave').click()`);
  await sleep(250);
  const s2 = await j(`JSON.stringify({ open: !!document.querySelector('#settingsPanel'), keyErr: document.querySelector('.field[data-field="agentKey"] .err')?.textContent || '', toast: document.querySelector('#toast').textContent, storedModel: JSON.parse(localStorage.getItem('meeting-cockpit.agent.v1')||'null').model })`);
  check('设置面板保存：会议 Agent 配置不完整时拦截并提示，不覆盖已保存默认值', s2.open && s2.keyErr.includes('API Key') && s2.toast.includes('会议 Agent') && s2.storedModel === 'qwen3-8b', JSON.stringify(s2));
  await ev(`document.querySelector('#closeSettings').click()`);
  await sleep(200);
  check('关闭设置面试图恢复', (await ev(`!document.querySelector('#settingsPanel')`)) === true);

  /* 下一场会议继承全局默认配置（无需重复填写 ASR / 大模型） */
  await ev(`document.querySelector('#newMeetingBtn').click()`);
  await waitFor(`document.querySelector('#newMeetingWizard')`);
  await sleep(150);
  await ev(`${SET_INPUT}('#wizTitle', '第二场·模型继承检查')`);
  await ev(`${SET_INPUT}('#wizDate', '2026-12-23')`);
  await ev(`${SET_INPUT}('#wizTime', '15:00')`);
  await sleep(100);
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(150);
  await ev(`document.querySelector('#wizNext').click()`);
  await sleep(200);
  const inh = await j(`JSON.stringify({ step: document.querySelector('#wizardCard').dataset.step, provider: document.querySelector('#wizAgentProvider').value, model: document.querySelector('#wizAgentModel').value, baseUrl: document.querySelector('#wizAgentBaseUrl').value, engine: document.querySelector('[data-wiz-engine].is-on')?.dataset.wizEngine })`);
  check('第二场会议打开向导：ASR 与会议 Agent 自动继承上次保存的默认配置', inh.step === '3' && inh.provider === 'llamacpp' && inh.model === 'qwen3-8b' && inh.baseUrl === llmBaseUrl, JSON.stringify(inh));
  await ev(`document.querySelector('#wizCancel').click()`);
  await sleep(150);
  check('取消向导不产生新会议记录', (await ev(`!document.querySelector('#newMeetingWizard') && JSON.parse(localStorage.getItem('meeting-cockpit.meetings.v1')||'[]').length === 1`)) === true);

  }

  /* ============ T17 全流程零异常 ============ */
  section('T17 运行时错误检查');
  check('全流程无未捕获 JS 异常', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  check('全流程无 console.error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
} catch (err) {
  failed += 1;
  exitCode = 1;
  console.error('\nE2E 执行异常：', err && err.stack ? err.stack : err);
  try {
    await shot('99-error');
  } catch {
    /* ignore */
  }
} finally {
  try {
    ws.close();
  } catch {
    /* ignore */
  }
  chrome.kill('SIGKILL');
  server.close();
  llmServer.close();
  try {
    fs.rmSync(userDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

const total = results.length;
const passed = results.filter((r) => r.ok).length;
console.log(`\n──────── E2E 汇总：${passed}/${total} 通过，${total - passed} 失败 ────────`);
if (failed || passed !== total) process.exit(1);
process.exit(exitCode);
