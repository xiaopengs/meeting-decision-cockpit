import type { AsrFieldErrors } from './asrSettings';

export interface UnisoundAsrResult {
  sid: string;
  type: 'variable' | 'fixed' | '';
  text: string;
  isFinal: boolean;
  end: boolean;
  language: string;
  startTime: number | null;
  endTime: number | null;
  speaker: string | null;
  rmsEnergy: number | null;
}

export interface UnisoundAsrError {
  error: string;
  code?: number;
}

export interface UnisoundStartFrame {
  type: 'start';
  data: {
    format: 'pcm';
    sample: '16k';
    variable: 'true' | 'false';
    punctuation: 'true' | 'false';
    post_proc: 'true' | 'false';
    speaker_separate: 'true' | 'false';
    language: string;
    context?: string;
    hotwords?: string[];
  };
}

export interface UnisoundSocketLike {
  readyState: number;
  binaryType?: string;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onclose: ((ev?: { code?: number }) => void) | null;
  send(data: string | ArrayBuffer): void;
  close(): void;
}

export type UnisoundConnect = (url: string, headers: Record<string, string>) => UnisoundSocketLike;

export interface UnisoundAsrProbeResult {
  ok: boolean;
  verified?: boolean;
  mode?: 'preflight';
  latencyMs?: number;
  url?: string;
  error?: string;
  fieldErrors?: AsrFieldErrors;
}

export interface UnisoundAsrHandlers {
  onOpen?: () => void;
  onResult?: (result: UnisoundAsrResult) => void;
  onEnd?: (result: UnisoundAsrResult) => void;
  onError?: (error: Error) => void;
  onClose?: (code: number) => void;
}

export interface UnisoundAsrClient {
  url: string;
  headers: Record<string, string>;
  socket: UnisoundSocketLike;
  sendPcm(int16: Int16Array | ArrayBuffer): boolean;
  end(): void;
  heartbeat(): void;
  close(): void;
}

export interface UnisoundAsrDeps {
  connect?: UnisoundConnect;
  WebSocket?: new (url: string) => UnisoundSocketLike;
  traceId?: string;
  timeoutMs?: number;
  now?: () => number;
}

export const UNISOUND_ASR_HOST: string;
export const UNISOUND_REALTIME_PATH: string;
export const UNISOUND_ERROR_HINTS: Record<number, string>;

export function buildUnisoundRealtimeUrl(raw: unknown, options?: { traceId?: string }): string;
export function buildUnisoundAuthHeaders(raw: unknown): Record<string, string>;
export function buildUnisoundStartFrame(raw: unknown): UnisoundStartFrame;
export function parseUnisoundAsrResponse(data: unknown): UnisoundAsrResult | UnisoundAsrError | null;
export function probeUnisoundAsr(raw: unknown, options?: UnisoundAsrDeps): Promise<UnisoundAsrProbeResult>;
export function createUnisoundAsrClient(
  raw: unknown,
  handlers?: UnisoundAsrHandlers,
  deps?: UnisoundAsrDeps
): Promise<UnisoundAsrClient>;
