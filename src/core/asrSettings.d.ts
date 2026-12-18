export type AsrEngine = 'local' | 'tencent' | 'unisound';

export interface AsrSettings {
  engine: AsrEngine;
  /* 腾讯云 */
  appId: string;
  secretId: string;
  secretKey: string;
  region: string;
  model: string;
  hotwordId: string;
  customizationId: string;
  /* 云知声 MaaS */
  uniApiKey: string;
  uniModel: string;
  uniLanguage: string;
  uniContext: string;
  uniHotwords: string;
  uniPostProc: boolean;
  /* 通用 */
  punctuation: boolean;
  modalFilter: boolean;
  speakerDiarization: boolean;
  fallbackLocal: boolean;
  expireSeconds: number;
  sampleRate: number;
}

export interface AsrFieldErrors {
  appId?: string;
  secretId?: string;
  secretKey?: string;
  hotwordId?: string;
  customizationId?: string;
  uniApiKey?: string;
  uniLanguage?: string;
  uniContext?: string;
  uniHotwords?: string;
}

export interface AsrValidationResult {
  ok: boolean;
  errors: AsrFieldErrors;
}

export interface AsrModelOption {
  id: string;
  label: string;
  desc: string;
}

export interface AsrRegionOption {
  id: string;
  label: string;
}

export interface AsrEngineOption {
  id: AsrEngine;
  label: string;
  desc: string;
}

export interface AsrLanguageOption {
  id: string;
  label: string;
}

export const ASR_STORAGE_KEY: string;
export const ASR_ENGINES: AsrEngineOption[];
export const ASR_MODELS: AsrModelOption[];
export const ASR_REGIONS: AsrRegionOption[];
export const UNISOUND_MODELS: AsrModelOption[];
export const UNISOUND_LANGUAGES: AsrLanguageOption[];
export const UNISOUND_NO_DIARIZATION: string[];
export const UNISOUND_ZH_EN_ONLY: string[];
export const DEFAULT_ASR_SETTINGS: AsrSettings;

export function parseUnisoundHotwords(raw: unknown): string[];
export function hotwordUnits(word: string): number;
export function normalizeAsrSettings(raw: unknown): AsrSettings;
export function validateAsrSettings(raw: unknown): AsrValidationResult;
export function loadAsrSettings(storage?: Pick<Storage, 'getItem'> | null): AsrSettings;
export function saveAsrSettings(raw: unknown, storage?: Pick<Storage, 'setItem'> | null): AsrSettings;
