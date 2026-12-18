import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ASR_STORAGE_KEY,
  DEFAULT_ASR_SETTINGS,
  buildTencentRealtimeUrl,
  createTencentAsrClient,
  loadAsrSettings,
  normalizeAsrSettings,
  parseTencentAsrResponse,
  probeTencentAsr,
  saveAsrSettings,
  validateAsrSettings,
} from '../src/core/tencentAsr.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

const VALID_SETTINGS = {
  engine: 'tencent',
  appId: '1259228442',
  secretId: 'AKIDdemo1234567890abcdef',
  secretKey: 'demoSecretKey1234567890abcdef12',
  region: 'ap-guangzhou',
  model: '16k_zh_large',
  hotwordId: '',
  customizationId: '',
  punctuation: true,
  modalFilter: false,
  speakerDiarization: false,
  fallbackLocal: true,
};

class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.sent = [];
    this.closed = false;
    FakeWebSocket.instances.push(this);
  }
  send(data) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
}

test('normalizeAsrSettings: 缺省值与非法字段回退，布尔开关按默认值兜底', () => {
  const d = normalizeAsrSettings(null);
  assert.equal(d.engine, 'local');
  assert.equal(d.model, '16k_zh');
  assert.equal(d.sampleRate, 16000);
  assert.equal(d.punctuation, true);
  assert.equal(d.fallbackLocal, true);

  const s = normalizeAsrSettings({
    engine: 'tencent',
    appId: ' 1259228442 ',
    secretId: ' AKIDabc1234567890 ',
    model: 'unknown_model',
    region: 'invalid',
    punctuation: false,
    modalFilter: true,
    expireSeconds: 999999,
  });
  assert.equal(s.appId, '1259228442');
  assert.equal(s.secretId, 'AKIDabc1234567890');
  assert.equal(s.model, '16k_zh');
  assert.equal(s.region, 'ap-guangzhou');
  assert.equal(s.punctuation, false);
  assert.equal(s.modalFilter, true);
  assert.equal(s.expireSeconds, 600);
});

test('validateAsrSettings: 本地引擎跳过凭证校验，腾讯云模式校验必填项与可选资源 ID', () => {
  assert.equal(validateAsrSettings({ engine: 'local' }).ok, true);

  const missing = validateAsrSettings({ engine: 'tencent' });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.appId);
  assert.ok(missing.errors.secretId);
  assert.ok(missing.errors.secretKey);

  const bad = validateAsrSettings({
    ...VALID_SETTINGS,
    appId: 'abc',
    secretId: 'BADID1234567890',
    secretKey: 'short',
    hotwordId: 'bad id!',
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.appId);
  assert.ok(bad.errors.secretId);
  assert.ok(bad.errors.secretKey);
  assert.ok(bad.errors.hotwordId);

  assert.deepEqual(validateAsrSettings(VALID_SETTINGS), { ok: true, errors: {} });
});

test('load/saveAsrSettings: 持久化到本地存储并容忍损坏数据', () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, v),
  };
  assert.equal(loadAsrSettings(storage).engine, 'local');

  const saved = saveAsrSettings({ ...VALID_SETTINGS, engine: 'tencent' }, storage);
  assert.equal(saved.engine, 'tencent');
  assert.ok(mem.has(ASR_STORAGE_KEY));
  const loaded = loadAsrSettings(storage);
  assert.equal(loaded.engine, 'tencent');
  assert.equal(loaded.appId, VALID_SETTINGS.appId);

  mem.set(ASR_STORAGE_KEY, '{bad json');
  assert.equal(loadAsrSettings(storage).engine, 'local');
});

