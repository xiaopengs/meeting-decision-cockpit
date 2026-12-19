//! 输入格式 → 16 kHz / 单声道 / i16 的流式转换器。
//!
//! 处理三类设备格式（对应 Windows 共享模式混音 / 自动转换失败后的回退场景）：
//! - **目标格式**（16 kHz、单声道、i16）：直通快路径，按切片批量转换；
//! - **整数倍采样率**（32k / 48k / 96k / 192k 等，`rate % 16000 == 0`）：先多声道平均降为单声道，
//!   再按 `k = rate / 16000` 做盒式抗混叠抽取（避免线性抽样的混叠与相位误差）；
//! - **非整数倍采样率**（44.1k / 22.05k / 24k / 8k 等）：流式线性插值重采样，跨包保持相位连续。
//!
//! 所有路径都通过 `carry` 暂存「跨包被截断的半个采样帧」的字节，保证设备包边界与帧边界
//! 不一致时输出仍然逐采样精确。

use crate::format::{AudioFormat, ConvertError, SampleEncoding};

/// 有状态的流式转换器：逐包 `push_bytes`，结果追加到调用方提供的 `out: Vec<i16>`。
pub struct Converter {
    format: AudioFormat,
    /// 上一个包末尾残留的、不足一帧的原始字节（长度 < bytes_per_frame）。
    carry: Vec<u8>,
    /// 解码后的「源采样率单声道 f32（i16 量纲）」临时缓冲。
    scratch: Vec<f32>,
    /// 整数倍抽取累加器。
    decim_sum: f32,
    decim_count: u32,
    /// 线性重采样状态：上一包的最后一个采样、下一个输出点在当前包内的位置（单位：输入采样）。
    lin_prev: f32,
    lin_pos: f64,
    lin_started: bool,
}

impl Converter {
    pub fn new(format: AudioFormat) -> Result<Self, ConvertError> {
        format.validate()?;
        let bpf = format.bytes_per_frame();
        Ok(Self {
            format,
            carry: Vec::with_capacity(bpf),
            scratch: Vec::new(),
            decim_sum: 0.0,
            decim_count: 0,
            lin_prev: 0.0,
            lin_pos: 0.0,
            lin_started: false,
        })
    }

    pub fn format(&self) -> AudioFormat {
        self.format
    }

    /// 设备失效 / 数据不连续时丢弃残留的半帧与重采样相位，避免把两段不连续音频拼在一起。
    pub fn reset(&mut self) {
        self.carry.clear();
        self.scratch.clear();
        self.decim_sum = 0.0;
        self.decim_count = 0;
        self.lin_prev = 0.0;
        self.lin_pos = 0.0;
        self.lin_started = false;
    }

    /// 是否有跨包残留（半帧字节 / 抽取或重采样未完成的相位）。
    pub fn has_residual(&self) -> bool {
        !self.carry.is_empty()
            || self.decim_count > 0
            || (self.lin_started && self.lin_pos > -1.0)
    }

    /// 推入一段设备原始字节，把转换后的 16 kHz 单声道 i16 采样追加到 `out`。
    pub fn push_bytes(&mut self, bytes: &[u8], out: &mut Vec<i16>) -> Result<(), ConvertError> {
        if bytes.is_empty() {
            return Ok(());
        }

        // ---------- 快路径：16 kHz / 单声道 / i16 ----------
        if self.format.is_target() {
            let mut src = bytes;
            if !self.carry.is_empty() {
                let lo = self.carry[0];
                out.push(i16::from_le_bytes([lo, bytes[0]]));
                src = &bytes[1..];
                self.carry.clear();
            }
            let pairs = src.len() / 2;
            if pairs > 0 {
                out.reserve(pairs);
                for c in src[..pairs * 2].chunks_exact(2) {
                    out.push(i16::from_le_bytes([c[0], c[1]]));
                }
            }
            if src.len() % 2 == 1 {
                self.carry.push(*src.last().unwrap());
            }
            return Ok(());
        }

        // ---------- 通用路径：先解码为源采样率单声道 f32 ----------
        let fmt = self.format;
        let bpf = fmt.bytes_per_frame();
        self.scratch.clear();

        let mut offset = 0usize;
        if !self.carry.is_empty() {
            let need = bpf - self.carry.len();
            if bytes.len() < need {
                self.carry.extend_from_slice(bytes);
                return Ok(());
            }
            self.carry.extend_from_slice(&bytes[..need]);
            let mono = decode_mono_frame(&self.carry, &fmt);
            self.scratch.push(mono);
            self.carry.clear();
            offset = need;
        }

        let rest = &bytes[offset..];
        let frames = rest.len() / bpf;
        self.scratch.reserve(frames);
        for f in rest[..frames * bpf].chunks_exact(bpf) {
            self.scratch.push(decode_mono_frame(f, &fmt));
        }
        let tail = frames * bpf;
        if tail < rest.len() {
            self.carry.extend_from_slice(&rest[tail..]);
        }

        self.resample_into_out(out);
        Ok(())
    }

