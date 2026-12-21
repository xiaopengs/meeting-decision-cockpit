import React, { useState } from 'react';
import { INSIGHTS } from './data';
import { Icon } from './icons';
import { PanelEmpty } from './PanelEmpty';

interface InsightsPanelProps {
  active: boolean;
  /** 未加载演示数据时显示空态占位 */
  empty?: boolean;
}

export const InsightsPanel: React.FC<InsightsPanelProps> = ({ active, empty }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  if (empty) {
    return (
      <div className={`panel${active ? ' is-active' : ''}`} data-panel="insights" role="tabpanel">
        <PanelEmpty icon="bulb" />
      </div>
    );
  }


  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="insights" role="tabpanel">
      <div className="insightBoard">
        <div className="insightHead">
          <div>
            <h2>关键洞察</h2>
            <p>从对话中实时提炼的立场、分歧与可交换条件 · 点击卡片展开应对提示</p>
          </div>
          <span className="chip chip-mint">{INSIGHTS.length} 条 · 实时更新</span>
        </div>
        <ul className="insightGrid" id="insights">
          {INSIGHTS.map((item, idx) => {
            const open = openIdx === idx;
            return (
              <li key={idx} className={`insight${open ? ' is-open' : ''}`}>
                <button
                  className="insightBtn"
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenIdx(open ? null : idx)}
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
      </div>
    </div>
  );
};
