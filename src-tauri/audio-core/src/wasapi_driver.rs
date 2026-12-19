//! Windows WASAPI 采集驱动：系统内录（Loopback）/ 麦克风 → 16 kHz 单声道 PCM 帧。
//!
//! 相比旧实现的关键改动：
//! 1. **读取路径**：用 `AudioCaptureClient::read_from_device(&mut [u8])` 直接把设备缓冲区
//!    memcpy 进可复用缓冲，替代旧版 `read_from_device_to_deque`（wasapi 0.16 内部逐字节
//!    `push_back` 到 `VecDeque<u8>`）+ 逐字节 `pop_front` 拼 i16；
//! 2. **格式协商回退**：优先请求 `AUTOCONVERTPCM` 的 16k/单声道/i16；若设备拒绝
//!    （部分驱动不支持自动转换），自动改用 `GetMixFormat()` 的原生格式（常见 48k 立体声
//!    float32）原生采集，由 `meeting-audio-core` 做降声道 + 抗混叠抽取；
//! 3. **错误不再被吞掉**：旧版 `let _ = read_from_device_to_deque(...)` 会吞掉
//!    `AUDCLNT_E_DEVICE_INVALIDATED` 等错误，导致默认输出设备切换后内录永久失效；现在任何
//!    读包 / 等待错误都会结束会话进入退避重连；
//! 4. **无数据补静音**：回环在系统无播放时可能长时间没有数据包，`wait_for_event` 超时后由
//!    `LoopbackPump::on_idle` 按采样时钟补静音帧，避免下游时间轴停滞；
//! 5. **背压不阻塞采集线程**：投递失败计为 `Dropped`，采集继续，绝不因为下游慢而卡住
//!    WASAPI 缓冲导致设备端丢包。

#![cfg(target_os = "windows")]

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use wasapi::{
    get_default_device, initialize_mta, AudioCaptureClient, Direction, SampleType, ShareMode,
    WaveFormat,
};

use crate::format::{AudioFormat, SampleEncoding};
use crate::pump::{EmitStatus, LoopbackPump, PacketFlags, PcmEvent, PumpConfig};

/// 单次读包缓冲上限：2 秒 @ 16 kHz。WASAPI 共享模式包通常 10 ms 左右，2 秒足以覆盖
/// 线程被抢占后的积压包；真超过该上限会返回错误并重连，缓冲区内存固定不增长。
const MAX_PACKET_FRAMES: usize = 32_000;

/// 事件等待超时（ms）：超时视为「设备暂无数据」（回环静音），触发静音补帧。
const EVENT_TIMEOUT_MS: u32 = 200;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

enum SessionExit {
    /// 收到停止信号
    Stopped,
    /// 下游关闭（接收端已释放）
    Closed,
    /// 设备错误（需要退避重连）
    DeviceError(String),
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum StreamMode {
    /// 设备直接交付 16 kHz / 单声道 / i16
    Direct16kMono,
    /// 设备交付原生混音格式，由 audio-core 转换
    Native,
}

/// 启动一条采集轨（`loopback=true` 为系统内录，`false` 为麦克风）。
///
/// 阻塞直至 `running` 被置为 `false`（或下游 `on_frame` 返回 [`EmitStatus::Closed`]）。
/// 设备异常时自动按指数退避重连（500 ms → 1 s → 2 s → 4 s → 上限 5 s）。
pub fn run_track_loop<F>(loopback: bool, running: Arc<AtomicBool>, mut on_frame: F)
where
    F: FnMut(PcmEvent) -> EmitStatus,
{
    let mut pump = match LoopbackPump::new(AudioFormat::target(), PumpConfig::default(), now_ms()) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("[WASAPI] 初始化采集状态机失败: {e}");
            return;
        }
    };

    let label = if loopback { "Loopback" } else { "Mic" };
    while running.load(Ordering::Relaxed) {
        match capture_session(loopback, &running, &mut pump, &mut on_frame) {
            SessionExit::Stopped | SessionExit::Closed => break,
            SessionExit::DeviceError(msg) => {
                let delay = pump.on_error(now_ms());
                eprintln!("[WASAPI {label}] 采集异常，{delay}ms 后重连: {msg}");
                sleep_interruptible(&running, delay);
            }
        }
    }
}

/// 可被停止信号打断的等待：拆成 50 ms 小片，`stop_meeting_capture` 后快速退出。
fn sleep_interruptible(running: &AtomicBool, total_ms: u64) {
    let mut left = total_ms;
    while left > 0 && running.load(Ordering::Relaxed) {
        let step = left.min(50);
        std::thread::sleep(Duration::from_millis(step));
        left -= step;
    }
}

