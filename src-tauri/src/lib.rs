mod audio_capture;
mod privacy;
pub mod voiceprint;

use audio_capture::{AudioChunk, AudioTrack};

use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tokio::sync::mpsc;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptEvent {
    pub utterance_id: String,
    pub track: AudioTrack,
    pub speaker_id: Option<String>,
    pub speaker_name: String,
    pub confidence: u8,
    pub text: String,
    pub is_final: bool,
    pub timestamp_ms: u64,
}

struct MeetingState {
    running_flag: Mutex<Option<Arc<AtomicBool>>>,
}

#[tauri::command]
fn set_privacy_protection(window: WebviewWindow, enabled: bool) -> Result<String, String> {
    privacy::apply_capture_protection(&window, enabled)
}

#[tauri::command]
fn start_meeting_capture(app: AppHandle, state: State<'_, MeetingState>) -> Result<(), String> {
    let mut guard = state.running_flag.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Ok(());
    }

    // 64 帧 × 200 ms ≈ 12.8 s 缓冲；下游阻塞时由采集侧非阻塞丢弃并计入背压统计
    let (tx, mut rx) = mpsc::channel::<AudioChunk>(64);

    #[cfg(target_os = "windows")]
    let flag = audio_capture::spawn_dual_track_capture(tx);
    #[cfg(not(target_os = "windows"))]
    let flag = Arc::new(AtomicBool::new(true));

    *guard = Some(Arc::clone(&flag));

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut idx: u64 = 1;
        while let Some(chunk) = rx.recv().await {
            // RMS 已由 audio-core 在切帧时顺带算好（AVX2），这里不再重复扫描 3200 个采样
            let rms = chunk.rms;
            if chunk.is_silence || rms < 350.0 {
                continue;
            }
            let (speaker_id, speaker_name, confidence) = match chunk.track {
                AudioTrack::Microphone => (Some("p_me".into()), "我方（主讲）".into(), 100),
                AudioTrack::SystemLoopback => (None, "待匹配声纹".into(), 0),
            };
            let event = TranscriptEvent {
                utterance_id: format!("utt_{idx}"),
                track: chunk.track,
                speaker_id,
                speaker_name,
                confidence,
                text: format!("[检测到实时语音 RMS={rms:.0}] 等待接入 ASR 流式结果..."),
                is_final: false,
                timestamp_ms: chunk.timestamp_ms,
            };
            let _ = app_handle.emit("meeting:transcript", event);
            idx += 1;
        }
    });

    Ok(())
}

#[tauri::command]
fn stop_meeting_capture(state: State<'_, MeetingState>) -> Result<(), String> {
    let mut guard = state.running_flag.lock().map_err(|e| e.to_string())?;
    if let Some(flag) = guard.take() {
        flag.store(false, Ordering::Relaxed);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(MeetingState {
            running_flag: Mutex::new(None),
        })
        .setup(|app| {
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = privacy::apply_capture_protection(&main_win, true);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_privacy_protection,
            start_meeting_capture,
            stop_meeting_capture,
        ])
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
