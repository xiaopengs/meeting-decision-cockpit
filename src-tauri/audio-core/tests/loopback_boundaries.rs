//! 内录（WASAPI Loopback）边界场景集成测试。
//!
//! 通过假时钟驱动 `LoopbackPump`，覆盖真实设备上会遇到的各类边界：
//! 无播放静音、事件超时、设备切换 / 失效、数据不连续、原生格式回退（48k 立体声 float32）、
//! 超长休眠、背压丢弃、下游关闭、跨包半采样、超长会议时间戳零漂移、非法格式拒绝等。

use meeting_audio_core::{
    AudioFormat, ConvertError, EmitStatus, LoopbackPump, PacketFlags, PcmEvent, PumpConfig,
    SampleEncoding,
};

const FRAME: usize = 3_200; // 200 ms @ 16 kHz
const FRAME_MS: u64 = 200;

fn target_pump(base_ms: u64) -> LoopbackPump {
    LoopbackPump::new(AudioFormat::target(), PumpConfig::default(), base_ms).unwrap()
}

fn ok_push(pump: &mut LoopbackPump, pcm: &[i16], flags: PacketFlags, now: u64, out: &mut Vec<PcmEvent>) -> EmitStatus {
    pump.on_samples(pcm, flags, now, &mut |ev| {
        out.push(ev);
        EmitStatus::Ok
    })
}

fn ok_idle(pump: &mut LoopbackPump, now: u64, out: &mut Vec<PcmEvent>) -> EmitStatus {
    pump.on_idle(now, &mut |ev| {
        out.push(ev);
        EmitStatus::Ok
    })
}

fn assert_monotonic(events: &[PcmEvent]) {
    for w in events.windows(2) {
        assert!(w[1].seq == w[0].seq + 1, "seq must be contiguous: {} -> {}", w[0].seq, w[1].seq);
        assert!(
            w[1].timestamp_ms > w[0].timestamp_ms,
            "timestamps must be strictly increasing: {} -> {}",
            w[0].timestamp_ms,
            w[1].timestamp_ms
        );
    }
}

// ---------------------------------------------------------------------------
// 1. 无播放 / 静默：设备不给任何数据包，靠 on_idle 按采样时钟补静音帧
// ---------------------------------------------------------------------------

#[test]
fn boundary_01_idle_loopback_injects_silence_at_cadence() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();

    // 到期前（距 base 不足 200ms）不补帧，帧不会提前出现
    for now in [1_000_000u64, 1_000_050, 1_000_199] {
        ok_idle(&mut pump, now, &mut events);
    }
    assert!(events.is_empty(), "no silence frame before the first 200ms deadline");

    // 从 1_000_200 开始每秒检查一次：每 200ms 恰好补 1 帧
    for i in 1..=10u64 {
        ok_idle(&mut pump, 1_000_000 + i * FRAME_MS, &mut events);
    }
    assert_eq!(events.len(), 10);
    for (i, ev) in events.iter().enumerate() {
        assert_eq!(ev.seq, i as u64);
        assert_eq!(ev.timestamp_ms, 1_000_000 + (i as u64 + 1) * FRAME_MS);
        assert!(ev.is_silence);
        assert_eq!(ev.rms, 0.0);
        assert_eq!(ev.pcm.len(), FRAME);
        assert!(ev.pcm.iter().all(|&s| s == 0));
    }
    let st = pump.stats();
    assert_eq!(st.silence_frames_injected, 10);
    assert_eq!(st.silence_frames_emitted, 10);
    assert_eq!(st.frames_emitted, 10);
    assert_eq!(st.samples_emitted, 10 * FRAME as u64);
    assert_eq!(st.idle_ticks, 13);
}

