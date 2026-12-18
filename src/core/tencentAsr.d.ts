export type AsrEngine = 'local' | 'tencent';

export interface AsrSettings {
  engine: AsrEngine;
  appId: string;
  secretId: string;
  secretKey: string;
  region: string;
  model: string;
  hotwordId: string;
  customizationId: string;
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

export interface TencentAsrResult {
  text: string;
  sliceType: number;
  index: number;
  startTime: number;
  endTime: number;
  isFinal: boolean;
  streamEnd: boolean;
}

export interface TencentAsrError {
  error: string;
  code?: number;
}

export interface TencentAsrProbeResult {
  ok: boolean;
  latencyMs?: number;
  url?: string;
  error?: string;
  fieldErrors?: AsrFieldErrors;
}

export interface TencentAsrHandlers {
  onOpen?: () => void;
  onResult?: (result: TencentAsrResult) => void;
  onEnd?: (result: TencentAsrResult) => void;
  onError?: (error: Error) => void;
  onClose?: (code: number) => void;
}

export interface TencentAsrClient {
  url: string;
  socket: WebSocket;
  sendPcm(int16: Int16Array | ArrayBuffer): boolean;
  end(): void;
  close(): void;
}

export interface TencentAsrDeps {
  WebSocket?: typeof WebSocket;
  timestamp?: number;
  expired?: number;
  nonce?: number;
  voiceId?: string;
  timeoutMs?: number;
  now?: () => number;
}

export const TENCENT_ASR_HOST: string;
export const ASR_STORAGE_KEY: string;
export const ASR_MODELS: AsrModelOption[];
export const ASR_REGIONS: AsrRegionOption[];
export const DEFAULT_ASR_SETTINGS: AsrSettings;

export function normalizeAsrSettings(raw: unknown): AsrSettings;
export function validateAsrSettings(raw: unknown): AsrValidationResult;
export function loadAsrSettings(storage?: Pick<Storage, 'getItem'> | null): AsrSettings;
export function saveAsrSettings(raw: unknown, storage?: Pick<Storage, 'setItem'> | null): AsrSettings;
export function buildTencentRealtimeUrl(raw: unknown, options?: TencentAsrDeps): Promise<string>;
export function parseTencentAsrResponse(data: unknown): TencentAsrResult | TencentAsrError | null;
export function probeTencentAsr(raw: unknown, options?: TencentAsrDeps): Promise<TencentAsrProbeResult>;
export function createTencentAsrClient(
  raw: unknown,
  handlers?: TencentAsrHandlers,
  deps?: TencentAsrDeps
): Promise<TencentAsrClient>;
