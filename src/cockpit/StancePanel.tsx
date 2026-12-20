import React, { useMemo, useRef, useState } from 'react';
import { matchesText } from '../core/cockpitSearch';
import type { Speaker } from '../core/speakerRegistry';
import { STANCE_COLS, STANCE_ROWS, type StanceCell } from './data';
import { copyText } from './clipboard';
import { Icon } from './icons';

interface StancePanelProps {
  active: boolean;
  registry: Record<string, Speaker>;
  order: string[];
  q: string;
  onToast: (msg: string) => void;
}

interface CellView {
  who: string;
  tone: string;
  meta: string;
  note: string;
  speaker: React.ReactNode;
  stance: string;
  b: string;
  small: string;
  empty: boolean;
}

const EMPTY_TONE = 'mid';

/** 组装矩阵每个格子的展示数据：原始 4 方来自 STANCE_ROWS，新增发言人生成「待表态」空态 */
function buildCell(rowIdx: number, who: string, base: StanceCell | undefined, sp: Speaker | undefined, rowNo: string, rowTag: string): CellView {
  if (base) {
    return {
      who,
      tone: base.tone,
      meta: base.meta,
      note: base.note,
      speaker: (
        <>
          <span className={`av ${base.avCls}`}>{base.av}</span>
          {base.speaker}
        </>
      ),
      stance: base.stance,
      b: base.b,
      small: base.small,
      empty: false,
    };
  }
  const name = sp ? sp.name : who;
  const av = sp ? sp.av : '?';
  const avCls = sp ? sp.avCls : 'av-us';
  return {
    who,
    tone: EMPTY_TONE,
    meta: `${rowNo} ${rowTag} × ${name} · 尚未表态`,
    note: `${name} 刚加入会议，尚未在该讨论点表态；等 TA 发言后先确认立场，再决定是否拉入阵营。`,
    speaker: (
      <>
        <span className={`av ${avCls}`}>{av}</span>
        {name}
      </>
    ),
    stance: '待表态',
    b: '尚未表明立场',
    small: '新参会人 · 等待发言后归入阵营',
    empty: true,
  };
}

