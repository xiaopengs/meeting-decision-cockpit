/**
 * 腾讯云实时语音识别（ASR）接入模块
 * 协议：实时语音识别 WebSocket v2
 *   wss://asr.cloud.tencent.com/asr/v2/{appId}?{sorted params}&signature={urlencoded}
 * 鉴权：Base64(HMAC-SHA1(SecretKey, "asr.cloud.tencent.com/asr/v2/{appId}?{sorted params}"))
 * 音频：16kHz / 16-bit / 单声道 PCM，二进制帧发送，结束时发送 {"type":"end"}
 */

export const TENCENT_ASR_HOST = 'asr.cloud.tencent.com';
export const ASR_STORAGE_KEY = 'meeting-cockpit.asr.v1';

export const ASR_MODELS = [
  { id: '16k_zh', label: '中文普通话 · 通用', desc: '标准实时模型，延迟低' },
  { id: '16k_zh_large', label: '普方英 · 大模型', desc: '复杂噪声环境识别更稳' },
  { id: '16k_zh_en', label: '中英混合 · 通用', desc: '中英混说场景' },
  { id: '16k_en', label: '英语 · 通用', desc: '英文会议场景' },
];

export const ASR_REGIONS = [
  { id: 'ap-guangzhou', label: '广州' },
  { id: 'ap-shanghai', label: '上海' },
  { id: 'ap-beijing', label: '北京' },
];

export const DEFAULT_ASR_SETTINGS = {
  engine: 'local', // 'local' | 'tencent'
  appId: '',
  secretId: '',
  secretKey: '',
  region: 'ap-guangzhou',
  model: '16k_zh',
  hotwordId: '',
  customizationId: '',
  punctuation: true,
  modalFilter: false,
  speakerDiarization: false,
  fallbackLocal: true,
  expireSeconds: 600,
  sampleRate: 16000,
};

export function normalizeAsrSettings(raw) {
  const out = { ...DEFAULT_ASR_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const str = (key) => (typeof raw[key] === 'string' ? raw[key].trim() : out[key]);
  out.engine = raw.engine === 'tencent' ? 'tencent' : 'local';
  out.appId = str('appId');
  out.secretId = str('secretId');
  out.secretKey = str('secretKey');
  out.region = ASR_REGIONS.some((r) => r.id === raw.region) ? raw.region : out.region;
  out.model = ASR_MODELS.some((m) => m.id === raw.model) ? raw.model : out.model;
  out.hotwordId = str('hotwordId');
  out.customizationId = str('customizationId');
  out.punctuation = raw.punctuation !== false;
  out.modalFilter = raw.modalFilter === true;
  out.speakerDiarization = raw.speakerDiarization === true;
  out.fallbackLocal = raw.fallbackLocal !== false;
  const expire = Number(raw.expireSeconds);
  out.expireSeconds = Number.isFinite(expire) && expire >= 60 && expire <= 86400 ? Math.round(expire) : out.expireSeconds;
  out.sampleRate = 16000;
  return out;
}

/**
 * 校验腾讯云 ASR 必填凭证与可选资源 ID
 * 返回 { ok, errors: { appId?, secretId?, secretKey?, hotwordId?, customizationId? } }
 */
export function validateAsrSettings(raw) {
  const s = normalizeAsrSettings(raw);
  const errors = {};
  if (s.engine !== 'tencent') return { ok: true, errors };
  if (!/^\d{6,12}$/.test(s.appId)) errors.appId = '请输入 6–12 位数字 AppID';
  if (!/^AKID[A-Za-z0-9]{10,40}$/.test(s.secretId)) errors.secretId = 'SecretId 通常以 AKID 开头';
  if (s.secretKey.length < 16) errors.secretKey = 'SecretKey 长度不足 16 位';
  if (s.hotwordId && !/^[A-Za-z0-9_-]{6,64}$/.test(s.hotwordId)) errors.hotwordId = '热词表 ID 格式不正确';
  if (s.customizationId && !/^[A-Za-z0-9_-]{6,64}$/.test(s.customizationId)) errors.customizationId = '自学习模型 ID 格式不正确';
  return { ok: Object.keys(errors).length === 0, errors };
}

export function loadAsrSettings(storage) {
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (!store) return normalizeAsrSettings(null);
  try {
    return normalizeAsrSettings(JSON.parse(store.getItem(ASR_STORAGE_KEY) || 'null'));
  } catch {
    return normalizeAsrSettings(null);
  }
}

export function saveAsrSettings(raw, storage) {
  const clean = normalizeAsrSettings(raw);
  const store = storage !== undefined ? storage : typeof localStorage !== 'undefined' ? localStorage : null;
  if (store) {
    try {
      store.setItem(ASR_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // 存储不可用时静默降级，仅本次会话生效
    }
  }
  return clean;
}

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
