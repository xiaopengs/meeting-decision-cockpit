/* 会议 Agent（大模型）配置：服务商预设 / 归一化 / 校验 / 本地持久化 / 连接探测
 *
 * 与 Pi 集成方案（docs/PI_AGENT_INTEGRATION.md §5）保持一致：
 *   - 应用只保存「服务商 + Base URL + 模型 ID + API Key + 思考档位」
 *   - 服务商预设决定 OpenAI 兼容 / Anthropic 协议与默认 Base URL
 *   - 连接探测使用 GET {baseUrl}/models（OpenAI 兼容）或 GET {baseUrl}/v1/models（Anthropic）
 *     探测函数接受注入的 fetchImpl，便于 Node 单测与离线环境替换
 */

export const AGENT_STORAGE_KEY = 'meeting-cockpit.agent.v1';

export const AGENT_PROVIDERS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 开放平台',
    api: 'openai-completions',
    baseUrl: 'https://api.deepseek.com/v1',
    modelHint: '如 deepseek-v4-flash',
    needKey: true,
    models: ['deepseek-v4-flash', 'deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'zhipu',
    label: '智谱 BigModel（GLM）',
    api: 'openai-completions',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    modelHint: '如 glm-5.3-flash',
    needKey: true,
    models: ['glm-5.3-flash', 'glm-4.6'],
  },
  {
    id: 'qwen',
    label: '阿里云百炼（通义千问）',
    api: 'openai-completions',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelHint: '如 qwen-plus',
    needKey: true,
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
  },
  {
    id: 'moonshot',
    label: 'Moonshot（Kimi）',
    api: 'openai-completions',
    baseUrl: 'https://api.moonshot.cn/v1',
    modelHint: '如 kimi-k3',
    needKey: true,
    models: ['kimi-k3', 'kimi-k2'],
  },
  {
    id: 'anthropic',
    label: 'Anthropic（Claude）',
    api: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com',
    modelHint: '如 claude-sonnet-4-5',
    needKey: true,
    models: ['claude-sonnet-4-5', 'claude-opus-4-1'],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    api: 'openai-completions',
    baseUrl: 'https://api.openai.com/v1',
    modelHint: '如 gpt-5',
    needKey: true,
    models: ['gpt-5', 'gpt-4.1'],
  },
  {
    id: 'llamacpp',
    label: '本地 llama.cpp（OpenAI 兼容）',
    api: 'openai-completions',
    baseUrl: 'http://127.0.0.1:8080/v1',
    modelHint: '如 qwen3-8b',
    needKey: false,
    models: ['qwen3-8b'],
  },
  {
    id: 'custom',
    label: '自定义（OpenAI 兼容）',
    api: 'openai-completions',
    baseUrl: '',
    modelHint: '填写服务商给的模型 ID',
    needKey: true,
    models: [],
  },
];

export const AGENT_THINKING = [
  { id: 'off', label: '关闭 · 最快' },
  { id: 'low', label: '低 · 轻任务' },
  { id: 'medium', label: '中 · 推荐' },
  { id: 'high', label: '高 · 深推演' },
];

export const DEFAULT_AGENT_SETTINGS = {
  enabled: true,
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  model: '',
  apiKey: '',
  thinking: 'medium',
};

export function agentProvider(provider) {
  return AGENT_PROVIDERS.find((p) => p.id === provider) || AGENT_PROVIDERS[AGENT_PROVIDERS.length - 1];
}

export function agentProviderLabel(provider) {
  return agentProvider(provider).label;
}

