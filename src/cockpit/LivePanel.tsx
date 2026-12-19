import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SPEAKER_NAMES, SPEAKER_PROFILES, type ChartCol, type WhoId } from './data';
import { Icon } from './icons';

type FilterWho = '' | WhoId;
type LiveMode = 'chart' | 'subtitle';

interface LivePanelProps {
  active: boolean;
  cols: ChartCol[];
  newestT: string | null;
  filterWho: FilterWho;
  selectedT: string | null;
  playing: boolean;
  quoteMeta: string;
  quoteText: string;
  onTogglePlay: () => void;
  onToggleFilter: (who: WhoId) => void;
  onSelectCol: (col: ChartCol) => void;
}

const CHIPS: { who: WhoId; label: string; color: string }[] = [
  { who: 'us', label: '我方', color: '#15171a' },
  { who: 'zhang', label: '张明远', color: '#c3c9cf' },
  { who: 'li', label: '李敏', color: '#8dbdb0' },
  { who: 'b', label: '发言人B', color: '#c4b1e9' },
];

const NAME_TO_WHO: Record<string, WhoId> = {
  [SPEAKER_NAMES.us]: 'us',
  [SPEAKER_NAMES.zhang]: 'zhang',
  [SPEAKER_NAMES.li]: 'li',
  [SPEAKER_NAMES.b]: 'b',
};

