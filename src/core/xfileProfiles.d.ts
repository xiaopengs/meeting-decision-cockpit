import type { Speaker } from './speakerRegistry';

export interface XFileVoice {
  enrolled: boolean;
  samples: number;
  conf: string;
  /** 声纹模板标识（仿真环境对应本场声纹簇；真实接入为 192 维 embedding） */
  template: string | null;
  updatedAt: number;
}

export interface XFileProfile {
  id: string;
  name: string;
  relation: string;
  role: string;
  org: string;
  background: string;
  personality: string[];
  viewpoints: string[];
  voice: XFileVoice | null;
  tone: number;
  createdAt: number;
  updatedAt: number;
}

export interface XFileInput {
  name?: string;
  relation?: string;
  role?: string;
  org?: string;
  background?: string;
  personality?: string[] | string;
  viewpoints?: string[] | string;
}

export interface XFileFieldErrors {
  name?: string;
  relation?: string;
}

export interface XFileStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SessionSpeakers {
  registry: Record<string, Speaker>;
  order: string[];
}

export const XFILE_STORAGE_KEY: string;
export const XFILE_RELATIONS: string[];
export const VOICE_ENROLL_CONF: string;
export const XFILE_TONES: { avCls: string; color: string; frost: string; dot: string; frostDot: string }[];
export const UNKNOWN_IDENTITY: { av: string; avCls: string; color: string; frost: string; dot: string; frostDot: string };
export const DEMO_XFILES: XFileProfile[];

export function parseTagList(raw: string[] | string | null | undefined, max?: number, maxLen?: number): string[];
export function parseViewpoints(raw: string[] | string | null | undefined, max?: number, maxLen?: number): string[];
export function normalizeXFileInput(raw: XFileInput | Record<string, unknown>): XFileInput & {
  name: string;
  relation: string;
  role: string;
  org: string;
  background: string;
  personality: string[];
  viewpoints: string[];
};
export function validateXFileInput(raw: XFileInput | Record<string, unknown>): XFileFieldErrors;
export function nextTone(relation: string, existing?: XFileProfile[]): number;
export function createXFile(
  raw: XFileInput | Record<string, unknown>,
  options?: { now?: number; id?: string; tone?: number; existing?: XFileProfile[] }
): XFileProfile;
export function normalizeXFileRecord(raw: unknown): XFileProfile | null;
export function loadXFiles(storage?: XFileStorageLike): XFileProfile[];
export function saveXFiles(list: XFileProfile[], storage?: XFileStorageLike): boolean;
export function upsertXFile(list: XFileProfile[], record: XFileProfile): XFileProfile[];
export function deleteXFile(list: XFileProfile[], id: string): XFileProfile[];
export function enrollXFileVoice(
  record: XFileProfile,
  options?: { template?: string | null; conf?: string; now?: number }
): XFileProfile;
export function xfileVoiceLabel(record: XFileProfile | null | undefined): string;
export function xfileAvatarChar(name: string): string;
export function speakerFromXFile(profile: XFileProfile, clusterId: string): Speaker;
export function unknownSpeaker(clusterId: string, index: number): Speaker;
export function clusterOrderFromCols(cols: { segs?: [string, number][] }[]): string[];
export function buildSessionSpeakers(profiles: XFileProfile[], clusterIds: string[]): SessionSpeakers;
export function cloneDemoXFiles(): XFileProfile[];
