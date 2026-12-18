/**
 * 云知声 MaaS 实时语音转写（a2t_realtime）接入模块
 * 文档：https://maas.unisound.com/docs/guide/speech/realtime-asr
 *   连接：wss://maas-api.unisound.com/v2/audio/asr/realtime?model=u2-asr（可选 trace_id）
 *   鉴权：握手请求头 Authorization: Bearer {API_KEY}（由原生层 / 注入的 connect 传入；浏览器 WebSocket 无法自定义请求头）
 *   流程：start(JSON) → 二进制 PCM 帧 → end(JSON)；服务端推送 variable / fixed，end=true 结束
 *   音频：16 kHz / 16-bit / 单声道 PCM；长连接可发送 {"type":"heartbeat"} 刷新空闲计时
 */
import { normalizeAsrSettings, parseUnisoundHotwords, validateAsrSettings } from './asrSettings.js';

export const UNISOUND_ASR_HOST = 'maas-api.unisound.com';
export const UNISOUND_REALTIME_PATH = '/v2/audio/asr/realtime';

/** 云知声业务错误码提示（网关握手失败返回 HTTP 401 / 429，不走 ResultVO） */
export const UNISOUND_ERROR_HINTS = {
  100001: '鉴权或 start 参数校验失败',
  203001: '参数错误',
  203002: '连接空闲超时',
  203003: '服务内部错误，请稍后重试',
  203004: '处理错误，请稍后重试',
  203005: '音频解码失败，请检查 PCM 格式',
};

/**
 * 生成实时转写 WebSocket 地址（model 必填，trace_id 选填；未传时由网关生成并作为会话 sid）
 */
export function buildUnisoundRealtimeUrl(raw, options = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'unisound' });
  const params = [`model=${encodeURIComponent(s.uniModel)}`];
  if (options.traceId) params.push(`trace_id=${encodeURIComponent(String(options.traceId))}`);
  return `wss://${UNISOUND_ASR_HOST}${UNISOUND_REALTIME_PATH}?${params.join('&')}`;
}

/** 握手请求头：Authorization: Bearer {API_KEY} */
export function buildUnisoundAuthHeaders(raw) {
  const s = normalizeAsrSettings(raw);
  return { Authorization: `Bearer ${s.uniApiKey}` };
}

/**
 * 构造 start 文本帧：业务参数位于 data 对象，布尔字段传字符串 "true" / "false"
 */
export function buildUnisoundStartFrame(raw) {
  const s = normalizeAsrSettings({ ...raw, engine: 'unisound' });
  const data = {
    format: 'pcm',
    sample: '16k',
    variable: 'true',
    punctuation: s.punctuation ? 'true' : 'false',
    post_proc: s.uniPostProc ? 'true' : 'false',
    speaker_separate: s.speakerDiarization ? 'true' : 'false',
    language: s.uniLanguage,
  };
  if (s.uniContext) data.context = s.uniContext;
  const hotwords = parseUnisoundHotwords(s.uniHotwords);
  if (hotwords.length) data.hotwords = hotwords;
  return { type: 'start', data };
}

/**
 * 解析服务端 ResultVO：返回 null 表示非识别消息；返回 { error, code } 表示业务错误
 */
export function parseUnisoundAsrResponse(data) {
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

  const base = msg.base_resp && typeof msg.base_resp === 'object' ? msg.base_resp : {};
  const code = Number(base.status_code ?? 0);
  if (code !== 0) {
    const hint = UNISOUND_ERROR_HINTS[code];
    const detail = String(base.status_msg ?? '').trim();
    const error = hint ? `${hint}${detail ? `（${detail}）` : ''}` : detail || `云知声 ASR 错误码 ${code}`;
    return { error, code };
  }

  const type = msg.type === 'variable' ? 'variable' : msg.type === 'fixed' ? 'fixed' : '';
  if (!type && !('end' in msg)) return null;

  return {
    sid: String(msg.sid ?? ''),
    type,
    text: typeof msg.text === 'string' ? msg.text.trim() : '',
    isFinal: type === 'fixed',
    end: msg.end === true,
    language: typeof msg.language === 'string' ? msg.language : '',
    startTime: msg.start_time == null ? null : Number(msg.start_time),
    endTime: msg.end_time == null ? null : Number(msg.end_time),
    speaker: msg.speaker == null ? null : String(msg.speaker),
    rmsEnergy: typeof msg.rms_energy === 'number' ? msg.rms_energy : null,
  };
}

