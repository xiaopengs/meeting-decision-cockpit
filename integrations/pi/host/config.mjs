// 用户配置 → Pi agent-dir/models.json（与原型设置页「会议 Agent」字段一致）
// 关键约束：API Key 不写进 models.json；写占位符 "$MEETING_MODEL_KEY"，由宿主以环境变量注入子进程。

export const PROVIDER_PRESETS = {
  deepseek: { api: 'openai-completions', baseUrl: 'https://api.deepseek.com/v1', modelHint: 'deepseek-v4-flash', needKey: true, reasoning: true },
  zhipu: { api: 'openai-completions', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', modelHint: 'glm-5.3-flash', needKey: true, reasoning: true },
  qwen: { api: 'openai-completions', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelHint: 'qwen-plus', needKey: true, reasoning: true },
  moonshot: { api: 'openai-completions', baseUrl: 'https://api.moonshot.cn/v1', modelHint: 'kimi-k3', needKey: true, reasoning: true },
  anthropic: { api: 'anthropic-messages', baseUrl: 'https://api.anthropic.com', modelHint: 'claude-sonnet-4-5', needKey: true, reasoning: true },
  openai: { api: 'openai-completions', baseUrl: 'https://api.openai.com/v1', modelHint: 'gpt-5', needKey: true, reasoning: true },
  llamacpp: { api: 'openai-completions', baseUrl: 'http://127.0.0.1:8080/v1', modelHint: 'qwen3-8b', needKey: false, reasoning: false },
  custom: { api: 'openai-completions', baseUrl: '', modelHint: '', needKey: true, reasoning: false },
};

export const PROVIDER_ID = 'meeting-cloud';
export const KEY_ENV = 'MEETING_MODEL_KEY';
export const KEY_PLACEHOLDER = `$${KEY_ENV}`;

export const THINKING_LEVELS = ['off', 'low', 'medium', 'high'];

export function resolveProvider(settings = {}) {
  const key = settings.provider || 'deepseek';
  if (!(key in PROVIDER_PRESETS)) throw new Error(`未知服务商预设：${key}`);
  const preset = PROVIDER_PRESETS[key];
  return {
    key,
    api: settings.api || preset.api,
    baseUrl: settings.baseUrl || preset.baseUrl,
    model: settings.model || '',
    apiKey: settings.apiKey || '',
    thinking: settings.thinking || 'medium',
    reasoning: settings.reasoning ?? preset.reasoning,
    needKey: preset.needKey,
  };
}

export function validateSettings(settings = {}) {
  const errors = {};
  const p = resolveProvider(settings);
  if (!/^https?:\/\/[^\s/]+/i.test(p.baseUrl)) errors.baseUrl = '请输入 http(s):// 开头的 Base URL';
  if (!p.model) errors.model = '请填写模型 ID';
  if (p.needKey && p.apiKey.length < 8) errors.apiKey = '请填写完整的 API Key（不少于 8 位）';
  if (!THINKING_LEVELS.includes(p.thinking)) errors.thinking = '思考档位不合法';
  return errors;
}

export function buildModelsJson(settings = {}) {
  const p = resolveProvider(settings);
  if (!p.model) throw new Error('缺少模型 ID，无法生成 models.json');
  const model = {
    id: p.model,
    name: p.model,
    reasoning: !!p.reasoning,
    input: ['text'],
    contextWindow: settings.contextWindow || 131072,
    maxTokens: settings.maxTokens || 8192,
  };
  return {
    providers: {
      [PROVIDER_ID]: {
        name: '会议决策系统 · 云端模型',
        baseUrl: p.baseUrl,
        api: p.api,
        apiKey: KEY_PLACEHOLDER,
        models: [model],
      },
    },
  };
}

export function piModelRef(settings = {}) {
  const p = resolveProvider(settings);
  if (!p.model) throw new Error('缺少模型 ID');
  return `${PROVIDER_ID}/${p.model}`;
}
