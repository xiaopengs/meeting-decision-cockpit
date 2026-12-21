import type { AsrSettings } from './asrSettings';
import type { AgentSettings } from './agentSettings';
import type { SearchableMeeting } from './cockpitSearch';

export interface MeetingInput {
  title: string;
  project: string;
  type: string;
  date: string;
  time: string;
  participants: string[] | string;
}

export interface NormalizedMeetingInput {
  title: string;
  project: string;
  type: string;
  date: string;
  time: string;
  participants: string[];
}

export interface MeetingFieldErrors {
  title?: string;
  project?: string;
  type?: string;
  date?: string;
  time?: string;
  participants?: string;
}

export interface AsrSnapshot {
  engine: string;
  model: string;
  label: string;
  region?: string;
  language?: string;
}

export interface AgentSnapshot {
  enabled: boolean;
  provider?: string;
  providerLabel?: string;
  model?: string;
  baseUrl?: string;
  thinking?: string;
  label: string;
}

export interface MeetingRecord {
  id: string;
  title: string;
  project: string;
  type: string;
  date: string;
  week: string;
  fullDate: string;
  time: string;
  dur: string;
  status: 'live' | 'archived';
  createdAt: string;
  participants: string[];
  asr: AsrSnapshot;
  agent: AgentSnapshot;
  lines: { t: string; who: string; text: string; key?: string }[];
}

export interface HistoryViewItem extends SearchableMeeting {
  tagCls: string;
  project?: string;
  type?: string;
  status?: string;
  asrLabel?: string;
  asrEngine?: string;
  agentLabel?: string;
  agentModel?: string;
  participants?: string[];
  dur: string;
  fullDate: string;
}

export const MEETING_STORAGE_KEY: string;
export const CURRENT_MEETING_KEY: string;
export const MEETING_TYPES: string[];
export const SEED_MEETING: {
  id: string;
  title: string;
  project: string;
  type: string;
  date: string;
  time: string;
  status: string;
};

export function parseParticipants(raw: unknown): string[];
export function isValidDateStr(s: unknown): boolean;
export function isValidTimeStr(s: unknown): boolean;
export function normalizeMeetingInput(raw: unknown): NormalizedMeetingInput;
export function validateMeetingInput(raw: unknown): {
  ok: boolean;
  errors: MeetingFieldErrors;
  value: NormalizedMeetingInput;
};
export function dateMeta(dateStr: string): { md: string; week: string; fullDate: string };
export function asrSnapshot(raw: unknown): AsrSnapshot;
export function agentSnapshot(raw: unknown): AgentSnapshot;
export function createMeeting(
  input: unknown,
  config?: { asr?: Partial<AsrSettings> | null; agent?: Partial<AgentSettings> | null },
  options?: { now?: Date; suffix?: string }
): { ok: boolean; errors: MeetingFieldErrors; meeting: MeetingRecord | null };
export function normalizeMeetingRecord(raw: unknown): MeetingRecord | null;
export function loadCreatedMeetings(storage?: Storage | null): MeetingRecord[];
export function saveCreatedMeetings(list: MeetingRecord[], storage?: Storage | null): MeetingRecord[];
export function appendCreatedMeeting(list: MeetingRecord[], meeting: MeetingRecord): MeetingRecord[];
export function loadCurrentMeetingId(storage?: Storage | null): string;
export function saveCurrentMeetingId(id: string, storage?: Storage | null): void;
export function meetingEyebrow(meeting: { id?: string; project?: string; type?: string; title?: string } | null): string;
export function fmtDuration(secs: number): string;
export function colsToHistoryLines(cols: { t: string; segs: [string, number][]; q: string }[]): {
  t: string;
  who: string;
  text: string;
}[];
export function meetingToHistoryItem(
  record: unknown,
  liveLines?: { t: string; who: string; text: string }[],
  liveSecs?: number
): HistoryViewItem | null;