/**
 * 探测云知声实时转写连通性
 * options.connect(url, headers) 返回 WebSocket 兼容对象（桌面端由原生层注入，测试可注入 Fake）
 * 未提供 connect 时返回 { ok:true, verified:false, mode:'preflight' }：仅完成配置与协议预检
 * （浏览器 WebSocket 无法携带 Authorization 请求头，真实握手需原生层完成）
 */
export async function probeUnisoundAsr(raw, options = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'unisound' });
  const { ok, errors } = validateAsrSettings(s);
  if (!ok) {
    return { ok: false, fieldErrors: errors, error: '请先补全并修正云知声配置' };
  }
  const url = buildUnisoundRealtimeUrl(s, options);
  const headers = buildUnisoundAuthHeaders(s);
  const connect = options.connect;
  if (typeof connect !== 'function') {
    return { ok: true, verified: false, mode: 'preflight', url };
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
      ws = connect(url, headers);
    } catch (e) {
      finish({ ok: false, error: e.message || '无法创建 WebSocket 连接' });
      return;
    }
    timer = setTimeout(() => {
      finish({ ok: false, error: `连接超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络或 API Key 权限` });
    }, timeoutMs);
    ws.onopen = () => finish({ ok: true, verified: true, latencyMs: Math.max(1, now() - startedAt), url });
    ws.onerror = () =>
      finish({ ok: false, error: '连接失败：请检查 API Key 是否正确、网络是否可达 maas-api.unisound.com' });
    ws.onclose = (ev) => {
      if (!settled) finish({ ok: false, error: `连接被关闭（${(ev && ev.code) || '未知'}），鉴权未通过或服务端拒绝` });
    };
  });
}

/**
 * 创建云知声实时转写会话
 * deps.connect(url, headers) 优先（原生层带 Bearer 头建连）；否则回退到 deps.WebSocket / 全局 WebSocket（无法携带鉴权头，仅供本地联调）
 */
export async function createUnisoundAsrClient(raw, handlers = {}, deps = {}) {
  const s = normalizeAsrSettings({ ...raw, engine: 'unisound' });
  const { ok, errors } = validateAsrSettings(s);
  if (!ok) {
    const err = new Error(Object.values(errors)[0] || '云知声 ASR 配置不完整');
    err.fieldErrors = errors;
    throw err;
  }
  const url = buildUnisoundRealtimeUrl(s, deps);
  const headers = buildUnisoundAuthHeaders(s);

  let ws;
  if (typeof deps.connect === 'function') {
    ws = deps.connect(url, headers);
  } else {
    const WSImpl = deps.WebSocket || globalThis.WebSocket;
    if (!WSImpl) throw new Error('当前环境不支持 WebSocket');
    ws = new WSImpl(url);
  }
  ws.binaryType = 'arraybuffer';

  let started = false;
  const isOpen = () => ws.readyState === 1;

  ws.onopen = () => {
    // start 之前发送的音频会被服务端丢弃：连接建立后先发 start，再允许推流
    if (isOpen()) ws.send(JSON.stringify(buildUnisoundStartFrame(s)));
    started = true;
    if (handlers.onOpen) handlers.onOpen();
  };
  ws.onmessage = (event) => {
    const parsed = parseUnisoundAsrResponse(typeof event.data === 'string' ? event.data : String(event.data));
    if (!parsed) return;
    if (parsed.error) {
      if (handlers.onError) handlers.onError(new Error(parsed.error));
      return;
    }
    if (parsed.text && handlers.onResult) handlers.onResult(parsed);
    if (parsed.end && handlers.onEnd) handlers.onEnd(parsed);
  };
  ws.onerror = () => handlers.onError && handlers.onError(new Error('云端 ASR 连接异常'));
  ws.onclose = (ev) => handlers.onClose && handlers.onClose((ev && ev.code) || 0);

  return {
    url,
    headers,
    socket: ws,
    sendPcm(int16) {
      if (!started || !isOpen()) return false;
      const buf =
        int16 instanceof ArrayBuffer
          ? int16
          : int16.buffer.slice(int16.byteOffset, int16.byteOffset + int16.byteLength);
      ws.send(buf);
      return true;
    },
    end() {
      if (isOpen()) ws.send(JSON.stringify({ type: 'end' }));
    },
    heartbeat() {
      if (isOpen()) ws.send(JSON.stringify({ type: 'heartbeat' }));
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
