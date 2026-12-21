import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ASR_ENGINES,
  loadAsrSettings,
  saveAsrSettings,
  type AsrEngine,
  type AsrSettings,
} from '../core/asrSettings';
import { loadAgentSettings, saveAgentSettings, type AgentSettings } from '../core/agentSettings';
import {
  SEED_MEETING,
  appendCreatedMeeting,
  colsToHistoryLines,
  createMeeting,
  loadCreatedMeetings,
  loadCurrentMeetingId,
  meetingEyebrow,
  meetingToHistoryItem,
  saveCreatedMeetings,
  saveCurrentMeetingId,
  type HistoryViewItem,
  type MeetingRecord,
} from '../core/meetingSetup';
import {
  MAX_COLS,
  speakerById,
  type Speaker,
} from '../core/speakerRegistry';
import {
  VOICE_ENROLL_CONF,
  XFILE_TONES,
  buildSessionSpeakers,
  cloneDemoXFiles,
  clusterOrderFromCols,
  createXFile,
  deleteXFile,
  enrollXFileVoice,
  loadXFiles,
  normalizeXFileInput,
  saveXFiles,
  upsertXFile,
  xfileAvatarChar,
  type XFileInput,
  type XFileProfile,
} from '../core/xfileProfiles';
import { XFileDrawer, type BindTarget } from './XFileDrawer';
import { HistoryPanel } from './HistoryPanel';
import { Icon, IconSprite } from './icons';
import { InsightsPanel } from './InsightsPanel';
import { LivePanel } from './LivePanel';
import { MapPanel } from './MapPanel';
import { MeetingWizard, type CreatedPayload } from './MeetingWizard';
import { SettingsPanel } from './SettingsPanel';
import { SharePanel } from './SharePanel';
import { StancePanel } from './StancePanel';
import { StrategyPanel } from './StrategyPanel';
import { TodoPanel } from './TodoPanel';
import { HISTORY, INITIAL_COLS, INITIAL_TODOS, MORE_COLS, type ChartCol, type TodoItem } from './data';

type TabId = 'live' | 'strategy' | 'insights' | 'map' | 'stance' | 'history';
type Theme = 'frost' | 'mist';
type Freq = '1' | '3' | '5' | 'manual';

const THEME_KEY = 'mdc-theme';

const TABS: { id: TabId; label: string; dot?: boolean }[] = [
  { id: 'live', label: '实时字幕' },
  { id: 'strategy', label: '立论策略', dot: true },
  { id: 'insights', label: '关键洞察' },
  { id: 'map', label: '共识脑图' },
  { id: 'stance', label: '观点立场' },
  { id: 'history', label: '历史会议' },
];

const RAIL: { id: TabId; icon: string; label: string }[] = [
  { id: 'live', icon: 'home', label: '实时字幕' },
  { id: 'strategy', icon: 'activity', label: '立论策略' },
  { id: 'insights', icon: 'bulb', label: '关键洞察' },
  { id: 'map', icon: 'nodes', label: '共识脑图' },
  { id: 'stance', icon: 'table', label: '观点立场' },
  { id: 'history', icon: 'history', label: '历史会议' },
];

const FREQS: { id: Freq; label: string }[] = [
  { id: '1', label: '1 分' },
  { id: '3', label: '3 分' },
  { id: '5', label: '5 分' },
  { id: 'manual', label: '手动' },
];

interface CurrentMeeting {
  id: string;
  title: string;
  project: string;
  type: string;
  status: string;
}

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'mist' ? 'mist' : 'frost';
  } catch {
    return 'frost';
  }
}