const SUB_COPY: Record<LiveMode, { title: string; sub: string }> = {
  chart: {
    title: '现场节奏',
    sub: '每 2 分钟 · 发言人强度按声纹归属 · 点击色块回看该段原话',
  },
  subtitle: {
    title: '实时字幕',
    sub: '按发言顺序垂直滚动 · 声纹归属发言人 · 新字幕自动定位到底部',
  },
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface TipState {
  text: string;
  anchor: number;
}

export const LivePanel: React.FC<LivePanelProps> = ({
  active,
  cols,
  newestT,
  filterWho,
  selectedT,
  playing,
  quoteMeta,
  quoteText,
  onTogglePlay,
  onToggleFilter,
  onSelectCol,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const subListRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState | null>(null);
  const [tipLeft, setTipLeft] = useState(0);
  const [mode, setMode] = useState<LiveMode>('chart');

  useLayoutEffect(() => {
    const el = tipRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap || !tip) return;
    const tw = el.offsetWidth;
    const ww = wrap.clientWidth;
    setTipLeft(clamp(tip.anchor, tw / 2 + 4, Math.max(tw / 2 + 4, ww - tw / 2 - 4)));
  }, [tip]);

  /* 进入字幕形态或新字幕到达时，垂直滚动到底部 */
  useEffect(() => {
    if (mode !== 'subtitle') return;
    const el = subListRef.current;
    if (!el) return;
    const id = window.requestAnimationFrame(() => {
      const prev = el.style.scrollBehavior;
      el.style.scrollBehavior = 'auto';
      el.scrollTop = el.scrollHeight;
      el.style.scrollBehavior = prev;
    });
    return () => window.cancelAnimationFrame(id);
  }, [mode, cols.length, newestT, active]);

  const handleOver = (e: React.PointerEvent<HTMLDivElement>) => {
    const col = (e.target as HTMLElement).closest('.col') as HTMLElement | null;
    const wrap = wrapRef.current;
    if (!col || !wrap) {
      setTip(null);
      return;
    }
    const wb = wrap.getBoundingClientRect();
    const r = col.getBoundingClientRect();
    setTip({
      text: `${col.dataset.time} ${col.dataset.who}：${col.dataset.quote}`,
      anchor: r.left + r.width / 2 - wb.left,
    });
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const colEl = (e.target as HTMLElement).closest('.col') as HTMLElement | null;
    if (!colEl) return;
    const t = colEl.dataset.time;
    const found = cols.find((c) => c.t === t);
    if (found) onSelectCol(found);
  };

  const last = cols[cols.length - 1];
  const lastWho = NAME_TO_WHO[last.w] ?? 'us';
  const lastProfile = SPEAKER_PROFILES[lastWho];
  const lastLabel = last.w === SPEAKER_NAMES.us ? '我方 · 林知远' : last.w;
  const nextIsNew = newestT === last.t;

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="live" role="tabpanel">
      <div className="liveCard" data-mode={mode}>
        <div className="liveHead">
          <div className="liveHeadMain">
            <div className="liveTitleRow">
              <h2 id="liveTitle">{SUB_COPY[mode].title}</h2>
              <div className="modeSeg" id="liveModeSeg" role="group" aria-label="实时流展示形态">
                <button
                  type="button"
                  data-mode="chart"
                  className={mode === 'chart' ? 'is-on' : ''}
                  aria-pressed={mode === 'chart'}
                  onClick={() => setMode('chart')}
                >
                  时间轴
                </button>
                <button
                  type="button"
                  data-mode="subtitle"
                  className={mode === 'subtitle' ? 'is-on' : ''}
                  aria-pressed={mode === 'subtitle'}
                  onClick={() => setMode('subtitle')}
                >
                  实时字幕
                </button>
              </div>
            </div>
            <p id="liveSub">{SUB_COPY[mode].sub}</p>
          </div>
          <div className="liveTools">
            {CHIPS.map((chip) => (
              <button
                key={chip.who}
                className={`who-chip${filterWho === chip.who ? ' is-on' : ''}`}
                data-who={chip.who}
                type="button"
                onClick={() => onToggleFilter(chip.who)}
              >
                <i style={{ background: chip.color }}></i>
                {chip.label}
              </button>
            ))}
            <button
              className="round-btn"
              id="btnPlay"
              type="button"
              aria-label={playing ? '暂停实时记录' : '继续实时记录'}
              onClick={onTogglePlay}
            >
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
          </div>
        </div>

        <div className="chartWrap" id="chartWrap" ref={wrapRef} hidden={mode !== 'chart'}>
          <div
            className="chart"
            id="chart"
            role="group"
            aria-label="会议发言强度时间轴"
            data-filter={filterWho}
            onPointerOver={handleOver}
            onPointerLeave={() => setTip(null)}
            onClick={handleClick}
          >
            {cols.map((c, i) => (
              <button
                key={c.t}
                type="button"
                className={`col${selectedT === c.t ? ' is-sel' : ''}${i === cols.length - 1 && nextIsNew ? ' is-new' : ''}`}
                data-time={c.t}
                data-who={c.w}
                data-quote={c.q}
                aria-label={`${c.t} ${c.w}：${c.q}`}
              >
                {c.segs.map((seg, si) => (
                  <span
                    key={si}
                    className={`blk ${seg[0]}`}
                    style={{ ['--h' as string]: `${14 + seg[1] * 33}px` }}
                  ></span>
                ))}
                <span className="tick">{i % 3 === 0 ? c.t : ''}</span>
              </button>
            ))}
          </div>
          <div
            className={`chartTip${tip ? ' is-on' : ''}`}
            id="chartTip"
            role="presentation"
            ref={tipRef}
            style={{ left: `${tipLeft}px` }}
          >
            {tip ? tip.text : ''}
          </div>
        </div>

        <div className="subWrap" id="subWrap" hidden={mode !== 'subtitle'}>
          <div
            className="subList"
            id="subList"
            role="log"
            aria-live="polite"
            aria-label="实时字幕流"
            data-filter={filterWho}
            ref={subListRef}
          >
            {cols.map((c, i) => {
              const who = NAME_TO_WHO[c.w] ?? 'us';
              const p = SPEAKER_PROFILES[who];
              return (
                <div
                  key={c.t}
                  className={`subItem${i === cols.length - 1 && nextIsNew ? ' is-new' : ''}`}
                  data-who={who}
                >
                  <span className={`av ${p.avClass}`}>{p.av}</span>
                  <div className="subBody">
                    <div className="subMeta">
                      <b>{c.w}</b>
                      <small>{c.t}</small>
                      <span className="subTag">声纹 {p.conf}</span>
                    </div>
                    <p className="subText">{c.q}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className={`subNow${playing ? '' : ' is-paused'}`} id="subNow">
            <span className={`av ${lastProfile.avClass}`} id="subNowAv">
              {lastProfile.av}
            </span>
            <div className="subNowTx">
              <b id="subNowName">{lastLabel}</b>
              <small id="subNowState">
                {playing ? '正在说话 · 实时转写中…' : '已暂停 · 继续记录后恢复实时字幕'}
              </small>
            </div>
            <span className="bars" aria-hidden="true">
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
            </span>
          </div>
        </div>

        <div className="liveFoot">
          <div className="glass-card">
            <small>我方战略锚点</small>
            <b>首年不低于 180 万 · 不降价换范围</b>
          </div>
          {mode === 'chart' && (
            <div className="glass-card">
              <small id="quoteMeta">{quoteMeta}</small>
              <b id="quoteText">{quoteText}</b>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
