import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hotwordUnits,
  normalizeAsrSettings,
  parseUnisoundHotwords,
  validateAsrSettings,
} from '../src/core/asrSettings.js';
import {
  UNISOUND_ERROR_HINTS,
  buildUnisoundAuthHeaders,
  buildUnisoundRealtimeUrl,
  buildUnisoundStartFrame,
  createUnisoundAsrClient,
  parseUnisoundAsrResponse,
  probeUnisoundAsr,
} from '../src/core/unisoundAsr.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

const VALID_UNI = {
  engine: 'unisound',
  uniApiKey: 'uni_demo_key_0123456789abcdef',
  uniModel: 'u2-asr',
  uniLanguage: 'zh-CN',
  uniContext: '产品名称是小云助手',
  uniHotwords: '小云, 转写, ERP',
  uniPostProc: true,
  punctuation: true,
  speakerDiarization: false,
  fallbackLocal: true,
};

class FakeSocket {
  static instances = [];
  constructor() {
    this.readyState = 1;
    this.binaryType = '';
    this.sent = [];
    this.closed = false;
    FakeSocket.instances.push(this);
  }
  send(data) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
}

test('云知声设置：归一化保留 unisound 引擎、数组热词转字符串、非法语种回退 zh-CN', () => {
  const s = normalizeAsrSettings({
    engine: 'unisound',
    uniApiKey: '  key_12345678  ',
    uniModel: 'other-model',
    uniLanguage: 'xx-XX',
    uniHotwords: ['小云', '转写'],
    uniPostProc: false,
  });
  assert.equal(s.engine, 'unisound');
  assert.equal(s.uniApiKey, 'key_12345678');
  assert.equal(s.uniModel, 'u2-asr');
  assert.equal(s.uniLanguage, 'zh-CN');
  assert.equal(s.uniHotwords, '小云, 转写');
  assert.equal(s.uniPostProc, false);
  assert.equal(normalizeAsrSettings(null).uniPostProc, true);
});

test('云知声热词：分隔符解析与“5 个汉字或英文单词”计数', () => {
  assert.deepEqual(parseUnisoundHotwords('小云, 转写、ERP；Q3  ERP'), ['小云', '转写', 'ERP', 'Q3', 'ERP']);
  assert.deepEqual(parseUnisoundHotwords(''), []);
  assert.equal(hotwordUnits('小云'), 2);
  assert.equal(hotwordUnits('ERP实施'), 3); // 1 个英文单词 + 2 个汉字
  assert.equal(hotwordUnits('智能体'), 3);
  assert.equal(hotwordUnits('这是一个超过五个字的热词'), 12);
});

test('云知声校验：API Key、上下文长度、热词上限、语种与说话人分离约束', () => {
  assert.equal(validateAsrSettings(VALID_UNI).ok, true);
  assert.equal(validateAsrSettings({ engine: 'local' }).ok, true);

  const missing = validateAsrSettings({ engine: 'unisound' });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.uniApiKey);

  const shortKey = validateAsrSettings({ ...VALID_UNI, uniApiKey: 'short' });
  assert.ok(shortKey.errors.uniApiKey);
  const spaceKey = validateAsrSettings({ ...VALID_UNI, uniApiKey: 'uni demo key 123456' });
  assert.match(spaceKey.errors.uniApiKey, /空格/);

  const longCtx = validateAsrSettings({ ...VALID_UNI, uniContext: '字'.repeat(501) });
  assert.ok(longCtx.errors.uniContext);

  const badHotword = validateAsrSettings({ ...VALID_UNI, uniHotwords: '小云, 这是一个超过五个字的热词' });
  assert.match(badHotword.errors.uniHotwords, /不超过 5 个/);
  const okHotword = validateAsrSettings({ ...VALID_UNI, uniHotwords: '小云, ERP实施, Q3' });
  assert.equal(okHotword.ok, true);

  const tooMany = validateAsrSettings({
    ...VALID_UNI,
    uniHotwords: Array.from({ length: 501 }, (_, i) => `w${i}`).join(','),
  });
  assert.match(tooMany.errors.uniHotwords, /最多 500 条/);

  // 藏语等语种不支持说话人分离
  const noDiar = validateAsrSettings({ ...VALID_UNI, uniLanguage: 'zh-CN-bo', speakerDiarization: true, uniContext: '', uniHotwords: '' });
  assert.match(noDiar.errors.uniLanguage, /不支持说话人分离/);

  // context / hotwords 仅支持 zh-CN / en-US
  const jaCtx = validateAsrSettings({ ...VALID_UNI, uniLanguage: 'ja-JP' });
  assert.ok(jaCtx.errors.uniContext);
  assert.ok(jaCtx.errors.uniHotwords);
  const jaPlain = validateAsrSettings({ ...VALID_UNI, uniLanguage: 'ja-JP', uniContext: '', uniHotwords: '' });
  assert.equal(jaPlain.ok, true);
});