/// 协商采集格式并初始化 IAudioClient。
///
/// 返回 `(模式, 设备实际格式, 每帧字节数)`。
fn negotiate_format(
    device: &wasapi::Device,
) -> Result<(StreamMode, AudioFormat, usize, wasapi::AudioClient), String> {
    // 首选：请求 16 kHz / 单声道 / i16，并启用自动格式转换（AUTOCONVERTPCM）
    let mut client = device
        .get_iaudioclient()
        .map_err(|e| format!("获取 IAudioClient 失败: {e}"))?;
    let (_def_period, min_period) = client
        .get_periods()
        .map_err(|e| format!("读取设备周期失败: {e}"))?;
    let target_wf = WaveFormat::new(16, 16, &SampleType::Int, 16_000, 1, None);
    match client.initialize_client(
        &target_wf,
        min_period,
        &Direction::Capture,
        &ShareMode::Shared,
        true,
    ) {
        Ok(()) => Ok((
            StreamMode::Direct16kMono,
            AudioFormat::target(),
            2,
            client,
        )),
        Err(first_err) => {
            // 回退：部分驱动 / 独占占用场景不支持 16k 单声道自动转换，改用设备混音格式原生采集
            let mut native_client = device
                .get_iaudioclient()
                .map_err(|e| format!("重建设备客户端失败（首选格式错误: {first_err}）: {e}"))?;
            let mix = native_client
                .get_mixformat()
                .map_err(|e| format!("读取混音格式失败（首选格式错误: {first_err}）: {e}"))?;
            let encoding = match mix.get_subformat() {
                Ok(SampleType::Float) => SampleEncoding::Float32,
                Ok(SampleType::Int) => match mix.get_bitspersample() {
                    16 => SampleEncoding::Int16,
                    32 => SampleEncoding::Int32,
                    b => return Err(format!("回退失败：不支持的整数位深 {b}")),
                },
                Err(e) => return Err(format!("读取采样编码失败: {e}")),
            };
            let format = AudioFormat::new(mix.get_samplespersec(), mix.get_nchannels(), encoding)
                .map_err(|e| format!("回退失败：{e}"))?;
            let (_def2, min2) = native_client
                .get_periods()
                .map_err(|e| format!("回退读取设备周期失败: {e}"))?;
            native_client
                .initialize_client(&mix, min2, &Direction::Capture, &ShareMode::Shared, false)
                .map_err(|e| format!("按混音格式初始化失败（{format:?}）: {e}"))?;
            let bpf = format.bytes_per_frame();
            Ok((StreamMode::Native, format, bpf, native_client))
        }
    }
}