export function normalizeAgentSettings(raw) {
  const out = { ...DEFAULT_AGENT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  out.enabled = raw.enabled !== false;
  out.provider = AGENT_PROVIDERS.some((p) => p.id === raw.provider) ? raw.provider : out.provider;
  const meta = agentProvider(out.provider);
  out.baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : meta.baseUrl;
  out.model = typeof raw.model === 'string' ? raw.model.trim() : '';
  out.apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  out.thinking = AGENT_THINKING.some((t) => t.id === raw.thinking) ? raw.thinking : out.thinking;
  return out;
}

/** 校验模型配置：errors 的键与表单 data-field / AgentFieldErrors 对应 */
export function validateAgentSettings(raw) {
  const s = normalizeAgentSettings(raw);
  const errors = {};
  if (!s.enabled) return { ok: true, errors };
  const meta = agentProvider(s.provider);
  if (!/^https?:\/\/[^\s/]+/i.test(s.baseUrl)) errors.agentBaseUrl = '请输入 http(s):// 开头的 Base URL';
  if (!s.model) errors.agentModel = '请填写模型 ID';
  else if (/\s/.test(s.model)) errors.agentModel = '模型 ID 不能包含空格';
  if (meta.needKey) {
    if (s.apiKey.length < 8) errors.agentKey = '请填写完整的 API Key（不少于 8 位）';
    else if (/\s/.test(s.apiKey)) errors.agentKey = 'API Key 不能包含空格';
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function loadAgentSettings(storage) {
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (!store) return normalizeAgentSettings(null);
  try {
    return normalizeAgentSettings(JSON.parse(store.getItem(AGENT_STORAGE_KEY) || 'null'));
  } catch {
    return normalizeAgentSettings(null);
  }
}

export function saveAgentSettings(raw, storage) {
  const clean = normalizeAgentSettings(raw);
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (store) {
    try {
      store.setItem(AGENT_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      /* 存储不可用时静默降级，仅本次会话生效 */
    }
  }
  return clean;
}

/** 模型清单探测地址：Anthropic 为 /v1/models，其余 OpenAI 兼容端点为 /models */
export function agentModelsUrl(settings) {
  const s = normalizeAgentSettings(settings);
  const meta = agentProvider(s.provider);
  const base = s.baseUrl.replace(/\/+$/, '');
  return meta.api === 'anthropic-messages' ? `${base}/v1/models` : `${base}/models`;
}

export function agentAuthHeaders(settings) {
  const s = normalizeAgentSettings(settings);
  const meta = agentProvider(s.provider);
  if (meta.api === 'anthropic-messages') {
    return {
      'x-api-key': s.apiKey,
      'anthropic-version': '2023-06-01',
    };
  }
  return s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {};
}

function httpErrorMessage(status) {
  if (status === 401 || status === 403) return `鉴权失败（HTTP ${status}）：API Key 无效或无权限`;
  if (status === 404) return '端点不存在（HTTP 404）：请检查 Base URL 是否包含版本路径';
  if (status === 429) return '请求过于频繁（HTTP 429）：请稍后重试';
  if (status >= 500) return `模型服务异常（HTTP ${status}）`;
  return `连接失败（HTTP ${status}）`;
}

/**
 * 测试模型连接：校验配置后请求模型清单端点。
 * 返回 { ok, latencyMs?, models?, modelAvailable?, error?, fieldErrors? }
 * 注意：浏览器环境直连第三方端点可能受 CORS 限制，桌面端由原生层发起请求。
 */
export async function probeAgentModel(raw, options = {}) {
  const s = normalizeAgentSettings(raw);
  const { ok, errors } = validateAgentSettings(s);
  if (!ok) return { ok: false, fieldErrors: errors, error: '请先补全并修正模型配置' };
  if (!s.enabled) return { ok: true, skipped: true, latencyMs: 0, error: '' };

  const fetchImpl = options.fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
  if (!fetchImpl) return { ok: false, error: '当前环境不支持网络请求' };

  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 5000;
  const url = agentModelsUrl(s);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const started = Date.now();
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: agentAuthHeaders(s),
      signal: controller ? controller.signal : undefined,
    });
    const latencyMs = Math.max(1, Date.now() - started);
    if (!res || !res.ok) {
      return { ok: false, latencyMs, error: httpErrorMessage(res ? res.status : 0) };
    }
    let list = null;
    try {
      const data = await res.json();
      if (data && Array.isArray(data.data)) list = data.data.map((x) => (x && x.id) || '').filter(Boolean);
    } catch {
      /* 端点返回 2xx 但非 JSON：仍视为可达 */
    }
    const modelAvailable = list ? list.includes(s.model) : null;
    return {
      ok: true,
      latencyMs,
      endpoint: url,
      models: list,
      modelAvailable,
      error: '',
    };
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || /abort/i.test(String(e)));
    return {
      ok: false,
      error: aborted
        ? `连接超时（${timeoutMs} ms）`
        : '无法连接端点（网络不可达或浏览器 CORS 限制）',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