test('云知声协议：URL、Bearer 鉴权头与 start 帧（布尔字段传字符串）', () => {
  const url = buildUnisoundRealtimeUrl(VALID_UNI);
  assert.equal(url, 'wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr');
  assert.equal(
    buildUnisoundRealtimeUrl(VALID_UNI, { traceId: 'trace_001' }),
    'wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr&trace_id=trace_001'
  );

  assert.deepEqual(buildUnisoundAuthHeaders(VALID_UNI), {
    Authorization: 'Bearer uni_demo_key_0123456789abcdef',
  });

  const frame = buildUnisoundStartFrame({
    ...VALID_UNI,
    punctuation: false,
    uniPostProc: false,
    speakerDiarization: true,
    uniLanguage: 'en-US',
  });
  assert.equal(frame.type, 'start');
  assert.deepEqual(frame.data, {
    format: 'pcm',
    sample: '16k',
    variable: 'true',
    punctuation: 'false',
    post_proc: 'false',
    speaker_separate: 'true',
    language: 'en-US',
    context: '产品名称是小云助手',
    hotwords: ['小云', '转写', 'ERP'],
  });

  const minimal = buildUnisoundStartFrame({ ...VALID_UNI, uniContext: '', uniHotwords: '' });
  assert.equal('context' in minimal.data, false);
  assert.equal('hotwords' in minimal.data, false);
});

test('云知声响应解析：variable / fixed / end / 业务错误码 / 非识别消息', () => {
  const inter = parseUnisoundAsrResponse(
    JSON.stringify({
      base_resp: { status_code: 0, status_msg: 'success' },
      sid: 'sid-1',
      type: 'variable',
      text: '你好',
      start_time: null,
      end_time: null,
      end: false,
    })
  );
  assert.equal(inter.text, '你好');
  assert.equal(inter.isFinal, false);
  assert.equal(inter.type, 'variable');
  assert.equal(inter.end, false);
  assert.equal(inter.startTime, null);
  assert.equal(inter.sid, 'sid-1');

  const fixed = parseUnisoundAsrResponse({
    base_resp: { status_code: 0, status_msg: 'success' },
    type: 'fixed',
    text: '你好世界',
    start_time: 0,
    end_time: 1200,
    language: 'zh-CN',
    speaker: '1',
    end: false,
  });
  assert.equal(fixed.isFinal, true);
  assert.equal(fixed.startTime, 0);
  assert.equal(fixed.endTime, 1200);
  assert.equal(fixed.language, 'zh-CN');
  assert.equal(fixed.speaker, '1');

  const endFrame = parseUnisoundAsrResponse(
    JSON.stringify({
      base_resp: { status_code: 0, status_msg: 'success' },
      type: 'fixed',
      text: '',
      language: '',
      end: true,
    })
  );
  assert.equal(endFrame.end, true);
  assert.equal(endFrame.text, '');

  const err = parseUnisoundAsrResponse({ base_resp: { status_code: 203005, status_msg: 'decode error: bad pcm' }, end: true });
  assert.equal(err.code, 203005);
  assert.match(err.error, /音频解码失败/);
  assert.match(UNISOUND_ERROR_HINTS[203001], /参数错误/);

  assert.equal(parseUnisoundAsrResponse('not-json'), null);
  assert.equal(parseUnisoundAsrResponse('{"foo":1}'), null);
  assert.equal(parseUnisoundAsrResponse(null), null);
});

test('probeUnisoundAsr: 无原生 transport 时返回预检结果；注入 connect 后返回真实握手延迟/错误/超时', async () => {
  const preflight = await probeUnisoundAsr(VALID_UNI);
  assert.equal(preflight.ok, true);
  assert.equal(preflight.verified, false);
  assert.equal(preflight.mode, 'preflight');
  assert.equal(preflight.url, 'wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr');

  let seen = null;
  const ok = await probeUnisoundAsr(VALID_UNI, {
    connect: (url, headers) => {
      seen = { url, headers };
      const s = new FakeSocket();
      setTimeout(() => s.onopen && s.onopen(), 1);
      return s;
    },
    timeoutMs: 500,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.verified, true);
  assert.ok(ok.latencyMs >= 1);
  assert.equal(seen.url, preflight.url);
  assert.equal(seen.headers.Authorization, 'Bearer uni_demo_key_0123456789abcdef');

  const failed = await probeUnisoundAsr(VALID_UNI, {
    connect: () => {
      const s = new FakeSocket();
      setTimeout(() => s.onerror && s.onerror(new Error('401')), 1);
      return s;
    },
    timeoutMs: 500,
  });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /连接失败/);

  const timedOut = await probeUnisoundAsr(VALID_UNI, { connect: () => new FakeSocket(), timeoutMs: 25 });
  assert.equal(timedOut.ok, false);
  assert.match(timedOut.error, /超时/);

  const invalid = await probeUnisoundAsr({ engine: 'unisound' });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.fieldErrors.uniApiKey);
});

