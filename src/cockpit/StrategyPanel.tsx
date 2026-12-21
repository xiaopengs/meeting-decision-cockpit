import React, { useCallback, useRef, useState } from 'react';
import { ARGUE, type ArgueItem } from './data';
import { copyText } from './clipboard';
import { Icon } from './icons';
import { PanelEmpty } from './PanelEmpty';

interface StrategyPanelProps {
  active: boolean;
  /** 未加载演示数据时显示空态占位 */
  empty?: boolean;
  onToast: (msg: string) => void;
}

const SPEAKER_RE = /(我方 · 林知远|发言人[A-Z]|张明远|李敏|我方)/g;

/** 把对方论点里的发言人名字加粗（与原型 <b> 标注一致） */
function boldNames(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  const re = new RegExp(SPEAKER_RE.source, 'g');
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<b key={`${m.index}-${m[0]}`}>{m[0]}</b>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export const StrategyPanel: React.FC<StrategyPanelProps> = ({ active, empty, onToast }) => {
  const [selQ, setSelQ] = useState('1');
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<number | undefined>(undefined);

  const copy = useCallback(
    (key: string, text: string) => {
      copyText(text).then((ok) => {
        setCopiedKey(key);
        onToast(ok ? '已复制话术，可直接粘贴给主讲' : '复制受限，请手动选择文本');
        window.clearTimeout(copiedTimer.current);
        copiedTimer.current = window.setTimeout(() => setCopiedKey(null), 1800);
      });
    },
    [onToast]
  );

  const toggleDone = (qid: string, box: string) => {
    const key = `${qid}:${box}`;
    const nextDone = !done[key];
    setDone((prev) => ({ ...prev, [key]: nextDone }));
    onToast(nextDone ? '已标记为已讲' : '已恢复为待讲');
  };

  if (empty) {
    return (
      <div className={`panel${active ? ' is-active' : ''}`} data-panel="strategy" role="tabpanel">
        <PanelEmpty icon="activity" />
      </div>
    );
  }

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="strategy" role="tabpanel">
      <div className="argueBoard">
        <aside className="argueSide" aria-label="问题讨论点">
          <header className="argueSideHead">
            <h2>问题讨论点</h2>
            <small>3 个 · 按争议排序</small>
          </header>
          <div className="argueQs" role="tablist" aria-label="问题讨论点">
            {ARGUE.map((it) => {
              const on = selQ === it.q;
              return (
                <button
                  key={it.q}
                  className={`argueQ${on ? ' is-sel' : ''}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  data-q={it.q}
                  onClick={() => setSelQ(it.q)}
                >
                  <span className="argueQTop">
                    <span className="argueQNo">{it.side.no}</span>
                    <span className="sp"></span>
                    <span className={`tag ${it.side.tagCls}`}>{it.side.tag}</span>
                  </span>
                  <b>{it.side.b}</b>
                  <small>{it.side.small}</small>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="argueMain">
          {ARGUE.map((it: ArgueItem) => {
            const on = selQ === it.q;
            const usKey = `${it.q}:us`;
            const usDone = !!done[usKey];
            const usCopied = copiedKey === `us-${it.q}`;
            const holeCopied = copiedKey === `hole-${it.q}`;
            return (
              <div
                key={it.q}
                className={`argueDetail${on ? ' is-sel' : ''}`}
                data-q={it.q}
                role="tabpanel"
              >
                <header className="argueHead">
                  <div>
                    <h2>{it.title}</h2>
                    <p>{it.desc}</p>
                  </div>
                  <div className="argueHeadTags">
                    <span className={`chip ${it.chipCls}`}>{it.chip}</span>
                    <span className="tag tag-gray">{it.time}</span>
                  </div>
                </header>

                <div className="argueGrid">
                  <section className={`aqBox${usDone ? ' is-done' : ''}`}>
                    <div className="aqHead">
                      <i className="aqK mint"></i>
                      <h3>我方切入点</h3>
                      <span className={`chip ${it.us.chip.cls}`}>{it.us.chip.label}</span>
                      <span className="sp"></span>
                      <button
                        className={`mini${usCopied ? ' is-ok' : ''}`}
                        type="button"
                        data-act="copy"
                        aria-label="复制话术"
                        title="复制话术"
                        data-copy={it.us.copy}
                        onClick={() => copy(`us-${it.q}`, it.us.copy)}
                      >
                        <Icon name={usCopied ? 'check' : 'copy'} />
                      </button>
                      <button
                        className="mini"
                        type="button"
                        data-act="done"
                        onClick={() => toggleDone(it.q, 'us')}
                      >
                        <span>{usDone ? '已讲' : '标记已讲'}</span>
                      </button>
                    </div>
                    <span className={`tag ${it.us.tagCls}`}>{it.us.tag}</span>
                    <p className="aqSay">{it.us.say}</p>
                    <p className="aqWhy">
                      <b>{it.us.whyLabel}</b>　{it.us.whyText}
                    </p>
                  </section>

                  <section className="aqBox">
                    <div className="aqHead">
                      <i className="aqK lilac"></i>
                      <h3>其他切入点</h3>
                      <span className={`chip ${it.alt.chip.cls}`}>{it.alt.chip.label}</span>
                    </div>
                    <ul className="aqAlt">
                      {it.alt.items.map((item, idx) => {
                        const key = `alt-${it.q}-${idx}`;
                        const ok = copiedKey === key;
                        return (
                          <li key={key}>
                            <div className="aqAltTop">
                              <b>{item.title}</b>
                              <button
                                className={`mini${ok ? ' is-ok' : ''}`}
                                type="button"
                                data-act="copy"
                                data-copy={item.copy}
                                aria-label={item.aria}
                                title={item.aria}
                                onClick={() => copy(key, item.copy)}
                              >
                                <Icon name={ok ? 'check' : 'copy'} />
                              </button>
                            </div>
                            <p>{item.text}</p>
                          </li>
                        );
                      })}
                    </ul>
                  </section>

                  <section className="aqBox">
                    <div className="aqHead">
                      <i className="aqK gray"></i>
                      <h3>对方逻辑点与论点</h3>
                      <span className="tag tag-gray">{it.them.tag}</span>
                    </div>
                    <ol className="aqChain">
                      {it.them.chain.map((c, i) => (
                        <li key={i}>
                          <small>{c.k}</small>
                          <p>{boldNames(c.p)}</p>
                        </li>
                      ))}
                    </ol>
                  </section>

                  <section className="aqBox">
                    <div className="aqHead">
                      <i className="aqK pink"></i>
                      <h3>对方漏洞</h3>
                      <span className={`chip ${it.hole.chip.cls}`}>{it.hole.chip.label}</span>
                      <span className="sp"></span>
                      <button
                        className={`mini${holeCopied ? ' is-ok' : ''}`}
                        type="button"
                        data-act="copy"
                        aria-label="复制追问话术"
                        title="复制追问话术"
                        data-copy={it.hole.copy}
                        onClick={() => copy(`hole-${it.q}`, it.hole.copy)}
                      >
                        <Icon name={holeCopied ? 'check' : 'copy'} />
                      </button>
                    </div>
                    <p className="aqHole">
                      <b>{it.hole.holeLabel}</b>
                      {it.hole.holeText}
                    </p>
                    <blockquote>
                      <b>{it.hole.quoteLabel}</b>
                      {it.hole.quoteText}
                    </blockquote>
                  </section>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
