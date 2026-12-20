import React, { useEffect, useRef, useState } from 'react';
import { lineMatches, meetingMatches, speakerIdsInMeeting } from '../core/cockpitSearch';
import { speakerById, type Speaker } from '../core/speakerRegistry';
import { HISTORY } from './data';

interface HistoryPanelProps {
  active: boolean;
  registry: Record<string, Speaker>;
  order: string[];
  q: string;
}

const displayName = (sp: Speaker) => (sp.id === 'us' ? '我方 · 林知远' : sp.name);

/**
 * 历史会议：左侧归档会议列表，右侧只读回放所选会议的当时发言记录。
 * 全局搜索（q）同时过滤会议卡片与逐条发言记录。
 */
export const HistoryPanel: React.FC<HistoryPanelProps> = ({ active, registry, order, q }) => {
  const [cur, setCur] = useState(HISTORY[0].id);
  const streamRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (streamRef.current) streamRef.current.scrollTop = 0;
  }, [cur]);

  const meeting = HISTORY.find((m) => m.id === cur) || HISTORY[0];
  const ids = speakerIdsInMeeting(meeting);

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="history" role="tabpanel">
      <div className="historyBoard">
        <aside className="historySide" aria-label="历史会议列表">
          <header className="historySideHead">
            <h2>历史会议</h2>
            <small id="histTotal">{HISTORY.length} 场 · 已归档</small>
          </header>
          <div className="histList" id="historyList" role="tablist" aria-label="历史会议列表">
            {HISTORY.map((m) => {
              const people = speakerIdsInMeeting(m);
              const hit = meetingMatches(m, q);
              const on = m.id === cur;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`histCard searchable${on ? ' is-sel' : ''}${hit ? '' : ' is-hidden'}`}
                  data-hist={m.id}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setCur(m.id)}
                >
                  <span className="histCardTop">
                    <span className="histDate">
                      {m.date} {m.week}
                    </span>
                    <span className={`tag ${m.tagCls}`}>{m.tag}</span>
                  </span>
                  <b>{m.title}</b>
                  <small>
                    {m.time} · {m.dur} · {m.lines.length} 条发言
                  </small>
                  <span className="histPeople">
                    {people.map((id) => {
                      const sp = speakerById(registry, order, id);
                      return (
                        <span key={id} className={`av ${sp.avCls}`}>
                          {sp.av}
                        </span>
                      );
                    })}
                    <span>{people.length} 人参会</span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="historyDetail" id="historyDetail" aria-label="当时发言记录">
          <header className="histDetailHead">
            <p className="eyebrow">历史会议 · {meeting.fullDate}</p>
            <h2>{meeting.title}</h2>
            <div className="histMetaRow">
              <span className={`tag ${meeting.tagCls}`}>{meeting.tag}</span>
              <span className="tag tag-gray">
                {meeting.time} · {meeting.dur}
              </span>
              <span className="tag tag-gray">{meeting.lines.length} 条发言记录</span>
              <span className="tag tag-gray">{ids.length} 人参会</span>
            </div>
          </header>
          <div className="histStream" id="histStream" ref={streamRef}>
            {meeting.lines.map((l, i) => {
              const sp = speakerById(registry, order, l.who);
              const name = displayName(sp);
              const hit = lineMatches(l, name, q);
              return (
                <div
                  key={`${meeting.id}-${l.t}-${i}`}
                  className={`histItem searchable${hit ? '' : ' is-hidden'}`}
                  data-who={sp.id}
                >
                  <span className={`av ${sp.avCls}`}>{sp.av}</span>
                  <div className="histBody">
                    <div className="histMeta">
                      <b>{name}</b>
                      <small>{l.t}</small>
                      {l.key && <span className="tag tag-mint">{l.key}</span>}
                    </div>
                    <p>{l.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <footer className="histFoot">
            <span>只读归档 · 按时间顺序回放当时发言</span>
            <span>{meeting.lines.length} 条</span>
          </footer>
        </section>
      </div>
    </div>
  );
};