#[test]
fn boundary_02_idle_ticks_before_deadline_are_cheap_noops() {
    let mut pump = target_pump(500_000);
    let mut events = Vec::new();
    // 模拟 200ms 内 wait_for_event 每 10ms 超时一次
    for i in 0..20u64 {
        ok_idle(&mut pump, 500_000 + i * 10, &mut events);
    }
    assert!(events.is_empty());
    assert_eq!(pump.stats().idle_ticks, 20);
    assert_eq!(pump.stats().silence_frames_injected, 0);
    // 200ms 整点补第 1 帧
    ok_idle(&mut pump, 500_200, &mut events);
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].timestamp_ms, 500_200);
}

#[test]
fn boundary_03_idle_then_real_audio_resumes_cleanly() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();

    ok_idle(&mut pump, 1_000_200, &mut events); // 静音帧 #0
    ok_idle(&mut pump, 1_000_400, &mut events); // 静音帧 #1
    assert_eq!(events.len(), 2);

    // 系统恢复播放：一帧真实音频（均值 1000）
    let pcm = vec![1000i16; FRAME];
    ok_push(&mut pump, &pcm, PacketFlags::default(), 1_000_600, &mut events);
    assert_eq!(events.len(), 3);
    let ev = &events[2];
    assert_eq!(ev.seq, 2);
    assert_eq!(ev.timestamp_ms, 1_000_600);
    assert!(!ev.is_silence);
    assert!((ev.rms - 1000.0).abs() < 0.01);
    assert!(ev.pcm.iter().all(|&v| v == 1000));

    // 再次停顿：采样时钟继续按 200ms 推进
    ok_idle(&mut pump, 1_000_800, &mut events);
    assert_eq!(events.len(), 4);
    assert_eq!(events[3].seq, 3);
    assert_eq!(events[3].timestamp_ms, 1_000_800);
    assert!(events[3].is_silence);
    assert_monotonic(&events);
}

#[test]
fn boundary_04_continuous_data_never_triggers_silence_injection() {
    let mut pump = target_pump(2_000_000);
    let mut events = Vec::new();
    // 2 秒真实数据：每 10ms 一个 160 采样包，每 200ms 额外调用一次 on_idle 模拟事件轮询
    for p in 0..200u64 {
        let now = 2_000_000 + (p + 1) * 10;
        let pcm = vec![(p % 100) as i16 * 10; 160];
        let st = ok_push(&mut pump, &pcm, PacketFlags::default(), now, &mut events);
        assert_eq!(st, EmitStatus::Ok);
        if (p + 1) % 20 == 0 {
            ok_idle(&mut pump, now, &mut events);
        }
    }
    assert_eq!(events.len(), 10);
    assert!(events.iter().all(|e| !e.is_silence && e.pcm.len() == FRAME));
    assert_eq!(pump.stats().silence_frames_injected, 0);
    assert_eq!(pump.stats().idle_ticks, 10);
    for (i, ev) in events.iter().enumerate() {
        assert_eq!(ev.timestamp_ms, 2_000_000 + (i as u64 + 1) * FRAME_MS);
    }
}

// ---------------------------------------------------------------------------
// 2. 包大小边界：超大包 / 半帧 / 空包 / 1 采样包 / 静音标志
// ---------------------------------------------------------------------------

#[test]
fn boundary_05_oversized_single_packet_splits_into_multiple_frames() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    // 一次 1 秒（16000 采样）的积压包 -> 5 帧，无残留
    let st = ok_push(&mut pump, &vec![500i16; 16_000], PacketFlags::default(), 1_001_000, &mut events);
    assert_eq!(st, EmitStatus::Ok);
    assert_eq!(events.len(), 5);
    assert_eq!(pump.pending_samples(), 0);
    for (i, ev) in events.iter().enumerate() {
        assert_eq!(ev.seq, i as u64);
        assert_eq!(ev.timestamp_ms, 1_000_000 + (i as u64 + 1) * FRAME_MS);
        assert!((ev.rms - 500.0).abs() < 0.01, "rms={}", ev.rms);
    }
}