test('buildTencentRealtimeUrl: 参数按字典序参与 HMAC-SHA1 签名，签名做 URL 编码', async () => {
  const url = await buildTencentRealtimeUrl(
    {
      ...VALID_SETTINGS,
      hotwordId: 'hotword_123',
      customizationId: 'custom_456',
      modalFilter: true,
      speakerDiarization: true,
      punctuation: false,
    },
    { timestamp: 1700000000, expired: 1700000600, nonce: 123456, voiceId: 'voice-demo-1' }
  );

  const [base, query] = url.split('?');
  assert.equal(base, 'wss://asr.cloud.tencent.com/asr/v2/1259228442');

  const rawParams = query.split('&');
  const sigEntry = rawParams.pop();
  assert.match(sigEntry, /^signature=/);
  const decodedSig = decodeURIComponent(sigEntry.slice('signature='.length));
  assert.match(sigEntry, /signature=[A-Za-z0-9%+/=]+/);

  const keys = rawParams.map((kv) => kv.split('=')[0]);
  assert.deepEqual(keys, [...keys].sort());
  const map = Object.fromEntries(rawParams.map((kv) => kv.split('=')));
  assert.equal(map.engine_model_type, '16k_zh_large');
  assert.equal(map.voice_format, '1');
  assert.equal(map.needvad, '1');
  assert.equal(map.secretid, VALID_SETTINGS.secretId);
  assert.equal(map.timestamp, '1700000000');
  assert.equal(map.expired, '1700000600');
  assert.equal(map.nonce, '123456');
  assert.equal(map.voice_id, 'voice-demo-1');
  assert.equal(map.filter_punc, '1');
  assert.equal(map.filter_modal, '1');
  assert.equal(map.speaker_diarization, '1');
  assert.equal(map.hotword_id, 'hotword_123');
  assert.equal(map.customization_id, 'custom_456');

  const signStr = `asr.cloud.tencent.com/asr/v2/1259228442?${rawParams.join('&')}`;
  const expected = crypto.createHmac('sha1', VALID_SETTINGS.secretKey).update(signStr).digest('base64');
  assert.equal(decodedSig, expected);
});

test('buildTencentRealtimeUrl: 本地引擎或缺失凭证时抛出带 fieldErrors 的错误', async () => {
  await assert.rejects(() => buildTencentRealtimeUrl({ engine: 'local' }), /AppID/);
  await assert.rejects(
    () => buildTencentRealtimeUrl({ ...VALID_SETTINGS, secretKey: 'short' }),
    (err) => err.fieldErrors && Boolean(err.fieldErrors.secretKey)
  );
});

test('parseTencentAsrResponse: 解析中间结果、定稿结果、字符串 result 与云端错误', () => {
  const interim = parseTencentAsrResponse(
    JSON.stringify({
      code: 0,
      message: 'success',
      voice_id: 'v1',
      result: { slice_type: 1, index: 0, start_time: 0, end_time: 600, voice_text_str: '我们先对一下' },
    })
  );
  assert.equal(interim.text, '我们先对一下');
  assert.equal(interim.isFinal, false);
  assert.equal(interim.streamEnd, false);

  const fin = parseTencentAsrResponse(
    JSON.stringify({
      code: 0,
      final: 1,
      result: JSON.stringify({ slice_type: 2, index: 0, start_time: 0, end_time: 1200, voice_text_str: '范围先定，价格下周再谈。' }),
    })
  );
  assert.equal(fin.text, '范围先定，价格下周再谈。');
  assert.equal(fin.isFinal, true);
  assert.equal(fin.streamEnd, true);

  const err = parseTencentAsrResponse('{"code":4002,"message":"签名校验失败"}');
  assert.equal(err.code, 4002);
  assert.match(err.error, /签名校验失败/);

  assert.equal(parseTencentAsrResponse('not-json'), null);
  assert.equal(parseTencentAsrResponse('{"code":0,"message":"success"}'), null);
});

