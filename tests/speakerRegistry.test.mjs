// 发言人注册表与面板联动纯逻辑测试 —— 直接测 React 应用使用的 src/core/speakerRegistry.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SPEAKERS,
  SPEAKER_ORDER,
  NEW_SPEAKERS,
  BOUND_CONF,
  MAX_COLS,
  addMin,
  appendSpeakerCol,
  bindSpeaker,
  computeShares,
  registerSpeaker,
  speakerById,
  speakerByName,
} from '../src/core/speakerRegistry.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataTs = fs.readFileSync(path.join(projectRoot, 'src/cockpit/data.ts'), 'utf-8');

/** 从 data.ts 读取 JSON 形式的演示数据常量（data.ts 中的大数组均为 JSON 字面量） */
function readTsConst(name) {
  const re = new RegExp(`export const ${name}(?::[^=]+)? = (\\[[\\s\\S]*?\\]);`);
  const m = dataTs.match(re);
  assert.ok(m, `data.ts 中未找到常量 ${name}`);
  return JSON.parse(m[1]);
}

const INITIAL_COLS = readTsConst('INITIAL_COLS');
const MORE_COLS = readTsConst('MORE_COLS');
const STANCE_ROWS = readTsConst('STANCE_ROWS');
const ARGUE = readTsConst('ARGUE');
const HISTORY = readTsConst('HISTORY');

test('初始数据：时间轴 21 列、8 条追加字幕、4 位发言人（B 未绑定）', () => {
  assert.equal(INITIAL_COLS.length, 21);
  assert.equal(MAX_COLS, 21);
  assert.equal(MORE_COLS.length, 8);
  assert.deepEqual(SPEAKER_ORDER, ['us', 'zhang', 'li', 'b']);
  assert.equal(SPEAKERS.b.bound, false);
  assert.equal(SPEAKERS.us.bound, true);
  assert.equal(NEW_SPEAKERS.length, 2);
  assert.deepEqual(NEW_SPEAKERS.map((s) => s.id), ['c', 'd']);
  for (const sp of NEW_SPEAKERS) assert.ok(sp.line && sp.line.length > 8, `${sp.id} 需要现场发言句`);
});

test('初始发言分布：我方 42% · 张明远 32% · 李敏 14% · 发言人B 12%，合计 100%', () => {
  const shares = computeShares(INITIAL_COLS, SPEAKER_ORDER);
  assert.deepEqual(shares, { us: 42, zhang: 32, li: 14, b: 12 });
  assert.equal(Object.values(shares).reduce((a, b) => a + b, 0), 100);
});

test('computeShares：按字幕段权重派生并采用最大余数法取整，合计恒为 100', () => {
  const cols = [{ segs: [['us', 2], ['zhang', 1]] }, { segs: [['zhang', 2]] }];
  assert.deepEqual(computeShares(cols, ['us', 'zhang', 'li']), { us: 40, zhang: 60, li: 0 });

  // 三等分：33.33% × 3 → 余数相同按 SPEAKER_ORDER 顺序补足 100
  const thirds = computeShares([{ segs: [['us', 1], ['zhang', 1], ['li', 1]] }], ['us', 'zhang', 'li']);
  assert.deepEqual(thirds, { us: 34, zhang: 33, li: 33 });
  assert.equal(Object.values(thirds).reduce((a, b) => a + b, 0), 100);

  // 空数据 / 零权重：全部为 0，不产生 NaN
  assert.deepEqual(computeShares([], ['us', 'zhang']), { us: 0, zhang: 0 });
  assert.deepEqual(computeShares([{ segs: [['us', 0]] }], ['us', 'zhang']), { us: 0, zhang: 0 });

  // 新注册但尚未发言的发言人占 0%，未知 id 不会进入结果
  const withC = computeShares(INITIAL_COLS, [...SPEAKER_ORDER, 'c']);
  assert.equal(withC.c, 0);
  assert.equal(Object.values(withC).reduce((a, b) => a + b, 0), 100);
  assert.equal(computeShares([{ segs: [['ghost', 5]] }], ['us']).ghost, undefined);
});

