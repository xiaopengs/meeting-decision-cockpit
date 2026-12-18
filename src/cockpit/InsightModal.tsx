import React, { useEffect, useRef } from 'react';
import { Icon } from './icons';

interface InsightModalProps {
  onClose: () => void;
}

const SCORES = [
  { label: '锚定清晰度', width: '90%', value: 18 },
  { label: '漏洞覆盖', width: '80%', value: 16 },
  { label: '时间压迫', width: '75%', value: 15 },
  { label: '分工落地', width: '95%', value: 19 },
];

export const InsightModal: React.FC<InsightModalProps> = ({ onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.querySelector<HTMLElement>('#openModal');
    closeRef.current?.focus();
    return () => {
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="modal" id="modal" role="presentation">
      <div className="modalScrim" data-close onClick={onClose}></div>
      <div className="modalCard" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <header>
          <div>
            <small>决策推演 · 实时评估</small>
            <h3 id="modalTitle">这套打法，17 / 20</h3>
          </div>
          <button className="icon-btn" id="closeModal" type="button" aria-label="关闭" onClick={onClose} ref={closeRef}>
            <Icon name="x" />
          </button>
        </header>
        <div className="scores">
          {SCORES.map((s) => (
            <div className="scoreRow" key={s.label}>
              <span>{s.label}</span>
              <i>
                <b style={{ width: s.width }}></b>
              </i>
              <em>{s.value}</em>
            </div>
          ))}
        </div>
        <p className="modalNote">
          <b>下一步建议：</b>
          先抛出「Q3 延期是否接受」的追问，逼对方在「缩范围」和「加预算」之间二选一；同时让李敏在明早 10:00
          前补齐脏数据量级评估，把风险时间点前移。
        </p>
      </div>
    </div>
  );
};
