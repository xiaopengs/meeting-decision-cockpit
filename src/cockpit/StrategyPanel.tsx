import React from 'react';
import type { StratCardItem } from './data';
import { Icon } from './icons';

interface StrategyPanelProps {
  active: boolean;
  usCards: StratCardItem[];
  themCards: StratCardItem[];
  copiedId: string | null;
  q: string;
  onCopy: (card: StratCardItem) => void;
  onToggleDone: (column: 'us' | 'them', id: string) => void;
}

const matches = (q: string, card: StratCardItem) =>
  !q || [card.tag, card.who, card.main, card.sub, card.quote].join(' ').toLowerCase().includes(q);

const StrategyCard: React.FC<{
  card: StratCardItem;
  hidden: boolean;
  copied: boolean;
  withDone: boolean;
  onCopy: (card: StratCardItem) => void;
  onToggleDone: (column: 'us' | 'them', id: string) => void;
  column: 'us' | 'them';
}> = ({ card, hidden, copied, withDone, onCopy, onToggleDone, column }) => (
  <article
    className={`stratCard searchable${card.done ? ' is-done' : ''}${hidden ? ' is-hidden' : ''}`}
    data-copy={card.copy}
  >
    <div className="stratTop">
      <span className={`tag ${card.tagClass}`}>{card.tag}</span>
      {card.who && <span className="tag tag-gray">{card.who}</span>}
      <span className="sp"></span>
      <button
        className={`mini${copied ? ' is-ok' : ''}`}
        type="button"
        data-act="copy"
        onClick={() => onCopy(card)}
      >
        <Icon name={copied ? 'check' : 'copy'} />
        <span>{copied ? '已复制' : '复制'}</span>
      </button>
      {withDone && (
        <button className="mini" type="button" data-act="done" onClick={() => onToggleDone(column, card.id)}>
          <span>{card.done ? '已讲' : '标记已讲'}</span>
        </button>
      )}
    </div>
    <p className="stratMain">{card.main}</p>
    <p className="stratSub">{card.sub}</p>
    {card.quote && <blockquote>{card.quote}</blockquote>}
  </article>
);

export const StrategyPanel: React.FC<StrategyPanelProps> = ({
  active,
  usCards,
  themCards,
  copiedId,
  q,
  onCopy,
  onToggleDone,
}) => (
  <div className={`panel${active ? ' is-active' : ''}`} data-panel="strategy" role="tabpanel">
    <div className="stratGrid">
      <section className="stratCol">
        <header className="colHead">
          <h2>我方观点 · 实时讲解策略</h2>
          <span className="chip chip-mint">3 条可用</span>
        </header>
        {usCards.map((card) => (
          <StrategyCard
            key={card.id}
            card={card}
            column="us"
            withDone
            hidden={!matches(q, card)}
            copied={copiedId === card.id}
            onCopy={onCopy}
            onToggleDone={onToggleDone}
          />
        ))}
      </section>

      <section className="stratCol">
        <header className="colHead">
          <h2>对方漏洞 · 逻辑预警</h2>
          <span className="chip chip-pink">2 处待追问</span>
        </header>
        {themCards.map((card) => (
          <StrategyCard
            key={card.id}
            card={card}
            column="them"
            withDone={false}
            hidden={!matches(q, card)}
            copied={copiedId === card.id}
            onCopy={onCopy}
            onToggleDone={onToggleDone}
          />
        ))}
      </section>
    </div>
  </div>
);
