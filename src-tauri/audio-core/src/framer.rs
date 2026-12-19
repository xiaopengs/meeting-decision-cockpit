//! 定长 PCM 帧切分（默认 200 ms = 3200 采样 @ 16 kHz）。
//!
//! 除了 `push_pcm_i16` / `push_bytes` 这类「先读到临时缓冲再拷贝」的接口，还提供
//! [`PcmFramer::spare_bytes`] + [`PcmFramer::commit_spare`] 零拷贝直写接口：设备缓冲区
//! 直接 memcpy 进正在拼装的帧缓冲，省掉一层中转拷贝（内录直通路径使用）。
//! 帧缓冲预留 100 ms 余量（[`FRAME_HEADROOM_SAMPLES`]）吸收突发大包，避免频繁扩容。

use crate::convert::Converter;
use crate::format::{AudioFormat, ConvertError};
use crate::rms::rms_i16;

/// 帧缓冲额外预留的采样空间（默认 100 ms），用于吸收一次读包可能超过当前帧剩余空间的情况，
/// 避免频繁扩容；超出该余量的突发大包会自动扩容并切分，不会丢数据。
pub const FRAME_HEADROOM_SAMPLES: usize = 1_600;

/// 帧配置（当前仅帧长可调，默认 3200 采样 = 200 ms）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FrameConfig {
    pub frame_samples: usize,
}

impl Default for FrameConfig {
    fn default() -> Self {
        Self { frame_samples: 3_200 }
    }
}

/// 一帧完整的 16 kHz 单声道 i16 数据及其能量。
#[derive(Debug, Clone)]
pub struct FrameData {
    pub pcm: Vec<i16>,
    pub rms: f32,
    /// 该帧内容全部来自「静音/补零」路径（设备静默标志、空闲补帧、注入静音）。
    pub is_silence: bool,
}

/// 帧切分器：把任意长度的采样流切成严格 `frame_samples` 的帧。
///
/// - 跨包残留自动保留到下一包；
/// - 单包内包含多帧时连续吐出多帧，余数留待下一包；
/// - 静音路径（`push_zeros`）不进入 RMS 扫描，直接标记 `is_silence = true`。
pub struct PcmFramer {
    frame_samples: usize,
    converter: Converter,
    current: Vec<i16>,
    current_all_zero: bool,
    discarded_samples: u64,
}

impl PcmFramer {
    pub fn new(format: AudioFormat, frame_samples: usize) -> Result<Self, ConvertError> {
        format.validate()?;
        if frame_samples == 0 {
            return Err(ConvertError::InvalidFrameSize);
        }
        Ok(Self {
            frame_samples,
            converter: Converter::new(format)?,
            // 预留 100 ms 余量：常规 10 ms 设备包在整帧期间无需扩容；突发大包由 spare_bytes 的 reserve 兜底
            current: Vec::with_capacity(frame_samples + FRAME_HEADROOM_SAMPLES),
            current_all_zero: true,
            discarded_samples: 0,
        })
    }

    pub fn format(&self) -> AudioFormat {
        self.converter.format()
    }

    pub fn frame_samples(&self) -> usize {
        self.frame_samples
    }

    /// 当前正在拼装的帧已有采样数（0..frame_samples，突发大包时可能短暂超过）。
    #[inline(always)]
    pub fn pending_len(&self) -> usize {
        self.current.len()
    }

    /// 因不连续 / 设备失效被丢弃的半帧采样总数。
    pub fn discarded_samples(&self) -> u64 {
        self.discarded_samples
    }

    /// 丢弃正在拼装的半帧并重置转换器内部相位（重采样 / 抽取 / 半采样字节）。
    /// 返回被丢弃的采样数。
    pub fn discard_partial(&mut self) -> usize {
        let n = self.current.len();
        self.current.clear();
        self.current_all_zero = true;
        self.converter.reset();
        self.discarded_samples += n as u64;
        n
    }