#[test]
fn boundary_06_partial_frame_is_padded_with_silence_when_playback_stops() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    ok_push(&mut pump, &vec![100i16; 1_000], PacketFlags::default(), 1_000_100, &mut events);
    assert!(events.is_empty());
    assert_eq!(pump.pending_samples(), 1_000);

    // 播放中断：到期时把半帧补齐为完整帧（保留已采到的 1000 个真实采样）
    ok_idle(&mut pump, 1_000_200, &mut events);
    assert_eq!(events.len(), 1);
    let ev = &events[0];
    assert_eq!(ev.pcm.len(), FRAME);
    assert_eq!(ev.pcm[..1_000].iter().filter(|&&v| v == 100).count(), 1_000);
    assert!(ev.pcm[1_000..].iter().all(|&v| v == 0));
    assert!(!ev.is_silence, "frame contains real samples so it is not a pure silence frame");
    // RMS = sqrt(1000*100^2 / 3200) ≈ 55.9
    let expected = ((1_000.0 * 100.0 * 100.0) / 3_200.0f32).sqrt();
    assert!((ev.rms - expected).abs() < 0.05, "got {} expected {expected}", ev.rms);
    assert_eq!(pump.pending_samples(), 0);
    assert_eq!(pump.stats().silence_frames_injected, 1);

    // 后续无数据继续按节拍补纯静音帧
    ok_idle(&mut pump, 1_000_400, &mut events);
    assert_eq!(events.len(), 2);
    assert!(events[1].is_silence);
    assert_eq!(events[1].timestamp_ms, 1_000_400);
}

#[test]
fn boundary_07_empty_and_tiny_packets_are_handled() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    // 空包：不产生帧，也不破坏状态
    assert_eq!(ok_push(&mut pump, &[], PacketFlags::default(), 1_000_010, &mut events), EmitStatus::Ok);
    assert_eq!(pump.on_bytes(&[], PacketFlags::default(), 1_000_010, &mut |_| EmitStatus::Ok), EmitStatus::Ok);
    assert!(events.is_empty());

    // 1 采样一包 × 3200 包
    for i in 0..FRAME {
        let st = ok_push(&mut pump, &[(i % 7) as i16], PacketFlags::default(), 1_000_020, &mut events);
        assert_eq!(st, EmitStatus::Ok);
    }
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].pcm.len(), FRAME);
    assert_eq!(pump.pending_samples(), 0);
}

#[test]
fn boundary_08_silent_flag_ignores_undefined_buffer_and_marks_silence() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    // AUDCLNT_BUFFERFLAGS_SILENT：即使缓冲区里是垃圾数据也必须当作全零处理
    let garbage = vec![12345i16; FRAME];
    let flags = PacketFlags { silent: true, discontinuity: false };
    ok_push(&mut pump, &garbage, flags, 1_000_200, &mut events);
    assert_eq!(events.len(), 1);
    assert!(events[0].is_silence);
    assert_eq!(events[0].rms, 0.0);
    assert!(events[0].pcm.iter().all(|&v| v == 0));

    // 静音标志包长度超过一帧：拆成两帧，全部标记静音
    ok_push(&mut pump, &vec![1i16; FRAME * 2], flags, 1_000_600, &mut events);
    assert_eq!(events.len(), 3);
    assert!(events[1].is_silence && events[2].is_silence);
}

// ---------------------------------------------------------------------------
// 3. 数据不连续、设备失效、默认设备切换、重连退避与时间戳重锚
// ---------------------------------------------------------------------------