test('probeTencentAsr: 握手成功返回延迟，鉴权失败与超时给出可读错误', async () => {
  const ok = await probeTencentAsr(
    { ...VALID_SETTINGS, engine: 'tencent' },
    {
      WebSocket: class extends FakeWebSocket {
        constructor(url) {
          super(url);
          setTimeout(() => this.onopen && this.onopen(), 1);
        }
      },
      timestamp: 1700000000,
      nonce: 1,
      voiceId: 'v-probe',
      timeoutMs: 500,
    }
  );
  assert.equal(ok.ok, true);
  assert.ok(ok.latencyMs >= 1);
  assert.match(ok.url, /^wss:\/\/asr\.cloud\.tencent\.com\/asr\/v2\/1259228442\?/);

  const failed = await probeTencentAsr(
    { ...VALID_SETTINGS, engine: 'tencent' },
    {
      WebSocket: class extends FakeWebSocket {
        constructor(url) {
          super(url);
          setTimeout(() => this.onerror && this.onerror(new Error('boom')), 1);
        }
      },
      timeoutMs: 500,
    }
  );
  assert.equal(failed.ok, false);
  assert.match(failed.error, /连接失败/);

  const timedOut = await probeTencentAsr(
    { ...VALID_SETTINGS, engine: 'tencent' },
    { WebSocket: class extends FakeWebSocket {}, timeoutMs: 25 }
  );
  assert.equal(timedOut.ok, false);
  assert.match(timedOut.error, /超时/);

  const invalid = await probeTencentAsr({ engine: 'tencent' });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.fieldErrors.appId);
});

test('createTencentAsrClient: 发送 PCM 二进制帧与 end 控制帧，回传结果与错误', async () => {
  FakeWebSocket.instances = [];
  const results = [];
  const errors = [];
  const client = await createTencentAsrClient(
    { ...VALID_SETTINGS, engine: 'tencent' },
    {
      onResult: (r) => results.push(r),
      onError: (e) => errors.push(e),
    },
    { WebSocket: FakeWebSocket, timestamp: 1700000000, nonce: 9, voiceId: 'v-stream' }
  );
  const sock = FakeWebSocket.instances[0];
  assert.equal(client.socket, sock);
  assert.equal(client.sendPcm(new Int16Array([1, 2, 3]).subarray(1)), true);
  assert.ok(sock.sent[0] instanceof ArrayBuffer);
  assert.equal(sock.sent[0].byteLength, 4);

  client.end();
  assert.equal(sock.sent[1], '{"type":"end"}');

  sock.onmessage({ data: '{"code":0,"result":{"slice_type":2,"voice_text_str":"好的。"}}' });
  sock.onmessage({ data: '{"code":0,"result":{"slice_type":1,"voice_text_str":""}}' });
  sock.onmessage({ data: '{"code":4004,"message":"资源包不足"}' });
  assert.equal(results.length, 1);
  assert.equal(results[0].text, '好的。');
  assert.equal(results[0].isFinal, true);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /资源包不足/);

  client.close();
  assert.equal(sock.closed, true);
  assert.equal(client.sendPcm(new Int16Array([1])), false);
});

test('Project Integrity: 原型与 React 工程均包含设置面板与腾讯云 ASR 接入', () => {
  const protoHtml = fs.readFileSync(
    path.join(projectRoot, 'prototype/meeting_decision_cockpit.html'),
    'utf-8'
  );
  for (const needle of ['腾讯云语音识别', 'asrAppId', 'asrSecretKey', 'asrTestBtn', '本地离线 ASR']) {
    assert.ok(protoHtml.includes(needle), `原型缺少设置面板内容: ${needle}`);
  }
  const panel = fs.readFileSync(path.join(projectRoot, 'src/cockpit/SettingsPanel.tsx'), 'utf-8');
  for (const needle of ['腾讯云语音识别', 'asrAppId', 'asrTestBtn', '识别引擎', '断线自动回退本地识别']) {
    assert.ok(panel.includes(needle), `SettingsPanel 缺少内容: ${needle}`);
  }
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/tencentAsr.js')));
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/tencentAsr.d.ts')));
  assert.equal(DEFAULT_ASR_SETTINGS.engine, 'local');
});
