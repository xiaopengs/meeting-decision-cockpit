import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVIDER_PRESETS,
  buildModelsJson,
  piModelRef,
  resolveProvider,
  validateSettings,
  KEY_PLACEHOLDER,
} from '../../integrations/pi/host/config.mjs';

test('models.json：API Key 只写环境变量占位符，不落明文', () => {
  const settings = { provider: 'deepseek', model: 'deepseek-v4-flash', apiKey: 'sk-super-secret-12345678' };
  const json = buildModelsJson(settings);
  const text = JSON.stringify(json);
  assert.equal(text.includes('sk-super-secret'), false);
  const p = json.providers['meeting-cloud'];
  assert.equal(p.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(p.api, 'openai-completions');
  assert.equal(p.apiKey, KEY_PLACEHOLDER);
  assert.equal(p.models[0].id, 'deepseek-v4-flash');
  assert.equal(p.models[0].contextWindow, 131072);
  assert.equal(piModelRef(settings), 'meeting-cloud/deepseek-v4-flash');
});

test('本地 llama.cpp 预设：无需 API Key，默认关闭推理档', () => {
  const settings = { provider: 'llamacpp', model: 'qwen3-8b' };
  const errs = validateSettings(settings);
  assert.equal(errs.apiKey, undefined);
  assert.deepEqual(errs, {});
  const json = buildModelsJson(settings);
  assert.equal(json.providers['meeting-cloud'].baseUrl, 'http://127.0.0.1:8080/v1');
  assert.equal(json.providers['meeting-cloud'].models[0].reasoning, false);
});

test('自定义服务商：Base URL / 模型 ID / Key 校验', () => {
  const errs = validateSettings({ provider: 'custom', baseUrl: 'ftp://x', model: '', apiKey: '123' });
  assert.ok(errs.baseUrl);
  assert.ok(errs.model);
  assert.ok(errs.apiKey);
  const ok = validateSettings({ provider: 'custom', baseUrl: 'http://127.0.0.1:9999/v1', model: 'm1', apiKey: 'sk-12345678' });
  assert.deepEqual(ok, {});
});

test('未知服务商与非法思考档位被拒绝', () => {
  assert.throws(() => resolveProvider({ provider: 'nope' }), /未知服务商/);
  assert.throws(() => buildModelsJson({ provider: 'deepseek', model: '' }), /缺少模型 ID/);
  const errs = validateSettings({ provider: 'deepseek', model: 'm', apiKey: 'sk-12345678', thinking: 'max' });
  assert.ok(errs.thinking);
});

test('8 个内置服务商预设字段完整', () => {
  for (const [key, p] of Object.entries(PROVIDER_PRESETS)) {
    assert.ok(p.api === 'openai-completions' || p.api === 'anthropic-messages', key);
    assert.ok(typeof p.baseUrl === 'string', key);
    assert.equal(typeof p.needKey, 'boolean', key);
  }
  const settings = { provider: 'anthropic', model: 'claude-sonnet-4-5', apiKey: 'sk-ant-12345678' };
  const json = buildModelsJson(settings);
  assert.equal(json.providers['meeting-cloud'].api, 'anthropic-messages');
});