#[test]
fn boundary_09_discontinuity_discards_partial_frame_and_rebases_clock() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();

    ok_push(&mut pump, &vec![111i16; 1_500], PacketFlags::default(), 1_000_100, &mut events);
    assert_eq!(pump.pending_samples(), 1_500);

    // 5 秒后出现数据不连续（例如设备端丢包 / 驱动重置）：半帧必须丢弃，不能和新数据拼帧
    let flags = PacketFlags { silent: false, discontinuity: true };
    ok_push(&mut pump, &vec![222i16; FRAME], flags, 1_005_000, &mut events);

    assert_eq!(pump.stats().discontinuity_resets, 1);
    assert_eq!(pump.stats().partial_samples_discarded, 1_500);
    assert_eq!(events.len(), 1);
    assert!(events[0].pcm.iter().all(|&v| v == 222), "new frame must not contain stale samples");
    // 时钟已重锚到不连续发生的时刻：base = 1_005_000 -> 该帧结束于 1_005_200
    assert_eq!(events[0].timestamp_ms, 1_005_200);

    // 下一帧继续按 200ms 步进
    ok_push(&mut pump, &vec![222i16; FRAME], PacketFlags::default(), 1_005_400, &mut events);
    assert_eq!(events[1].timestamp_ms, 1_005_400);
    assert_monotonic(&events);
}

#[test]
fn boundary_10_device_error_backoff_caps_and_resets_after_reconnect() {
    let mut pump = target_pump(1_000_000);
    // 半帧在出错时必须被丢弃
    ok_push(&mut pump, &vec![5i16; 800], PacketFlags::default(), 1_000_100, &mut Vec::new());
    assert_eq!(pump.pending_samples(), 800);

    let delays: Vec<u64> = (0..6).map(|_| pump.on_error(1_000_200)).collect();
    assert_eq!(delays, vec![500, 1_000, 2_000, 4_000, 5_000, 5_000]);
    assert_eq!(pump.stats().device_errors, 6);
    assert_eq!(pump.stats().partial_samples_discarded, 800);
    assert_eq!(pump.pending_samples(), 0);

    // 重连成功：退避重置，且只统计一次 reconnect
    pump.on_connected(1_030_000);
    assert_eq!(pump.stats().reconnects, 1);
    pump.on_connected(1_030_500); // 未经历新的错误，不重复计数
    assert_eq!(pump.stats().reconnects, 1);
    assert_eq!(pump.on_error(1_030_600), 500, "backoff must reset after a successful connection");
    assert_eq!(pump.stats().device_errors, 7);
}

#[test]
fn boundary_11_reconnect_rebases_clock_and_timestamps_stay_monotonic() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    for i in 0..3u64 {
        ok_push(
            &mut pump,
            &vec![300i16; FRAME],
            PacketFlags::default(),
            1_000_000 + (i + 1) * FRAME_MS,
            &mut events,
        );
    }
    assert_eq!(events.iter().map(|e| e.timestamp_ms).collect::<Vec<_>>(), vec![1_000_200, 1_000_400, 1_000_600]);

    // 设备失效（例如用户把默认输出从扬声器切到耳机）→ 退避 500ms 后重连
    let delay = pump.on_error(1_000_700);
    assert_eq!(delay, 500);
    let reconnect_at = 1_000_700 + delay;
    pump.on_connected(reconnect_at);
    assert_eq!(pump.stats().reconnects, 1);

    // 重连后的第一帧：时间戳对齐真实时间，不压缩、不回退
    ok_push(&mut pump, &vec![300i16; FRAME], PacketFlags::default(), reconnect_at + FRAME_MS, &mut events);
    assert_eq!(events.len(), 4);
    let ts = events[3].timestamp_ms;
    assert_eq!(ts, reconnect_at + FRAME_MS, "first frame after reconnect should end in real time");
    assert!(ts > events[2].timestamp_ms);
    // 两帧之间的间隔 = 上一帧结束后到出错 100ms + 退避 500ms + 新帧 200ms，
    // 真实反映采集空窗，而不是被压缩成固定 200ms
    assert_eq!(ts - events[2].timestamp_ms, 100 + 500 + FRAME_MS);
    assert_monotonic(&events);
}