    /// **零拷贝直写**：确保帧缓冲还能容纳至少 `min_samples` 个 i16，并返回剩余空间的字节视图。
    ///
    /// 调用方（WASAPI 驱动）把设备缓冲区直接读到这里，随后用 [`Self::commit_spare`] 提交实际写入的采样数。
    /// 仅在帧缓冲为「已转换好的 16 kHz 单声道 i16」语义时使用（直通模式）。
    #[inline(always)]
    pub fn spare_bytes(&mut self, min_samples: usize) -> &mut [u8] {
        let len = self.current.len();
        if self.current.capacity() - len < min_samples {
            self.current.reserve(min_samples);
        }
        let cap = self.current.capacity();
        // SAFETY: 缓冲区已初始化且容量充足；i16 缓冲（2 字节对齐）按字节视图借用，长度 = 剩余容量 × 2。
        unsafe {
            std::slice::from_raw_parts_mut(self.current.as_mut_ptr().add(len) as *mut u8, (cap - len) * 2)
        }
    }

    /// 提交通过 [`Self::spare_bytes`] 直接写入的采样数（设备实际返回的帧数）。
    #[inline]
    pub fn commit_spare<F: FnMut(FrameData) -> bool>(&mut self, samples: usize, emit: &mut F) {
        if samples == 0 {
            return;
        }
        let new_len = self.current.len() + samples;
        if new_len > self.current.capacity() {
            return; // 违反 spare_bytes 契约时安全退出，不越界
        }
        // SAFETY: spare_bytes 已保证容量，且设备已把 [len, len+samples) 区间写满有效 i16。
        unsafe {
            self.current.set_len(new_len);
        }
        self.current_all_zero = false;
        self.finish_ready(emit);
    }

    /// 提交经由 [`Self::spare_bytes`] 直写、但**未凑满一帧**的采样（热路径快速通道）。
    ///
    /// 调用方需保证 `pending_len() + samples < frame_samples`，本方法不做产帧检查。
    #[inline(always)]
    pub fn commit_spare_plain(&mut self, samples: usize) {
        if samples == 0 {
            return;
        }
        let new_len = self.current.len() + samples;
        if new_len <= self.current.capacity() {
            // SAFETY: spare_bytes 已保证容量，且调用方已把 [len, len+samples) 写满有效 i16。
            unsafe {
                self.current.set_len(new_len);
            }
            self.current_all_zero = false;
        }
    }

    /// 推入 16 kHz 单声道 i16 采样（自动转换格式场景 / 已转换好的 PCM）。
    ///
    /// `emit` 返回 `false` 表示下游已关闭，后续帧不再回调。
    pub fn push_pcm_i16<F: FnMut(FrameData) -> bool>(&mut self, samples: &[i16], emit: &mut F) {
        if samples.is_empty() {
            return;
        }
        let mut rest = samples;
        while !rest.is_empty() {
            // 每一轮都可能有「上一帧吐出后剩下的真实采样」，不能沿用静音标记
            self.current_all_zero = false;
            let space = self.frame_samples - self.current.len();
            let take = space.min(rest.len());
            self.current.extend_from_slice(&rest[..take]);
            rest = &rest[take..];
            if self.current.len() == self.frame_samples && !self.finish_frame(emit) {
                return;
            }
        }
    }

    /// 推入 `count` 个零采样（设备静默标志 / 无数据补帧）。这些采样合成的帧标记为 `is_silence`。
    pub fn push_zeros<F: FnMut(FrameData) -> bool>(&mut self, count: usize, emit: &mut F) {
        let mut rest = count;
        while rest > 0 {
            let space = self.frame_samples - self.current.len();
            let take = space.min(rest);
            let new_len = self.current.len() + take;
            self.current.resize(new_len, 0);
            rest -= take;
            if self.current.len() == self.frame_samples && !self.finish_frame(emit) {
                return;
            }
        }
    }

    /// 推入设备原始字节：经 [`Converter`] 转成 16 kHz 单声道 i16 后进入帧缓冲。
    pub fn push_bytes<F: FnMut(FrameData) -> bool>(&mut self, bytes: &[u8], emit: &mut F) {
        if bytes.is_empty() {
            return;
        }
        let before = self.current.len();
        {
            let Self { converter, current, .. } = self;
            let _ = converter.push_bytes(bytes, current);
        }
        if self.current.len() != before {
            self.current_all_zero = false;
        }
        self.finish_ready(emit);
    }