    fn resample_into_out(&mut self, out: &mut Vec<i16>) {
        let n = self.scratch.len();
        if n == 0 {
            return;
        }
        let rate = self.format.sample_rate;

        if rate == AudioFormat::TARGET_RATE {
            out.reserve(n);
            for i in 0..n {
                out.push(round_i16(self.scratch[i]));
            }
            return;
        }

        if rate % AudioFormat::TARGET_RATE == 0 {
            // 整数倍抽取：k 个源采样取平均后输出 1 个目标采样（天然的盒式低通，抗混叠）
            let k = rate / AudioFormat::TARGET_RATE;
            out.reserve(n / k as usize + 1);
            for i in 0..n {
                self.decim_sum += self.scratch[i];
                self.decim_count += 1;
                if self.decim_count == k {
                    out.push(round_i16(self.decim_sum / k as f32));
                    self.decim_sum = 0.0;
                    self.decim_count = 0;
                }
            }
            return;
        }

        // 非整数倍：流式线性插值
        let step = rate as f64 / AudioFormat::TARGET_RATE as f64;
        if !self.lin_started {
            self.lin_started = true;
            self.lin_pos = 0.0;
            self.lin_prev = self.scratch[0];
        }
        out.reserve((n as f64 / step).floor() as usize + 2);
        while self.lin_pos <= (n - 1) as f64 {
            let p = self.lin_pos.floor() as i64;
            let frac = (self.lin_pos - p as f64) as f32;
            let s0 = if p < 0 { self.lin_prev } else { self.scratch[p as usize] };
            let s1 = if frac <= 0.0 {
                s0
            } else if (p + 1) as usize >= n {
                self.scratch[n - 1]
            } else {
                self.scratch[(p + 1) as usize]
            };
            out.push(round_i16(s0 + (s1 - s0) * frac));
            self.lin_pos += step;
        }
        self.lin_prev = self.scratch[n - 1];
        self.lin_pos -= n as f64;
    }
}

/// 解码一帧（含全部声道）并下混为单声道，返回 i16 量纲的 f32（-32768..=32767）。
fn decode_mono_frame(frame: &[u8], fmt: &AudioFormat) -> f32 {
    let ch = fmt.channels as usize;
    match fmt.encoding {
        SampleEncoding::Int16 => {
            let mut sum = 0i32;
            for c in 0..ch {
                let i = c * 2;
                sum += i16::from_le_bytes([frame[i], frame[i + 1]]) as i32;
            }
            sum as f32 / ch as f32
        }
        SampleEncoding::Int32 => {
            let mut sum = 0i64;
            for c in 0..ch {
                let i = c * 4;
                let v = i32::from_le_bytes([frame[i], frame[i + 1], frame[i + 2], frame[i + 3]]);
                sum += (v >> 16) as i64;
            }
            sum as f32 / ch as f32
        }
        SampleEncoding::Float32 => {
            let mut sum = 0f32;
            for c in 0..ch {
                let i = c * 4;
                let v = f32::from_le_bytes([frame[i], frame[i + 1], frame[i + 2], frame[i + 3]]);
                // NaN / Inf 视为静音，避免单个坏采样污染整帧
                if v.is_finite() {
                    sum += v;
                }
            }
            let mono = sum / ch as f32;
            mono.clamp(-1.0, 1.0) * 32767.0
        }
    }
}

