/**
 * 语音识别（ASR）设置模型、归一化、校验与本地持久化
 * 支持引擎：本地离线 / 腾讯云实时语音识别 / 云知声 MaaS 实时语音转写
 */

export const ASR_STORAGE_KEY = 'meeting-cockpit.asr.v1';

export const ASR_ENGINES = [
  { id: 'local', label: '本地离线 ASR', desc: '零上传 · 低延迟 · 默认引擎' },
  { id: 'tencent', label: '腾讯云 ASR', desc: '实时流式 · 大模型 · 高准确率' },
  { id: 'unisound', label: '云知声 ASR', desc: 'u2-asr 实时转写 · 多语种' },
];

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

/** 云知声 MaaS 实时语音转写模型（当前开放 u2-asr） */
export const UNISOUND_MODELS = [{ id: 'u2-asr', label: 'u2-asr · 实时语音转写', desc: '实时流式转写模型' }];

/** 云知声 MaaS 实时转写支持语种，取值与文档 language 字段一致 */
export const UNISOUND_LANGUAGES = [
  { id: 'zh-CN', label: '中文' },
  { id: 'en-US', label: '英语' },
  { id: 'ja-JP', label: '日语' },
  { id: 'ko-KR', label: '韩语' },
  { id: 'fr-FR', label: '法语' },
  { id: 'de-DE', label: '德语' },
  { id: 'es-MX', label: '西班牙语' },
  { id: 'ru-RU', label: '俄语' },
  { id: 'ar-SA', label: '阿拉伯语' },
  { id: 'pt-BR', label: '葡萄牙语' },
  { id: 'it-IT', label: '意大利语' },
  { id: 'th-TH', label: '泰语' },
  { id: 'vi-VN', label: '越南语' },
  { id: 'id-ID', label: '印尼语' },
  { id: 'tr-TR', label: '土耳其语' },
  { id: 'ms-MY', label: '马来语' },
  { id: 'km-KH', label: '高棉语' },
  { id: 'lo-LA', label: '老挝语' },
  { id: 'my-MM', label: '缅甸语' },
  { id: 'tl-PH', label: '菲律宾语' },
  { id: 'zh-CN-bo', label: '藏语' },
  { id: 'zh-CN-kk', label: '哈萨克语' },
  { id: 'zh-CN-mn', label: '蒙古语' },
  { id: 'zh-CN-ug', label: '维吾尔语' },
];

/** 云知声文档：以上语种不支持说话人分离（speaker_separate 必须为 false） */
export const UNISOUND_NO_DIARIZATION = ['zh-CN-bo', 'zh-CN-kk', 'zh-CN-mn', 'zh-CN-ug'];

/** 云知声文档：context / hotwords 仅 language 为 zh-CN / en-US 时支持 */
export const UNISOUND_ZH_EN_ONLY = ['zh-CN', 'en-US'];

const ENGINES = ['local', 'tencent', 'unisound'];

export const DEFAULT_ASR_SETTINGS = {
  engine: 'local', // 'local' | 'tencent' | 'unisound'
  /* 腾讯云 */
  appId: '',
  secretId: '',
  secretKey: '',
  region: 'ap-guangzhou',
  model: '16k_zh',
  hotwordId: '',
  customizationId: '',
  /* 云知声 MaaS */
  uniApiKey: '',
  uniModel: 'u2-asr',
  uniLanguage: 'zh-CN',
  uniContext: '',
  uniHotwords: '',
  uniPostProc: true,
  /* 通用转写开关 */
  punctuation: true,
  modalFilter: false,
  speakerDiarization: false,
  fallbackLocal: true,
  expireSeconds: 600,
  sampleRate: 16000,
};

