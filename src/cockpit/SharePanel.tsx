import React from 'react';
import { computeShares, type Speaker } from '../core/speakerRegistry';
import type { ChartCol } from './data';

interface SharePanelProps {
  registry: Record<string, Speaker>;
  order: string[];
  cols: ChartCol[];
  filterWho: string;
  onPick: (who: string) => void;
}

/**
 * 发言分布：占比不是写死的，而是从当前时间轴/字幕的发言段权重实时派生；
 * 发言人增减或新字幕到达时自动重算。
 */
export const SharePanel: React.FC<SharePanelProps> = ({ registry, order, cols, filterWho, onPick }) => {
  const shares = computeShares(cols, order);
  return (
    <article className="side-card shareCard" aria-labelledby="shareTitle">
      <div className="cardHead">
        <h3 id="shareTitle">发言分布</h3>
        <small>按发言时长 · 点击高亮</small>
      </div>
      <div className={`shareBody${order.length > 4 ? ' is-dense' : ''}`} id="shareBody">
        {order.map((id) => {
          const sp = registry[id];
          if (!sp) return null;
          const pct = shares[id] || 0;
          return (
            <button
              key={id}
              className={`shareCol${filterWho === id ? ' is-on' : ''}`}
              data-who={id}
              type="button"
              aria-label={`${sp.name}，发言占比 ${pct}%`}
              onClick={() => onPick(id)}
            >
              <span className="sharePct">{pct}%</span>
              <span className="shareTrack">
                <span
                  className="shareFill"
                  style={{
                    height: `${pct}%`,
                    background: sp.color,
                    ['--sp-frost' as string]: sp.frost,
                  }}
                ></span>
              </span>
              <span className="shareWho">
                <span className={`av ${sp.avCls}`}>{sp.av}</span>
                {sp.name}
              </span>
            </button>
          );
        })}
      </div>
      <p className="shareNote">按有效发言时长统计 · 随转写实时更新</p>
    </article>
  );
};