    /// 把缓冲中所有满帧依次吐出（供 `push_bytes` / `commit_spare` 及外部直写后调用）。
    #[inline]
    pub fn finish_ready<F: FnMut(FrameData) -> bool>(&mut self, emit: &mut F) {
        while self.current.len() >= self.frame_samples {
            let had_leftover = self.current.len() > self.frame_samples;
            if !self.finish_frame(emit) {
                return;
            }
            if had_leftover {
                self.current_all_zero = false;
            }
        }
    }

    #[inline]
    fn finish_frame<F: FnMut(FrameData) -> bool>(&mut self, emit: &mut F) -> bool {
        let silent = self.current_all_zero;
        let leftover = self.current.len() - self.frame_samples;

        if leftover == 0 {
            // 常规路径：整块缓冲正好是一帧，直接交接所有权（零拷贝），再分配新的帧缓冲
            let rms = if silent { 0.0 } else { rms_i16(&self.current) };
            let pcm = std::mem::replace(
                &mut self.current,
                Vec::with_capacity(self.frame_samples + FRAME_HEADROOM_SAMPLES),
            );
            self.current_all_zero = true;
            emit(FrameData { pcm, rms, is_silence: silent })
        } else {
            // 突发大包：取出前 frame_samples 作为一帧，剩余采样前移保留
            let rms = if silent { 0.0 } else { rms_i16(&self.current[..self.frame_samples]) };
            let mut pcm = Vec::with_capacity(self.frame_samples);
            pcm.extend_from_slice(&self.current[..self.frame_samples]);
            self.current.copy_within(self.frame_samples.., 0);
            self.current.truncate(leftover);
            self.current_all_zero = true;
            emit(FrameData { pcm, rms, is_silence: silent })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn framer() -> PcmFramer {
        PcmFramer::new(AudioFormat::target(), 3_200).unwrap()
    }

    fn collect(f: &mut PcmFramer, pcm: &[i16]) -> Vec<FrameData> {
        let mut out = Vec::new();
        f.push_pcm_i16(pcm, &mut |fr| {
            out.push(fr);
            true
        });
        out
    }

    #[test]
    fn zero_frame_size_is_rejected() {
        assert_eq!(
            PcmFramer::new(AudioFormat::target(), 0).err(),
            Some(ConvertError::InvalidFrameSize)
        );
    }

    #[test]
    fn exact_frame_yields_no_leftover() {
        let mut f = framer();
        let frames = collect(&mut f, &vec![7i16; 6_400]);
        assert_eq!(frames.len(), 2);
        assert_eq!(f.pending_len(), 0);
        assert!(frames.iter().all(|fr| fr.pcm.len() == 3_200 && fr.pcm[0] == 7));
        assert!(!frames[0].is_silence);
        assert!((frames[0].rms - 7.0).abs() < 0.01);
        assert!(!frames[1].is_silence, "second frame in the same batch must not be marked silent");
        assert!((frames[1].rms - 7.0).abs() < 0.01);
    }

    #[test]
    fn remainder_carries_to_next_packet() {
        let mut f = framer();
        assert!(collect(&mut f, &vec![1i16; 1_000]).is_empty());
        assert_eq!(f.pending_len(), 1_000);
        let frames = collect(&mut f, &vec![2i16; 2_200]);
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].pcm.len(), 3_200);
        assert!(frames[0].pcm[..1_000].iter().all(|&v| v == 1));
        assert!(frames[0].pcm[1_000..].iter().all(|&v| v == 2));
        assert_eq!(f.pending_len(), 0);
        // 再多 200 个采样只留在缓冲里，不产出帧
        assert!(collect(&mut f, &vec![3i16; 200]).is_empty());
        assert_eq!(f.pending_len(), 200);
    }

    #[test]
    fn huge_packet_splits_into_multiple_frames() {
        let mut f = framer();
        let frames = collect(&mut f, &vec![3i16; 10_000]);
        assert_eq!(frames.len(), 3);
        assert_eq!(f.pending_len(), 400);
        assert!(frames.iter().all(|fr| fr.pcm.len() == 3_200));
        assert!(frames.iter().all(|fr| !fr.is_silence && (fr.rms - 3.0).abs() < 0.01));
    }

