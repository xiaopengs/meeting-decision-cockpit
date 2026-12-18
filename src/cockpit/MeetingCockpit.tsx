import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BottomCards } from './BottomCards';
import { copyText } from './clipboard';
import {
  INITIAL_COLS,
  INITIAL_TODOS,
  MAX_COLS,
  MORE_COLS,
  SPEAKER_NAMES,
  THEM_STRATEGIES,
  US_STRATEGIES,
  type ChartCol,
  type StratCardItem,
  type TodoItem,
  type WhoId,
} from './data';
import { Icon, IconSprite } from './icons';
import { InsightModal } from './InsightModal';
import { LivePanel } from './LivePanel';
import { MapPanel } from './MapPanel';
import { SettingsPanel } from './SettingsPanel';
import { StancePanel } from './StancePanel';
import { SidePanel, type SlotState } from './SidePanel';
import { StrategyPanel } from './StrategyPanel';
import { TodoPanel } from './TodoPanel';
import {
  ASR_ENGINES,
  loadAsrSettings,
  saveAsrSettings,
  type AsrEngine,
  type AsrSettings,
} from '../core/asrSettings';

type TabId = 'live' | 'strategy' | 'map' | 'stance' | 'todo';
type Freq = '1' | '3' | '5' | 'manual';

const TABS: { id: TabId; label: string; dot?: boolean }[] = [
  { id: 'live', label: '实时流' },
  { id: 'strategy', label: '讲解策略', dot: true },
  { id: 'map', label: '共识脑图' },
  { id: 'stance', label: '观点立场' },
  { id: 'todo', label: '待办' },
];

const RAIL: { id: TabId; icon: string; label: string }[] = [
  { id: 'live', icon: 'home', label: '实时流' },
  { id: 'strategy', icon: 'activity', label: '讲解策略' },
  { id: 'map', icon: 'nodes', label: '共识脑图' },
  { id: 'stance', icon: 'table', label: '观点立场' },
  { id: 'todo', icon: 'users', label: '待办' },
];

const FREQS: { id: Freq; label: string }[] = [
  { id: '1', label: '1 分' },
  { id: '3', label: '3 分' },
  { id: '5', label: '5 分' },
  { id: 'manual', label: '手动' },
];

