import React, { useEffect, useRef, useState } from 'react';
import {
  ASR_MODELS,
  ASR_REGIONS,
  DEFAULT_ASR_SETTINGS,
  normalizeAsrSettings,
  probeTencentAsr,
  validateAsrSettings,
  type AsrFieldErrors,
  type AsrSettings,
} from '../core/tencentAsr';
import { Icon } from './icons';

interface SettingsPanelProps {
  settings: AsrSettings;
  onClose: () => void;
  onSave: (next: AsrSettings) => void;
  onToast: (msg: string) => void;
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

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ settings, onClose, onSave, onToast }) => {
  const [draft, setDraft] = useState<AsrSettings>(() => normalizeAsrSettings(settings));
  const [errors, setErrors] = useState<AsrFieldErrors>({});
  const [test, setTest] = useState<TestState>({ status: 'idle', text: '尚未测试连接' });
  const [showSecret, setShowSecret] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const aliveRef = useRef(true);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const locked = draft.engine !== 'tencent';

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

  const pickEngine = (engine: AsrSettings['engine']) => {
    if (draft.engine === engine) return;
    setDraft((prev) => ({ ...prev, engine }));
    setErrors({});
    setTest({ status: 'idle', text: '尚未测试连接' });
  };

  const handleTest = async () => {
    if (locked) {
      setTest({ status: 'error', text: '请先选择「腾讯云 ASR」引擎' });
      return;
    }
    const candidate = normalizeAsrSettings({ ...draft, engine: 'tencent' });
    const { ok, errors: fieldErrors } = validateAsrSettings(candidate);
    if (!ok) {
      setErrors(fieldErrors);
      setTest({ status: 'error', text: '请先补全并修正必填凭证' });
      return;
    }
    setErrors({});
    setTest({ status: 'testing', text: '正在握手 asr.cloud.tencent.com…' });
    const res = await probeTencentAsr(candidate, { timeoutMs: 5000 });
    if (!aliveRef.current) return;
    if (res.ok) {
      setTest({ status: 'ok', text: `连接成功 · ${res.latencyMs} ms · ${candidate.model} 模型可用` });
    } else {
      setTest({ status: 'error', text: res.error || '连接失败' });
    }
  };

  const handleSave = () => {
    const candidate = normalizeAsrSettings(draft);
    const { ok, errors: fieldErrors } = validateAsrSettings(candidate);
    if (!ok) {
      setErrors(fieldErrors);
      setTest({ status: 'error', text: '请先补全并修正凭证后再保存' });
      return;
    }
    onSave(candidate);
  };

  const handleReset = () => {
    setDraft(normalizeAsrSettings(DEFAULT_ASR_SETTINGS));
    setErrors({});
    setShowSecret(false);
    setTest({ status: 'idle', text: '尚未测试连接' });
    onToast('已恢复默认值，点击保存后生效');
  };

  const fieldCls = (key: keyof AsrFieldErrors) => `field${errors[key] ? ' has-err' : ''}`;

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
          <section className="setSection">
            <div className="setTitle">
              <h3>识别引擎</h3>
              <span>音频转写方式</span>
            </div>
            <div className="engineGrid" role="radiogroup" aria-label="语音识别引擎">
              <button
                className={`engineCard${draft.engine === 'local' ? ' is-on' : ''}`}
                type="button"
                role="radio"
                aria-checked={draft.engine === 'local'}
                data-engine="local"
                onClick={() => pickEngine('local')}
              >
                <span className="eIco">
                  <Icon name="wave" />
                </span>
                <b>本地离线 ASR</b>
                <small>零上传 · 低延迟 · 默认引擎</small>
                <i className="radio"></i>
              </button>
              <button
                className={`engineCard${draft.engine === 'tencent' ? ' is-on' : ''}`}
                type="button"
                role="radio"
                aria-checked={draft.engine === 'tencent'}
                data-engine="tencent"
                onClick={() => pickEngine('tencent')}
              >
                <span className="eIco">
                  <Icon name="cloud" />
                </span>
                <b>腾讯云 ASR</b>
                <small>实时流式 · 大模型 · 高准确率</small>
                <i className="radio"></i>
              </button>
            </div>
          </section>

          <section className={`setSection cloudSec${locked ? ' is-off' : ''}`}>
            <div className="setTitle">
              <h3>腾讯云语音识别</h3>
              <span className="setTag">实时语音识别 · WebSocket</span>
            </div>
            <p className="setHint">选择上方「腾讯云 ASR」后启用以下配置，音频将流式直连腾讯云完成转写。</p>

            <div className="cloudBody" aria-disabled={locked}>
              <div className="fieldGrid">
                <label className={fieldCls('appId')}>
                  <span>AppID</span>
                  <input
                    id="asrAppId"
                    type="text"
                    inputMode="numeric"
                    placeholder="如 1259228442"
                    autoComplete="off"
                    disabled={locked}
                    value={draft.appId}
                    onChange={(e) => patch({ appId: e.target.value })}
                  />
                  {errors.appId && <em className="err">{errors.appId}</em>}
                </label>

                <label className="field">
                  <span>地域</span>
                  <select
                    id="asrRegion"
                    disabled={locked}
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

                <label className={`${fieldCls('secretId')} wide`}>
                  <span>SecretId</span>
                  <input
                    id="asrSecretId"
                    type="text"
                    placeholder="AKID 开头的子账号 SecretId"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={locked}
                    value={draft.secretId}
                    onChange={(e) => patch({ secretId: e.target.value })}
                  />
                  {errors.secretId && <em className="err">{errors.secretId}</em>}
                </label>

                <label className={`${fieldCls('secretKey')} wide`}>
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
                      disabled={locked}
                      value={draft.secretKey}
                      onChange={(e) => patch({ secretKey: e.target.value })}
                    />
                    <button
                      type="button"
                      id="toggleSecret"
                      aria-label={showSecret ? '隐藏 SecretKey' : '显示 SecretKey'}
                      onClick={() => setShowSecret((v) => !v)}
                      disabled={locked}
                    >
                      {showSecret ? '隐藏' : '显示'}
                    </button>
                  </div>
                  {errors.secretKey && <em className="err">{errors.secretKey}</em>}
                </label>

                <label className="field wide">
                  <span>识别模型</span>
                  <select
                    id="asrModel"
                    disabled={locked}
                    value={draft.model}
                    onChange={(e) => patch({ model: e.target.value })}
                  >
                    {ASR_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} · {m.id}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={`${fieldCls('hotwordId')}`}>
                  <span>
                    热词表 ID <em>选填</em>
                  </span>
                  <input
                    id="asrHotword"
                    type="text"
                    placeholder="提升专有名词识别"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={locked}
                    value={draft.hotwordId}
                    onChange={(e) => patch({ hotwordId: e.target.value })}
                  />
                  {errors.hotwordId && <em className="err">{errors.hotwordId}</em>}
                </label>

                <label className={`${fieldCls('customizationId')}`}>
                  <span>
                    自学习模型 ID <em>选填</em>
                  </span>
                  <input
                    id="asrCustom"
                    type="text"
                    placeholder="行业术语优化"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={locked}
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
                    disabled={locked}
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
                    disabled={locked}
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
                    disabled={locked}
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
                disabled={locked || test.status === 'testing'}
                onClick={handleTest}
              >
                {test.status === 'testing' ? '测试中…' : '测试连接'}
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
