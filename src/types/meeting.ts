export type AudioTrack = 'microphone' | 'system_loopback';

export interface TranscriptEvent {
  utteranceId: string;
  track: AudioTrack;
  speakerId: string | null;
  speakerName: string;
  confidence: number;
  text: string;
  isFinal: boolean;
  isFlaw?: boolean;
  timestampMs: number;
}

export interface CubeCoordinate {
  x: number; // -1 (反对) .. +1 (支持)
  y: number; //  0 (低权重) .. 1 (高权重)
  z: number; // -1 (观望) .. +1 (激进)
}

export interface XFileProfile {
  id: string;
  name: string;
  role: string;
  org: string;
  relation: string;
  color: string;
  embedding: number[];
  sampleCount: number;
  personality: string[];
  preferences: string;
  viewpoints: string[];
  projects: string[];
  manualNotes: string;
  cube: CubeCoordinate;
  prevCube: CubeCoordinate;
  currentStance: string;
  coreDemand: string;
}

export interface MindmapNode {
  id: string;
  text: string;
  locked: boolean;
}

export interface MindmapBranch {
  id: 'topic' | 'gist' | 'todo';
  title: string;
  nodes: MindmapNode[];
}

export interface TacticItem {
  id: string;
  priority: string;
  title: string;
  script: string;
  done: boolean;
}

export interface LoopholeAlert {
  id: string;
  severity: '逻辑矛盾' | '数据缺口' | '回避问题';
  speaker: string;
  summary: string;
  counter: string;
  quoteId: string;
}