function fmt(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

function addMin(t: string, d: number): string {
  const p = t.split(':');
  let h = parseInt(p[0], 10);
  let m = parseInt(p[1], 10) + d;
  h += Math.floor(m / 60);
  m = m % 60;
  h = h % 24;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

export const MeetingCockpit: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [freq, setFreq] = useState<Freq>('3');
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  /* toast */
  const [toastMsg, setToastMsg] = useState('');
  const [toastOn, setToastOn] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastOn(true);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastOn(false), 2200);
  }, []);

  /* clock + playback */
  const [playing, setPlaying] = useState(true);
  const [secs, setSecs] = useState(42 * 60 + 31);
  const [cols, setCols] = useState<ChartCol[]>(INITIAL_COLS);
  const colsRef = useRef<ChartCol[]>(INITIAL_COLS);
  const moreIdxRef = useRef(0);
  const [newestT, setNewestT] = useState<string | null>(null);
  const [selectedT, setSelectedT] = useState<string | null>(null);
  const [quoteMeta, setQuoteMeta] = useState('最新原话 · 14:40 张明远');
  const [quoteText, setQuoteText] = useState('“这样吧，今天先定范围，价格下周再谈一轮。”');

  const appendCol = useCallback(() => {
    const prev = colsRef.current;
    const last = prev[prev.length - 1];
    const src = MORE_COLS[moreIdxRef.current % MORE_COLS.length];
    moreIdxRef.current += 1;
    const c: ChartCol = { t: addMin(last.t, 2), w: src.w, segs: src.segs, q: src.q };
    const next = [...prev, c];
    if (next.length > MAX_COLS) next.shift();
    colsRef.current = next;
    setCols(next);
    setNewestT(c.t);
    setQuoteMeta(`最新原话 · ${c.t} ${c.w}`);
    setQuoteText(`“${c.q}”`);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const clockTimer = window.setInterval(() => setSecs((s) => s + 1), 1000);
    const colTimer = window.setInterval(appendCol, 3000);
    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(colTimer);
    };
  }, [playing, appendCol]);

  const handleSelectCol = (col: ChartCol) => {
    setSelectedT(col.t);
    setQuoteMeta(`回看 · ${col.t} ${col.w}`);
    setQuoteText(`“${col.q}”`);
  };

  /* speaker filter */
  const [filterWho, setFilterWho] = useState<'' | WhoId>('');
  const toggleFilter = (who: WhoId) => {
    const next = filterWho === who ? '' : who;
    setFilterWho(next);
    toast(next ? `已高亮 ${SPEAKER_NAMES[next]} 的发言` : '已显示全部发言人');
  };

  /* strategy */
  const [usCards, setUsCards] = useState<StratCardItem[]>(US_STRATEGIES);
  const [themCards, setThemCards] = useState<StratCardItem[]>(THEM_STRATEGIES);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimer = useRef<number | undefined>(undefined);
  const handleCopy = useCallback(
    (card: StratCardItem) => {
      copyText(card.copy).then((ok) => {
        setCopiedId(card.id);
        toast(ok ? '已复制讲解要点，可直接粘贴给主讲' : '复制受限，请手动选择文本');
        window.clearTimeout(copiedTimer.current);
        copiedTimer.current = window.setTimeout(() => setCopiedId(null), 1800);
      });
    },
    [toast]
  );
  const toggleDone = (column: 'us' | 'them', id: string) => {
    const list = column === 'us' ? usCards : themCards;
    const card = list.find((c) => c.id === id);
    if (!card) return;
    const done = !card.done;
    const next = list.map((c) => (c.id === id ? { ...c, done } : c));
    if (column === 'us') setUsCards(next);
    else setThemCards(next);
    toast(done ? '已标记为已讲' : '已恢复为待讲');
  };

  /* insights */
  const [openInsight, setOpenInsight] = useState<string | null>(null);

  /* todo */
  const [todos, setTodos] = useState<TodoItem[]>(INITIAL_TODOS);
  const [pulseId, setPulseId] = useState<string | null>(null);
  const pulseTimer = useRef<number | undefined>(undefined);
  const toggleTodo = (id: string) => {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };
  const addTodo = (text: string) => {
    const item: TodoItem = {
      id: `d${Date.now()}`,
      text,
      owner: '我方 · 刚刚添加',
      av: 'us',
      avText: '林',
      done: false,
    };
    setTodos((prev) => [...prev, item]);
    toast('已添加待办');
  };
  const gotoDirtyTodo = () => {
    setActiveTab('todo');
    const target = todos.find((t) => t.text.indexOf('脏数据') !== -1);
    if (!target) return;
    setPulseId(target.id);
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulseId(null), 2400);
    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>(`[data-todo-id="${target.id}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
  };
  const pending = todos.filter((t) => !t.done).length;

  /* voice slot */
  const [slot, setSlot] = useState<SlotState>('idle');
  const slotTimer = useRef<number | undefined>(undefined);
  const startSampling = () => {
    if (slot === 'sampling') return;
    setSlot('sampling');
    window.clearTimeout(slotTimer.current);
    slotTimer.current = window.setTimeout(() => {
      setSlot('bound');
      toast('声纹已绑定：发言人B · 97.2%');
    }, 2400);
  };

  /* modal / mic */
  const [modalOpen, setModalOpen] = useState(false);
  const [micOff, setMicOff] = useState(false);

  /* settings / cloud ASR */
  const [asr, setAsr] = useState<AsrSettings>(() => loadAsrSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const asrCloud = asr.engine !== 'local';
  const asrLabel = ASR_ENGINES.find((e) => e.id === asr.engine)?.label ?? '本地离线 ASR';
  const asrShortLabel = asr.engine === 'tencent' ? '腾讯云 ASR' : asr.engine === 'unisound' ? '云知声 ASR' : '本地 ASR';
  const handleSaveSettings = useCallback(
    (next: AsrSettings) => {
      const saved = saveAsrSettings(next);
      setAsr(saved);
      setSettingsOpen(false);
      const msg: Record<AsrEngine, string> = {
        local: '设置已保存 · 使用本地离线识别',
        tencent: `设置已保存 · 腾讯云实时语音识别已启用（${saved.model}）`,
        unisound: `设置已保存 · 云知声实时转写已启用（${saved.uniModel}）`,
      };
      toast(msg[saved.engine]);
    },
    [toast]
  );

  /* keyboard shortcut */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current);
      window.clearTimeout(copiedTimer.current);
      window.clearTimeout(pulseTimer.current);
      window.clearTimeout(slotTimer.current);
    },
    []
  );

  const q = search.trim().toLowerCase();

  return (
    <>
      <IconSprite />
      <div className="stage">
        <div className="app">
          {/* ===== rail ===== */}
          <aside className="rail" aria-label="功能导航">
            <button className="rail-logo" type="button" aria-label="会议决策驾驶舱">
              <Icon name="mic" />
            </button>
            {RAIL.map((item) => (
              <button
                key={item.id}
                className={`rail-btn${activeTab === item.id ? ' is-active' : ''}`}
                data-go={item.id}
                type="button"
                aria-label={item.label}
                title={item.label}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon name={item.icon} />
              </button>
            ))}
            <button
              className="rail-btn"
              id="railSettings"
              type="button"
              aria-label="设置"
              title="设置"
              onClick={() => setSettingsOpen(true)}
            >
              <Icon name="sliders" />
            </button>
            <div className="rail-foot">
              <button
                className={`rail-mic${micOff ? ' is-off' : ''}`}
                id="railMic"
                type="button"
                aria-label="麦克风开关"
                title="麦克风"
                onClick={() => {
                  const off = !micOff;
                  setMicOff(off);
                  toast(off ? '麦克风已静音' : '麦克风已恢复');
                }}
              >
                <Icon name={micOff ? 'mic-off' : 'mic'} />
              </button>
              <span className="av av-us">林</span>
            </div>
          </aside>

          {/* ===== main ===== */}
          <div className="main">
            <header className="topbar">
              <label className="search">
                <Icon name="search" />
                <input
                  id="searchInput"
                  type="text"
                  placeholder="搜索观点、发言人、待办…"
                  aria-label="搜索观点、发言人、待办"
                  autoComplete="off"
                  ref={searchRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <kbd>⌘K</kbd>
              </label>
              <div className="top-actions">
                <span className={`pill pill-rec${playing ? '' : ' is-paused'}`} id="pillRec">
                  <i className="rec-dot"></i>
                  <span id="liveState">{playing ? '实时记录中' : '已暂停'}</span>
                  {' · '}
                  <b id="clock">{fmt(secs)}</b>
                </span>
                <button
                  className={`pill pill-asr${asrCloud ? ' is-cloud' : ''}`}
                  id="asrPill"
                  type="button"
                  title="语音识别设置"
                  aria-label={`语音识别：${asrLabel}，点击打开设置`}
                  onClick={() => setSettingsOpen(true)}
                >
                  <Icon name={asrCloud ? 'cloud' : 'wave'} />
                  <span id="asrPillText">{asrShortLabel}</span>
                </button>
                <button
                  className="pill pill-support"
                  id="supportBtn"
                  type="button"
                  onClick={() => toast('专家在线：已为你接入会议支持通道')}
                >
                  在线支持
                </button>
                <button
                  className="icon-btn"
                  id="bellBtn"
                  type="button"
                  aria-label="通知"
                  onClick={() => toast('暂无新通知')}
                >
                  <Icon name="bell" />
                </button>
                <div className="me">
                  <span className="av av-us">林</span>
                  <div>
                    <b>林知远</b>
                    <small>我方主讲</small>
                  </div>
                </div>
              </div>
            </header>

            <section className="headrow">
              <div>
                <p className="eyebrow">Q3 ERP 重构项目 · 商务与技术终审会</p>
                <h1>会议决策驾驶舱</h1>
              </div>
              <div className="metrics">
                <div className="metric">
                  <span className="metric-ic">
                    <Icon name="clock" />
                  </span>
                  <div>
                    <small>会议已进行</small>
                    <b id="clockBig">{fmt(secs)}</b>
                  </div>
                </div>
                <div className="metric">
                  <span className="metric-ic">
                    <Icon name="wave" />
                  </span>
                  <div>
                    <small>声纹识别准确率</small>
                    <b>98.4%</b>
                  </div>
                </div>
              </div>
            </section>

            <nav className="tabs" role="tablist" aria-label="驾驶舱视图">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  className={`tab${activeTab === t.id ? ' is-active' : ''}`}
                  role="tab"
                  aria-selected={activeTab === t.id}
                  data-tab={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label} {t.dot && <i className="tab-dot"></i>}
                </button>
              ))}
              <button
                className="tab-add"
                type="button"
                aria-label="新建视图"
                id="addView"
                onClick={() => toast('自定义视图即将上线')}
              >
                <Icon name="plus" />
              </button>
              <span className="tabs-gap"></span>
              <div className="seg" role="group" aria-label="总控提醒频率">
                {FREQS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-freq={f.id}
                    className={freq === f.id ? 'is-on' : ''}
                    aria-pressed={freq === f.id}
                    onClick={() => {
                      setFreq(f.id);
                      toast(`总控提醒频率：${f.id === 'manual' ? '手动触发' : `每 ${f.id} 分钟`}`);
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </nav>

            <section className="hero">
              <LivePanel
                active={activeTab === 'live'}
                cols={cols}
                newestT={newestT}
                filterWho={filterWho}
                selectedT={selectedT}
                playing={playing}
                quoteMeta={quoteMeta}
                quoteText={quoteText}
                onTogglePlay={() => setPlaying((p) => !p)}
                onToggleFilter={toggleFilter}
                onSelectCol={handleSelectCol}
              />
              <StrategyPanel
                active={activeTab === 'strategy'}
                usCards={usCards}
                themCards={themCards}
                copiedId={copiedId}
                q={q}
                onCopy={handleCopy}
                onToggleDone={toggleDone}
              />
              <MapPanel active={activeTab === 'map'} onToast={toast} />
              <StancePanel active={activeTab === 'stance'} onToast={toast} />
              <TodoPanel
                active={activeTab === 'todo'}
                todos={todos}
                pulseId={pulseId}
                q={q}
                onToggle={toggleTodo}
                onAdd={addTodo}
              />
            </section>

            <BottomCards filterWho={filterWho} onToggleFilter={toggleFilter} onGotoTodo={gotoDirtyTodo} />
          </div>

          {/* ===== side ===== */}
          <SidePanel
            filterWho={filterWho}
            onToggleFilter={toggleFilter}
            openInsight={openInsight}
            onToggleInsight={(id) => setOpenInsight((prev) => (prev === id ? null : id))}
            pending={pending}
            slot={slot}
            onStartSampling={startSampling}
            onViewAll={() => toast('声纹名册：张明远 94% · 李敏 97% · 我方 99% · 发言人B 97%')}
            onOpenModal={() => setModalOpen(true)}
            q={q}
          />
        </div>
      </div>

      {modalOpen && <InsightModal onClose={() => setModalOpen(false)} />}

      {settingsOpen && (
        <SettingsPanel
          settings={asr}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
          onToast={toast}
        />
      )}

      <div className={`toast${toastOn ? ' is-on' : ''}`} id="toast" role="status" aria-live="polite">
        {toastMsg}
      </div>
    </>
  );
};
