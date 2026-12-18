import type { AudioTrack, CubeCoordinate, MindmapBranch, TranscriptEvent, XFileProfile } from '../types/meeting';

export class SubtitleSegmenter {
  constructor(options?: { silenceThresholdMs?: number; maxUtteranceMs?: number });
  pushChunk(chunk: {
    track: AudioTrack;
    speakerId: string | null;
    speakerName: string;
    confidence: number;
    text: string;
    timestampMs: number;
    silenceMs?: number;
  }): { interim: TranscriptEvent | null; finalized: TranscriptEvent | null };
  flush(): TranscriptEvent | null;
}

export function cosineSimilarity(a: number[], b: number[]): number;
export function matchVoiceprint(
  embedding: number[],
  profiles: Pick<XFileProfile, 'id' | 'name' | 'embedding'>[],
  thresholds?: { high: number; mid: number }
): {
  status: 'matched' | 'candidate' | 'unknown';
  profileId: string | null;
  name: string;
  score: number;
  confidence: number;
};
export function updateVoiceprintCentroid(
  oldCentroid: number[],
  sampleCount: number,
  newEmbedding: number[]
): number[];
export function l2Normalize(vec: number[]): number[];
export function mergeMindmapBranches(
  currentBranches: MindmapBranch[],
  incomingBranches: MindmapBranch[]
): MindmapBranch[];
export function projectCubePoint(
  coord: CubeCoordinate,
  camera: { yaw: number; pitch: number; cx: number; cy: number; scale: number }
): { sx: number; sy: number; depth: number };
export function detectLoopholeHeuristic(utterance: TranscriptEvent): {
  severity: '逻辑矛盾' | '数据缺口' | '回避问题';
  summary: string;
  counter: string;
} | null;
