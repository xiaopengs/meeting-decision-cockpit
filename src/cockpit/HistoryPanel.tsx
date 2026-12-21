import React, { useEffect, useRef, useState } from 'react';
import { lineMatches, meetingMatches, speakerIdsInMeeting } from '../core/cockpitSearch';
import { speakerById, type Speaker } from '../core/speakerRegistry';
import type { HistoryViewItem } from '../core/meetingSetup';
import { HISTORY } from './data';
import { Icon } from './icons';

interface HistoryPanelProps {
  active: boolean;
  registry: Record<string, Speaker>;
  order: string[];
  /** 合并后的会议列表（新建的进行中会议在前 + 归档历史会议） */
  meetings?: HistoryViewItem[];
  onNew?: () => void;
  /** 供 ⌘K / Ctrl+K 聚焦本面板搜索框 */
  inputRef?: React.RefObject<HTMLInputElement>;
}

const displayName = (sp: Speaker) => (sp.id === 'us' ? '我方 · 林知远' : sp.name);

/**
 * 历史会议：左侧会议列表（含新建的进行中会议），右侧只读回放所选会议的当时发言记录。
 * 搜索收在本面板内（q 为面板局部状态），同时过滤会议卡片与逐条发言记录。
 */
export const HistoryPanel: React.FC<HistoryPanelProps> = ({ active, registry, order, meetings, onNew, inputRef }) => {
  const list: HistoryViewItem[] = meetings && meetings.length ? meetings : (HISTORY as unknown as HistoryViewItem[]);
  const [cur, setCur] = useState(list[0].id);
  const [q, setQ] = useState('');
  const streamRef = useRef<HTMLDivElement>(null);
  const firstId = list[0]?.id;
  const firstLive = list[0]?.status === 'live';

  /* 新建会议后自动选中该会议，便于立即回看本场发言 */
  useEffect(() => {
    if (firstId && firstLive) setCur(firstId);
  }, [firstId, firstLive]);

  useEffect(() => {
    if (streamRef.current) streamRef.current.scrollTop = streamRef.current.scrollHeight;
  }, [cur, list.find((m) => m.id === cur)?.lines.length]);

  const meeting = list.find((m) => m.id === cur) || list[0];
  if (!meeting) return null;
  const ids = speakerIdsInMeeting(meeting);
  const peopleCount = (meeting.participants && meeting.participants.length) || ids.length;
  const liveCount = list.filter((m) => m.status === 'live').length;
  const totalText = liveCount ? `${list.length} 场 · ${liveCount} 场进行中` : `${list.length} 场 · 已归档`;
  const isLive = meeting.status === 'live';
  const visibleCount = list.filter((m) => meetingMatches(m, q)).length;

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="history" role="tabpanel">
      <div className="historyBoard">
        <aside className="historySide" aria-label="历史会议列表">
          <header className="historySideHead">
            <div>
              <h2>历史会议</h2>
              <small id="histTotal">{totalText}</small>
            </div>
            {onNew && (
              <button className="btn-ghost histNewBtn" id="historyNewBtn" type="button" onClick={onNew}>
                <Icon name="plus" />
                <span>新建会议</span>
              </button>
            )}
          </header>
          <label className="search histSearch">
            <Icon name="search" />
            <input
              id="searchInput"
              type="text"
              placeholder="搜索历史会议、发言人、发言记录…"
              aria-label="搜索历史会议、发言人、发言记录"
              autoComplete="off"
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <kbd>⌘K</kbd>
          </label>
          <div className="histList" id="historyList" role="tablist" aria-label="历史会议列表">
            {visibleCount === 0 && (
              <p className="histNoHit" id="histNoHit">
                没有匹配「{q.trim()}」的会议
              </p>
            )}
            {list.map((m) => {
              const people = speakerIdsInMeeting(m);
              const hit = meetingMatches(m, q);
              const on = m.id === cur;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`histCard${on ? ' is-sel' : ''}${hit ? '' : ' is-hidden'}`}
                  data-hist={m.id}
                  data-status={m.status || 'archived'}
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
                    <span>{peopleCount} 人参会</span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="historyDetail" id="historyDetail" aria-label="当时发言记录">
          <header className="histDetailHead">
            <p className="eyebrow">
              {isLive ? '进行中会议' : '历史会议'} · {meeting.fullDate}
            </p>
            <h2>{meeting.title}</h2>
            <div className="histMetaRow">
              <span className={`tag ${meeting.tagCls}`}>{meeting.tag}</span>
              {(meeting.project || meeting.type) && (
                <span className="tag tag-gray" data-hist-meta="kind">
                  {[meeting.project, meeting.type].filter(Boolean).join(' · ')}
                </span>
              )}
              <span className="tag tag-gray">
                {meeting.time} · {meeting.dur}
              </span>
              <span className="tag tag-gray">{meeting.lines.length} 条发言记录</span>
              <span className="tag tag-gray">{peopleCount} 人参会</span>
              {meeting.asrLabel && (
                <span className="tag tag-lilac" data-hist-meta="asr">
                  <Icon name="wave" />
                  {meeting.asrLabel}
                </span>
              )}
              {meeting.agentLabel && (
                <span className="tag tag-mint" data-hist-meta="agent">
                  {meeting.agentLabel}
                </span>
              )}
            </div>
          </header>
          <div className="histStream" id="histStream" ref={streamRef}>
            {meeting.lines.length === 0 && (
              <div className="histEmpty" id="histEmpty">
                <span className="histEmptyIco">
                  <Icon name="mic" />
                </span>
                <b>{isLive ? '会议已创建，等待首条发言…' : '这场会议没有发言记录'}</b>
                <small>
                  {isLive
                    ? '字幕进入实时转写后，会在「实时字幕」与这里同步出现'
                    : '归档记录为空，可返回历史会议列表选择其它会议'}
                </small>
              </div>
            )}
            {meeting.lines.map((l, i) => {
              const sp = speakerById(registry, order, l.who);
              const name = displayName(sp);
              const hit = lineMatches(l, name, q);
              return (
                <div
                  key={`${meeting.id}-${l.t}-${i}`}
                  className={`histItem${hit ? '' : ' is-hidden'}`}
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
            <span>
              {isLive ? '进行中 · 发言记录随实时字幕同步' : '只读归档 · 按时间顺序回放当时发言'}
            </span>
            <span>{meeting.lines.length} 条</span>
          </footer>
        </section>
      </div>
    </div>
  );
};