test('createUnisoundAsrClient: 建连后先发 start 帧，再发送 PCM 二进制帧 / end / heartbeat，并回传识别结果', async () => {
  FakeSocket.instances = [];
  let connectArgs = null;
  const results = [];
  const errors = [];
  const client = await createUnisoundAsrClient(
    VALID_UNI,
    { onResult: (r) => results.push(r), onError: (e) => errors.push(e) },
    {
      connect: (url, headers) => {
        connectArgs = { url, headers };
        return new FakeSocket();
      },
    }
  );
  const sock = FakeSocket.instances[0];
  assert.equal(client.socket, sock);
  assert.equal(connectArgs.url, 'wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr');
  assert.equal(connectArgs.headers.Authorization, 'Bearer uni_demo_key_0123456789abcdef');

  // start 之前不允许推流
  assert.equal(client.sendPcm(new Int16Array([1, 2])), false);

  sock.onopen();
  assert.equal(sock.sent[0], JSON.stringify(buildUnisoundStartFrame(VALID_UNI)));
  assert.equal(JSON.parse(sock.sent[0]).type, 'start');

  assert.equal(client.sendPcm(new Int16Array([1, 2, 3]).subarray(1)), true);
  assert.ok(sock.sent[1] instanceof ArrayBuffer);
  assert.equal(sock.sent[1].byteLength, 4);

  client.heartbeat();
  assert.equal(sock.sent[2], '{"type":"heartbeat"}');

  client.end();
  assert.equal(sock.sent[3], '{"type":"end"}');

  sock.onmessage({ data: '{"base_resp":{"status_code":0},"type":"variable","text":"你好","end":false}' });
  sock.onmessage({ data: '{"base_resp":{"status_code":0},"type":"fixed","text":"你好世界","start_time":0,"end_time":1200,"end":false}' });
  sock.onmessage({ data: '{"base_resp":{"status_code":0},"type":"fixed","text":"","end":true}' });
  sock.onmessage({ data: '{"base_resp":{"status_code":100001,"status_msg":"auth failed"},"end":true}' });
  assert.equal(results.length, 2);
  assert.equal(results[0].text, '你好');
  assert.equal(results[0].isFinal, false);
  assert.equal(results[1].text, '你好世界');
  assert.equal(results[1].isFinal, true);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /鉴权或 start 参数校验失败/);

  client.close();
  assert.equal(sock.closed, true);
  assert.equal(client.sendPcm(new Int16Array([1])), false);
});

test('Project Integrity: 原型与 React 工程均包含实时字幕、观点立场与云知声 ASR 接入', () => {
  const protoHtml = fs.readFileSync(path.join(projectRoot, 'prototype/meeting_decision_cockpit.html'), 'utf-8');
  for (const needle of ['实时字幕', 'liveModeSeg', 'subList', '观点立场矩阵', 'stanceMatrix', '云知声语音识别', 'asrUniKey', 'uniTestBtn']) {
    assert.ok(protoHtml.includes(needle), `原型缺少内容: ${needle}`);
  }
  const panel = fs.readFileSync(path.join(projectRoot, 'src/cockpit/SettingsPanel.tsx'), 'utf-8');
  for (const needle of ['云知声语音识别', 'uniApiKey', 'uniHotwords', 'uniTestBtn', 'u2-asr']) {
    assert.ok(panel.includes(needle), `SettingsPanel 缺少内容: ${needle}`);
  }
  const live = fs.readFileSync(path.join(projectRoot, 'src/cockpit/LivePanel.tsx'), 'utf-8');
  for (const needle of ['实时字幕', 'subList', 'subNow']) {
    assert.ok(live.includes(needle), `LivePanel 缺少内容: ${needle}`);
  }
  const stance = fs.readFileSync(path.join(projectRoot, 'src/cockpit/StancePanel.tsx'), 'utf-8');
  for (const needle of ['观点立场', '问题讨论点与各方立场矩阵', 'stMatrix', '--st-cols', '应对建议', 'empty']) {
    assert.ok(stance.includes(needle), `StancePanel 缺少内容: ${needle}`);
  }
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/unisoundAsr.js')));
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/unisoundAsr.d.ts')));
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/asrSettings.js')));
  assert.ok(fs.existsSync(path.join(projectRoot, 'src/core/asrSettings.d.ts')));
});
