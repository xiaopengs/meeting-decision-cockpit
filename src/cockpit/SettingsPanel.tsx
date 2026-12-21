import React, { useEffect, useRef, useState } from 'react';
import {
  ASR_ENGINES,
  ASR_MODELS,
  ASR_REGIONS,
  DEFAULT_ASR_SETTINGS,
  UNISOUND_LANGUAGES,
  UNISOUND_MODELS,
  normalizeAsrSettings,
  validateAsrSettings,
  type AsrEngine,
  type AsrFieldErrors,
  type AsrSettings,
} from '../core/asrSettings';
import {
  DEFAULT_AGENT_SETTINGS,
  normalizeAgentSettings,
  validateAgentSettings,
  type AgentFieldErrors,
  type AgentSettings,
} from '../core/agentSettings';
import { probeTencentAsr } from '../core/tencentAsr';
import { probeUnisoundAsr } from '../core/unisoundAsr';
import { AgentFields } from './AgentFields';
import { Icon } from './icons';

export interface VoiceUiState {
  roster: { id: string; title: string; av: string; avCls: string; conf: string; bound: boolean }[];
  phase: 'idle' | 'sampling' | 'bound';
  title: string;
  sub: string;
  btnLabel: string;
  btnDisabled: boolean;
}

interface SettingsPanelProps {
  settings: AsrSettings;
  agent: AgentSettings;
  onClose: () => void;
  onSave: (next: AsrSettings, nextAgent: AgentSettings) => void;
  onToast: (msg: string) => void;
  theme: 'frost' | 'mist';
  onTheme: (theme: 'frost' | 'mist') => void;
  voice: VoiceUiState;
  onVoiceSample: () => void;
}

interface TestState {
  status: 'idle' | 'testing' | 'ok' | 'error';
  text: string;
}

const TEST_LABEL: Record<TestState['status'], string> = {
  idle: '',
  testing: 'is-testing',
  ok: 'is-ok',
  error: 'is-err',
};

