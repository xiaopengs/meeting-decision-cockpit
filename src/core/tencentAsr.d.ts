import type { AsrFieldErrors } from './asrSettings';

export * from './asrSettings';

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

export function buildTencentRealtimeUrl(raw: unknown, options?: TencentAsrDeps): Promise<string>;
export function parseTencentAsrResponse(data: unknown): TencentAsrResult | TencentAsrError | null;
export function probeTencentAsr(raw: unknown, options?: TencentAsrDeps): Promise<TencentAsrProbeResult>;
export function createTencentAsrClient(
  raw: unknown,
  handlers?: TencentAsrHandlers,
  deps?: TencentAsrDeps
): Promise<TencentAsrClient>;