fn capture_session<F>(
    loopback: bool,
    running: &AtomicBool,
    pump: &mut LoopbackPump,
    on_frame: &mut F,
) -> SessionExit
where
    F: FnMut(PcmEvent) -> EmitStatus,
{
    // 每个采集线程进入 MTA；重复调用返回 S_FALSE，可忽略
    let _ = initialize_mta();

    let dir = if loopback { Direction::Render } else { Direction::Capture };
    let device = match get_default_device(&dir) {
        Ok(d) => d,
        Err(e) => {
            return SessionExit::DeviceError(format!(
                "获取默认{}设备失败: {e}",
                if loopback { "播放" } else { "录音" }
            ))
        }
    };

    let (mode, format, bpf, audio_client) = match negotiate_format(&device) {
        Ok(v) => v,
        Err(e) => return SessionExit::DeviceError(e),
    };

    if let Err(e) = pump.set_format(format) {
        return SessionExit::DeviceError(format!("应用采集格式失败: {e}"));
    }

    let h_event = match audio_client.set_get_eventhandle() {
        Ok(h) => h,
        Err(e) => return SessionExit::DeviceError(format!("注册采集事件失败: {e}")),
    };
    let capture: AudioCaptureClient = match audio_client.get_audiocaptureclient() {
        Ok(c) => c,
        Err(e) => return SessionExit::DeviceError(format!("获取采集客户端失败: {e}")),
    };
    if let Err(e) = audio_client.start_stream() {
        return SessionExit::DeviceError(format!("启动采集流失败: {e}"));
    }

    // 会话建立成功：重置退避计数，并把采样时钟对齐到当前墙钟
    pump.on_connected(now_ms());

    // 原生格式回退时的字节读缓冲；直通模式走零拷贝，直接读写帧切分器缓冲，不再需要中转
    let mut staging_bytes: Vec<u8> = vec![0u8; MAX_PACKET_FRAMES * bpf];
    let mut exit = SessionExit::Stopped;

    'session: while running.load(Ordering::Relaxed) {
        match h_event.wait_for_event(EVENT_TIMEOUT_MS) {
            Ok(()) => {}
            Err(wasapi::WasapiError::EventTimeout) => {
                // 回环设备在系统无播放时不会有数据包：按采样时钟补静音帧
                if pump.on_idle(now_ms(), &mut |ev| on_frame(ev)) == EmitStatus::Closed {
                    exit = SessionExit::Closed;
                    break 'session;
                }
                continue;
            }
            Err(e) => {
                exit = SessionExit::DeviceError(format!("等待采集事件失败: {e}"));
                break 'session;
            }
        }

        let mut packets: u32 = 0;
        loop {
            if !running.load(Ordering::Relaxed) {
                break 'session;
            }

            // 先查询下一包帧数（shared mode 返回 Some(n)）：
            // - 0 表示本次唤醒已排空；
            // - >0 时据此保证缓冲容量足够，再做一次读取。
            let next_frames = match capture.get_next_nbr_frames() {
                Ok(Some(n)) => n as usize,
                Ok(None) => 0,
                Err(e) => {
                    exit = SessionExit::DeviceError(format!("查询待读帧数失败: {e}"));
                    break 'session;
                }
            };
            if next_frames == 0 {
                break;
            }
            if next_frames > MAX_PACKET_FRAMES {
                exit = SessionExit::DeviceError(format!("单包帧数异常: {next_frames}"));
                break 'session;
            }

            let now = now_ms();
            let status = match mode {
                StreamMode::Direct16kMono => {
                    // 零拷贝直读：read_from_device 把设备缓冲 memcpy 进帧切分器的剩余空间
                    let (frames, silent, discontinuity, tmp) = {
                        let spare = pump.spare_bytes(next_frames);
                        let (frames, flags) = match capture.read_from_device(spare) {
                            Ok((n, f)) => (n as usize, f),
                            Err(e) => {
                                exit = SessionExit::DeviceError(format!("读取内录数据失败: {e}"));
                                break 'session;
                            }
                        };
                        let silent = flags.silent;
                        let discontinuity = flags.data_discontinuity;
                        // 数据不连续（罕见）：需要先丢掉旧半帧，故把本包拷出后再提交
                        let tmp = if discontinuity && !silent {
                            let mut copy = Vec::with_capacity(frames);
                            for c in spare[..frames * 2].chunks_exact(2) {
                                copy.push(i16::from_le_bytes([c[0], c[1]]));
                            }
                            Some(copy)
                        } else {
                            None
                        };
                        (frames, silent, discontinuity, tmp)
                    };
                    if silent {
                        // 缓冲区内容未定义：按同长度静音处理，丢弃刚读入的数据
                        pump.on_silence(frames, &mut |ev| on_frame(ev))
                    } else if let Some(copy) = tmp {
                        pump.begin_discontinuity(now);
                        pump.on_samples(&copy, PacketFlags::default(), now, &mut |ev| on_frame(ev))
                    } else {
                        debug_assert!(!discontinuity || silent);
                        pump.commit_spare(frames, &mut |ev| on_frame(ev))
                    }
                }
                StreamMode::Native => {
                    let (frames, flags) = match capture.read_from_device(&mut staging_bytes[..]) {
                        Ok((n, f)) => (n as usize, f),
                        Err(e) => {
                            exit = SessionExit::DeviceError(format!("读取内录原生数据失败: {e}"));
                            break 'session;
                        }
                    };
                    let n = frames * bpf;
                    let pflags = PacketFlags {
                        silent: flags.silent,
                        discontinuity: flags.data_discontinuity,
                    };
                    pump.on_bytes(&staging_bytes[..n], pflags, now, &mut |ev| on_frame(ev))
                }
            };

            packets += 1;
            if status == EmitStatus::Closed {
                exit = SessionExit::Closed;
                break 'session;
            }
        }

        if packets == 0 {
            // 事件被唤醒但没有拿到任何数据包（个别驱动的回环伪唤醒）：
            // 补一次静音帧并按 5ms 退让，避免空转占满 CPU。
            if pump.on_idle(now_ms(), &mut |ev| on_frame(ev)) == EmitStatus::Closed {
                exit = SessionExit::Closed;
                break 'session;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    audio_client.stop_stream().ok();
    exit
}
