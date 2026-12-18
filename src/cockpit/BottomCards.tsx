import React from 'react';
import { SHARES, type WhoId } from './data';
import { Icon } from './icons';

interface BottomCardsProps {
  filterWho: '' | WhoId;
  onToggleFilter: (who: WhoId) => void;
  onGotoTodo: () => void;
}

export const BottomCards: React.FC<BottomCardsProps> = ({ filterWho, onToggleFilter, onGotoTodo }) => (
  <section className="bottom">
    <article className="card shareCard">
      <div className="cardHead">
        <h3>发言分布</h3>
        <small>发言占比 · 点击可高亮</small>
      </div>
      <div className="shareBody">
        {SHARES.map((s) => (
          <button
            key={s.who}
            className={`shareCol${filterWho === s.who ? ' is-on' : ''}`}
            data-who={s.who}
            type="button"
            aria-label={`${s.label}，发言占比 ${s.pct}%`}
            onClick={() => onToggleFilter(s.who)}
          >
            <span className="sharePct">{s.pct}%</span>
            <span className="shareTrack">
              <span className="shareFill" style={{ height: `${s.pct}%`, background: s.color }}></span>
            </span>
            <span className="shareWho">
              <span className={`av ${s.av}`}>{s.avText}</span>
              {s.label}
            </span>
          </button>
        ))}
      </div>
    </article>

    <article className="card protectCard">
      <div className="ptA">
        <div className="pRow">
          <span>防录屏保护 · WDA_EXCLUDEFROMCAPTURE</span>
          <span className="pStat">已启用</span>
        </div>
        <div className="pBig">
          <b>0</b>
          <span>次截屏外泄</span>
        </div>
        <svg className="miniChart" viewBox="0 0 86 34" aria-hidden="true">
          <g fill="#2f6f63">
            <path d="M2 30l6-9 6 9z" opacity=".32" />
            <path d="M16 30l7-13 7 13z" opacity=".52" />
            <path d="M32 30l5-7 5 7z" opacity=".28" />
            <path d="M44 30l7-15 7 15z" opacity=".75" />
            <path d="M60 30l5-8 5 8z" opacity=".42" />
            <path d="M70 30l6-11 6 11z" opacity=".58" />
          </g>
          <circle cx="51" cy="8.5" r="2.4" fill="#173a33" />
        </svg>
      </div>
      <div className="ptB">
        <svg className="areaChart" viewBox="0 0 160 70" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="gRisk" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#c9d1d6" stopOpacity=".55" />
              <stop offset="1" stopColor="#c9d1d6" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            fill="url(#gRisk)"
            d="M0 44 L14 30 L26 38 L40 22 L54 34 L68 18 L82 30 L96 40 L110 26 L124 36 L138 20 L152 28 L160 24 L160 70 L0 70 Z"
          />
          <path
            fill="none"
            stroke="#aeb7bd"
            strokeWidth="1.6"
            strokeLinejoin="round"
            d="M0 44 L14 30 L26 38 L40 22 L54 34 L68 18 L82 30 L96 40 L110 26 L124 36 L138 20 L152 28 L160 24"
          />
        </svg>
        <div className="pRow">
          <span>关键条款暴露风险</span>
          <span className="pStat dark">↓ 6%</span>
        </div>
        <div className="pBig">
          <b>17%</b>
          <span>较开场</span>
        </div>
      </div>
    </article>

    <article className="card nextCard">
      <div className="cardHead">
        <h3>接下来</h3>
        <small>明早 10:00</small>
      </div>
      <div className="nextInner">
        <div className="nextTop">
          <span className="orb" aria-hidden="true"></span>
          <div>
            <b>李敏 · 提交 ERP 脏数据量级评估</b>
            <small>决定三期迁移范围怎么谈</small>
          </div>
        </div>
        <button className="nextBtn" id="gotoTodo" type="button" onClick={onGotoTodo}>
          查看任务 <Icon name="chev-r" />
        </button>
      </div>
    </article>
  </section>
);
