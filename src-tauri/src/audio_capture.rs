//! 双轨音频采集：系统内录（WASAPI Loopback，对方）+ 麦克风（我方）。
//!
//! 本文件只负责「轨道 → 线程 → channel」的编排；内录链路的全部编解码、帧切分、
//! 静音补帧、退避重连与统计逻辑都收敛在 `src-tauri/audio-core`（可跨平台 `cargo test`）。

use serde::Serialize;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use tokio::sync::mpsc::Sender;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AudioTrack {
    Microphone,
    SystemLoopback,
}

#[derive(Debug, Clone)]
pub struct AudioChunk {
    pub track: AudioTrack,
    pub pcm_i16: Vec<i16>,
    /// 由 audio-core 在切帧时顺带算好的 RMS（消费者不再重复扫描）
    pub rms: f32,
    /// 该帧由静音/补帧路径产生
    pub is_silence: bool,
    /// 采样时钟锚定的帧结束时间（epoch ms），不受背压 / 补帧影响
    pub timestamp_ms: u64,
}

/// 启动内录 + 麦克风两条采集轨（Windows）。
///
/// 投递使用非阻塞 `try_send`：下游队列满时丢弃该帧并计入背压统计，采集线程绝不被阻塞。
#[cfg(target_os = "windows")]
pub fn spawn_dual_track_capture(tx: Sender<AudioChunk>) -> Arc<AtomicBool> {
    use meeting_audio_core::wasapi_driver::run_track_loop;
    use meeting_audio_core::{EmitStatus, PcmEvent};
    use std::thread;
    use tokio::sync::mpsc::error::TrySendError;

    let running = Arc::new(AtomicBool::new(true));

    for (track, loopback) in [
        (AudioTrack::SystemLoopback, true),
        (AudioTrack::Microphone, false),
    ] {
        let run = Arc::clone(&running);
        let tx = tx.clone();
        thread::Builder::new()
            .name(if loopback { "wasapi-loopback".into() } else { "wasapi-mic".into() })
            .spawn(move || {
                run_track_loop(loopback, run, |ev: PcmEvent| {
                    let chunk = AudioChunk {
                        track,
                        pcm_i16: ev.pcm,
                        rms: ev.rms,
                        is_silence: ev.is_silence,
                        timestamp_ms: ev.timestamp_ms,
                    };
                    match tx.try_send(chunk) {
                        Ok(()) => EmitStatus::Ok,
                        Err(TrySendError::Full(_)) => EmitStatus::Dropped,
                        Err(TrySendError::Closed(_)) => EmitStatus::Closed,
                    }
                });
            })
            .expect("无法创建 WASAPI 采集线程");
    }

    running
}

#[cfg(not(target_os = "windows"))]
pub fn spawn_dual_track_capture(_tx: Sender<AudioChunk>) -> Arc<AtomicBool> {
    // 非 Windows 平台暂无设备采集实现（用于跑通命令链路与自动化测试）
    Arc::new(AtomicBool::new(true))
}
