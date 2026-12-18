use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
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
    pub timestamp_ms: u64,
}

#[cfg(target_os = "windows")]
pub fn spawn_dual_track_capture(tx: Sender<AudioChunk>) -> Arc<AtomicBool> {
    use std::thread;

    let running = Arc::new(AtomicBool::new(true));

    let run_lb = Arc::clone(&running);
    let tx_lb = tx.clone();
    thread::Builder::new()
        .name("wasapi-loopback".into())
        .spawn(move || {
            while run_lb.load(Ordering::Relaxed) {
                if let Err(e) = capture_loop(AudioTrack::SystemLoopback, Arc::clone(&run_lb), tx_lb.clone()) {
                    eprintln!("[WASAPI Loopback] 采集异常，500ms 后重连: {e}");
                    thread::sleep(std::time::Duration::from_millis(500));
                }
            }
        })
        .expect("无法创建系统内录线程");

    let run_mic = Arc::clone(&running);
    thread::Builder::new()
        .name("wasapi-mic".into())
        .spawn(move || {
            while run_mic.load(Ordering::Relaxed) {
                if let Err(e) = capture_loop(AudioTrack::Microphone, Arc::clone(&run_mic), tx.clone()) {
                    eprintln!("[WASAPI Mic] 采集异常，500ms 后重连: {e}");
                    thread::sleep(std::time::Duration::from_millis(500));
                }
            }
        })
        .expect("无法创建麦克风采集线程");

    running
}

#[cfg(target_os = "windows")]
fn capture_loop(
    track: AudioTrack,
    running: Arc<AtomicBool>,
    tx: Sender<AudioChunk>,
) -> anyhow::Result<()> {
    use std::collections::VecDeque;
    use std::time::{SystemTime, UNIX_EPOCH};
    use wasapi::{get_default_device, Direction, SampleType, ShareMode, WaveFormat};

    wasapi::initialize_mta().ok();

    let device_dir = match track {
        AudioTrack::SystemLoopback => Direction::Render,
        AudioTrack::Microphone => Direction::Capture,
    };

    let device = get_default_device(&device_dir)?;
    let mut audio_client = device.get_iaudioclient()?;
    let desired_format = WaveFormat::new(16, 16, &SampleType::Int, 16_000, 1, None);
    let (_def_time, min_time) = audio_client.get_periods()?;

    audio_client.initialize_client(
        &desired_format,
        min_time,
        &Direction::Capture,
        &ShareMode::Shared,
        true,
    )?;

    let h_event = audio_client.set_get_eventhandle()?;
    let capture_client = audio_client.get_audiocaptureclient()?;
    audio_client.start_stream()?;

    const CHUNK_BYTES: usize = 3200 * 2; // 200ms @ 16kHz mono i16
    let mut byte_queue: VecDeque<u8> = VecDeque::with_capacity(CHUNK_BYTES * 2);

    while running.load(Ordering::Relaxed) {
        let _ = h_event.wait_for_event(200);
        if !running.load(Ordering::Relaxed) {
            break;
        }
        let _ = capture_client.read_from_device_to_deque(&mut byte_queue);

        while byte_queue.len() >= CHUNK_BYTES {
            let mut pcm_i16 = Vec::with_capacity(3200);
            for _ in 0..3200 {
                let lo = byte_queue.pop_front().unwrap_or(0);
                let hi = byte_queue.pop_front().unwrap_or(0);
                pcm_i16.push(i16::from_le_bytes([lo, hi]));
            }
            let timestamp_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            if tx.blocking_send(AudioChunk { track, pcm_i16, timestamp_ms }).is_err() {
                break;
            }
        }
    }

    audio_client.stop_stream().ok();
    Ok(())
}