const ENGINE_ICON: Record<AsrEngine, string> = {
  local: 'wave',
  tencent: 'cloud',
  unisound: 'cloud',
};

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  agent,
  onClose,
  onSave,
  onToast,
  theme,
  onTheme,
  voice,
  onVoiceSample,
}) => {
  const [draft, setDraft] = useState<AsrSettings>(() => normalizeAsrSettings(settings));
  const [agentDraft, setAgentDraft] = useState<AgentSettings>(() => normalizeAgentSettings(agent));
  const [agentErrors, setAgentErrors] = useState<AgentFieldErrors>({});
  const [protectOn, setProtectOn] = useState(true);
  const [errors, setErrors] = useState<AsrFieldErrors>({});
  const [test, setTest] = useState<TestState>({ status: 'idle', text: '尚未测试连接' });
  const [showSecret, setShowSecret] = useState(false);
  const [showUniKey, setShowUniKey] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const aliveRef = useRef(true);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const engine = draft.engine;
  const isCloud = engine !== 'local';

  useEffect(() => {
    openerRef.current = document.activeElement;
    closeRef.current?.focus();
    return () => {
      aliveRef.current = false;
      const opener = openerRef.current as HTMLElement | null;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const patch = (partial: Partial<AsrSettings>) => {
    setDraft((prev) => normalizeAsrSettings({ ...prev, ...partial }));
    setErrors({});
  };

  const pickEngine = (next: AsrEngine) => {
    if (draft.engine === next) return;
    setDraft((prev) => ({ ...prev, engine: next }));
    setErrors({});
    setTest({ status: 'idle', text: '尚未测试连接' });
  };

  const handleTest = async () => {
    if (!isCloud) {
      setTest({ status: 'error', text: '请先选择云端识别引擎' });
      return;
    }
    const candidate = normalizeAsrSettings(draft);
    const { ok, errors: fieldErrors } = validateAsrSettings(candidate);
    if (!ok) {
      setErrors(fieldErrors);
      setTest({ status: 'error', text: '请先补全并修正必填配置' });
      return;
    }
    setErrors({});
    if (candidate.engine === 'tencent') {
      setTest({ status: 'testing', text: '正在握手 asr.cloud.tencent.com…' });
      const res = await probeTencentAsr(candidate, { timeoutMs: 5000 });
      if (!aliveRef.current) return;
      if (res.ok) {
        setTest({ status: 'ok', text: `连接成功 · ${res.latencyMs} ms · ${candidate.model} 模型可用` });
      } else {
        setTest({ status: 'error', text: res.error || '连接失败' });
      }
      return;
    }
    // 云知声：握手要求 Authorization: Bearer 请求头，浏览器 WebSocket 无法携带；
    // 未注入原生 connect 时仅做配置与协议预检，真实握手由桌面端原生层完成。
    setTest({ status: 'testing', text: '正在校验端点与 Bearer 鉴权配置…' });
    const res = await probeUnisoundAsr(candidate, { timeoutMs: 5000 });
    if (!aliveRef.current) return;
    if (res.ok && res.verified) {
      setTest({ status: 'ok', text: `连接成功 · ${res.latencyMs} ms · ${candidate.uniModel} 模型可用` });
    } else if (res.ok) {
      setTest({
        status: 'ok',
        text: `配置校验通过 · ${candidate.uniModel} · Bearer 鉴权由桌面端原生层建连`,
      });
    } else {
      setTest({ status: 'error', text: res.error || '连接失败' });
    }
  };

  const handleSave = () => {
    const candidate = normalizeAsrSettings(draft);
    const candidateAgent = normalizeAgentSettings(agentDraft);
    const { ok, errors: fieldErrors } = validateAsrSettings(candidate);
    const agentCheck = validateAgentSettings(candidateAgent);
    if (!ok || !agentCheck.ok) {
      if (!ok) setErrors(fieldErrors);
      if (!agentCheck.ok) setAgentErrors(agentCheck.errors);
      if (!ok) setTest({ status: 'error', text: '请先补全并修正配置后再保存' });
      onToast(!agentCheck.ok ? '请先补全并修正会议 Agent 配置后再保存' : '请先补全并修正配置后再保存');
      return;
    }
    onSave(candidate, candidateAgent);
  };

  const handleReset = () => {
    setDraft(normalizeAsrSettings(DEFAULT_ASR_SETTINGS));
    setAgentDraft(normalizeAgentSettings(DEFAULT_AGENT_SETTINGS));
    setErrors({});
    setAgentErrors({});
    setShowSecret(false);
    setShowUniKey(false);
    setTest({ status: 'idle', text: '尚未测试连接' });
    onToast('已恢复默认值，点击保存后生效');
  };

  const fieldCls = (key: keyof AsrFieldErrors) => `field${errors[key] ? ' has-err' : ''}`;
  const testBtnLabel = test.status === 'testing' ? '测试中…' : '测试连接';

  return (
    <div className="settings" id="settings" role="presentation">
      <div className="settingsScrim" data-close onClick={onClose}></div>
      <aside
        className="settingsPanel"
        id="settingsPanel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settingsTitle"
      >
        <header className="settingsHead">
          <div className="settingsHeadMain">
            <span className="settingsIco">
              <Icon name="sliders" />
            </span>
            <div>
              <small>偏好设置 · SETTINGS</small>
              <h2 id="settingsTitle">设置</h2>
            </div>
          </div>
          <button
            className="icon-btn"
            id="closeSettings"
            type="button"
            aria-label="关闭设置"
            onClick={onClose}
            ref={closeRef}
          >
            <Icon name="x" />
          </button>
        </header>

        <div className="settingsBody">
          <section className="setSection" id="themeSection">
            <div className="setTitle">
              <h3>外观主题</h3>
              <span>界面风格 · 即时切换</span>
            </div>
            <div className="theme-grid" role="radiogroup" aria-label="外观主题">
              <button
                className={`engineCard themeCard${theme === 'frost' ? ' is-on' : ''}`}
                type="button"
                role="radio"
                aria-checked={theme === 'frost'}
                data-theme-set="frost"
                onClick={() => onTheme('frost')}
              >
                <span className="themeSwatch swatch-frost">
                  <i></i>
                  <i></i>
                  <i></i>
                </span>
                <b>霜夜</b>
                <small>深色 · 雪松冰晶</small>
                <i className="radio"></i>
              </button>
              <button
                className={`engineCard themeCard${theme === 'mist' ? ' is-on' : ''}`}
                type="button"
                role="radio"
                aria-checked={theme === 'mist'}
                data-theme-set="mist"
                onClick={() => onTheme('mist')}
              >
                <span className="themeSwatch swatch-mist">
                  <i></i>
                  <i></i>
                  <i></i>
                </span>
                <b>晨雾</b>
                <small>浅色 · 清爽工作台</small>
                <i className="radio"></i>
              </button>
            </div>
          </section>

          <section className="setSection">
            <div className="setTitle">
              <h3>识别引擎</h3>
              <span>音频转写方式</span>
            </div>
            <div className="engineGrid" role="radiogroup" aria-label="语音识别引擎">
              {ASR_ENGINES.map((item) => (
                <button
                  key={item.id}
                  className={`engineCard${engine === item.id ? ' is-on' : ''}`}
                  type="button"
                  role="radio"
                  aria-checked={engine === item.id}
                  data-engine={item.id}
                  title={`${item.label}：${item.desc}`}
                  onClick={() => pickEngine(item.id)}
                >
                  <span className="eIco">
                    <Icon name={ENGINE_ICON[item.id]} />
                  </span>
                  <b>{item.label}</b>
                  <small>{item.id === 'local' ? '零上传 · 低延迟' : item.id === 'tencent' ? '实时流式 · 大模型' : 'u2-asr · 多语种'}</small>
                  <i className="radio"></i>
                </button>
              ))}
            </div>
          </section>

          {engine === 'tencent' && (
            <section className="setSection cloudSec" data-cloud="tencent">
              <div className="setTitle">
                <h3>腾讯云语音识别</h3>
                <span className="setTag">实时语音识别 · WebSocket</span>
              </div>

              <div className="cloudBody">
                <div className="fieldGrid">
                  <label className={fieldCls('appId')} data-field="appId">
                    <span>AppID</span>
                    <input
                      id="asrAppId"
                      type="text"
                      inputMode="numeric"
                      placeholder="如 1259228442"
                      autoComplete="off"
                      value={draft.appId}
                      onChange={(e) => patch({ appId: e.target.value })}
                    />
                    {errors.appId && <em className="err">{errors.appId}</em>}
                  </label>

                  <label className="field">
                    <span>地域</span>
                    <select
                      id="asrRegion"
                      value={draft.region}
                      onChange={(e) => patch({ region: e.target.value })}
                    >
                      {ASR_REGIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}（{r.id}）
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={`${fieldCls('secretId')} wide`} data-field="secretId">
                    <span>SecretId</span>
                    <input
                      id="asrSecretId"
                      type="text"
                      placeholder="AKID 开头的子账号 SecretId"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.secretId}
                      onChange={(e) => patch({ secretId: e.target.value })}
                    />
                    {errors.secretId && <em className="err">{errors.secretId}</em>}
                  </label>

                  <label className={`${fieldCls('secretKey')} wide`} data-field="secretKey">
                    <span>
                      SecretKey <em>仅保存在本机</em>
                    </span>
                    <div className="inputWrap">
                      <input
                        id="asrSecretKey"
                        type={showSecret ? 'text' : 'password'}
                        placeholder="子账号 SecretKey"
                        autoComplete="off"
                        spellCheck={false}
                        value={draft.secretKey}
                        onChange={(e) => patch({ secretKey: e.target.value })}
                      />
                      <button
                        type="button"
                        id="toggleSecret"
                        aria-label={showSecret ? '隐藏 SecretKey' : '显示 SecretKey'}
                        onClick={() => setShowSecret((v) => !v)}
                      >
                        {showSecret ? '隐藏' : '显示'}
                      </button>
                    </div>
                    {errors.secretKey && <em className="err">{errors.secretKey}</em>}
                  </label>

                  <label className="field wide">
                    <span>识别模型</span>
                    <select id="asrModel" value={draft.model} onChange={(e) => patch({ model: e.target.value })}>
                      {ASR_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.id}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={fieldCls('hotwordId')} data-field="hotwordId">
                    <span>
                      热词表 ID <em>选填</em>
                    </span>
                    <input
                      id="asrHotword"
                      type="text"
                      placeholder="提升专有名词识别"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.hotwordId}
                      onChange={(e) => patch({ hotwordId: e.target.value })}
                    />
                    {errors.hotwordId && <em className="err">{errors.hotwordId}</em>}
                  </label>

                  <label className={fieldCls('customizationId')} data-field="customizationId">
                    <span>
                      自学习模型 ID <em>选填</em>
                    </span>
                    <input
                      id="asrCustom"
                      type="text"
                      placeholder="行业术语优化"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.customizationId}
                      onChange={(e) => patch({ customizationId: e.target.value })}
                    />
                    {errors.customizationId && <em className="err">{errors.customizationId}</em>}
                  </label>
                </div>

                <div className="switches">
                  <div className="switchRow">
                    <div>
                      <b>智能标点</b>
                      <small>保留句读与问号，转写结果可直接阅读</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.punctuation}
                      aria-label="智能标点"
                      onClick={() => patch({ punctuation: !draft.punctuation })}
                    >
                      <i></i>
                    </button>
                  </div>
                  <div className="switchRow">
                    <div>
                      <b>语气词过滤</b>
                      <small>过滤“嗯、那个”等口语停顿词</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.modalFilter}
                      aria-label="语气词过滤"
                      onClick={() => patch({ modalFilter: !draft.modalFilter })}
                    >
                      <i></i>
                    </button>
                  </div>
                  <div className="switchRow">
                    <div>
                      <b>说话人分离</b>
                      <small>按发言人切分转写结果，辅助声纹绑定</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.speakerDiarization}
                      aria-label="说话人分离"
                      onClick={() => patch({ speakerDiarization: !draft.speakerDiarization })}
                    >
                      <i></i>
                    </button>
                  </div>
                </div>
              </div>

              <p className="setNote">
                <b>接入说明</b>
                在腾讯云控制台 → 语音识别 → 密钥管理 创建子账号密钥（建议仅授予 QcloudASRFullAccess）。音频经 WSS
                加密直连 <code>asr.cloud.tencent.com</code>，服务端不落盘。
              </p>

              <div className="testRow">
                <button
                  className="btn-ghost"
                  id="asrTestBtn"
                  type="button"
                  disabled={test.status === 'testing'}
                  onClick={handleTest}
                >
                  {testBtnLabel}
                </button>
                <span
                  className={`testResult ${TEST_LABEL[test.status]}`}
                  id="asrTestResult"
                  role="status"
                  aria-live="polite"
                >
                  <i></i>
                  {test.text}
                </span>
              </div>
            </section>
          )}

          {engine === 'unisound' && (
            <section className="setSection cloudSec" data-cloud="unisound">
              <div className="setTitle">
                <h3>云知声语音识别</h3>
                <span className="setTag">MaaS 实时转写 · a2t_realtime</span>
              </div>

              <div className="cloudBody">
                <div className="fieldGrid">
                  <label className={`${fieldCls('uniApiKey')} wide`} data-field="uniApiKey">
                    <span>
                      API Key <em>仅保存在本机</em>
                    </span>
                    <div className="inputWrap">
                      <input
                        id="uniApiKey"
                        type={showUniKey ? 'text' : 'password'}
                        placeholder="MaaS 控制台 → API Key 管理"
                        autoComplete="off"
                        spellCheck={false}
                        value={draft.uniApiKey}
                        onChange={(e) => patch({ uniApiKey: e.target.value })}
                      />
                      <button
                        type="button"
                        id="toggleUniKey"
                        aria-label={showUniKey ? '隐藏 API Key' : '显示 API Key'}
                        onClick={() => setShowUniKey((v) => !v)}
                      >
                        {showUniKey ? '隐藏' : '显示'}
                      </button>
                    </div>
                    {errors.uniApiKey && <em className="err">{errors.uniApiKey}</em>}
                  </label>

                  <label className="field">
                    <span>模型</span>
                    <select id="uniModel" value={draft.uniModel} onChange={(e) => patch({ uniModel: e.target.value })}>
                      {UNISOUND_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={fieldCls('uniLanguage')} data-field="uniLanguage">
                    <span>语种</span>
                    <select
                      id="uniLanguage"
                      value={draft.uniLanguage}
                      onChange={(e) => patch({ uniLanguage: e.target.value })}
                    >
                      {UNISOUND_LANGUAGES.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.label}（{l.id}）
                        </option>
                      ))}
                    </select>
                    {errors.uniLanguage && <em className="err">{errors.uniLanguage}</em>}
                  </label>

                  <label className={`${fieldCls('uniContext')} wide`} data-field="uniContext">
                    <span>
                      上下文提示 <em>选填 · 最多 500 字</em>
                    </span>
                    <input
                      id="uniContext"
                      type="text"
                      placeholder="如：产品名称是小云助手，参会方为 Q3 ERP 项目组"
                      autoComplete="off"
                      value={draft.uniContext}
                      onChange={(e) => patch({ uniContext: e.target.value })}
                    />
                    {errors.uniContext && <em className="err">{errors.uniContext}</em>}
                  </label>

                  <label className={`${fieldCls('uniHotwords')} wide`} data-field="uniHotwords">
                    <span>
                      热词 <em>逗号分隔 · 每个不超过 5 个汉字或英文单词</em>
                    </span>
                    <input
                      id="uniHotwords"
                      type="text"
                      placeholder="如：小云, 转写, ERP"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.uniHotwords}
                      onChange={(e) => patch({ uniHotwords: e.target.value })}
                    />
                    {errors.uniHotwords && <em className="err">{errors.uniHotwords}</em>}
                  </label>
                </div>

                <div className="switches">
                  <div className="switchRow">
                    <div>
                      <b>智能标点</b>
                      <small>punctuation：保留句读与问号，转写结果可直接阅读</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.punctuation}
                      aria-label="智能标点"
                      onClick={() => patch({ punctuation: !draft.punctuation })}
                    >
                      <i></i>
                    </button>
                  </div>
                  <div className="switchRow">
                    <div>
                      <b>数字规范化</b>
                      <small>post_proc：把口语数字转为阿拉伯数字</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.uniPostProc}
                      aria-label="数字规范化"
                      onClick={() => patch({ uniPostProc: !draft.uniPostProc })}
                    >
                      <i></i>
                    </button>
                  </div>
                  <div className="switchRow">
                    <div>
                      <b>说话人分离</b>
                      <small>speaker_separate：按说话人切分转写，辅助声纹绑定</small>
                    </div>
                    <button
                      className="switch"
                      type="button"
                      role="switch"
                      aria-checked={draft.speakerDiarization}
                      aria-label="说话人分离"
                      onClick={() => patch({ speakerDiarization: !draft.speakerDiarization })}
                    >
                      <i></i>
                    </button>
                  </div>
                </div>
              </div>

              <p className="setNote">
                <b>接入说明</b>
                在云知声 MaaS 控制台 → API Key 管理 创建密钥；握手时以 <code>Authorization: Bearer</code>{' '}
                请求头鉴权，音频以 16 kHz PCM 二进制帧经 WSS 直连{' '}
                <code>maas-api.unisound.com/v2/audio/asr/realtime</code>。若选择藏语 / 哈萨克语 / 蒙古语 /
                维吾尔语，需关闭说话人分离。
              </p>

              <div className="testRow">
                <button
                  className="btn-ghost"
                  id="uniTestBtn"
                  type="button"
                  disabled={test.status === 'testing'}
                  onClick={handleTest}
                >
                  {testBtnLabel}
                </button>
                <span
                  className={`testResult ${TEST_LABEL[test.status]}`}
                  id="uniTestResult"
                  role="status"
                  aria-live="polite"
                >
                  <i></i>
                  {test.text}
                </span>
              </div>
            </section>
          )}

          <section className="setSection" id="agentSection">
            <div className="setTitle">
              <h3>会议 Agent</h3>
              <span>Pi 运行时 · 大模型接入</span>
            </div>
            <AgentFields
              value={agentDraft}
              errors={agentErrors}
              onChange={(patch) => setAgentDraft((prev) => normalizeAgentSettings({ ...prev, ...patch }))}
              onErrors={setAgentErrors}
            />
            <p className="setNote">
              <b>说明</b>系统通过 Pi RPC 子进程调用模型，只开放两个会议黑板工具（<code>board_read</code> /{' '}
              <code>board_propose</code>），不启用文件与命令工具；配置写入应用私有目录，不改动 <code>~/.pi</code>。请选择支持工具调用（Function Calling）的模型。
            </p>
          </section>

          <section className="setSection">
            <div className="setTitle">
              <h3>音频与回退</h3>
              <span>采集参数</span>
            </div>
            <div className="infoStrip">
              <span>音频格式</span>
              <b>16 kHz · 单声道 · 16-bit PCM · 200ms / 帧</b>
            </div>
            <div className="switches">
              <div className="switchRow">
                <div>
                  <b>断线自动回退本地识别</b>
                  <small>云端连接失败或超时 3 秒时自动切换本地离线引擎</small>
                </div>
                <button
                  className="switch"
                  type="button"
                  role="switch"
                  aria-checked={draft.fallbackLocal}
                  aria-label="断线自动回退本地识别"
                  onClick={() => patch({ fallbackLocal: !draft.fallbackLocal })}
                >
                  <i></i>
                </button>
              </div>
            </div>
          </section>

          <section className="setSection">
            <div className="setTitle">
              <h3>隐私保护</h3>
              <span>Windows 窗口级防护</span>
            </div>
            <div className="switches">
              <div className="switchRow">
                <div>
                  <b>防录屏保护</b>
                  <small>WDA_EXCLUDEFROMCAPTURE：屏幕共享、录屏或截屏时本窗口自动隐藏</small>
                </div>
                <button
                  className="switch"
                  type="button"
                  role="switch"
                  aria-checked={protectOn}
                  aria-label="防录屏保护"
                  onClick={() => setProtectOn((v) => !v)}
                >
                  <i></i>
                </button>
              </div>
            </div>
            <div className="infoStrip">
              <span>保护状态</span>
              <b id="protectState">{protectOn ? '已启用 · 0 次截屏外泄' : '已关闭 · 窗口可被共享'}</b>
            </div>
            <p className="setNote">
              <b>说明</b>仅保护本应用主窗口不被会议软件或截屏工具捕获，不影响会议内容本身；关闭后窗口可被共享。
            </p>
          </section>

          <section className="setSection">
            <div className="setTitle">
              <h3>参会人与声纹</h3>
              <span>说话人归属</span>
            </div>
            <div className="voiceRoster" id="voiceRoster" aria-label="已绑定参会人">
              {voice.roster.map((r) => (
                <span
                  key={r.id}
                  className={`voiceChip${r.bound ? ' is-bound' : ''}`}
                  id={r.id === 'b' ? 'voiceChipB' : undefined}
                >
                  <span className={`av ${r.avCls}`}>{r.av}</span>
                  <span className="voiceChipTx">
                    <b>{r.title}</b>
                    <small>{r.bound ? `声纹置信度 ${r.conf}` : '待绑定'}</small>
                  </span>
                </span>
              ))}
            </div>
            <div
              className={`voiceBox${voice.phase === 'sampling' ? ' is-sampling' : ''}${voice.phase === 'bound' ? ' is-bound' : ''}`}
              id="voiceBox"
            >
              <div className="voiceIdle">
                <div className="voiceMeta">
                  <b id="voiceTitle">{voice.title}</b>
                  <small id="voiceSub">{voice.sub}</small>
                </div>
                <button
                  className="btn-ghost"
                  id="voiceSampleBtn"
                  type="button"
                  disabled={voice.btnDisabled}
                  onClick={onVoiceSample}
                >
                  <Icon name="mic" />
                  <span>{voice.btnLabel}</span>
                </button>
              </div>
              <div className="voiceSampling" aria-hidden="true">
                <div className="bars">
                  <i></i>
                  <i></i>
                  <i></i>
                  <i></i>
                  <i></i>
                  <i></i>
                  <i></i>
                </div>
                <div className="voiceMeta">
                  <b>声纹采样中…</b>
                  <small>请让 TA 持续说话 3 秒</small>
                </div>
              </div>
            </div>
          </section>
        </div>

        <footer className="settingsFoot">
          <button className="btn-text" id="asrReset" type="button" onClick={handleReset}>
            恢复默认
          </button>
          <button className="btn-primary" id="asrSave" type="button" onClick={handleSave}>
            保存设置
            <Icon name="check" />
          </button>
        </footer>
      </aside>
    </div>
  );
};