#[test]
fn boundary_12_system_sleep_or_long_stall_rebases_without_silence_storm() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    ok_push(&mut pump, &vec![10i16; FRAME], PacketFlags::default(), 1_000_200, &mut events);
    assert_eq!(events.len(), 1);

    // 笔记本合盖休眠 1 小时后唤醒：wait_for_event 超时回调 on_idle
    let wake_at = 1_000_000 + 3_600_000;
    ok_idle(&mut pump, wake_at, &mut events);
    assert_eq!(events.len(), 1, "must not flood silence frames after a long sleep");
    assert_eq!(pump.stats().clock_rebases, 1);
    assert_eq!(pump.stats().silence_frames_injected, 0);

    // 重锚后下一帧从唤醒时刻继续
    ok_idle(&mut pump, wake_at + FRAME_MS, &mut events);
    assert_eq!(events.len(), 2);
    assert!(events[1].is_silence);
    assert_eq!(events[1].timestamp_ms, wake_at + FRAME_MS);
    assert!(events[1].timestamp_ms > events[0].timestamp_ms);
}

#[test]
fn boundary_13_idle_burst_is_bounded_per_tick() {
    let mut pump = target_pump(1_000_000);
    let mut events = Vec::new();
    // 落后 9 帧（1800ms）但未超过 max_silence_burst=10 帧阈值：单次 tick 补齐 9 帧
    ok_idle(&mut pump, 1_001_800, &mut events);
    assert_eq!(events.len(), 9);
    assert_eq!(pump.stats().clock_rebases, 0);
    // 再来一次同时间 tick 不应重复补帧（第 10 帧尚未到期）
    ok_idle(&mut pump, 1_001_800, &mut events);
    assert_eq!(events.len(), 9);
    // 到期后补第 10 帧
    ok_idle(&mut pump, 1_002_000, &mut events);
    assert_eq!(events.len(), 10);
}

// ---------------------------------------------------------------------------
// 4. 原生格式回退（自动转换失败：48k 立体声 float32 / int16）
// ---------------------------------------------------------------------------

#[test]
fn boundary_14_native_48k_stereo_float32_fallback_end_to_end() {
    let native = AudioFormat::new(48_000, 2, SampleEncoding::Float32).unwrap();
    let mut pump = LoopbackPump::new(native, PumpConfig::default(), 2_000_000).unwrap();
    let mut events = Vec::new();

    // 20 个 10ms 包 = 200ms 音频（每包 480 帧 × 2 声道 f32）
    let mut packet = Vec::with_capacity(480 * 8);
    for _ in 0..480 {
        packet.extend_from_slice(&0.25f32.to_le_bytes());
        packet.extend_from_slice(&0.25f32.to_le_bytes());
    }
    for p in 0..20u64 {
        let st = pump.on_bytes(&packet, PacketFlags::default(), 2_000_000 + (p + 1) * 10, &mut |ev| {
            events.push(ev);
            EmitStatus::Ok
        });
        assert_eq!(st, EmitStatus::Ok);
    }
    assert_eq!(events.len(), 1, "exactly one 200ms frame from 200ms native audio");
    let ev = &events[0];
    assert_eq!(ev.pcm.len(), FRAME);
    assert_eq!(ev.timestamp_ms, 2_000_200);
    // 0.25 * 32767 = 8191.75 -> 8192（±1 容差覆盖抽取平均的四舍五入）
    assert!(ev.pcm.iter().all(|&v| (v as i32 - 8192).abs() <= 1), "sample[0]={}", ev.pcm[0]);
    assert!((ev.rms - 8192.0).abs() < 2.0);
    assert!(!ev.is_silence);
}

#[test]
fn boundary_15_native_48k_stereo_int16_phase_inverted_channels_cancel() {
    let native = AudioFormat::new(48_000, 2, SampleEncoding::Int16).unwrap();
    let mut pump = LoopbackPump::new(native, PumpConfig::default(), 1_000_000).unwrap();
    let mut events = Vec::new();
    // L=+1000, R=-1000 -> 下混为 0（相位抵消）：输出全零，RMS 0
    let mut packet = Vec::new();
    for _ in 0..480 {
        packet.extend_from_slice(&1000i16.to_le_bytes());
        packet.extend_from_slice(&(-1000i16).to_le_bytes());
    }
    for _ in 0..20 {
        pump.on_bytes(&packet, PacketFlags::default(), 1_000_200, &mut |ev| {
            events.push(ev);
            EmitStatus::Ok
        });
    }
    assert_eq!(events.len(), 1);
    assert!(events[0].pcm.iter().all(|&v| v == 0));
    assert_eq!(events[0].rms, 0.0);
}

