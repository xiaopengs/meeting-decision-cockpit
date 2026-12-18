import React from 'react';
import { INSIGHTS, type WhoId } from './data';
import { Icon } from './icons';

export type SlotState = 'idle' | 'sampling' | 'bound';

interface SidePanelProps {
  filterWho: '' | WhoId;
  onToggleFilter: (who: WhoId) => void;
  openInsight: string | null;
  onToggleInsight: (id: string) => void;
  pending: number;
  slot: SlotState;
  onStartSampling: () => void;
  onViewAll: () => void;
  onOpenModal: () => void;
  q: string;
}

const AVATARS: { who: WhoId; cls: string; text: string }[] = [
  { who: 'us', cls: 'av-us', text: '林' },
  { who: 'zhang', cls: 'av-zhang', text: '张' },
  { who: 'li', cls: 'av-li', text: '李' },
  { who: 'b', cls: 'av-b', text: 'B' },
];

const SLOT_COPY: Record<SlotState, { title: string; sub: string }> = {
  idle: { title: '新增参会人', sub: '未识别的发言将在此绑定声纹' },
  sampling: { title: '声纹采样中…', sub: '请让 TA 持续说话 3 秒' },
  bound: { title: '发言人B 已绑定', sub: '声纹置信度 97.2% · 点击重新采样' },
};

export const SidePanel: React.FC<SidePanelProps> = ({
  filterWho,
  onToggleFilter,
  openInsight,
  onToggleInsight,
  pending,
  slot,
  onStartSampling,
  onViewAll,
  onOpenModal,
  q,
}) => {
  const slotCopy = SLOT_COPY[slot];
  return (
    <aside className="side" aria-label="参会人与关键洞察">
      <article className="side-card profileCard">
        <div
          className={`slot${slot === 'sampling' ? ' is-sampling' : ''}${slot === 'bound' ? ' is-bound' : ''}`}
          id="voiceSlot"
          role="button"
          tabIndex={0}
          aria-label="绑定新参会人声纹"
          onClick={onStartSampling}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onStartSampling();
            }
          }}
        >
          <div className="slotIdle">
            <svg className="person" viewBox="0 0 120 96" aria-hidden="true">
              <circle cx="60" cy="32" r="15" />
              <path d="M28 92c2-20 15-32 32-32s30 12 32 32" />
            </svg>
          </div>
          <div className="slotSampling" aria-hidden="true">
            <div className="bars">
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
              <i></i>
            </div>
            <span>声纹采样中…</span>
          </div>
          <span className="cam">
            <Icon name="camera" />
          </span>
        </div>
        <div className="profileMeta">
          <b id="slotTitle">{slotCopy.title}</b>
          <small id="slotSub">{slotCopy.sub}</small>
        </div>
        <div className="profileRow">
          <div className="avStack">
            {AVATARS.map((a) => (
              <span
                key={a.who}
                className={`av ${a.cls}${filterWho === a.who ? ' is-on' : ''}`}
                data-who={a.who}
                role="button"
                tabIndex={0}
                onClick={() => onToggleFilter(a.who)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggleFilter(a.who);
                  }
                }}
              >
                {a.text}
              </span>
            ))}
          </div>
          <span className="profileRowTxt">已匹配 4 人</span>
          <button className="mini" id="viewAllSpeakers" type="button" onClick={onViewAll}>
            查看全部
          </button>
        </div>
      </article>

      <article className="side-card insightCard">
        <header>
          <h3>关键洞察</h3>
          <span className="count">7</span>
        </header>
        <ul className="insights" id="insights">
          {INSIGHTS.map((item) => {
            const open = openInsight === item.id;
            const hit = !q || [item.title, item.meta, item.detail].join(' ').toLowerCase().includes(q);
            return (
              <li key={item.id} className={`insight searchable${open ? ' is-open' : ''}${hit ? '' : ' is-hidden'}`}>
                <button
                  className="insightBtn"
                  type="button"
                  aria-expanded={open}
                  onClick={() => onToggleInsight(item.id)}
                >
                  <i className={`in-dot dot-${item.dot}`}></i>
                  <span className="in-tx">
                    <b>{item.title}</b>
                    <small>{item.meta}</small>
                  </span>
                  <span className="in-chev">
                    <Icon name="chev-r" />
                  </span>
                </button>
                <div className="in-detail">
                  <div className="in-detail-in">
                    <p>{item.detail}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </article>

      <article className="side-black" aria-label="决策准备度">
        <div className="sbTop">
          <span>决策准备度</span>
          <span className="sbTag">实时推演</span>
        </div>
        <div className="sbNum">
          <b>17</b>
          <span>/ 20</span>
        </div>
        <div className="sbBar">
          <i></i>
        </div>
        <p className="sbNote">
          逻辑漏洞已覆盖 <b>4/5</b> · 待办 <b id="pendingCount">{pending}</b> 项在途
        </p>
        <button className="sbBtn" id="openModal" type="button" onClick={onOpenModal}>
          展开推演 <Icon name="plus" />
        </button>
      </article>
    </aside>
  );
};
