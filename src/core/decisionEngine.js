/**
 * 会议决策驾驶舱核心算法引擎
 * 包含：
 * 1. 两阶段流式字幕智能断句器 (SubtitleSegmenter)
 * 2. 声纹余弦相似度匹配与三级置信度判决 (matchVoiceprint / updateCentroid)
 * 3. 思维导图 AI 增量合并与人工锁防覆盖 (mergeMindmapBranches)
 * 4. 3D 观点人立方图透视投影计算 (projectCubePoint)
 * 5. 对方逻辑漏洞关键词与矛盾初筛器 (detectLoopholeHeuristic)
 */

const TERMINAL_PUNCT = /[。？！?!]$/;

export class SubtitleSegmenter {
  constructor(options = {}) {
    this.silenceThresholdMs = options.silenceThresholdMs ?? 650;
    this.maxUtteranceMs = options.maxUtteranceMs ?? 30000;
    this.buffer = null;
  }

  /**
   * 推入一条流式增量分片，返回 { interim, finalized }
   */
  pushChunk({ track, speakerId, speakerName, confidence, text, timestampMs, silenceMs = 0 }) {
    const cleanText = String(text ?? '').trim();
    if (!cleanText) {
      return { interim: this.buffer, finalized: null };
    }

    let finalized = null;

    // 说话人或音轨切换时，先强制定稿前一条缓冲
    if (
      this.buffer &&
      (this.buffer.track !== track || this.buffer.speakerName !== speakerName)
    ) {
      finalized = { ...this.buffer, isFinal: true };
      this.buffer = null;
    }

    if (!this.buffer) {
      this.buffer = {
        utteranceId: `utt_${timestampMs}_${Math.floor(Math.random() * 1000)}`,
        track,
        speakerId,
        speakerName,
        confidence,
        text: cleanText,
        isFinal: false,
        startedAtMs: timestampMs,
        timestampMs,
      };
    } else {
      this.buffer.text = cleanText;
      this.buffer.timestampMs = timestampMs;
      if (speakerId) {
        this.buffer.speakerId = speakerId;
        this.buffer.speakerName = speakerName;
        this.buffer.confidence = confidence;
      }
    }

    const durationMs = timestampMs - this.buffer.startedAtMs;
    const shouldFinalize =
      silenceMs >= this.silenceThresholdMs ||
      (TERMINAL_PUNCT.test(this.buffer.text) && silenceMs >= 250) ||
      durationMs >= this.maxUtteranceMs;

    if (shouldFinalize) {
      finalized = { ...this.buffer, isFinal: true };
      this.buffer = null;
    }

    return { interim: this.buffer, finalized };
  }

  flush() {
    if (!this.buffer) return null;
    const finalized = { ...this.buffer, isFinal: true };
    this.buffer = null;
    return finalized;
  }
}

/**
 * 计算两个等长向量的余弦相似度
 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 声纹库三级置信度匹配：
 * >= 0.78: matched (直接实名展示)
 * 0.65 - 0.77: candidate (疑似待用户一键确认)
 * < 0.65: unknown (归入本场临时聚类)
 */
export function matchVoiceprint(embedding, profiles, thresholds = { high: 0.78, mid: 0.65 }) {
  let bestProfile = null;
  let bestScore = -1;

  for (const p of profiles) {
    if (!p.embedding || p.embedding.length === 0) continue;
    const score = cosineSimilarity(embedding, p.embedding);
    if (score > bestScore) {
      bestScore = score;
      bestProfile = p;
    }
  }

  const confidence = Math.max(0, Math.min(100, Math.round(bestScore * 100)));
  if (bestProfile && bestScore >= thresholds.high) {
    return { status: 'matched', profileId: bestProfile.id, name: bestProfile.name, score: bestScore, confidence };
  }
  if (bestProfile && bestScore >= thresholds.mid) {
    return { status: 'candidate', profileId: bestProfile.id, name: bestProfile.name, score: bestScore, confidence };
  }
  return { status: 'unknown', profileId: null, name: '未知发言人', score: Math.max(0, bestScore), confidence };
}

/**
 * 声纹质心增量更新并执行 L2 归一化
 */
export function updateVoiceprintCentroid(oldCentroid, sampleCount, newEmbedding) {
  if (!oldCentroid || oldCentroid.length === 0 || sampleCount <= 0) {
    return l2Normalize(newEmbedding);
  }
  const next = new Array(oldCentroid.length);
  const weight = sampleCount;
  for (let i = 0; i < oldCentroid.length; i++) {
    next[i] = (oldCentroid[i] * weight + newEmbedding[i]) / (weight + 1);
  }
  return l2Normalize(next);
}

export function l2Normalize(vec) {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec.slice();
  return vec.map((v) => v / norm);
}

/**
 * 思维导图 AI 增量合并：
 * 严格保护 locked === true 的人工编辑节点，仅更新未锁定节点并追加新节点
 */
export function mergeMindmapBranches(currentBranches, incomingBranches) {
  return currentBranches.map((curBr) => {
    const incBr = incomingBranches.find((b) => b.id === curBr.id);
    if (!incBr) return curBr;

    const mergedNodes = [];
    const curById = new Map(curBr.nodes.map((n) => [n.id, n]));
    const handledIds = new Set();

    // 1. 先保留所有已人工锁定的节点原貌
    for (const curNode of curBr.nodes) {
      if (curNode.locked) {
        mergedNodes.push({ ...curNode });
        handledIds.add(curNode.id);
      }
    }

    // 2. 合并 AI 新推演的节点（若同 ID 已锁定则跳过覆盖）
    for (const incNode of incBr.nodes) {
      if (handledIds.has(incNode.id)) continue;
      mergedNodes.push({
        id: incNode.id,
        text: incNode.text,
        locked: false,
      });
      handledIds.add(incNode.id);
    }

    // 3. 保留原本未锁定且不在 incoming 中被显式删除的节点? 此处采用增量替换未锁定集合
    void curById;
    return { ...curBr, nodes: mergedNodes };
  });
}

/**
 * 3D 观点人立方图透视投影
 */
export function projectCubePoint({ x, y, z }, { yaw, pitch, cx, cy, scale }) {
  const yNorm = y * 2 - 1; // 将 0..1 权重映射到 -1..1
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;

  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  const y2 = yNorm * cosX - z1 * sinX;
  const z2 = yNorm * sinX + z1 * cosX;

  const persp = 3.6 / (3.6 - z2 * 0.65);
  return {
    sx: cx + x1 * scale * persp,
    sy: cy - y2 * scale * persp,
    depth: z2,
  };
}

/**
 * 本地快速规则初筛：在 LLM 全量推演前即时标红高频商务漏洞信号
 */
export function detectLoopholeHeuristic(utterance) {
  if (utterance.track === 'microphone') return null;
  const text = utterance.text || '';
  if (/竞品|另一家|友商/.test(text) && /便宜|低|只要|报价/.test(text) && !/清单|明细|合同/.test(text)) {
    return {
      severity: '数据缺口',
      summary: '对方引用竞品低价施压，但未出示模块范围与 SLA 交付明细。',
      counter: '追问：“请问竞品该报价是否包含同等实施范围、历史数据清洗与违约兜底条款？”',
    };
  }
  if (/免费打包|顺便一起做/.test(text) && /加人|提前|月底前/.test(text)) {
    return {
      severity: '逻辑矛盾',
      summary: '要求扩张项目范围的同时坚持原硬性上线工期，存在明显交付冲突。',
      counter: '追问：“若范围扩张导致上线风险上升，是否接受同步顺延验收节点？”',
    };
  }
  return null;
}
