export interface SearchableLine {
  t: string;
  who: string;
  text: string;
  key?: string;
}

export interface SearchableMeeting {
  id: string;
  date: string;
  week: string;
  fullDate?: string;
  time: string;
  dur?: string;
  title: string;
  tag: string;
  tagCls?: string;
  project?: string;
  type?: string;
  asrLabel?: string;
  agentLabel?: string;
  lines: SearchableLine[];
}

export function normalizeQuery(q: string | null | undefined): string;
export function matchesText(text: string | null | undefined, q: string | null | undefined): boolean;
export function matchesAny(parts: (string | null | undefined)[], q: string | null | undefined): boolean;
export function meetingCardText(m: SearchableMeeting): string;
export function historyLineText(line: SearchableLine, speakerName?: string): string;
export function meetingMatches(m: SearchableMeeting, q: string | null | undefined): boolean;
export function lineMatches(line: SearchableLine, speakerName: string | null | undefined, q: string | null | undefined): boolean;
export function visibleMeetings<T extends SearchableMeeting>(meetings: T[], q: string | null | undefined): T[];
export function visibleLines<T extends SearchableMeeting>(
  meeting: T | undefined,
  q: string | null | undefined,
  nameOf?: (who: string) => string
): T['lines'];
export function speakerIdsInMeeting(meeting: SearchableMeeting | undefined): string[];
