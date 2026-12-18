import React, { useEffect, useRef, useState } from 'react';
import { copyText } from './clipboard';
import { STANCE_ROWS, type StanceItem, type WhoId } from './data';
import { Icon } from './icons';

interface StancePanelProps {
  active: boolean;
  onToast: (msg: string) => void;
}

const scoreText = (score: number) => `${score > 0 ? '+' : ''}${score.toFixed(1)}`;
const barClass = (item: StanceItem) => (item.stanceScore >= 0 ? 'pos' : 'neg');
const labelClass = (item: StanceItem) => (item.stanceScore >= 0 ? 'st-pos' : 'st-neg');

export const StancePanel: React.FC<StancePanelProps> = ({ active, onToast }) => {
  const [selected, setSelected] = useState<WhoId>('us');
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const current = STANCE_ROWS.find((r) => r.who === selected) ?? STANCE_ROWS[0];

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const pickRow = (who: WhoId) => {
    setSelected(who);
    setCopied(false);
  };

  const handleCopy = () => {
    copyText(`${current.meta}｜应对建议：${current.advice}`).then((ok) => {
      setCopied(true);
      onToast(ok ? '已复制应对建议，可直接粘贴给主讲' : '复制受限，请手动选择文本');
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="stance" role="tabpanel">
      <div className="stanceCard">
        <div className="stanceHead">
          <div>
            <h2>各方观点与立场</h2>
            <p>同一张表看清谁支持、谁反对、手里有什么牌 · 点击任意一行查看应对建议</p>
          </div>
          <span className="chip chip-mint">4 方 · 2 支持 / 2 反对</span>
        </div>

        <div className="stanceCols" aria-hidden="true">
          <span>发言人</span>
          <span>立场</span>
          <span>核心观点</span>
          <span>诉求与筹码</span>
          <span>权重 · 紧迫</span>
        </div>

        <div className="stanceList" id="stanceList" role="group" aria-label="各方观点与立场明细">
          {STANCE_ROWS.map((row) => (
            <button
              key={row.who}
              className={`stanceRow${selected === row.who ? ' is-sel' : ''}`}
              type="button"
              data-stance={row.who}
              aria-pressed={selected === row.who}
              onClick={() => pickRow(row.who)}
            >
              <span className="stWho">
                <span className={`av ${row.avClass}`}>{row.av}</span>
                <span className="stName">
                  <b>{row.name}</b>
                  <small>{row.role}</small>
                </span>
              </span>
              <span className="stPos">
                <span className="stPosTop">
                  <b className={`stLabel ${labelClass(row)}`}>{row.stanceLabel}</b>
                  <em>{scoreText(row.stanceScore)}</em>
                </span>
                <span className="stPosBar">
                  <i className={barClass(row)} style={{ width: `${Math.abs(row.stanceScore) * 100}%` }}></i>
                </span>
              </span>
              <span className="stCell">
                <b>{row.coreView}</b>
                <small>{row.coreViewSub}</small>
              </span>
              <span className="stCell">
                <b>{row.demand}</b>
                <small>{row.demandSub}</small>
              </span>
              <span className="stMeters">
                <span className="meter">
                  <small>权重</small>
                  <i>
                    <b style={{ width: `${row.weight * 100}%` }}></b>
                  </i>
                  <em>{row.weight.toFixed(1)}</em>
                </span>
                <span className="meter">
                  <small>紧迫</small>
                  <i>
                    <b style={{ width: `${row.urgency * 100}%` }}></b>
                  </i>
                  <em>{row.urgency.toFixed(1)}</em>
                </span>
              </span>
            </button>
          ))}
        </div>

        <div className="stanceDetail" id="stanceDetail" aria-live="polite">
          <div className="stDetailMain">
            <small id="stDetailMeta">{current.meta}</small>
            <p id="stDetailText">
              <b>应对建议：</b>
              {current.advice}
            </p>
          </div>
          <button
            className={`mini${copied ? ' is-ok' : ''}`}
            id="stanceCopy"
            type="button"
            onClick={handleCopy}
          >
            <Icon name={copied ? 'check' : 'copy'} />
            <span>{copied ? '已复制' : '复制建议'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
