import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { speakerOfCol, type Speaker } from '../core/speakerRegistry';
import type { ChartCol } from './data';
import { Icon } from './icons';

type LiveMode = 'subtitle' | 'chart';

interface LivePanelProps {
  active: boolean;
  /** 尚未创建/恢复任何会议（无当前会议） */
  idle?: boolean;
  /** 是否处于「演示」模式（决定待机/暂停文案与空态引导） */
  demoOn?: boolean;
  cols: ChartCol[];
  newestT: string | null;
  registry: Record<string, Speaker>;
  order: string[];
  filterWho: string;
  selectedT: string | null;
  playing: boolean;
  quoteMeta: string;
  quoteText: string;
  onTogglePlay: () => void;
  onFilterClick: (who: string) => void;
  onSelectCol: (col: ChartCol) => void;
  /** 点击「未知发言人」标签：打开 X 档案为 TA 建档 / 绑定 */
  onBindUnknown?: (id: string) => void;
  /** 首页右栏（发言分布 + 待办事项），与实时字幕同处首页双排网格 */
  side?: React.ReactNode;
}

const MODE_COPY: Record<LiveMode, { title: string; sub: string }> = {
  subtitle: {
    title: '实时字幕',
    sub: '按发言顺序垂直滚动 · 声纹归属发言人 · 新字幕自动定位到底部',
  },
  chart: {
    title: '现场节奏',
    sub: '每 2 分钟 · 发言人强度按声纹归属 · 点击色块回看该段原话',
  },
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface TipState {
  text: string;
  anchor: number;
}

export const LivePanel: React.FC<LivePanelProps> = ({
  active,
  idle,
  demoOn,
  cols,
  newestT,
  registry,
  order,
  filterWho,
  selectedT,
  playing,
  quoteMeta,
  quoteText,
  onTogglePlay,
  onFilterClick,
  onSelectCol,
  onBindUnknown,
  side,
}) => {
  const [mode, setMode] = useState<LiveMode>('subtitle');
  const subListRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState | null>(null);
  const [tipLeft, setTipLeft] = useState(0);

  /* 进入字幕形态 / 新字幕到达时，列表自动定位到底部 */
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
      text: `${col.dataset.time} ${col.dataset.name}：${col.dataset.quote}`,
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
  const lastSp = last ? speakerOfCol(last, registry, order) : null;
  const copy = MODE_COPY[mode];

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="live" role="tabpanel">
      <div className="homeGrid">
        <section className="liveCard" data-mode={mode} aria-label="实时字幕">
          <div className="liveHead">
            <div className="liveHeadMain">
              <div className="liveTitleRow">
                <h2 id="liveTitle">{copy.title}</h2>
                <span className={`liveBadge${playing ? '' : ' is-paused'}`} id="liveBadge" hidden={mode !== 'subtitle'}>
                  <i className="rec-dot"></i>
                  <span id="liveBadgeText">{playing ? '实时转写中' : demoOn ? '已暂停转写' : '待机'}</span>
                </span>
              </div>
              <p id="liveSub">{copy.sub}</p>
            </div>
            <div className="liveTools">
              <div className="modeSeg" id="liveModeSeg" role="group" aria-label="实时流展示形态">
                <button
                  type="button"
                  data-mode="subtitle"
                  className={mode === 'subtitle' ? 'is-on' : ''}
                  aria-pressed={mode === 'subtitle'}
                  onClick={() => setMode('subtitle')}
                >
                  实时字幕
                </button>
                <button
                  type="button"
                  data-mode="chart"
                  className={mode === 'chart' ? 'is-on' : ''}
                  aria-pressed={mode === 'chart'}
                  onClick={() => setMode('chart')}
                >
                  时间轴
                </button>
              </div>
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

          <div className="liveFilters" id="liveFilters" role="group" aria-label="按发言人筛选">
            <span className="filterLab">发言人</span>
            <button
              className={`who-chip${filterWho === '' ? ' is-on' : ''}`}
              data-who=""
              type="button"
              onClick={() => onFilterClick('')}
            >
              全部
            </button>
            {order.map((id) => {
              const sp = registry[id];
              return (
                <button
                  key={id}
                  className={`who-chip${filterWho === id ? ' is-on' : ''}`}
                  data-who={id}
                  type="button"
                  onClick={() => onFilterClick(id)}
                >
                  <i
                    style={{
                      background: sp.dot,
                      ['--sp-dot-frost' as string]: sp.frostDot,
                    }}
                  ></i>
                  {sp.name}
                </button>
              );
            })}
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
              {cols.length === 0 && (
                <div className="subEmpty" id="subEmpty">
                  <span className="subEmptyIco">
                    <Icon name="mic" />
                  </span>
                  <b>{idle ? '尚未开始会议' : '会议已创建，等待首条发言…'}</b>
                  <small>
                    {idle
                      ? '点击顶部「新建会议」开始记录，或点击「演示」查看示例数据'
                      : '实时转写开始后，字幕会按发言顺序逐条出现在这里'}
                  </small>
                </div>
              )}
              {cols.map((c, i) => {
                const sp = speakerOfCol(c, registry, order);
                const dim = !!filterWho && sp.id !== filterWho;
                const isNew = i === cols.length - 1 && newestT === c.t;
                return (
                  <div
                    key={`${c.t}-${i}`}
                    className={`subItem${isNew ? ' is-new' : ''}${dim ? ' is-dim' : ''}`}
                    data-who={sp.id}
                    data-unknown={sp.unknown ? '1' : undefined}
                  >
                    <span className={`av ${sp.avCls}`}>{sp.av}</span>
                    <div className="subBody">
                      <div className="subMeta">
                        <b>{sp.name}</b>
                        <small>{c.t}</small>
                        {sp.unknown ? (
                          <button
                            type="button"
                            className="subTag is-unknown"
                            data-bind-who={sp.id}
                            title="该声音尚未匹配到 X 档案声纹，点击选择档案或新建档案并录入声纹"
                            onClick={() => onBindUnknown && onBindUnknown(sp.id)}
                          >
                            未识别 · 点击建档
                          </button>
                        ) : (
                          <span className="subTag">声纹 {sp.conf}</span>
                        )}
                      </div>
                      <p className="subText">{c.q}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`subNow${playing ? '' : ' is-paused'}`} id="subNow">
              {lastSp ? (
                <span className={`av ${lastSp.avCls}`} id="subNowAv">
                  {lastSp.av}
                </span>
              ) : (
                <span className="av av-unknown" id="subNowAv">
                  ?
                </span>
              )}
              <div className="subNowTx">
                <b id="subNowName">{lastSp ? lastSp.name : '等待发言'}</b>
                <small id="subNowState">
                  {playing
                    ? '正在说话 · 实时转写中…'
                    : demoOn
                      ? '已暂停 · 继续记录后恢复实时字幕'
                      : '待机 · 尚无实时转写'}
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

          <div className="chartWrap" id="chartWrap" hidden={mode !== 'chart'} ref={wrapRef}>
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
              {cols.map((c, i) => {
                const sp = speakerOfCol(c, registry, order);
                const dim = !!filterWho && sp.id !== filterWho;
                const isNew = i === cols.length - 1 && newestT === c.t;
                return (
                  <button
                    key={`${c.t}-${i}`}
                    type="button"
                    className={`col${dim ? ' is-dim' : ''}${selectedT === c.t ? ' is-sel' : ''}${isNew ? ' is-new' : ''}`}
                    data-time={c.t}
                    data-who={sp.id}
                    data-name={sp.name}
                    data-quote={c.q}
                    aria-label={`${c.t} ${sp.name}：${c.q}`}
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
                );
              })}
            </div>
            {cols.length === 0 && (
              <div className="chartEmpty" id="chartEmpty">
                {idle ? '尚未开始会议' : '会议已创建，等待首条发言…'}
              </div>
            )}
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
              <b>{demoOn ? '首年不低于 180 万 · 不降价换范围' : '等待会议开始后生成'}</b>
            </div>
            <div className="glass-card">
              <small id="quoteMeta">{quoteMeta}</small>
              <b id="quoteText">{quoteText}</b>
            </div>
          </div>
        </section>
        {side}
      </div>
    </div>
  );
};
