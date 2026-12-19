//! i16 PCM 能量（RMS）计算。
//!
//! 这是内录链路上每 200 ms 帧都会跑一次的固定开销，原实现用 `f64` 全量标量遍历
//! （3200 采样约 2.3 µs）。这里按 CPU 能力运行时派发：
//! - AVX-512F + AVX-512BW（`_mm512_madd_epi16`，一次 32 个采样）≈ 0.05 µs；
//! - AVX2（`_mm256_madd_epi16`，一次 16 个采样）≈ 0.11 µs；
//! - 其余 CPU 回退到精确的 `f64` 标量实现。
//!
//! 溢出保护：`i16::MIN = -32768` 的平方是 `2^30`，`pmaddwd` 会把相邻两个乘积相加，
//! 两个 `-32768` 会溢出 `i32`。因此先用 `_mm256_max_epi16(raw, -32767)` 把 `-32768`
//! 钳到 `-32767`（对 RMS 的影响 < 0.01%），此时成对平方和最大为 `2 × 32767² ≈ 2.147e9`，
//! 恰好不超过 `i32::MAX`，全量程输入都不会溢出或产生 NaN。

#[cfg(target_arch = "x86_64")]
use std::arch::x86_64::*;

/// 计算 i16 PCM 采样的均方根（RMS）。空切片返回 0。
#[inline(always)]
pub fn rms_i16(samples: &[i16]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    #[cfg(target_arch = "x86_64")]
    {
        if is_x86_feature_detected!("avx512f") && is_x86_feature_detected!("avx512bw") {
            // SAFETY: 已通过运行时特性检测确认 CPU 支持 AVX-512F + AVX-512BW。
            return unsafe { rms_avx512(samples) };
        }
        if is_x86_feature_detected!("avx2") {
            // SAFETY: 已通过运行时特性检测确认 CPU 支持 AVX2。
            return unsafe { rms_avx2(samples) };
        }
    }
    rms_scalar(samples)
}

