//! 内录热路径基准：旧版字节队列链路 vs 新版 audio-core 链路。
//!
//! 运行：`cargo run --release --example loopback_bench`
//!
//! 对比口径（每帧 = 200 ms = 3200 采样 @ 16 kHz = 20 个 10 ms WASAPI 包）：
//! - legacy：wasapi 0.16 `read_from_device_to_deque` 内部逐字节 `push_back` 到
//!   `VecDeque<u8>` → 逐字节 `pop_front` 拼 i16 到新 `Vec` → `calc_rms`（f64 遍历）→
//!   `SystemTime::now()` 时间戳；
//! - optimized：`LoopbackPump::spare_bytes` 零拷贝直写 → `commit_spare`（未满帧快速通道 +
//!   AVX-512/AVX2 运行时派发 RMS + 采样时钟时间戳 + 统计，真实走 `meeting-audio-core` 代码）。
//!
//! 两侧都不含 tokio 通道发送与 WASAPI 事件等待；设备写入用 320B `copy_from_slice` 模拟。
//! 为抵消 CPU 频率漂移，交替运行多轮取中位数（同时打印最优一轮）。

use std::collections::VecDeque;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use meeting_audio_core::{AudioFormat, EmitStatus, LoopbackPump, PumpConfig};

const FRAME_SAMPLES: usize = 3_200;
const PACKET_SAMPLES: usize = 160; // 10 ms @ 16 kHz
const PACKETS_PER_FRAME: usize = 20;
const FRAMES: usize = 50_000; // 10000 秒 ≈ 2.8 小时音频
/// optimized 单轮耗时只有 ~10 ms，重复多轮把测量窗口拉长到 ~0.2 s 以抵消调度噪声
const OPT_REPEAT: usize = 20;
const TRIALS: usize = 5;

fn fmt_ns(ns_per_frame: f64) -> String {
    if ns_per_frame >= 1_000.0 {
        format!("{:.1} µs", ns_per_frame / 1_000.0)
    } else {
        format!("{:.0} ns", ns_per_frame)
    }
}

fn run_legacy(packets: &[[u8; PACKET_SAMPLES * 2]]) -> f64 {
    let frames = FRAMES;
    let mut q: VecDeque<u8> = VecDeque::with_capacity(FRAME_SAMPLES * 4);
    let mut acc = 0usize;
    let start = Instant::now();
    for _ in 0..frames {
        // 20 个设备包：wasapi 0.16 的 read_from_device_to_deque 是逐字节 push_back
        for pkt in packets {
            for &b in pkt.iter() {
                q.push_back(b);
            }
        }
        // 旧 decode：逐字节 pop_front 两次拼 i16，push 到新 Vec
        let mut pcm: Vec<i16> = Vec::with_capacity(FRAME_SAMPLES);
        while q.len() >= FRAME_SAMPLES * 2 {
            for _ in 0..FRAME_SAMPLES {
                let lo = q.pop_front().unwrap_or(0);
                let hi = q.pop_front().unwrap_or(0);
                pcm.push(i16::from_le_bytes([lo, hi]));
            }
            // 旧 calc_rms
            let sum_sq: f64 = pcm.iter().map(|&s| (s as f64) * (s as f64)).sum();
            let rms = (sum_sq / pcm.len() as f64).sqrt() as f32;
            let _ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            acc += rms.to_bits() as usize + pcm.len();
        }
    }
    let elapsed = start.elapsed();
    std::hint::black_box(acc);
    elapsed.as_nanos() as f64 / frames as f64
}

fn run_optimized(packets: &[[u8; PACKET_SAMPLES * 2]]) -> f64 {
    let frames = FRAMES;
    let mut pump = LoopbackPump::new(AudioFormat::target(), PumpConfig::default(), 1_700_000_000_000).unwrap();
    let mut acc = 0usize;
    let start = Instant::now();
    for _ in 0..OPT_REPEAT {
        for _ in 0..frames {
            for pkt in packets {
                // 模拟 wasapi `read_from_device`：memcpy 设备缓冲（320B）→ 帧缓冲剩余空间
                let spare = pump.spare_bytes(PACKET_SAMPLES);
                spare[..PACKET_SAMPLES * 2].copy_from_slice(pkt);
                let status = pump.commit_spare(PACKET_SAMPLES, &mut |ev| {
                    acc += ev.rms.to_bits() as usize + ev.pcm.len();
                    EmitStatus::Ok
                });
                debug_assert_eq!(status, EmitStatus::Ok);
            }
        }
    }
    let elapsed = start.elapsed();
    std::hint::black_box(acc);
    elapsed.as_nanos() as f64 / (frames * OPT_REPEAT) as f64
}

fn main() {
    // 20 个 10 ms 包（i16 采样 + 对应的 LE 字节流），覆盖正负幅度
    let mut packets: Vec<[u8; PACKET_SAMPLES * 2]> = Vec::new();
    for p in 0..PACKETS_PER_FRAME {
        let mut buf = [0u8; PACKET_SAMPLES * 2];
        for i in 0..PACKET_SAMPLES {
            let t = (p * PACKET_SAMPLES + i) as f32;
            let v = ((t * 0.07).sin() * 6_000.0 + (t * 0.31).cos() * 1_500.0) as i16;
            buf[i * 2..i * 2 + 2].copy_from_slice(&v.to_le_bytes());
        }
        packets.push(buf);
    }

    let mut legacy_runs = Vec::with_capacity(TRIALS);
    let mut opt_runs = Vec::with_capacity(TRIALS);
    // 交替测量，避免先跑 legacy 长时间满载导致 CPU 降频、把 optimized 测偏慢
    for _ in 0..TRIALS {
        opt_runs.push(run_optimized(std::hint::black_box(&packets)));
        legacy_runs.push(run_legacy(std::hint::black_box(&packets)));
    }
    legacy_runs.sort_by(|a, b| a.partial_cmp(b).unwrap());
    opt_runs.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let legacy = legacy_runs[TRIALS / 2];
    let optimized = opt_runs[TRIALS / 2];
    let speedup = legacy / optimized;
    let realtime_ns = 200_000_000.0;

    println!("=== 内录热路径基准（单帧 = 200 ms / 3200 采样 / {} 个 10 ms 设备包）===", PACKETS_PER_FRAME);
    println!(
        "测试帧数 : {FRAMES} × {TRIALS} 轮取中位数（每轮约 {:.1} 小时音频）",
        FRAMES as f64 * 0.2 / 3600.0
    );
    println!(
        "legacy   : {:>10} / 帧 (min {:.1} µs, max {:.1} µs)",
        fmt_ns(legacy),
        legacy_runs[0] / 1_000.0,
        legacy_runs[TRIALS - 1] / 1_000.0
    );
    println!(
        "optimized: {:>10} / 帧 (min {:.0} ns, max {:.0} ns)",
        fmt_ns(optimized),
        opt_runs[0],
        opt_runs[TRIALS - 1]
    );
    println!("speedup  : {:.1}x", speedup);
    println!(
        "实时占用 : legacy {:.4}% -> optimized {:.5}%",
        legacy / realtime_ns * 100.0,
        optimized / realtime_ns * 100.0
    );
}