test('computeShares：任意随机字幕序列下百分比合计始终为 100 且为整数', () => {
  const ids = ['us', 'zhang', 'li', 'b', 'c', 'd'];
  let seed = 20261220;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let round = 0; round < 200; round += 1) {
    const cols = Array.from({ length: 1 + Math.floor(rand() * 25) }, () => ({
      segs: Array.from({ length: 1 + Math.floor(rand() * 3) }, () => [
        ids[Math.floor(rand() * ids.length)],
        1 + Math.floor(rand() * 4),
      ]),
    }));
    const shares = computeShares(cols, ids);
    const values = Object.values(shares);
    assert.ok(values.every((v) => Number.isInteger(v) && v >= 0));
    assert.equal(values.reduce((a, b) => a + b, 0), 100);
  }
});

test('speakerByName / speakerById：中文名与「我方 · 林知远」均可定位', () => {
  assert.equal(speakerByName(SPEAKERS, SPEAKER_ORDER, '张明远').id, 'zhang');
  assert.equal(speakerByName(SPEAKERS, SPEAKER_ORDER, '我方').id, 'us');
  assert.equal(speakerByName(SPEAKERS, SPEAKER_ORDER, '我方 · 林知远').id, 'us');
  assert.equal(speakerByName(SPEAKERS, SPEAKER_ORDER, '查无此人').id, 'us');
  assert.equal(speakerById(SPEAKERS, SPEAKER_ORDER, 'li').name, '李敏');
});

test('bindSpeaker：绑定发言人B 后状态与置信度更新，原注册表不被修改', () => {
  const next = bindSpeaker(SPEAKERS, 'b', BOUND_CONF);
  assert.equal(next.b.bound, true);
  assert.equal(next.b.conf, '97.2%');
  assert.equal(next.b.name, '发言人B');
  assert.equal(SPEAKERS.b.bound, false, '不得修改入参（保持不可变）');
  assert.equal(bindSpeaker(SPEAKERS, 'nobody', '90%'), SPEAKERS);
});

test('registerSpeaker：追加新发言人（不可变），并按名称查找', () => {
  const res = registerSpeaker(SPEAKERS, SPEAKER_ORDER, NEW_SPEAKERS[0]);
  assert.deepEqual(res.order, ['us', 'zhang', 'li', 'b', 'c']);
  assert.equal(res.registry.c.name, '发言人C');
  assert.equal(SPEAKER_ORDER.length, 4, '原顺序数组不被修改');
  assert.equal(SPEAKERS.c, undefined, '原注册表不被修改');
  assert.equal(speakerByName(res.registry, res.order, '发言人C').id, 'c');
  // 重复注册同一 id 不重复追加
  const again = registerSpeaker(res.registry, res.order, NEW_SPEAKERS[0]);
  assert.deepEqual(again.order, res.order);
});

test('addMin：时间 +2 分钟并处理进位与跨天', () => {
  assert.equal(addMin('14:40', 2), '14:42');
  assert.equal(addMin('14:58', 2), '15:00');
  assert.equal(addMin('23:59', 2), '00:01');
});

test('appendSpeakerCol：追加一列（+2 分钟、权重 2）并在超过上限时挤出最早一列', () => {
  const a = appendSpeakerCol(INITIAL_COLS, NEW_SPEAKERS[0], MAX_COLS);
  assert.equal(a.col.t, '14:42');
  assert.equal(a.col.w, '发言人C');
  assert.deepEqual(a.col.segs, [['c', 2]]);
  assert.equal(a.col.speakerId, 'c');
  assert.equal(a.cols.length, 21, '上限保持 21 列');
  assert.equal(a.cols[0].t, '14:02', '最早的 14:00 列被挤出');
  assert.equal(a.cols[20].t, '14:42');
  assert.equal(INITIAL_COLS.length, 21, '原数组不被修改');
});

