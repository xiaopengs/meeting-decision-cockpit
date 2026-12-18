/// 声纹余弦相似度与三级置信度判决模块（适配 CAM++ / WeSpeaker 192 维向量）

#[derive(Debug, Clone, PartialEq)]
pub enum MatchDecision {
    Matched { profile_id: String, score: f32 },
    Candidate { profile_id: String, score: f32 },
    Unknown { score: f32 },
}

pub fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.is_empty() || a.len() != b.len() {
        return 0.0;
    }
    let mut dot = 0.0f32;
    let mut norm_a = 0.0f32;
    let mut norm_b = 0.0f32;
    for (&x, &y) in a.iter().zip(b.iter()) {
        dot += x * y;
        norm_a += x * x;
        norm_b += y * y;
    }
    if norm_a == 0.0 || norm_b == 0.0 {
        return 0.0;
    }
    dot / (norm_a.sqrt() * norm_b.sqrt())
}

pub fn match_speaker(embedding: &[f32], gallery: &[(String, Vec<f32>)]) -> MatchDecision {
    let mut best_id: Option<String> = None;
    let mut best_score = -1.0f32;

    for (id, vec) in gallery {
        let s = cosine_similarity(embedding, vec);
        if s > best_score {
            best_score = s;
            best_id = Some(id.clone());
        }
    }

    match best_id {
        Some(id) if best_score >= 0.78 => MatchDecision::Matched { profile_id: id, score: best_score },
        Some(id) if best_score >= 0.65 => MatchDecision::Candidate { profile_id: id, score: best_score },
        _ => MatchDecision::Unknown { score: best_score.max(0.0) },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_voiceprint_thresholds() {
        let gallery = vec![
            ("p_zhang".to_string(), vec![1.0, 0.0, 0.0]),
            ("p_li".to_string(), vec![0.0, 1.0, 0.0]),
        ];
        assert!(matches!(
            match_speaker(&[0.98, 0.1, 0.0], &gallery),
            MatchDecision::Matched { profile_id, .. } if profile_id == "p_zhang"
        ));
        assert!(matches!(
            match_speaker(&[0.7, 0.7, 0.0], &gallery),
            MatchDecision::Candidate { .. }
        ));
        assert!(matches!(
            match_speaker(&[0.0, 0.0, 1.0], &gallery),
            MatchDecision::Unknown { .. }
        ));
    }
}
