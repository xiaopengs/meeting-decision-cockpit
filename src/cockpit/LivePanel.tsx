import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ChartCol, WhoId } from './data';
import { Icon } from './icons';

type FilterWho = '' | WhoId;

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
  const [tip, setTip] = useState<TipState | null>(null);
  const [tipLeft, setTipLeft] = useState(0);

  useLayoutEffect(() => {
    const el = tipRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap || !tip) return;
    const tw = el.offsetWidth;
    const ww = wrap.clientWidth;
    setTipLeft(clamp(tip.anchor, tw / 2 + 4, Math.max(tw / 2 + 4, ww - tw / 2 - 4)));
  }, [tip]);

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

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="live" role="tabpanel">
      <div className="liveCard">
        <div className="liveHead">
          <div>
            <h2>现场节奏</h2>
            <p>每 2 分钟 · 发言人强度按声纹归属 · 点击色块回看该段原话</p>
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

        <div className="chartWrap" id="chartWrap" ref={wrapRef}>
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
                className={`col${selectedT === c.t ? ' is-sel' : ''}${i === cols.length - 1 && newestT === c.t ? ' is-new' : ''}`}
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

        <div className="liveFoot">
          <div className="glass-card">
            <small>我方战略锚点</small>
            <b>首年不低于 180 万 · 不降价换范围</b>
          </div>
          <div className="glass-card">
            <small id="quoteMeta">{quoteMeta}</small>
            <b id="quoteText">{quoteText}</b>
          </div>
        </div>
      </div>
    </div>
  );
};