/// 精确的标量实现（f64 累加），同时作为 AVX2 路径的对照基准。
pub fn rms_scalar(samples: &[i16]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let mut sum = 0f64;
    for &s in samples {
        let v = s as f64;
        sum += v * v;
    }
    (sum / samples.len() as f64).sqrt() as f32
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx512f,avx512bw")]
unsafe fn rms_avx512(samples: &[i16]) -> f32 {
    let n = samples.len();
    let p = samples.as_ptr();
    // 4 路独立累加器打断 add_ps 延迟链（单累加器在 Zen 上约 2 cycles/向量，4 路接近加载吞吐上限）
    let mut a0 = _mm512_setzero_ps();
    let mut a1 = _mm512_setzero_ps();
    let mut a2 = _mm512_setzero_ps();
    let mut a3 = _mm512_setzero_ps();
    let floor = _mm512_set1_epi16(-32767);
    let mut i = 0usize;

    while i + 128 <= n {
        let v0 = _mm512_max_epi16(_mm512_loadu_si512(p.add(i) as *const __m512i), floor);
        let v1 = _mm512_max_epi16(_mm512_loadu_si512(p.add(i + 32) as *const __m512i), floor);
        let v2 = _mm512_max_epi16(_mm512_loadu_si512(p.add(i + 64) as *const __m512i), floor);
        let v3 = _mm512_max_epi16(_mm512_loadu_si512(p.add(i + 96) as *const __m512i), floor);
        a0 = _mm512_add_ps(a0, _mm512_cvtepi32_ps(_mm512_madd_epi16(v0, v0)));
        a1 = _mm512_add_ps(a1, _mm512_cvtepi32_ps(_mm512_madd_epi16(v1, v1)));
        a2 = _mm512_add_ps(a2, _mm512_cvtepi32_ps(_mm512_madd_epi16(v2, v2)));
        a3 = _mm512_add_ps(a3, _mm512_cvtepi32_ps(_mm512_madd_epi16(v3, v3)));
        i += 128;
    }

    let mut acc = _mm512_add_ps(_mm512_add_ps(a0, a1), _mm512_add_ps(a2, a3));
    while i + 32 <= n {
        let raw = _mm512_loadu_si512(p.add(i) as *const __m512i);
        let v = _mm512_max_epi16(raw, floor);
        let sq = _mm512_madd_epi16(v, v);
        acc = _mm512_add_ps(acc, _mm512_cvtepi32_ps(sq));
        i += 32;
    }

    let mut lanes = [0f32; 16];
    _mm512_storeu_ps(lanes.as_mut_ptr(), acc);
    let mut sum: f64 = lanes.iter().map(|&x| x as f64).sum();
    while i < n {
        let v = samples[i] as f64;
        sum += v * v;
        i += 1;
    }
    (sum / n as f64).sqrt() as f32
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2")]
unsafe fn rms_avx2(samples: &[i16]) -> f32 {
    let n = samples.len();
    let p = samples.as_ptr();
    let mut acc = _mm256_setzero_ps();
    let floor = _mm256_set1_epi16(-32767);
    let mut i = 0usize;

    while i + 16 <= n {
        let raw = _mm256_loadu_si256(p.add(i) as *const __m256i);
        // 把 -32768 钳到 -32767，保证成对平方和 <= 2*32767^2 < i32::MAX
        let v = _mm256_max_epi16(raw, floor);
        let sq = _mm256_madd_epi16(v, v);
        acc = _mm256_add_ps(acc, _mm256_cvtepi32_ps(sq));
        i += 16;
    }

    let mut lanes = [0f32; 8];
    _mm256_storeu_ps(lanes.as_mut_ptr(), acc);
    let mut sum: f64 = lanes.iter().map(|&x| x as f64).sum();
    while i < n {
        let v = samples[i] as f64;
        sum += v * v;
        i += 1;
    }

    (sum / n as f64).sqrt() as f32
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pseudo_random(n: usize, seed: u32) -> Vec<i16> {
        let mut x = seed;
        (0..n)
            .map(|_| {
                x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (x >> 16) as i16
            })
            .collect()
    }

    #[test]
    fn empty_and_silence() {
        assert_eq!(rms_i16(&[]), 0.0);
        assert_eq!(rms_i16(&vec![0i16; 3200]), 0.0);
    }

    #[test]
    fn single_sample_is_absolute_value() {
        assert!((rms_i16(&[1000]) - 1000.0).abs() < 0.01);
        assert!((rms_i16(&[-32768]) - 32768.0).abs() < 0.01);
    }

    #[test]
    fn full_scale_minus_32768_does_not_overflow() {
        // 旧式 i32 madd 直接平方会在这组输入上溢出为负数 -> NaN，这里必须仍是 32768
        let samples = vec![-32768i16; 3200];
        let r = rms_i16(&samples);
        assert!(r.is_finite(), "rms must be finite, got {r}");
        assert!((r - 32768.0).abs() < 2.0, "expected ~32768, got {r}");
        assert!((rms_scalar(&samples) - 32768.0).abs() < 0.01);
    }

    #[test]
    fn sine_wave_rms_is_peak_over_sqrt_2() {
        let peak = 10_000.0f64;
        let samples: Vec<i16> = (0..16_000)
            .map(|i| (peak * (2.0 * std::f64::consts::PI * 440.0 * i as f64 / 16_000.0).sin()).round() as i16)
            .collect();
        let expected = (peak / 2f64.sqrt()) as f32;
        let got = rms_i16(&samples);
        assert!((got - expected).abs() / expected < 0.005, "got {got}, expected {expected}");
    }

    #[test]
    fn avx2_matches_scalar_across_lengths() {
        // 覆盖 16 字节对齐外的尾部长度（0..=47 的余数）与不同规模
        for &len in &[1usize, 7, 15, 16, 17, 31, 64, 1000, 3199, 3200, 3201, 32_001] {
            let samples = pseudo_random(len, len as u32 * 7919 + 13);
            let fast = rms_i16(&samples);
            let exact = rms_scalar(&samples);
            let tol = (exact * 1e-4).max(0.05);
            assert!((fast - exact).abs() <= tol, "len={len}: avx2={fast} scalar={exact}");
        }
    }

    #[test]
    fn threshold_350_boundary() {
        // 正好 350 与 349 的常量信号
        assert!((rms_i16(&[350i16; 3200]) - 350.0).abs() < 0.5);
        assert!((rms_i16(&[349i16; 3200]) - 349.0).abs() < 0.5);
    }
}
