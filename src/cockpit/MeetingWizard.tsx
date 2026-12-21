import React, { useEffect, useRef, useState } from 'react';
import {
  ASR_ENGINES,
  ASR_MODELS,
  ASR_REGIONS,
  UNISOUND_LANGUAGES,
  UNISOUND_MODELS,
  normalizeAsrSettings,
  validateAsrSettings,
  type AsrEngine,
  type AsrFieldErrors,
  type AsrSettings,
} from '../core/asrSettings';
import {
  normalizeAgentSettings,
  validateAgentSettings,
  type AgentFieldErrors,
  type AgentSettings,
} from '../core/agentSettings';
import { probeTencentAsr } from '../core/tencentAsr';
import { probeUnisoundAsr } from '../core/unisoundAsr';
import {
  MEETING_TYPES,
  agentSnapshot,
  asrSnapshot,
  normalizeMeetingInput,
  validateMeetingInput,
  type MeetingFieldErrors,
  type MeetingInput,
} from '../core/meetingSetup';
import { AgentFields } from './AgentFields';
import { Icon } from './icons';

export interface CreatedPayload {
  input: MeetingInput;
  asr: AsrSettings;
  agent: AgentSettings;
}

interface MeetingWizardProps {
  defaults: { asr: AsrSettings; agent: AgentSettings };
  onClose: () => void;
  onCreated: (payload: CreatedPayload) => void;
}

type Step = 1 | 2 | 3;

const STEPS: { id: Step; label: string; sub: string }[] = [
  { id: 1, label: '会议信息', sub: '标题、项目与时间' },
  { id: 2, label: '识别模型', sub: 'ASR 引擎与凭证' },
  { id: 3, label: '大模型', sub: '会议 Agent 与确认' },
];

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ENGINE_ICON: Record<AsrEngine, string> = { local: 'wave', tencent: 'cloud', unisound: 'cloud' };

type TestStatus = 'idle' | 'testing' | 'ok' | 'error';
const TEST_CLASS: Record<TestStatus, string> = { idle: '', testing: 'is-testing', ok: 'is-ok', error: 'is-err' };

/**
 * 新建会议向导（3 步）：
 *   1. 会议信息（标题 / 项目 / 类型 / 日期时间 / 参会人）
 *   2. 识别模型（继承全局 ASR 设置，可为本场覆盖；云端引擎支持测试连接）
 *   3. 大模型（继承全局会议 Agent 设置，可为本场覆盖）+ 创建前确认摘要
 */