#[test]
fn boundary_16_native_44k1_odd_byte_packets_through_pump() {
    let native = AudioFormat::new(44_100, 1, SampleEncoding::Int16).unwrap();
    let mut pump = LoopbackPump::new(native, PumpConfig::default(), 1_000_000).unwrap();
    let mut events = Vec::new();
    // 1 秒 44.1k 常量 2000，但每包只有 7 字节（会切在半个采样中间）
    let samples = vec![2000i16; 44_100];
    let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    for (i, chunk) in bytes.chunks(7).enumerate() {
        let status = pump.on_bytes(chunk, PacketFlags::default(), 1_000_000 + i as u64, &mut |ev| {
            events.push(ev);
            EmitStatus::Ok
        });
        assert_eq!(status, EmitStatus::Ok);
    }
    // 1 秒 -> 5 帧（16k 输出）且无残留
    assert_eq!(events.len(), 5, "1s @16k should produce 5 frames of 200ms");
    assert_eq!(pump.pending_samples(), 0);
    assert!(events.iter().all(|e| e.pcm.iter().all(|&v| v == 2000)));
    for (i, ev) in events.iter().enumerate() {
        assert_eq!(ev.timestamp_ms, 1_000_000 + (i as u64 + 1) * FRAME_MS);
    }
}

// ---------------------------------------------------------------------------
// 5. 背压、下游关闭、非法配置、长时间零漂移
// ---------------------------------------------------------------------------

#[test]
fn boundary_17_backpressure_drops_are_counted_and_never_block() {
    let mut pump = target_pump(1_000_000);
    let mut delivered = 0usize;
    // 下游队列持续满：5 帧全部 Dropped，但采集侧照常逐帧回调、不中断
    let st = pump.on_samples(&vec![1i16; FRAME * 5], PacketFlags::default(), 1_000_200, &mut |_| {
        delivered += 1;
        EmitStatus::Dropped
    });
    assert_eq!(st, EmitStatus::Dropped);
    assert_eq!(delivered, 5);
    assert_eq!(pump.stats().backpressure_drops, 5);
    assert_eq!(pump.stats().frames_emitted, 5);

    // 下游恢复：后续帧正常接收
    let mut ok_count = 0usize;
    let st2 = pump.on_samples(&vec![1i16; FRAME], PacketFlags::default(), 1_000_400, &mut |_| {
        ok_count += 1;
        EmitStatus::Ok
    });
    assert_eq!(st2, EmitStatus::Ok);
    assert_eq!(ok_count, 1);
    assert_eq!(pump.stats().backpressure_drops, 5);
}

#[test]
fn boundary_18_receiver_closed_stops_emission_immediately() {
    let mut pump = target_pump(1_000_000);
    let mut calls = 0usize;
    // 一次推入 3 帧；第 1 帧回调即返回 Closed，后面两帧不再回调
    let st = pump.on_samples(&vec![1i16; FRAME * 3], PacketFlags::default(), 1_000_200, &mut |_| {
        calls += 1;
        EmitStatus::Closed
    });
    assert_eq!(st, EmitStatus::Closed);
    assert_eq!(calls, 1);

    // 已关闭的通道在 idle 补帧时同样立即停止
    let mut idle_calls = 0usize;
    let st2 = pump.on_idle(1_001_000, &mut |_| {
        idle_calls += 1;
        EmitStatus::Closed
    });
    assert_eq!(st2, EmitStatus::Closed);
    assert!(idle_calls <= 1);
}