/** 解析热词输入（逗号 / 顿号 / 分号 / 空白分隔），返回去空后的数组 */
export function parseUnisoundHotwords(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  return String(raw ?? '')
    .split(/[\s,，、;；]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * 计算单个热词占用的“单位数”：一个汉字计 1，连续英文/数字按 1 个英文单词计
 * 云知声要求每个热词不超过 5 个汉字或英文单词；无法归类的符号不计
 */
export function hotwordUnits(word) {
  let units = 0;
  let inLatin = false;
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i);
    const isCjk = (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
    if (isCjk) {
      units += 1;
      inLatin = false;
    } else if (/[A-Za-z0-9]/.test(word[i])) {
      if (!inLatin) units += 1;
      inLatin = true;
    } else {
      inLatin = false;
    }
  }
  return units;
}

export function normalizeAsrSettings(raw) {
  const out = { ...DEFAULT_ASR_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const str = (key) => (typeof raw[key] === 'string' ? raw[key].trim() : out[key]);

  out.engine = ENGINES.includes(raw.engine) ? raw.engine : 'local';

  out.appId = str('appId');
  out.secretId = str('secretId');
  out.secretKey = str('secretKey');
  out.region = ASR_REGIONS.some((r) => r.id === raw.region) ? raw.region : out.region;
  out.model = ASR_MODELS.some((m) => m.id === raw.model) ? raw.model : out.model;
  out.hotwordId = str('hotwordId');
  out.customizationId = str('customizationId');

  out.uniApiKey = str('uniApiKey');
  out.uniModel = UNISOUND_MODELS[0].id;
  out.uniLanguage = UNISOUND_LANGUAGES.some((l) => l.id === raw.uniLanguage) ? raw.uniLanguage : out.uniLanguage;
  out.uniContext = str('uniContext');
  if (typeof raw.uniHotwords === 'string') out.uniHotwords = raw.uniHotwords.trim();
  else if (Array.isArray(raw.uniHotwords)) out.uniHotwords = raw.uniHotwords.join(', ');
  out.uniPostProc = raw.uniPostProc !== false;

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
 * 校验当前引擎的必填凭证与能力约束
 * 返回 { ok, errors }；errors 的键与设置面板字段 data-field 对应
 */
export function validateAsrSettings(raw) {
  const s = normalizeAsrSettings(raw);
  const errors = {};

  if (s.engine === 'tencent') {
    if (!/^\d{6,12}$/.test(s.appId)) errors.appId = '请输入 6–12 位数字 AppID';
    if (!/^AKID[A-Za-z0-9]{10,40}$/.test(s.secretId)) errors.secretId = 'SecretId 通常以 AKID 开头';
    if (s.secretKey.length < 16) errors.secretKey = 'SecretKey 长度不足 16 位';
    if (s.hotwordId && !/^[A-Za-z0-9_-]{6,64}$/.test(s.hotwordId)) errors.hotwordId = '热词表 ID 格式不正确';
    if (s.customizationId && !/^[A-Za-z0-9_-]{6,64}$/.test(s.customizationId)) errors.customizationId = '自学习模型 ID 格式不正确';
  } else if (s.engine === 'unisound') {
    if (s.uniApiKey.length < 8) errors.uniApiKey = '请输入完整的 API Key';
    else if (/\s/.test(s.uniApiKey)) errors.uniApiKey = 'API Key 不能包含空格';

    if (s.speakerDiarization && UNISOUND_NO_DIARIZATION.includes(s.uniLanguage)) {
      errors.uniLanguage = '该语种不支持说话人分离，请关闭或更换语种';
    }

    const zhEnOnly = !UNISOUND_ZH_EN_ONLY.includes(s.uniLanguage);
    if (s.uniContext.length > 500) errors.uniContext = '上下文提示最多 500 字';
    else if (zhEnOnly && s.uniContext) errors.uniContext = '上下文提示仅支持中文 / 英语语种';

    const hotwords = parseUnisoundHotwords(s.uniHotwords);
    if (hotwords.length > 500) errors.uniHotwords = '热词最多 500 条';
    else if (hotwords.some((w) => hotwordUnits(w) > 5)) errors.uniHotwords = '单个热词不超过 5 个汉字或英文单词';
    else if (zhEnOnly && hotwords.length) errors.uniHotwords = '热词仅支持中文 / 英语语种';
  }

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