export const StancePanel: React.FC<StancePanelProps> = ({ active, registry, order, q, onToast }) => {
  const firstSel = STANCE_ROWS[0]?.cells.find((c) => c.sel) || STANCE_ROWS[0]?.cells[0];
  const [sel, setSel] = useState<{ row: number; col: string }>({ row: 0, col: firstSel ? firstSel.who : order[0] });
  const [focus, setFocus] = useState('');
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);

  const rows = useMemo(
    () =>
      STANCE_ROWS.map((row, rIdx) => {
        const cells: CellView[] = order.map((who) => {
          const base = row.cells.find((c) => c.who === who);
          return buildCell(rIdx, who, base, registry[who], row.no, row.tag);
        });
        const haystack = [
          row.no,
          row.time,
          row.tag,
          row.title,
          row.desc,
          ...cells.map((c) => `${c.b} ${c.small} ${c.stance}`),
        ].join(' ');
        return { ...row, cells, hit: matchesText(haystack, q) };
      }),
    [order, registry, q]
  );

  const cur = rows[sel.row]?.cells.find((c) => c.who === sel.col) || rows[0]?.cells[0];

  const pickCell = (row: number, col: string) => {
    setSel({ row, col });
    setCopied(false);
  };

  const clickWho = (col: string) => {
    const next = focus === col ? '' : col;
    setFocus(next);
    if (next) onToast(`已聚焦 ${registry[col]?.name || col}，再点一次取消`);
  };

  const copy = () => {
    if (!cur) return;
    copyText(`${cur.meta}｜应对建议：${cur.note}`).then((ok) => {
      setCopied(true);
      onToast(ok ? '已复制应对建议，可直接粘贴给主讲' : '复制受限，请手动选择文本');
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="stance" role="tabpanel">
      <div className="stanceCard">
        <div className="stanceHead">
          <div>
            <h2>观点立场</h2>
            <p>
              <b>纵轴</b>是问题讨论点（到底在争什么），<b>横轴</b>是各方的立场与方案
              <span className="tipDesk"> · 点击任意格子看应对建议，点列头可聚焦某方</span>
              <span className="tipMob"> · 点击任意一格看应对建议</span>
            </p>
          </div>
          <span className="chip chip-mint" id="stanceCount">
            {rows.length} 个讨论点 · {order.length} 方发言
          </span>
        </div>

        <div
          className="stMatrix"
          id="stanceMatrix"
          role="group"
          aria-label="问题讨论点与各方立场矩阵"
          data-focus={focus || undefined}
          style={{ ['--st-cols' as string]: String(order.length) }}
        >
          <div className="stAxis">
            <div className="stAxisCorner">
              <b>问题讨论点</b>
              <small>纵轴 争议问题 · 横轴 各方立场与方案</small>
            </div>
            {order.map((col) => {
              const base = STANCE_COLS.find((c) => c.col === col);
              const sp = registry[col];
              const isNew = !base && !!sp;
              const isFocus = focus === col;
              const dim = !!focus && !isFocus;
              return (
                <button
                  key={col}
                  className={`stAxisWho${isFocus ? ' is-focus' : ''}${dim ? ' is-dim' : ''}`}
                  type="button"
                  data-col={col}
                  aria-label={isNew && sp ? `聚焦${sp.name}` : base ? `聚焦${base.name === '林知远' ? '我方 · 林知远' : base.name}` : `聚焦${col}`}
                  onClick={() => clickWho(col)}
                >
                  <span className={`av ${base ? base.avCls : sp ? sp.avCls : 'av-us'}`}>
                    {base ? base.av : sp ? sp.av : '?'}
                  </span>
                  <span className="stWhoTx">
                    {base ? (
                      <>
                        <b>
                          <span>{base.name}</span>
                          <em className={base.tone}>{base.score}</em>
                        </b>
                        <small>{base.role}</small>
                      </>
                    ) : (
                      <>
                        <b>
                          <span>{sp ? sp.name : col}</span>
                          <em className="stNew">新</em>
                        </b>
                        <small>{`${(sp && sp.role) || '新参会人'} · 刚绑定`}</small>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {rows.map((row, rIdx) => (
            <div key={row.no} className={`stRow searchable${row.hit ? '' : ' is-hidden'}`}>
              <div className="stIssue">
                <div className="stIssueTop">
                  <span className="stNo">{row.no}</span>
                  <span className="stTime">{row.time}</span>
                  <span className={`tag ${row.tagCls}`}>{row.tag}</span>
                </div>
                <b>{row.title}</b>
                <p>{row.desc}</p>
              </div>
              {row.cells.map((cell) => {
                const isSel = sel.row === rIdx && sel.col === cell.who;
                const dim = !!focus && cell.who !== focus;
                return (
                  <button
                    key={cell.who}
                    className={`stP${cell.empty ? ' empty' : ` ${cell.tone}`}${isSel ? ' is-sel' : ''}${dim ? ' is-dim' : ''}`}
                    type="button"
                    data-col={cell.who}
                    data-meta={cell.meta}
                    data-note={cell.note}
                    onClick={() => pickCell(rIdx, cell.who)}
                  >
                    <span className="stPSpeaker">{cell.speaker}</span>
                    <span className="stPStance">
                      <i></i>
                      {cell.stance}
                    </span>
                    <b>{cell.b}</b>
                    <small>{cell.small}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="stanceDetail" id="stanceDetail" aria-live="polite">
          <div className="stDetailMain">
            <small id="stDetailMeta">{cur ? cur.meta : ''}</small>
            <p id="stDetailText">
              <b>应对建议：</b>
              {cur ? cur.note : ''}
            </p>
          </div>
          <button className={`mini${copied ? ' is-ok' : ''}`} id="stanceCopy" type="button" onClick={copy}>
            <Icon name={copied ? 'check' : 'copy'} />
            <span>{copied ? '已复制' : '复制建议'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