function fmt(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export const MeetingCockpit: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  const [freq, setFreq] = useState<Freq>('3');
  const historySearchRef = useRef<HTMLInputElement>(null);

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

  /* theme：写入 <html data-theme> 与 localStorage[mdc-theme] */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  const applyTheme = useCallback(
    (next: Theme) => {
      setTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        /* storage unavailable */
      }
      toast(next === 'frost' ? '已切换至「霜夜」主题' : '已切换至「晨雾」主题');
    },
    [toast]
  );

  /* 演示模式：false 时不渲染/不播放任何 mock 数据，显式点顶栏「演示」才加载 */
  const [demoOn, setDemoOn] = useState(false);
  const demoBaseRef = useRef<CurrentMeeting | null>(null);

  /* 人物 X 档案：真实档案库持久化在 localStorage；演示模式使用临时示例档案（不落库） */
  const [xfiles, setXfiles] = useState<XFileProfile[]>(() => loadXFiles());
  const [demoXfiles, setDemoXfiles] = useState<XFileProfile[]>(() => cloneDemoXFiles());
  const profiles = demoOn ? demoXfiles : xfiles;

  /* clock + playback：默认空会话（不自动播放 mock 流），演示数据由顶栏「演示」按钮加载 */
  const [playing, setPlaying] = useState(false);
  const [secs, setSecs] = useState(0);
  const [cols, setCols] = useState<ChartCol[]>([]);
  const colsRef = useRef<ChartCol[]>([]);
  const moreIdxRef = useRef(0);
  const [newestT, setNewestT] = useState<string | null>(null);
  const [selectedT, setSelectedT] = useState<string | null>(null);
  /** 最新原话卡片的「出处」：只存模式 / 时间 / 声纹簇，发言人姓名随 X 档案实时派生（改名后同步） */
  const [quoteRef, setQuoteRef] = useState<{ mode: 'idle' | 'latest' | 'review'; t?: string; who?: string }>({ mode: 'idle' });
  const [quoteText, setQuoteText] = useState('“尚未开始会议…”');

  /**
   * 本场发言人（不再预设）：声纹簇按首次出现顺序取 order，
   * registry 由「X 档案声纹匹配」派生 —— 命中显示实名与置信度，未命中是「未知发言人 N」。
   */
  const order = useMemo(() => clusterOrderFromCols(cols), [cols]);
  const registry = useMemo(() => buildSessionSpeakers(profiles, order).registry, [profiles, order]);
  const quoteMeta = useMemo(() => {
    if (quoteRef.mode === 'idle') return '最新原话 · 等待发言';
    const sp = quoteRef.who ? speakerById(registry, order, quoteRef.who) : null;
    return `${quoteRef.mode === 'review' ? '回看' : '最新原话'} · ${quoteRef.t} ${sp ? sp.name : ''}`.trim();
  }, [quoteRef, registry, order]);
  const registryRef = useRef<Record<string, Speaker>>(registry);
  registryRef.current = registry;

  const appendCol = useCallback(() => {
    const prev = colsRef.current;
    const last = prev[prev.length - 1];
    const src = MORE_COLS[moreIdxRef.current % MORE_COLS.length];
    moreIdxRef.current += 1;
    const c: ChartCol = {
      t: (() => {
        if (!last) return '00:00';
        const p = last.t.split(':');
        let h = parseInt(p[0], 10);
        let m = parseInt(p[1], 10) + 2;
        h = (h + Math.floor(m / 60)) % 24;
        m = m % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      })(),
      w: src.w,
      segs: src.segs,
      q: src.q,
    };
    const next = [...prev, c];
    if (next.length > MAX_COLS) next.shift();
    colsRef.current = next;
    setCols(next);
    setNewestT(c.t);
    setQuoteRef({ mode: 'latest', t: c.t, who: c.segs[0][0] });
    setQuoteText(`“${c.q}”`);
  }, []);

  useEffect(() => {
    if (!playing || !demoOn) return;
    const clockTimer = window.setInterval(() => setSecs((s) => s + 1), 1000);
    const colTimer = window.setInterval(appendCol, 3000);
    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(colTimer);
    };
  }, [playing, demoOn, appendCol]);

  const handleSelectCol = (col: ChartCol) => {
    setSelectedT(col.t);
    setQuoteRef({ mode: 'review', t: col.t, who: col.segs[0][0] });
    setQuoteText(`“${col.q}”`);
  };

  /* speaker filter：发言分布 / 筛选 chips / 时间轴 / 字幕共用同一状态 */
  const [filterWho, setFilterWho] = useState('');
  const pickFilter = useCallback(
    (who: string) => {
      let w = who || '';
      if (w && !registry[w]) w = '';
      const next = w === '' ? '' : filterWho === w ? '' : w;
      setFilterWho(next);
      toast(next ? `已高亮 ${speakerById(registry, order, next).name} 的发言` : '已显示全部发言人');
    },
    [filterWho, registry, order, toast]
  );

  /* todo */
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const toggleTodo = (id: string) => {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };
  const addTodo = (text: string) => {
    setTodos((prev) => [
      ...prev,
      { id: `d${Date.now()}`, text, owner: '我方 · 刚刚添加', who: 'us', done: false },
    ]);
    toast('已添加待办');
  };

  /* 人物 X 档案：增删改 / 声纹录入 / 绑定未知发言人（演示模式只改临时副本，不写入档案库） */
  const [xfileState, setXfileState] = useState<{ open: boolean; bind: BindTarget | null; select: string | 'new' | null }>({
    open: false,
    bind: null,
    select: null,
  });
  const closeXfiles = useCallback(() => setXfileState({ open: false, bind: null, select: null }), []);

  const commitProfiles = useCallback(
    (updater: (prev: XFileProfile[]) => XFileProfile[]) => {
      if (demoOn) {
        setDemoXfiles((prev) => updater(prev));
        return;
      }
      setXfiles((prev) => {
        const next = updater(prev);
        saveXFiles(next);
        return next;
      });
    },
    [demoOn]
  );

  const openXfiles = useCallback(
    (opts?: { bindCluster?: string; select?: string | 'new' }) => {
      const hit = opts?.bindCluster ? registry[opts.bindCluster] : null;
      const bind: BindTarget | null = opts?.bindCluster ? { id: opts.bindCluster, name: (hit && hit.name) || '未知发言人' } : null;
      setSettingsOpen(false);
      setXfileState({ open: true, bind, select: opts?.select ?? null });
    },
    [registry]
  );

  const handleSaveXFile = useCallback(
    (input: XFileInput, id: string | null, bindCluster: string | null): XFileProfile | null => {
      const norm = normalizeXFileInput(input);
      const now = Date.now();
      if (id) {
        const prev = profiles.find((p) => p.id === id);
        if (!prev) return null;
        const rec: XFileProfile = { ...prev, ...norm, updatedAt: now };
        commitProfiles((list) => upsertXFile(list, rec));
        toast(`已保存档案：${rec.name}`);
        return rec;
      }
      let rec = createXFile(norm, { existing: profiles, now });
      if (bindCluster) {
        const hit = registry[bindCluster];
        const unknownName = (hit && hit.name) || '未知发言人';
        rec = enrollXFileVoice(rec, { template: bindCluster, conf: VOICE_ENROLL_CONF, now });
        commitProfiles((list) => upsertXFile(list, rec));
        closeXfiles();
        toast(`已绑定：${unknownName} → ${rec.name} · 声纹 ${VOICE_ENROLL_CONF}`);
        return rec;
      }
      commitProfiles((list) => upsertXFile(list, rec));
      toast(`已新建档案：${rec.name}`);
      return rec;
    },
    [profiles, registry, commitProfiles, closeXfiles, toast]
  );

  const handleDeleteXFile = useCallback(
    (id: string) => {
      const cur = profiles.find((p) => p.id === id);
      if (!cur) return;
      commitProfiles((list) => deleteXFile(list, id));
      toast(`已删除档案：${cur.name}`);
    },
    [profiles, commitProfiles, toast]
  );

  const handleEnrollXFile = useCallback(
    (id: string) => {
      const cur = profiles.find((p) => p.id === id);
      if (!cur) return;
      const hasVoice = !!(cur.voice && cur.voice.enrolled);
      const rec = enrollXFileVoice(cur, {
        template: hasVoice && cur.voice ? cur.voice.template : `self-${cur.id}`,
        conf: hasVoice ? '98.1%' : VOICE_ENROLL_CONF,
      });
      commitProfiles((list) => upsertXFile(list, rec));
      toast(`已录入声纹：${rec.name} · ${rec.voice ? rec.voice.samples : 1} 段样本`);
    },
    [profiles, commitProfiles, toast]
  );

  const handleBindXFile = useCallback(
    (profileId: string, clusterId: string) => {
      const cur = profiles.find((p) => p.id === profileId);
      if (!cur) return;
      const hit = registry[clusterId];
      const unknownName = (hit && hit.name) || '未知发言人';
      const rec = enrollXFileVoice(cur, { template: clusterId, conf: VOICE_ENROLL_CONF });
      commitProfiles((list) => upsertXFile(list, rec));
      closeXfiles();
      toast(`已绑定：${unknownName} → ${rec.name} · 声纹 ${VOICE_ENROLL_CONF}`);
    },
    [profiles, registry, commitProfiles, closeXfiles, toast]
  );

  /* 本场发言人被合并 / 删除后，筛选状态回退到「全部」 */
  useEffect(() => {
    if (filterWho && !registry[filterWho]) setFilterWho('');
  }, [registry, filterWho]);

  /* mic */
  const [micOff, setMicOff] = useState(false);

  /* settings / cloud ASR / 会议 Agent / 会议档案 / 演示模式 */
  const [asr, setAsr] = useState<AsrSettings>(() => loadAsrSettings());
  const [agent, setAgent] = useState<AgentSettings>(() => loadAgentSettings());
  const [createdMeetings, setCreatedMeetings] = useState<MeetingRecord[]>(() => loadCreatedMeetings());
  const [currentMeeting, setCurrentMeeting] = useState<CurrentMeeting | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const asrCloud = asr.engine !== 'local';
  const asrLabel = ASR_ENGINES.find((e) => e.id === asr.engine)?.label ?? '本地离线 ASR';
  const asrShortLabel =
    asr.engine === 'tencent' ? '腾讯云 ASR' : asr.engine === 'unisound' ? '云知声 ASR' : '本地 ASR';
  const handleSaveSettings = useCallback(
    (next: AsrSettings, nextAgent: AgentSettings) => {
      const saved = saveAsrSettings(next);
      const savedAgent = saveAgentSettings(nextAgent);
      setAsr(saved);
      setAgent(savedAgent);
      setSettingsOpen(false);
      const msg: Record<AsrEngine, string> = {
        local: '设置已保存 · 使用本地离线识别',
        tencent: `设置已保存 · 腾讯云实时语音识别已启用（${saved.model}）`,
        unisound: `设置已保存 · 云知声实时转写已启用（${saved.uniModel}）`,
      };
      const agentNote = savedAgent.enabled ? ` · 会议 Agent：${savedAgent.model}` : ' · 会议 Agent 已关闭';
      toast(msg[saved.engine] + agentNote);
    },
    [toast]
  );

  /** 重置本场实时状态（计时 / 字幕 / 发言分布 / 待办 / 筛选）；发言人随字幕清空自动归零（不再预设）；无演示数据时不自动播放 */
  const resetSession = useCallback((kind: 'idle' | 'meeting' = 'meeting') => {
    colsRef.current = [];
    moreIdxRef.current = 0;
    setCols([]);
    setSecs(0);
    setNewestT(null);
    setSelectedT(null);
    setQuoteRef({ mode: 'idle' });
    setQuoteText(kind === 'idle' ? '“尚未开始会议…”' : '“会议已创建，等待首条发言…”');
    setFilterWho('');
    setTodos([]);
    setPlaying(false);
    setActiveTab('live');
  }, []);

  /**
   * 「演示」按钮：把 mock 数据收进按钮，点击后加载示例会议与示例发言（42:31 / 21 条字幕 / 4 条待办），
   * 并用临时示例 X 档案（林知远 / 张明远 / 李敏已录入声纹，王蕾未录入）自动识别 3 位、留下 1 位「未知发言人」；
   * 再次点击退出演示，回到进入前的空会话（无会议 → 待机，新建会议 → 该会议空会话）。
   */
  const toggleDemo = useCallback(() => {
    if (demoOn) {
      const base = demoBaseRef.current;
      demoBaseRef.current = null;
      setDemoOn(false);
      setCurrentMeeting(base);
      resetSession(base ? 'meeting' : 'idle');
      toast(base ? `已退出演示 · 回到「${base.title}」` : '已退出演示 · 当前无进行中会议');
      return;
    }
    demoBaseRef.current = currentMeeting;
    if (!currentMeeting) setCurrentMeeting(SEED_MEETING);
    colsRef.current = INITIAL_COLS;
    moreIdxRef.current = 0;
    setCols(INITIAL_COLS);
    setSecs(42 * 60 + 31);
    setNewestT(null);
    setSelectedT(null);
    setQuoteRef({ mode: 'latest', t: '14:40', who: 'zhang' });
    setQuoteText('“这样吧，今天先定范围，价格下周再谈一轮。”');
    setFilterWho('');
    setTodos(INITIAL_TODOS);
    setDemoXfiles(cloneDemoXFiles());
    setPlaying(true);
    setActiveTab('live');
    setDemoOn(true);
    const tail = '已自动识别 3 位 · 1 位待建档';
    toast(currentMeeting ? `已加载演示数据 · 当前会议演示中（${tail}）` : `已加载演示数据：示例会议 · 演示中（${tail}）`);
  }, [demoOn, currentMeeting, resetSession, toast]);

  const handleCreateMeeting = useCallback(
    (payload: CreatedPayload) => {
      const savedAsr = saveAsrSettings(payload.asr);
      const savedAgent = saveAgentSettings(payload.agent);
      setAsr(savedAsr);
      setAgent(savedAgent);
      const res = createMeeting(payload.input, { asr: savedAsr, agent: savedAgent });
      if (!res.ok || !res.meeting) {
        toast('会议信息有误，请检查后重试');
        return;
      }
      const meeting = res.meeting;
      setCreatedMeetings((prev) => {
        const next = appendCreatedMeeting(prev, meeting);
        saveCreatedMeetings(next);
        return next;
      });
      setCurrentMeeting(meeting);
      saveCurrentMeetingId(meeting.id);
      demoBaseRef.current = null;
      setDemoOn(false);
      resetSession('meeting');
      setWizardOpen(false);
      const asrNote =
        savedAsr.engine === 'tencent' ? savedAsr.model : savedAsr.engine === 'unisound' ? savedAsr.uniModel : '本地离线 ASR';
      const agentNote = savedAgent.enabled ? savedAgent.model : '会议 Agent 未启用';
      toast(`会议已创建：${meeting.title} · ${asrNote} / ${agentNote}`);
    },
    [resetSession, toast]
  );

  /* 刷新后恢复上次创建的进行中会议（会议档案持久化）；演示模式不持久化 */
  useEffect(() => {
    const id = loadCurrentMeetingId();
    if (!id) return;
    const found = loadCreatedMeetings().find((m) => m.id === id);
    if (!found) return;
    setCurrentMeeting(found);
    setQuoteText('“会议已创建，等待首条发言…”');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 历史会议视图：新建的进行中会议在前 + 归档历史会议；本场发言取自实时时间轴 */
  const currentMeetingId = currentMeeting ? currentMeeting.id : '';
  const historyView = useMemo<HistoryViewItem[]>(() => {
    const liveLines = colsToHistoryLines(cols);
    const created = createdMeetings
      .map((m) =>
        meetingToHistoryItem(
          m,
          m.id === currentMeetingId ? liveLines : undefined,
          m.id === currentMeetingId ? secs : undefined
        )
      )
      .filter(Boolean) as HistoryViewItem[];
    return [...created, ...(HISTORY as unknown as HistoryViewItem[])];
  }, [createdMeetings, currentMeetingId, cols, secs]);


  /* keyboard shortcut：⌘K / Ctrl+K 切到历史会议并聚焦面板内搜索框 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('history');
        window.setTimeout(() => {
          historySearchRef.current?.focus();
          historySearchRef.current?.select();
        }, 30);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current);
    },
    []
  );

  const themeLabel = theme === 'frost' ? '霜夜' : '晨雾';
  /* 设置面板「人物 X 档案」区：只读展示档案库 */
  const xfileRoster = profiles.map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role || p.relation,
    av: xfileAvatarChar(p.name),
    avCls: XFILE_TONES[(Number(p.tone) || 0) % 6].avCls,
    enrolled: !!(p.voice && p.voice.enrolled),
    samples: (p.voice && p.voice.samples) || 0,
    conf: (p.voice && p.voice.conf) || '',
  }));

  return (
    <>
      <IconSprite />
      {/* 霜夜主题背景：雪松雪景实拍照片（src/assets/cedar.jpg，Wikimedia Commons，CC0） */}
      <div className="frostScene" aria-hidden="true">
        <div className="frostPhoto"></div>
        <div className="frostShade"></div>
        <div className="frostGlow"></div>
      </div>
      <div className="stage">
        <div className="app">
          {/* ===== rail ===== */}
          <aside className="rail" aria-label="功能导航">
            <button className="rail-logo" type="button" aria-label="会议决策系统">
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
              id="railXfile"
              type="button"
              aria-label="人物 X 档案"
              title="人物 X 档案"
              onClick={() => openXfiles()}
            >
              <Icon name="users" />
            </button>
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
              <div className="top-actions">
                <span className={`pill pill-rec${playing ? '' : ' is-paused'}`} id="pillRec">
                  <i className="rec-dot"></i>
                  <span id="liveState">{playing ? '实时记录中' : demoOn ? '已暂停' : '待机'}</span>
                  <span className="rec-sep"> · </span>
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
                  className="pill pill-new"
                  id="newMeetingBtn"
                  type="button"
                  aria-label="新建会议"
                  onClick={() => setWizardOpen(true)}
                >
                  <Icon name="plus" />
                  <span>新建会议</span>
                </button>
                <button
                  className={`pill pill-demo${demoOn ? ' is-on' : ''}`}
                  id="demoBtn"
                  type="button"
                  aria-pressed={demoOn}
                  aria-label={demoOn ? '退出演示' : '加载演示数据'}
                  title={demoOn ? '退出演示，回到当前会议' : '加载示例会议与示例发言，演示各面板联动'}
                  onClick={toggleDemo}
                >
                  <Icon name={demoOn ? 'x' : 'play'} />
                  <span id="demoBtnText">{demoOn ? '退出演示' : '演示'}</span>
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
                  className="icon-btn theme-toggle"
                  id="themeToggle"
                  type="button"
                  aria-label={`切换主题，当前：${themeLabel}`}
                  title={`切换主题（当前：${themeLabel}）`}
                  onClick={() => applyTheme(theme === 'frost' ? 'mist' : 'frost')}
                >
                  <svg className="ic ic-snow">
                    <use href="#i-snow" />
                  </svg>
                  <svg className="ic ic-sun">
                    <use href="#i-sun" />
                  </svg>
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
                <p
                  className="eyebrow"
                  id="meetingEyebrow"
                  title={currentMeeting ? meetingEyebrow(currentMeeting) : '尚未开始会议'}
                >
                  {currentMeeting ? meetingEyebrow(currentMeeting) : '尚未开始会议'}
                </p>
                <h1>会议决策系统</h1>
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
              </div>
            </section>

            <nav className="tabs" role="tablist" aria-label="会议决策视图">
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
                idle={!currentMeeting}
                demoOn={demoOn}
                cols={cols}
                newestT={newestT}
                registry={registry}
                order={order}
                filterWho={filterWho}
                selectedT={selectedT}
                playing={playing}
                quoteMeta={quoteMeta}
                quoteText={quoteText}
                onTogglePlay={() => {
                  if (!demoOn) {
                    toast('当前没有实时流 · 点击顶部「演示」加载示例数据');
                    return;
                  }
                  setPlaying((p) => !p);
                }}
                onFilterClick={pickFilter}
                onSelectCol={handleSelectCol}
                onBindUnknown={(id) => openXfiles({ bindCluster: id })}
                side={
                  <aside className="homeSide" aria-label="发言分布与待办事项">
                    <SharePanel
                      registry={registry}
                      order={order}
                      cols={cols}
                      filterWho={filterWho}
                      onPick={pickFilter}
                    />
                    <TodoPanel
                      todos={todos}
                      registry={registry}
                      order={order}
                      onToggle={toggleTodo}
                      onAdd={addTodo}
                    />
                  </aside>
                }
              />
              <StrategyPanel active={activeTab === 'strategy'} empty={!demoOn} onToast={toast} />
              <MapPanel active={activeTab === 'map'} empty={!demoOn} onToast={toast} />
              <StancePanel
                active={activeTab === 'stance'}
                registry={registry}
                order={order}
                empty={!demoOn}
                onToast={toast}
              />
              <InsightsPanel active={activeTab === 'insights'} empty={!demoOn} />
              <HistoryPanel
                active={activeTab === 'history'}
                registry={registry}
                order={order}
                meetings={historyView}
                onNew={() => setWizardOpen(true)}
                inputRef={historySearchRef}
              />
            </section>
          </div>
        </div>
      </div>

      {wizardOpen && (
        <MeetingWizard
          defaults={{ asr, agent }}
          onClose={() => setWizardOpen(false)}
          onCreated={handleCreateMeeting}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          settings={asr}
          agent={agent}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
          onToast={toast}
          theme={theme}
          onTheme={applyTheme}
          xfiles={xfileRoster}
          onOpenXfiles={() => openXfiles()}
        />
      )}

      {xfileState.open && (
        <XFileDrawer
          profiles={profiles}
          bindTarget={xfileState.bind}
          initialSelect={xfileState.select}
          onClose={closeXfiles}
          onSave={handleSaveXFile}
          onDelete={handleDeleteXFile}
          onEnroll={handleEnrollXFile}
          onBind={handleBindXFile}
        />
      )}

      <div className={`toast${toastOn ? ' is-on' : ''}`} id="toast" role="status" aria-live="polite">
        {toastMsg}
      </div>
    </>
  );
};