#[inline]
fn round_i16(v: f32) -> i16 {
    if !v.is_finite() {
        return 0;
    }
    let r = v.round();
    if r >= i16::MAX as f32 {
        i16::MAX
    } else if r <= i16::MIN as f32 {
        i16::MIN
    } else {
        r as i16
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target_conv() -> Converter {
        Converter::new(AudioFormat::target()).unwrap()
    }

    #[test]
    fn target_fast_path_is_sample_exact() {
        let mut c = target_conv();
        let samples: Vec<i16> = vec![1, -2, 300, -4000, 32767, -32768];
        let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert_eq!(out, samples);
    }

    #[test]
    fn odd_byte_packets_are_reassembled() {
        let mut c = target_conv();
        let samples: Vec<i16> = (0..100).map(|i| (i * 311 - 15000) as i16).collect();
        let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        // 1 字节一包：最极端的半采样切分
        for b in &bytes {
            c.push_bytes(std::slice::from_ref(b), &mut out).unwrap();
        }
        assert_eq!(out, samples);
    }

    #[test]
    fn empty_packet_is_noop() {
        let mut c = target_conv();
        let mut out = Vec::new();
        c.push_bytes(&[], &mut out).unwrap();
        assert!(out.is_empty());
    }

    #[test]
    fn rate_48k_stereo_int16_downmix_and_decimate() {
        // 48 kHz 立体声：L=1000, R=3000 -> 平均 2000；每 3 帧输出 1 个
        let fmt = AudioFormat::new(48_000, 2, SampleEncoding::Int16).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let frames = 480; // 10 ms -> 160 输出采样
        let mut bytes = Vec::with_capacity(frames * 4);
        for _ in 0..frames {
            bytes.extend_from_slice(&1000i16.to_le_bytes());
            bytes.extend_from_slice(&3000i16.to_le_bytes());
        }
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert_eq!(out.len(), 160);
        assert!(out.iter().all(|&v| v == 2000), "mix+decimate should be constant 2000, got {:?}", &out[..4]);
    }

    #[test]
    fn rate_32k_and_96k_integer_decimation_lengths() {
        for &(rate, k) in &[(32_000u32, 2usize), (96_000, 6), (192_000, 12)] {
            let fmt = AudioFormat::new(rate, 1, SampleEncoding::Int16).unwrap();
            let mut c = Converter::new(fmt).unwrap();
            let in_samples = rate as usize / 10; // 100 ms
            let mut bytes = Vec::new();
            for i in 0..in_samples {
                bytes.extend_from_slice(&((i % 1000) as i16).to_le_bytes());
            }
            let mut out = Vec::new();
            c.push_bytes(&bytes, &mut out).unwrap();
            assert_eq!(out.len(), 1600, "rate {rate} (k={k}) 100ms should be 1600 samples");
        }
    }

    #[test]
    fn rate_44k1_non_integer_resample_length_and_dc() {
        let fmt = AudioFormat::new(44_100, 1, SampleEncoding::Int16).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        // 1 秒 440.1 kHz 常量 1234：输出应约 16000 个采样且保持 1234
        let mut out = Vec::new();
        let chunk = vec![1234i16; 441]; // 10 ms 一包，共 100 包
        for _ in 0..100 {
            let bytes: Vec<u8> = chunk.iter().flat_map(|s| s.to_le_bytes()).collect();
            c.push_bytes(&bytes, &mut out).unwrap();
        }
        assert!((out.len() as i64 - 16_000).abs() <= 2, "expected ~16000, got {}", out.len());
        assert!(out.iter().all(|&v| v == 1234), "DC should be preserved");
    }

    #[test]
    fn rate_8k_upsample_to_16k_doubles_samples() {
        let fmt = AudioFormat::new(8_000, 1, SampleEncoding::Int16).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let input: Vec<i16> = (0..800).map(|i| (i * 10) as i16).collect();
        let bytes: Vec<u8> = input.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert!((out.len() as i64 - 1600).abs() <= 2, "expected ~1600, got {}", out.len());
        assert_eq!(out[0], 0);
        assert!((out[1] as i32 - 5).abs() <= 1, "midpoint interpolation, got {}", out[1]);
    }

    #[test]
    fn float32_clips_and_preserves_audio() {
        let fmt = AudioFormat::new(16_000, 1, SampleEncoding::Float32).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let input: Vec<f32> = vec![0.0, 0.5, -0.5, 1.5, -2.0, f32::NAN, f32::INFINITY, 0.25];
        let bytes: Vec<u8> = input.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert_eq!(out, vec![0, 16384, -16384, 32767, -32767, 0, 0, 8192]);
    }

    #[test]
    fn int32_24in32_takes_high_16_bits() {
        let fmt = AudioFormat::new(16_000, 1, SampleEncoding::Int32).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let vals: Vec<i32> = vec![0, 0x1234_0000, -0x1234_0000, i32::MAX, i32::MIN];
        let bytes: Vec<u8> = vals.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert_eq!(out, vec![0, 0x1234, -0x1234, 32767, -32768]);
    }

    #[test]
    fn multichannel_6ch_downmix_average() {
        let fmt = AudioFormat::new(16_000, 6, SampleEncoding::Int16).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let frame: [i16; 6] = [100, 200, 300, 400, 500, 600]; // avg 350
        let bytes: Vec<u8> = frame.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut out = Vec::new();
        c.push_bytes(&bytes, &mut out).unwrap();
        assert_eq!(out, vec![350]);
    }

    #[test]
    fn split_multi_byte_frame_across_packets() {
        // 48k 立体声 f32：一帧 8 字节，按 3 字节一包切开
        let fmt = AudioFormat::new(48_000, 2, SampleEncoding::Float32).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let mut frames = Vec::new();
        for i in 0..60 {
            let v = (i as f32) / 100.0;
            frames.extend_from_slice(&v.to_le_bytes());
            frames.extend_from_slice(&v.to_le_bytes());
        }
        let mut out = Vec::new();
        for chunk in frames.chunks(3) {
            c.push_bytes(chunk, &mut out).unwrap();
        }
        // 60 帧 / 3 = 20 输出采样
        assert_eq!(out.len(), 20);
        assert!(out.iter().all(|&v| v >= 0));
    }

    #[test]
    fn reset_discards_residual_phase() {
        let fmt = AudioFormat::new(44_100, 1, SampleEncoding::Int16).unwrap();
        let mut c = Converter::new(fmt).unwrap();
        let mut out = Vec::new();
        let part: Vec<u8> = vec![1000i16; 441].iter().flat_map(|s| s.to_le_bytes()).collect();
        c.push_bytes(&part, &mut out).unwrap();
        assert!(c.has_residual());
        c.reset();
        assert!(!c.has_residual());
        out.clear();
        c.push_bytes(&part, &mut out).unwrap();
        assert!((out.len() as i64 - 160).abs() <= 1, "after reset should start clean, got {}", out.len());
    }
}
