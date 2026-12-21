import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AGENT_PROVIDERS,
  AGENT_STORAGE_KEY,
  DEFAULT_AGENT_SETTINGS,
  agentAuthHeaders,
  agentModelsUrl,
  agentProvider,
  agentProviderLabel,
  loadAgentSettings,
  normalizeAgentSettings,
  probeAgentModel,
  saveAgentSettings,
  validateAgentSettings,
} from '../src/core/agentSettings.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

test('服务商预设：8 家，默认 DeepSeek，Base URL 与协议正确', () => {
  assert.equal(AGENT_PROVIDERS.length, 8);
  assert.equal(agentProvider('deepseek').baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(agentProvider('anthropic').api, 'anthropic-messages');
  assert.equal(agentProvider('llamacpp').needKey, false);
  assert.equal(agentProvider('not-exist').id, 'custom');
  assert.equal(agentProviderLabel('qwen'), '阿里云百炼（通义千问）');
  assert.equal(DEFAULT_AGENT_SETTINGS.provider, 'deepseek');
  assert.equal(DEFAULT_AGENT_SETTINGS.thinking, 'medium');
});

test('normalizeAgentSettings：补默认值、裁剪空白、非法值回退', () => {
  assert.deepEqual(normalizeAgentSettings(null), DEFAULT_AGENT_SETTINGS);
  const a = normalizeAgentSettings({
    enabled: false,
    provider: 'nope',
    baseUrl: '  https://x.test/v1  ',
    model: '  glm-5  ',
    apiKey: '  sk-12345678  ',
    thinking: 'extreme',
  });
  assert.equal(a.enabled, false);
  assert.equal(a.provider, 'deepseek');
  assert.equal(a.baseUrl, 'https://x.test/v1');
  assert.equal(a.model, 'glm-5');
  assert.equal(a.apiKey, 'sk-12345678');
  assert.equal(a.thinking, 'medium');
});

test('validateAgentSettings：停用时不校验；云端需 Base URL / 模型 / Key；本地无需 Key', () => {
  assert.equal(validateAgentSettings({ enabled: false, baseUrl: '', model: '', apiKey: '' }).ok, true);

  const e1 = validateAgentSettings({ enabled: true, provider: 'deepseek', baseUrl: '', model: '', apiKey: '' });
  assert.equal(e1.ok, false);
  assert.ok(e1.errors.agentBaseUrl);
  assert.ok(e1.errors.agentModel);
  assert.ok(e1.errors.agentKey);

  const e2 = validateAgentSettings({ enabled: true, provider: 'custom', baseUrl: 'ftp://x', model: 'a b', apiKey: 'short' });
  assert.equal(e2.ok, false);
  assert.match(e2.errors.agentBaseUrl, /http/);
  assert.match(e2.errors.agentModel, /空格/);
  assert.match(e2.errors.agentKey, /8 位/);

  const okCloud = validateAgentSettings({
    enabled: true,
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-v4-flash',
    apiKey: 'sk-1234567890',
  });
  assert.equal(okCloud.ok, true);

  const okLocal = validateAgentSettings({
    enabled: true,
    provider: 'llamacpp',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'qwen3-8b',
    apiKey: '',
  });
  assert.equal(okLocal.ok, true);
});

test('loadAgentSettings / saveAgentSettings：持久化与损坏数据回退', () => {
  const store = memoryStorage();
  assert.deepEqual(loadAgentSettings(store), DEFAULT_AGENT_SETTINGS);
  const saved = saveAgentSettings(
    { provider: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', apiKey: 'sk-abcdefgh' },
    store
  );
  assert.equal(saved.provider, 'qwen');
  assert.ok(store._map.get(AGENT_STORAGE_KEY).includes('qwen-plus'));
  assert.equal(loadAgentSettings(store).model, 'qwen-plus');
  store.setItem(AGENT_STORAGE_KEY, '{broken');
  assert.equal(loadAgentSettings(store).provider, 'deepseek');
});

test('agentModelsUrl / agentAuthHeaders：OpenAI 兼容与 Anthropic 两套协议', () => {
  const ds = normalizeAgentSettings({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1/', apiKey: 'sk-12345678' });
  assert.equal(agentModelsUrl(ds), 'https://api.deepseek.com/v1/models');
  assert.deepEqual(agentAuthHeaders(ds), { Authorization: 'Bearer sk-12345678' });

  const an = normalizeAgentSettings({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant-12345678' });
  assert.equal(agentModelsUrl(an), 'https://api.anthropic.com/v1/models');
  assert.equal(agentAuthHeaders(an)['x-api-key'], 'sk-ant-12345678');
  assert.equal(agentAuthHeaders(an)['anthropic-version'], '2023-06-01');

  const local = normalizeAgentSettings({ provider: 'llamacpp', baseUrl: 'http://127.0.0.1:8080/v1' });
  assert.deepEqual(agentAuthHeaders(local), {});
});

test('probeAgentModel：配置不合法直接返回字段错误，不发请求', async () => {
  let calls = 0;
  const res = await probeAgentModel(
    { enabled: true, provider: 'deepseek', baseUrl: '', model: '', apiKey: '' },
    { fetchImpl: async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ data: [] }) }; } }
  );
  assert.equal(res.ok, false);
  assert.equal(calls, 0);
  assert.ok(res.fieldErrors.agentModel);
  assert.ok(res.fieldErrors.agentKey);
});

test('probeAgentModel：停用 Agent 时跳过网络请求', async () => {
  let calls = 0;
  const res = await probeAgentModel(
    { enabled: false },
    { fetchImpl: async () => { calls += 1; return { ok: true }; } }
  );
  assert.equal(res.ok, true);
  assert.equal(res.skipped, true);
  assert.equal(calls, 0);
});

test('probeAgentModel：2xx 返回延迟、模型清单与模型是否可用', async () => {
  let seen = null;
  const res = await probeAgentModel(
    { enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-v4-flash', apiKey: 'sk-1234567890' },
    {
      fetchImpl: async (url, init) => {
        seen = { url, init };
        return { ok: true, status: 200, json: async () => ({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-v4-flash' }] }) };
      },
    }
  );
  assert.equal(res.ok, true);
  assert.ok(res.latencyMs >= 1);
  assert.equal(seen.url, 'https://api.deepseek.com/v1/models');
  assert.equal(seen.init.headers.Authorization, 'Bearer sk-1234567890');
  assert.deepEqual(res.models, ['deepseek-chat', 'deepseek-v4-flash']);
  assert.equal(res.modelAvailable, true);

  const res2 = await probeAgentModel(
    { enabled: true, provider: 'llamacpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'not-listed', apiKey: '' },
    { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: 'qwen3-8b' }] }) }) }
  );
  assert.equal(res2.ok, true);
  assert.equal(res2.modelAvailable, false);
});

test('probeAgentModel：401 / 404 / 5xx / 网络异常 / 超时 均给出可读错误', async () => {
  const cfg = { enabled: true, provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-v4-flash', apiKey: 'sk-1234567890' };
  const r401 = await probeAgentModel(cfg, { fetchImpl: async () => ({ ok: false, status: 401 }) });
  assert.equal(r401.ok, false);
  assert.match(r401.error, /鉴权失败/);

  const r404 = await probeAgentModel(cfg, { fetchImpl: async () => ({ ok: false, status: 404 }) });
  assert.match(r404.error, /Base URL/);

  const r500 = await probeAgentModel(cfg, { fetchImpl: async () => ({ ok: false, status: 502 }) });
  assert.match(r500.error, /502/);

  const rNet = await probeAgentModel(cfg, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
  assert.equal(rNet.ok, false);
  assert.match(rNet.error, /无法连接/);

  const rAbort = await probeAgentModel(cfg, {
    fetchImpl: async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; },
    timeoutMs: 10,
  });
  assert.equal(rAbort.ok, false);
  assert.match(rAbort.error, /超时/);
});

test('React 设置面板与原型均包含会议 Agent 配置（provider 预设与 thinking 档位一致）', () => {
  const proto = fs.readFileSync(new URL('../prototype/meeting_decision_cockpit.html', import.meta.url), 'utf8');
  for (const id of ['deepseek', 'zhipu', 'qwen', 'moonshot', 'anthropic', 'openai', 'llamacpp', 'custom']) {
    assert.ok(proto.includes(`value="${id}"`), `原型缺少服务商 ${id}`);
  }
  for (const t of ['off', 'low', 'medium', 'high']) {
    assert.ok(proto.includes(`id="agentThinking"`) && proto.includes(`value="${t}"`), `原型缺少思考档位 ${t}`);
  }
});