    #[test]
    fn one_sample_packets_accumulate_exactly() {
        let mut f = framer();
        let mut emitted = 0;
        for i in 0..3_200i32 {
            let v = (i % 300 - 150) as i16;
            f.push_pcm_i16(&[v], &mut |fr| {
                assert_eq!(fr.pcm[0], -150);
                emitted += 1;
                true
            });
        }
        assert_eq!(emitted, 1);
        assert_eq!(f.pending_len(), 0);
    }

    #[test]
    fn zeros_are_marked_silence_without_rms_scan() {
        let mut f = framer();
        let mut frames = Vec::new();
        f.push_zeros(6_400, &mut |fr| {
            frames.push(fr);
            true
        });
        assert_eq!(frames.len(), 2);
        assert!(frames.iter().all(|fr| fr.is_silence && fr.rms == 0.0 && fr.pcm.iter().all(|&v| v == 0)));
    }

    #[test]
    fn zeros_pad_partial_frame_and_keep_data_samples() {
        let mut f = framer();
        collect(&mut f, &vec![100i16; 1_000]);
        let mut frames = Vec::new();
        f.push_zeros(2_200, &mut |fr| {
            frames.push(fr);
            true
        });
        assert_eq!(frames.len(), 1);
        assert!(!frames[0].is_silence, "mixed frame contains real samples");
        assert_eq!(frames[0].pcm[..1_000].iter().filter(|&&v| v == 100).count(), 1_000);
        assert!(frames[0].pcm[1_000..].iter().all(|&v| v == 0));
        assert_eq!(f.pending_len(), 0);
    }

    #[test]
    fn discard_partial_resets_state_and_counts() {
        let mut f = framer();
        collect(&mut f, &vec![5i16; 1_500]);
        assert_eq!(f.discard_partial(), 1_500);
        assert_eq!(f.pending_len(), 0);
        assert_eq!(f.discarded_samples(), 1_500);
        // 丢弃后重新对齐：新的一帧从 0 开始
        let frames = collect(&mut f, &vec![9i16; 3_200]);
        assert_eq!(frames.len(), 1);
        assert!(frames[0].pcm.iter().all(|&v| v == 9));
    }

    #[test]
    fn close_signal_stops_further_emission() {
        let mut f = framer();
        let mut seen = 0;
        f.push_pcm_i16(&vec![1i16; 9_600], &mut |_| {
            seen += 1;
            false
        });
        assert_eq!(seen, 1);
    }

    #[test]
    fn spare_bytes_zero_copy_path_is_sample_exact() {
        let mut f = framer();
        let mut frames = Vec::new();
        // 模拟 WASAPI 10ms 一包（160 采样）直接写入帧缓冲
        for p in 0..40i32 {
            let spare = f.spare_bytes(160);
            assert!(spare.len() >= 160 * 2);
            let samples: Vec<i16> = (0..160).map(|i| (p * 160 + i) as i16).collect();
            for (i, s) in samples.iter().enumerate() {
                spare[i * 2..i * 2 + 2].copy_from_slice(&s.to_le_bytes());
            }
            f.commit_spare(160, &mut |fr| {
                frames.push(fr);
                true
            });
        }
        assert_eq!(frames.len(), 2);
        assert_eq!(frames[0].pcm.len(), 3_200);
        let expected: Vec<i16> = (0..3_200).map(|i| i as i16).collect();
        assert_eq!(frames[0].pcm, expected);
        assert!(frames.iter().all(|fr| !fr.is_silence));
        assert_eq!(f.pending_len(), 0);
    }

    #[test]
    fn spare_bytes_handles_packet_larger_than_frame() {
        let mut f = framer();
        let mut frames = Vec::new();
        let spare = f.spare_bytes(5_000);
        let samples: Vec<i16> = vec![42; 5_000];
        for (i, s) in samples.iter().enumerate() {
            spare[i * 2..i * 2 + 2].copy_from_slice(&s.to_le_bytes());
        }
        f.commit_spare(5_000, &mut |fr| {
            frames.push(fr);
            true
        });
        assert_eq!(frames.len(), 1);
        assert_eq!(f.pending_len(), 1_800);
        assert!(frames[0].pcm.iter().all(|&v| v == 42));
    }
}
