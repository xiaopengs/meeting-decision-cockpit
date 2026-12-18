/**
 * 腾讯云实时语音识别（ASR）接入模块
 * 协议：实时语音识别 WebSocket v2
 *   wss://asr.cloud.tencent.com/asr/v2/{appId}?{sorted params}&signature={urlencoded}
 * 鉴权：Base64(HMAC-SHA1(SecretKey, "asr.cloud.tencent.com/asr/v2/{appId}?{sorted params}"))
 * 音频：16kHz / 16-bit / 单声道 PCM，二进制帧发送，结束时发送 {"type":"end"}
 *
 * 设置模型（含腾讯云 / 云知声配置项与校验）位于 ./asrSettings.js，此处透传导出以保持兼容。
 */
import { normalizeAsrSettings, validateAsrSettings } from './asrSettings.js';

export {
  ASR_ENGINES,
  ASR_MODELS,
  ASR_REGIONS,
  ASR_STORAGE_KEY,
  DEFAULT_ASR_SETTINGS,
  UNISOUND_LANGUAGES,
  UNISOUND_MODELS,
  UNISOUND_NO_DIARIZATION,
  UNISOUND_ZH_EN_ONLY,
  hotwordUnits,
  loadAsrSettings,
  normalizeAsrSettings,
  parseUnisoundHotwords,
  saveAsrSettings,
  validateAsrSettings,
} from './asrSettings.js';

export const TENCENT_ASR_HOST = 'asr.cloud.tencent.com';

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function hmacSha1Base64(secretKey, message) {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('当前环境缺少 WebCrypto，无法生成腾讯云签名');
  }
  const enc = new TextEncoder();
  const key = await cryptoObj.subtle.importKey(
    'raw',
    enc.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sig = await cryptoObj.subtle.sign('HMAC', key, enc.encode(message));
  return bytesToBase64(new Uint8Array(sig));
}

function randomUuid() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 生成带签名的实时语音识别 WebSocket 地址
 * 时间戳 / 随机数 / voice_id 可注入，便于测试与复用
 */
export async function buildTencentRealtimeUrl(raw, options = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'tencent' });
  const { ok, errors } = validateAsrSettings(s);
  if (!ok) {
    const err = new Error(Object.values(errors)[0] || '腾讯云 ASR 配置不完整');
    err.fieldErrors = errors;
    throw err;
  }
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const expired = options.expired ?? timestamp + s.expireSeconds;
  const nonce = options.nonce ?? Math.floor(100000 + Math.random() * 900000);
  const voiceId = options.voiceId ?? randomUuid();

  const params = {
    engine_model_type: s.model,
    expired: String(expired),
    needvad: '1',
    nonce: String(nonce),
    secretid: s.secretId,
    timestamp: String(timestamp),
    voice_format: '1',
    voice_id: voiceId,
    filter_punc: s.punctuation ? '0' : '1',
  };
  if (s.modalFilter) params.filter_modal = '1';
  if (s.speakerDiarization) params.speaker_diarization = '1';
  if (s.hotwordId) params.hotword_id = s.hotwordId;
  if (s.customizationId) params.customization_id = s.customizationId;

  const query = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  const signStr = `${TENCENT_ASR_HOST}/asr/v2/${s.appId}?${query}`;
  const signature = await hmacSha1Base64(s.secretKey, signStr);
  return `wss://${TENCENT_ASR_HOST}/asr/v2/${s.appId}?${query}&signature=${encodeURIComponent(signature)}`;
}

/**
 * 解析腾讯云实时语音识别返回的 JSON 消息
 * 返回 null 表示非识别消息；返回 { error } 表示云端错误
 */