export const MeetingWizard: React.FC<MeetingWizardProps> = ({ defaults, onClose, onCreated }) => {
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<MeetingInput>({
    title: '',
    project: '',
    type: '商务谈判',
    date: todayStr(),
    time: '10:00',
    participants: '',
  });
  const [asr, setAsr] = useState<AsrSettings>(() => normalizeAsrSettings(defaults.asr));
  const [agent, setAgent] = useState<AgentSettings>(() => normalizeAgentSettings(defaults.agent));

  const [formErrors, setFormErrors] = useState<MeetingFieldErrors>({});
  const [asrErrors, setAsrErrors] = useState<AsrFieldErrors>({});
  const [agentErrors, setAgentErrors] = useState<AgentFieldErrors>({});
  const [asrTest, setAsrTest] = useState<{ status: TestStatus; text: string }>({ status: 'idle', text: '尚未测试连接' });
  const [showSecret, setShowSecret] = useState(false);
  const [showUniKey, setShowUniKey] = useState(false);

  const closeRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    titleRef.current?.focus();
    return () => {
      aliveRef.current = false;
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

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [step]);

  const patchForm = (p: Partial<MeetingInput>) => {
    setForm((prev) => ({ ...prev, ...p }));
    setFormErrors({});
  };

  const patchAsr = (p: Partial<AsrSettings>) => {
    setAsr((prev) => normalizeAsrSettings({ ...prev, ...p }));
    setAsrErrors({});
    if (asrTest.status !== 'idle') setAsrTest({ status: 'idle', text: '配置已修改，请重新测试连接' });
  };

  const pickEngine = (next: AsrEngine) => {
    if (asr.engine === next) return;
    setAsr((prev) => ({ ...prev, engine: next }));
    setAsrErrors({});
    setAsrTest({ status: 'idle', text: '尚未测试连接' });
  };

  const handleAsrTest = async () => {
    if (asr.engine === 'local') {
      setAsrTest({ status: 'ok', text: '本地离线 ASR 无需网络与凭证' });
      return;
    }
    const candidate = normalizeAsrSettings(asr);
    const { ok, errors } = validateAsrSettings(candidate);
    if (!ok) {
      setAsrErrors(errors);
      setAsrTest({ status: 'error', text: '请先补全并修正识别配置' });
      return;
    }
    setAsrErrors({});
    if (candidate.engine === 'tencent') {
      setAsrTest({ status: 'testing', text: '正在握手 asr.cloud.tencent.com…' });
      const res = await probeTencentAsr(candidate, { timeoutMs: 5000 });
      if (!aliveRef.current) return;
      if (res.ok) setAsrTest({ status: 'ok', text: `连接成功 · ${res.latencyMs} ms · ${candidate.model} 模型可用` });
      else setAsrTest({ status: 'error', text: res.error || '连接失败' });
      return;
    }
    setAsrTest({ status: 'testing', text: '正在校验端点与 Bearer 鉴权配置…' });
    const res = await probeUnisoundAsr(candidate, { timeoutMs: 5000 });
    if (!aliveRef.current) return;
    if (res.ok && res.verified) setAsrTest({ status: 'ok', text: `连接成功 · ${res.latencyMs} ms · ${candidate.uniModel} 模型可用` });
    else if (res.ok) setAsrTest({ status: 'ok', text: `配置校验通过 · ${candidate.uniModel} · Bearer 鉴权由桌面端原生层建连` });
    else setAsrTest({ status: 'error', text: res.error || '连接失败' });
  };

  const goNext = () => {
    if (step === 1) {
      const checked = validateMeetingInput(form);
      setFormErrors(checked.errors);
      if (!checked.ok) return;
      setStep(2);
      return;
    }
    if (step === 2) {
      const checked = validateAsrSettings(asr);
      if (!checked.ok) {
        setAsrErrors(checked.errors);
        setAsrTest({ status: 'error', text: '请先补全并修正识别配置' });
        return;
      }
      setAsrErrors({});
      setStep(3);
    }
  };

  const goPrev = () => setStep((s) => (s > 1 ? ((s - 1) as Step) : s));

  const handleCreate = () => {
    const m = validateMeetingInput(form);
    const a = validateAsrSettings(asr);
    const g = validateAgentSettings(agent);
    setFormErrors(m.errors);
    setAsrErrors(a.errors);
    setAgentErrors(g.errors);
    if (!m.ok) {
      setStep(1);
      return;
    }
    if (!a.ok) {
      setStep(2);
      return;
    }
    if (!g.ok) {
      setStep(3);
      return;
    }
    onCreated({
      input: normalizeMeetingInput(form),
      asr: normalizeAsrSettings(asr),
      agent: normalizeAgentSettings(agent),
    });
  };

  const engine = asr.engine;
  const engineLabel = ASR_ENGINES.find((e) => e.id === engine)?.label || '本地离线 ASR';
  const asrLabel = asrSnapshot(asr).label;
  const agentInfo = agentSnapshot(agent);
  const agentLabel = agentInfo.enabled
    ? `${agentInfo.providerLabel || ''} · ${agentInfo.model || '未填写模型'}`
    : agentInfo.label;
  const participants = normalizeMeetingInput(form).participants;
  const fieldCls = (key: keyof AsrFieldErrors) => `field${asrErrors[key] ? ' has-err' : ''}`;

  return (
    <div className="wizard" id="newMeetingWizard" role="presentation">
      <div className="wizardScrim" data-close onClick={onClose}></div>
      <section
        className="wizardCard"
        id="wizardCard"
        data-step={step}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizardTitle"
      >
        <header className="wizardHead">
          <div>
            <small>新建会议 · NEW MEETING</small>
            <h2 id="wizardTitle">新建会议</h2>
          </div>
          <button
            className="icon-btn"
            id="closeWizard"
            type="button"
            aria-label="关闭新建会议"
            onClick={onClose}
            ref={closeRef}
          >
            <Icon name="x" />
          </button>
        </header>

        <ol className="wizSteps" id="wizSteps" aria-label="新建会议步骤">
          {STEPS.map((s) => (
            <li
              key={s.id}
              data-step={s.id}
              className={`${step === s.id ? 'is-on' : ''}${step > s.id ? ' is-done' : ''}`}
              aria-current={step === s.id ? 'step' : undefined}
            >
              <i>{step > s.id ? '✓' : s.id}</i>
              <span>
                <b>{s.label}</b>
                <small>{s.sub}</small>
              </span>
            </li>
          ))}
        </ol>

        <div className="wizardBody" ref={bodyRef}>
          {step === 1 && (
            <>
              <div className="wizSectionTitle">
                <h3>会议信息</h3>
                <span>创建后将写入会议档案，可在「历史会议」回看</span>
              </div>
              <div className="fieldGrid">
                <label className={`${formErrors.title ? 'field has-err' : 'field'} wide`} data-field="title">
                  <span>会议标题</span>
                  <input
                    id="wizTitle"
                    type="text"
                    placeholder="如 Q4 数据中台选型首次沟通会"
                    autoComplete="off"
                    maxLength={60}
                    ref={titleRef}
                    value={form.title}
                    onChange={(e) => patchForm({ title: e.target.value })}
                  />
                  {formErrors.title && <em className="err">{formErrors.title}</em>}
                </label>

                <label className={`${formErrors.project ? 'field has-err' : 'field'}`} data-field="project">
                  <span>
                    所属项目 <em>选填</em>
                  </span>
                  <input
                    id="wizProject"
                    type="text"
                    placeholder="如 Q4 数据中台选型"
                    autoComplete="off"
                    maxLength={40}
                    value={form.project}
                    onChange={(e) => patchForm({ project: e.target.value })}
                  />
                  {formErrors.project && <em className="err">{formErrors.project}</em>}
                </label>

                <label className={`${formErrors.type ? 'field has-err' : 'field'}`} data-field="type">
                  <span>会议类型</span>
                  <select id="wizType" value={form.type} onChange={(e) => patchForm({ type: e.target.value })}>
                    {MEETING_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  {formErrors.type && <em className="err">{formErrors.type}</em>}
                </label>

                <label className={`${formErrors.date ? 'field has-err' : 'field'}`} data-field="date">
                  <span>会议日期</span>
                  <input
                    id="wizDate"
                    type="date"
                    value={form.date}
                    onChange={(e) => patchForm({ date: e.target.value })}
                  />
                  {formErrors.date && <em className="err">{formErrors.date}</em>}
                </label>

                <label className={`${formErrors.time ? 'field has-err' : 'field'}`} data-field="time">
                  <span>开始时间</span>
                  <input
                    id="wizTime"
                    type="time"
                    value={form.time}
                    onChange={(e) => patchForm({ time: e.target.value })}
                  />
                  {formErrors.time && <em className="err">{formErrors.time}</em>}
                </label>

                <label className={`${formErrors.participants ? 'field has-err' : 'field'} wide`} data-field="participants">
                  <span>
                    参会人 <em>用逗号或顿号分隔，选填</em>
                  </span>
                  <input
                    id="wizParticipants"
                    type="text"
                    placeholder="如 林知远、张明远、李敏"
                    autoComplete="off"
                    value={typeof form.participants === 'string' ? form.participants : form.participants.join('、')}
                    onChange={(e) => patchForm({ participants: e.target.value })}
                  />
                  {formErrors.participants && <em className="err">{formErrors.participants}</em>}
                </label>
              </div>
              <p className="setNote">
                <b>说明</b>会议创建后立即进入「实时字幕」工作台：计时与字幕从 00:00 开始，发言分布、待办与观点立场等待本场内容累积。
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <div className="wizSectionTitle">
                <h3>识别模型（ASR）</h3>
                <span>已继承全局设置「{engineLabel}」，可为本场覆盖</span>
              </div>
              <div className="engineGrid" role="radiogroup" aria-label="语音识别引擎">
                {ASR_ENGINES.map((item) => (
                  <button
                    key={item.id}
                    className={`engineCard${engine === item.id ? ' is-on' : ''}`}
                    type="button"
                    role="radio"
                    aria-checked={engine === item.id}
                    data-wiz-engine={item.id}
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

              {engine === 'local' && (
                <div className="infoStrip">
                  <span>本地离线 ASR</span>
                  <b>无需配置凭证 · 断线自动回退 · 音频不离开本机</b>
                </div>
              )}

              {engine === 'tencent' && (
                <div className="fieldGrid" data-cloud="tencent">
                  <label className={fieldCls('appId')} data-field="appId">
                    <span>AppID</span>
                    <input
                      id="wizAppId"
                      type="text"
                      inputMode="numeric"
                      placeholder="如 1259228442"
                      autoComplete="off"
                      value={asr.appId}
                      onChange={(e) => patchAsr({ appId: e.target.value })}
                    />
                    {asrErrors.appId && <em className="err">{asrErrors.appId}</em>}
                  </label>
                  <label className="field">
                    <span>地域</span>
                    <select id="wizRegion" value={asr.region} onChange={(e) => patchAsr({ region: e.target.value })}>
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
                      id="wizSecretId"
                      type="text"
                      placeholder="AKID 开头的子账号 SecretId"
                      autoComplete="off"
                      spellCheck={false}
                      value={asr.secretId}
                      onChange={(e) => patchAsr({ secretId: e.target.value })}
                    />
                    {asrErrors.secretId && <em className="err">{asrErrors.secretId}</em>}
                  </label>
                  <label className={`${fieldCls('secretKey')} wide`} data-field="secretKey">
                    <span>
                      SecretKey <em>仅保存在本机</em>
                    </span>
                    <div className="inputWrap">
                      <input
                        id="wizSecretKey"
                        type={showSecret ? 'text' : 'password'}
                        placeholder="子账号 SecretKey"
                        autoComplete="off"
                        spellCheck={false}
                        value={asr.secretKey}
                        onChange={(e) => patchAsr({ secretKey: e.target.value })}
                      />
                      <button
                        type="button"
                        id="wizToggleSecret"
                        aria-label={showSecret ? '隐藏 SecretKey' : '显示 SecretKey'}
                        onClick={() => setShowSecret((s) => !s)}
                      >
                        {showSecret ? '隐藏' : '显示'}
                      </button>
                    </div>
                    {asrErrors.secretKey && <em className="err">{asrErrors.secretKey}</em>}
                  </label>
                  <label className="field wide">
                    <span>识别模型</span>
                    <select id="wizAsrModel" value={asr.model} onChange={(e) => patchAsr({ model: e.target.value })}>
                      {ASR_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.id}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {engine === 'unisound' && (
                <div className="fieldGrid" data-cloud="unisound">
                  <label className={`${fieldCls('uniApiKey')} wide`} data-field="uniApiKey">
                    <span>
                      API Key <em>仅保存在本机</em>
                    </span>
                    <div className="inputWrap">
                      <input
                        id="wizUniKey"
                        type={showUniKey ? 'text' : 'password'}
                        placeholder="MaaS 控制台 → API Key 管理"
                        autoComplete="off"
                        spellCheck={false}
                        value={asr.uniApiKey}
                        onChange={(e) => patchAsr({ uniApiKey: e.target.value })}
                      />
                      <button
                        type="button"
                        id="wizToggleUniKey"
                        aria-label={showUniKey ? '隐藏 API Key' : '显示 API Key'}
                        onClick={() => setShowUniKey((s) => !s)}
                      >
                        {showUniKey ? '隐藏' : '显示'}
                      </button>
                    </div>
                    {asrErrors.uniApiKey && <em className="err">{asrErrors.uniApiKey}</em>}
                  </label>
                  <label className="field">
                    <span>模型</span>
                    <select id="wizUniModel" value={asr.uniModel} onChange={(e) => patchAsr({ uniModel: e.target.value })}>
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
                      id="wizUniLanguage"
                      value={asr.uniLanguage}
                      onChange={(e) => patchAsr({ uniLanguage: e.target.value })}
                    >
                      {UNISOUND_LANGUAGES.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.label}（{l.id}）
                        </option>
                      ))}
                    </select>
                    {asrErrors.uniLanguage && <em className="err">{asrErrors.uniLanguage}</em>}
                  </label>
                </div>
              )}

              {engine !== 'local' && (
                <div className="testRow">
                  <button
                    className="btn-ghost"
                    id="wizAsrTestBtn"
                    type="button"
                    disabled={asrTest.status === 'testing'}
                    onClick={handleAsrTest}
                  >
                    {asrTest.status === 'testing' ? '测试中…' : '测试连接'}
                  </button>
                  <span
                    className={`testResult ${TEST_CLASS[asrTest.status]}`}
                    id="wizAsrTestResult"
                    role="status"
                    aria-live="polite"
                  >
                    <i></i>
                    {asrTest.text}
                  </span>
                </div>
              )}

              <div className="switches">
                <div className="switchRow">
                  <div>
                    <b>智能标点</b>
                    <small>保留句读与问号，转写结果可直接阅读</small>
                  </div>
                  <button
                    className="switch"
                    id="wizPunctuation"
                    type="button"
                    role="switch"
                    aria-checked={asr.punctuation}
                    aria-label="智能标点"
                    onClick={() => patchAsr({ punctuation: !asr.punctuation })}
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
                    id="wizDiarization"
                    type="button"
                    role="switch"
                    aria-checked={asr.speakerDiarization}
                    aria-label="说话人分离"
                    onClick={() => patchAsr({ speakerDiarization: !asr.speakerDiarization })}
                  >
                    <i></i>
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="wizSectionTitle">
                <h3>大模型（会议 Agent）</h3>
                <span>已继承全局设置「{agentLabel}」，可为本场覆盖</span>
              </div>
              <AgentFields
                prefix="wiz"
                value={agent}
                errors={agentErrors}
                onChange={(p) => {
                  setAgent((prev) => normalizeAgentSettings({ ...prev, ...p }));
                  setAgentErrors({});
                }}
                onErrors={setAgentErrors}
              />

              <div className="wizSectionTitle">
                <h3>创建确认</h3>
                <span>核对会议信息与模型配置</span>
              </div>
              <div className="wizSummary" id="wizSummary">
                <div className="wizSummaryRow">
                  <span>会议标题</span>
                  <b data-sum="title">{form.title || '—'}</b>
                </div>
                <div className="wizSummaryRow">
                  <span>会议时间</span>
                  <b data-sum="when">
                    {form.date} {form.time} · {form.type}
                  </b>
                </div>
                <div className="wizSummaryRow">
                  <span>所属项目</span>
                  <b data-sum="project">{form.project || '未填写'}</b>
                </div>
                <div className="wizSummaryRow">
                  <span>参会人</span>
                  <b data-sum="participants">{participants.length ? participants.join('、') : '未填写'}</b>
                </div>
                <div className="wizSummaryRow">
                  <span>语音识别</span>
                  <b data-sum="asr">{asrLabel}</b>
                </div>
                <div className="wizSummaryRow">
                  <span>会议 Agent</span>
                  <b data-sum="agent">{agentLabel}</b>
                </div>
              </div>
              <p className="setNote">
                <b>隐私说明</b>应用只保存模型与端点标签，SecretKey / API Key 仅保存在本机设置中，不会写入会议记录。
              </p>
            </>
          )}
        </div>

        <footer className="wizardFoot">
          <button className="btn-text" id="wizCancel" type="button" onClick={onClose}>
            取消
          </button>
          <span className="wizGrow"></span>
          {step > 1 && (
            <button className="btn-ghost" id="wizPrev" type="button" onClick={goPrev}>
              上一步
            </button>
          )}
          {step < 3 ? (
            <button className="btn-primary" id="wizNext" type="button" onClick={goNext}>
              下一步
              <Icon name="check" />
            </button>
          ) : (
            <button className="btn-primary" id="wizCreate" type="button" onClick={handleCreate}>
              创建会议
              <Icon name="check" />
            </button>
          )}
        </footer>
      </section>
    </div>
  );
};