test('完整联动链路：绑定B → 新增C → 新增D，发言分布随时重算', () => {
  // 1) 绑定发言人B（只改声纹状态，不产生新发言）
  let registry = bindSpeaker(SPEAKERS, 'b', BOUND_CONF);
  let order = SPEAKER_ORDER.slice();
  let cols = INITIAL_COLS.slice();
  assert.deepEqual(computeShares(cols, order), { us: 42, zhang: 32, li: 14, b: 12 });

  // 2) 新增发言人C：注册 + 现场发言一列
  ({ registry, order } = registerSpeaker(registry, order, NEW_SPEAKERS[0]));
  cols = appendSpeakerCol(cols, NEW_SPEAKERS[0], MAX_COLS).cols;
  let shares = computeShares(cols, order);
  assert.deepEqual(order, ['us', 'zhang', 'li', 'b', 'c']);
  assert.deepEqual(shares, { us: 41, zhang: 29, li: 14, b: 12, c: 4 });
  assert.equal(Object.values(shares).reduce((a, b) => a + b, 0), 100);

  // 3) 新增发言人D：再注册 + 追加一列
  ({ registry, order } = registerSpeaker(registry, order, NEW_SPEAKERS[1]));
  cols = appendSpeakerCol(cols, NEW_SPEAKERS[1], MAX_COLS).cols;
  shares = computeShares(cols, order);
  assert.deepEqual(order, ['us', 'zhang', 'li', 'b', 'c', 'd']);
  assert.deepEqual(shares, { us: 38, zhang: 29, li: 14, b: 12, c: 4, d: 3 });
  assert.equal(Object.values(shares).reduce((a, b) => a + b, 0), 100);
  assert.equal(cols.length, 21);
  assert.equal(cols[cols.length - 1].t, '14:44');
  assert.equal(cols[cols.length - 1].w, '发言人D');

  // 4) 新发言人出现在所有派生视图的数据源里
  assert.deepEqual(order, [...SPEAKER_ORDER, 'c', 'd']);
  for (const row of STANCE_ROWS) {
    assert.equal(row.cells.every((c) => order.includes(c.who)), true);
    const missing = order.filter((id) => !row.cells.some((c) => c.who === id));
    assert.deepEqual(missing, ['c', 'd'], '立场矩阵需要为新增发言人补「待表态」列');
  }
});

test('演示数据完整性：立论策略 3 问 × 四象限、立场矩阵 4 行、历史会议 4 场、洞察 7 条', () => {
  assert.equal(ARGUE.length, 3);
  for (const item of ARGUE) {
    assert.ok(item.q && item.title && item.desc && item.chip && item.time && item.side);
    assert.ok(item.us.copy && item.us.say && item.us.whyText);
    assert.ok(item.alt.items.length >= 2 && item.alt.items.every((x) => x.copy && x.title && x.text));
    assert.equal(item.them.chain.length, 3);
    assert.ok(item.hole.copy && item.hole.holeText && item.hole.quoteText);
  }
  assert.equal(STANCE_ROWS.length, 4);
  for (const row of STANCE_ROWS) {
    assert.equal(row.cells.length, 4);
    for (const cell of row.cells) {
      assert.ok(cell.meta && cell.note && cell.b && cell.small && cell.stance);
    }
  }
  assert.equal(HISTORY.length, 4);
  const seenTimes = new Set();
  for (const m of HISTORY) {
    assert.ok(m.id && m.title && m.fullDate && m.lines.length >= 5);
    let prev = '';
    for (const l of m.lines) {
      assert.ok(l.who && SPEAKERS[l.who], `${m.id} 发言 ${l.t} 的发言人 ${l.who} 必须在注册表中`);
      assert.ok(l.t >= prev, `${m.id} 发言记录应按时间升序`);
      assert.ok(!seenTimes.has(`${m.id}-${l.t}`), '同一场会议不应有重复时间戳');
      seenTimes.add(`${m.id}-${l.t}`);
      prev = l.t;
    }
  }
});