#[test]
fn boundary_19_invalid_config_and_format_are_rejected() {
    assert_eq!(
        LoopbackPump::new(AudioFormat::target(), PumpConfig { frame_samples: 0, ..PumpConfig::default() }, 0).err(),
        Some(ConvertError::InvalidFrameSize)
    );
    assert_eq!(
        LoopbackPump::new(AudioFormat::target(), PumpConfig { sample_rate: 48_000, ..PumpConfig::default() }, 0).err(),
        Some(ConvertError::UnsupportedRate(48_000))
    );
    let bad = AudioFormat { sample_rate: 16_000, channels: 0, encoding: SampleEncoding::Int16 };
    assert_eq!(
        LoopbackPump::new(bad, PumpConfig::default(), 0).err(),
        Some(ConvertError::UnsupportedChannels(0))
    );
    let bad_rate = AudioFormat { sample_rate: 0, channels: 1, encoding: SampleEncoding::Int16 };
    assert_eq!(
        LoopbackPump::new(bad_rate, PumpConfig::default(), 0).err(),
        Some(ConvertError::UnsupportedRate(0))
    );
}

#[test]
fn boundary_20_one_hour_meeting_has_exact_cadence_and_zero_drift() {
    let base = 1_700_000_000_000u64;
    let mut pump = target_pump(base);
    let frames_total: u64 = 18_000; // 1 小时 = 18000 × 200ms
    let mut last_seq = 0u64;
    let mut last_ts = 0u64;
    let mut count = 0u64;
    let mut bad = 0u64;

    for i in 1..=frames_total {
        let now = base + i * FRAME_MS;
        let st = pump.on_idle(now, &mut |ev| {
            count += 1;
            if ev.seq != i - 1 || ev.timestamp_ms != now || !ev.is_silence {
                bad += 1;
            }
            last_seq = ev.seq;
            last_ts = ev.timestamp_ms;
            EmitStatus::Ok
        });
        assert_eq!(st, EmitStatus::Ok);
    }

    assert_eq!(bad, 0, "every frame must keep exact 200ms cadence");
    assert_eq!(count, frames_total);
    assert_eq!(last_seq, frames_total - 1);
    assert_eq!(last_ts, base + frames_total * FRAME_MS);
    let st = pump.stats();
    assert_eq!(st.frames_emitted, frames_total);
    assert_eq!(st.samples_emitted, frames_total * FRAME as u64);
    // 1 小时内不产生任何时钟重锚（无浮点漂移累积）
    assert_eq!(st.clock_rebases, 0);
}

#[test]
fn boundary_21_samples_are_conserved_when_mixing_packets_and_partials() {
    // 把一个 3.5 秒的伪随机流切成不等长包（1、3、17、97、1001 采样），验证
    // 总输出采样数 = 完整帧数 × 3200，且逐采样顺序不变
    let mut pump = target_pump(1_000_000);
    let total = 56_000usize;
    let stream: Vec<i16> = (0..total).map(|i| ((i * 131) % 20_000) as i16 - 10_000).collect();
    let sizes = [1usize, 3, 17, 97, 1_001];
    let mut pos = 0usize;
    let mut k = 0usize;
    let mut frames = 0u64;
    let mut flat: Vec<i16> = Vec::new();
    while pos < total {
        let n = sizes[k % sizes.len()].min(total - pos);
        k += 1;
        pump.on_samples(&stream[pos..pos + n], PacketFlags::default(), 1_000_000 + pos as u64, &mut |ev| {
            frames += 1;
            flat.extend_from_slice(&ev.pcm);
            EmitStatus::Ok
        });
        pos += n;
    }
    let expected_frames = (total / FRAME) as u64;
    assert_eq!(frames, expected_frames);
    assert_eq!(pump.pending_samples(), total % FRAME);
    assert_eq!(flat.len(), expected_frames as usize * FRAME);
    assert_eq!(&flat[..], &stream[..expected_frames as usize * FRAME]);
}
