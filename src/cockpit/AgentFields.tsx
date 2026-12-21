import React, { useEffect, useRef, useState } from 'react';
import {
  AGENT_PROVIDERS,
  AGENT_THINKING,
  agentProvider,
  normalizeAgentSettings,
  probeAgentModel,
  validateAgentSettings,
  type AgentFieldErrors,
  type AgentSettings,
} from '../core/agentSettings';
import { Icon } from './icons';

interface AgentFieldsProps {
  value: AgentSettings;
  errors: AgentFieldErrors;
  onChange: (patch: Partial<AgentSettings>) => void;
  onErrors: (errors: AgentFieldErrors) => void;
  /** 设置面板不传（id 为 agentXxx），新建会议向导传 wiz（id 为 wizAgentXxx） */
  prefix?: '' | 'wiz';
}

type TestStatus = 'idle' | 'testing' | 'ok' | 'error';

const TEST_CLASS: Record<TestStatus, string> = {
  idle: '',
  testing: 'is-testing',
  ok: 'is-ok',
  error: 'is-err',
};

/**
 * 会议 Agent（大模型）配置字段：服务商预设 / 模型 ID / Base URL / API Key / 思考档位 + 测试连接。
 * 设置面板与新建会议向导复用同一组件，校验与探测均来自 src/core/agentSettings.js。
 */
export const AgentFields: React.FC<AgentFieldsProps> = ({ value, errors, onChange, onErrors, prefix = '' }) => {
  const fid = (name: string) => (prefix ? `${prefix}Agent${name}` : `agent${name}`);
  const [showKey, setShowKey] = useState(false);
  const [test, setTest] = useState<{ status: TestStatus; text: string }>({ status: 'idle', text: '尚未测试连接' });
  const aliveRef = useRef(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    []
  );

  const v = normalizeAgentSettings(value);
  const meta = agentProvider(v.provider);

  const patch = (p: Partial<AgentSettings>) => {
    onChange(p);
    if (test.status !== 'idle') setTest({ status: 'idle', text: '配置已修改，请重新测试连接' });
  };

  const pickProvider = (provider: string) => {
    const nextMeta = agentProvider(provider);
    patch({ provider, baseUrl: nextMeta.baseUrl });
    onErrors({});
  };

  const handleTest = async () => {
    const candidate = normalizeAgentSettings(value);
    if (!candidate.enabled) {
      setTest({ status: 'ok', text: '会议 Agent 已停用，无需测试连接' });
      return;
    }
    const { ok, errors: errs } = validateAgentSettings(candidate);
    if (!ok) {
      onErrors(errs);
      setTest({ status: 'error', text: '请先补全并修正模型配置' });
      return;
    }
    onErrors({});
    setTest({ status: 'testing', text: '正在请求模型清单 · 校验端点、鉴权与模型…' });
    const res = await probeAgentModel(candidate, { timeoutMs: 4000 });
    if (!aliveRef.current) return;
    if (res.ok) {
      const ms = res.latencyMs || 0;
      if (res.modelAvailable === false) {
        setTest({
          status: 'ok',
          text: `连接成功 · ${ms} ms · 端点可达，模型列表未包含 ${candidate.model}`,
        });
      } else {
        setTest({ status: 'ok', text: `连接成功 · ${ms} ms · 模型 ${candidate.model} 可用` });
      }
    } else {
      setTest({ status: 'error', text: res.error || '连接失败' });
    }
  };

  const fieldCls = (key: keyof AgentFieldErrors) => `field${errors[key] ? ' has-err' : ''}`;

  return (
    <div className="agentBody" id={fid('Body')}>
      <div className="switches">
        <div className="switchRow">
          <div>
            <b>启用会议 Agent</b>
            <small>按任务分析会议内容：议题、论点、立场、共识、洞察、待办与立论策略</small>
          </div>
          <button
            className="switch"
            id={fid('Enabled')}
            type="button"
            role="switch"
            aria-checked={v.enabled}
            aria-label="启用会议 Agent"
            onClick={() => patch({ enabled: !v.enabled })}
          >
            <i></i>
          </button>
        </div>
      </div>

      {v.enabled && (
        <>
          <div className="fieldGrid">
            <label className="field" data-field="agentProvider">
              <span>模型服务商</span>
              <select
                id={fid('Provider')}
                value={v.provider}
                onChange={(e) => pickProvider(e.target.value)}
              >
                {AGENT_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className={fieldCls('agentModel')} data-field="agentModel">
              <span>模型 ID</span>
              <input
                id={fid('Model')}
                type="text"
                placeholder={meta.modelHint || '填写模型 ID'}
                autoComplete="off"
                spellCheck={false}
                list={fid('ModelList')}
                value={v.model}
                onChange={(e) => patch({ model: e.target.value })}
              />
              <datalist id={fid('ModelList')}>
                {meta.models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              {errors.agentModel && <em className="err">{errors.agentModel}</em>}
            </label>

            <label className={`${fieldCls('agentBaseUrl')} wide`} data-field="agentBaseUrl">
              <span>
                Base URL <em>OpenAI 兼容端点，按服务商自动填入</em>
              </span>
              <input
                id={fid('BaseUrl')}
                type="url"
                placeholder={meta.baseUrl || 'https://example.com/v1'}
                autoComplete="off"
                spellCheck={false}
                value={v.baseUrl}
                onChange={(e) => patch({ baseUrl: e.target.value })}
              />
              {errors.agentBaseUrl && <em className="err">{errors.agentBaseUrl}</em>}
            </label>

            {meta.needKey && (
              <label className={`${fieldCls('agentKey')} wide`} data-field="agentKey">
                <span>
                  API Key <em>仅保存在本机 · 注入模型进程环境变量</em>
                </span>
                <div className="inputWrap">
                  <input
                    id={fid('Key')}
                    type={showKey ? 'text' : 'password'}
                    placeholder="sk-…"
                    autoComplete="off"
                    spellCheck={false}
                    value={v.apiKey}
                    onChange={(e) => patch({ apiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    id={fid('ToggleKey')}
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    onClick={() => setShowKey((s) => !s)}
                  >
                    {showKey ? '隐藏' : '显示'}
                  </button>
                </div>
                {errors.agentKey && <em className="err">{errors.agentKey}</em>}
              </label>
            )}

            <label className="field" data-field="agentThinking">
              <span>思考档位</span>
              <select
                id={fid('Thinking')}
                value={v.thinking}
                onChange={(e) => patch({ thinking: e.target.value as AgentSettings['thinking'] })}
              >
                {AGENT_THINKING.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="infoStrip">
            <span>会议专用 skill</span>
            <b>meeting-decision v1.0 · 8 个任务已就绪</b>
          </div>

          <div className="testRow">
            <button
              className="btn-ghost"
              id={fid('TestBtn')}
              type="button"
              disabled={test.status === 'testing'}
              onClick={handleTest}
            >
              {test.status === 'testing' ? '测试中…' : '测试连接'}
              {test.status !== 'testing' && <Icon name="cloud" />}
            </button>
            <span
              className={`testResult ${TEST_CLASS[test.status]}`}
              id={fid('TestResult')}
              role="status"
              aria-live="polite"
            >
              <i></i>
              {test.text}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