export function parseTencentAsrResponse(data) {
  if (data === null || data === undefined) return null;
  let msg = data;
  if (typeof data === 'string') {
    try {
      msg = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== 'object') return null;
  if (typeof msg.code === 'number' && msg.code !== 0) {
    return { error: msg.message || `腾讯云 ASR 错误码 ${msg.code}`, code: msg.code };
  }
  let r = msg.result;
  if (typeof r === 'string') {
    try {
      r = JSON.parse(r);
    } catch {
      r = null;
    }
  }
  const streamEnd = msg.final === 1;
  if (!r || typeof r !== 'object') {
    if (typeof msg.message === 'string' && /error|fail|失败/i.test(msg.message)) {
      return { error: msg.message };
    }
    return streamEnd ? { text: '', sliceType: 2, index: 0, startTime: 0, endTime: 0, isFinal: true, streamEnd: true } : null;
  }
  const sliceType = Number(r.slice_type ?? 2);
  const text = String(r.voice_text_str ?? '').trim();
  return {
    text,
    sliceType,
    index: Number(r.index ?? 0),
    startTime: Number(r.start_time ?? 0),
    endTime: Number(r.end_time ?? 0),
    isFinal: sliceType === 2,
    streamEnd,
  };
}

/**
 * 探测腾讯云实时 ASR 连通性：握手成功即返回延迟；超时 / 鉴权失败返回错误信息
 */
export async function probeTencentAsr(raw, options = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'tencent' });
  const { ok, errors } = validateAsrSettings(s);
  if (!ok) {
    return { ok: false, fieldErrors: errors, error: '请先补全并修正腾讯云凭证' };
  }
  const WSImpl = options.WebSocket || globalThis.WebSocket;
  if (!WSImpl) return { ok: false, error: '当前环境不支持 WebSocket' };

  let url;
  try {
    url = await buildTencentRealtimeUrl(s, options);
  } catch (e) {
    return { ok: false, error: e.message || '生成签名失败' };
  }

  const now = options.now || (() => Date.now());
  const startedAt = now();
  const timeoutMs = options.timeoutMs ?? 5000;
  return new Promise((resolve) => {
    let settled = false;
    let ws = null;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        if (ws) ws.close();
      } catch {
        // ignore
      }
      resolve(result);
    };
    try {
      ws = new WSImpl(url);
    } catch (e) {
      finish({ ok: false, error: e.message || '无法创建 WebSocket 连接' });
      return;
    }
    timer = setTimeout(() => {
      finish({ ok: false, error: `连接超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络或密钥权限` });
    }, timeoutMs);
    ws.onopen = () => finish({ ok: true, latencyMs: Math.max(1, now() - startedAt), url });
    ws.onerror = () => finish({ ok: false, error: '连接失败：请检查 AppID / SecretId / SecretKey 是否正确' });
    ws.onclose = (ev) => {
      if (!settled) finish({ ok: false, error: `连接被关闭（${(ev && ev.code) || '未知'}）` });
    };
  });
}

/**
 * 创建实时转写会话：发送 16kHz PCM 二进制帧，接收识别结果与服务端定稿
 */
export async function createTencentAsrClient(raw, handlers = {}, deps = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'tencent' });
  const WSImpl = deps.WebSocket || globalThis.WebSocket;
  if (!WSImpl) throw new Error('当前环境不支持 WebSocket');
  const url = await buildTencentRealtimeUrl(s, deps);
  const ws = new WSImpl(url);
  ws.binaryType = 'arraybuffer';

  ws.onopen = () => handlers.onOpen && handlers.onOpen();
  ws.onmessage = (event) => {
    const parsed = parseTencentAsrResponse(typeof event.data === 'string' ? event.data : String(event.data));
    if (!parsed) return;
    if (parsed.error) {
      if (handlers.onError) handlers.onError(new Error(parsed.error));
      return;
    }
    if (parsed.text && handlers.onResult) handlers.onResult(parsed);
    if (parsed.streamEnd && handlers.onEnd) handlers.onEnd(parsed);
  };
  ws.onerror = () => handlers.onError && handlers.onError(new Error('云端 ASR 连接异常'));
  ws.onclose = (ev) => handlers.onClose && handlers.onClose((ev && ev.code) || 0);

  const isOpen = () => ws.readyState === 1;
  return {
    url,
    socket: ws,
    sendPcm(int16) {
      if (!isOpen()) return false;
      const buf = int16 instanceof ArrayBuffer
        ? int16
        : int16.buffer.slice(int16.byteOffset, int16.byteOffset + int16.byteLength);
      ws.send(buf);
      return true;
    },
    end() {
      if (isOpen()) ws.send(JSON.stringify({ type: 'end' }));
    },
    close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}
