export interface Speaker {
  id: string;
  name: string;
  title: string;
  av: string;
  avCls: string;
  color: string;
  frost: string;
  dot: string;
  frostDot: string;
  conf: string;
  role: string;
  bound: boolean;
  line?: string;
}

export interface ShareColLike {
  segs: [string, number][];
}

export const SPEAKERS: Record<string, Speaker>;
export const SPEAKER_ORDER: string[];
export const NEW_SPEAKERS: Speaker[];
export const BOUND_CONF: string;
export const MAX_COLS: number;

export function speakerById(registry: Record<string, Speaker>, order: string[], id: string): Speaker;
export function speakerByName(registry: Record<string, Speaker>, order: string[], name: string): Speaker;
export function computeShares(cols: ShareColLike[], order: string[]): Record<string, number>;
export function registerSpeaker(
  registry: Record<string, Speaker>,
  order: string[],
  sp: Speaker
): { registry: Record<string, Speaker>; order: string[] };
export function bindSpeaker(registry: Record<string, Speaker>, id: string, conf: string): Record<string, Speaker>;
export function appendSpeakerCol<C extends { t: string; w: string; segs: [string, number][]; q: string }>(
  cols: C[],
  sp: Speaker,
  maxCols?: number
): { cols: (C & { speakerId?: string })[]; col: C & { speakerId?: string } };
export function addMin(t: string, d: number): string;
