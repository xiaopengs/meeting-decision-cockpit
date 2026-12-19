//! 回环（内录）采集状态机：把「设备包 / 空闲 / 错误」三类输入统一成带时间戳的 PCM 帧。
//!
//! 覆盖的真实边界场景：
//! - **无播放 / 设备静默**：WASAPI Loopback 在系统没声音时可能不产生任何数据包（事件超时）。
//!   `on_idle` 会按采样时钟补齐静音帧，保证下游 VAD / ASR 的时间轴连续、不卡死；
//! - **系统休眠 / 长时间卡顿**：落后超过 `max_silence_burst` 帧时直接重锚时钟，不会瞬间灌入海量静音；
//! - **数据不连续（DATA_DISCONTINUITY）**：丢弃半帧并重锚时钟，避免把两段不连续音频硬拼；
//! - **设备失效 / 切换默认输出设备**：`on_error` 重置半帧状态并返回指数退避时长（500ms → 1s → 2s → 4s → 上限 5s），
//!   `on_connected` 重连成功后重置退避并把采样时钟对齐到当前时刻；
//! - **背压**：下游返回 [`EmitStatus::Dropped`] 时计入 `backpressure_drops`，采集线程绝不阻塞；
//! - **时间戳**：完全由 `base_ms + (seq + 1) * frame_ms` 推导，不受发送时刻、背压或补帧影响，严格单调。

use crate::format::{AudioFormat, ConvertError};
use crate::framer::{FrameData, PcmFramer};

/// 单个设备数据包的标志（对应 `AUDCLNT_BUFFERFLAGS_*`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct PacketFlags {
    /// `AUDCLNT_BUFFERFLAGS_SILENT`：缓冲区内容未定义，必须按静音处理。
    pub silent: bool,
    /// `AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY`：与上一包之间存在丢帧。
    pub discontinuity: bool,
}

/// 下游投递结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmitStatus {
    /// 已接收。
    Ok,
    /// 下游队列已满，本帧被丢弃（计入背压统计，采集继续）。
    Dropped,
    /// 下游已关闭（应用退出 / 主动停止），采集结束。
    Closed,
}

impl EmitStatus {
    fn worst(self, other: EmitStatus) -> EmitStatus {
        if self == EmitStatus::Closed || other == EmitStatus::Closed {
            EmitStatus::Closed
        } else if self == EmitStatus::Dropped || other == EmitStatus::Dropped {
            EmitStatus::Dropped
        } else {
            EmitStatus::Ok
        }
    }
}

/// 一帧 16 kHz 单声道 PCM 及其元信息。
#[derive(Debug, Clone)]
pub struct PcmEvent {
    pub pcm: Vec<i16>,
    pub rms: f32,
    pub is_silence: bool,
    pub seq: u64,
    pub timestamp_ms: u64,
}

/// 采集状态机配置。
#[derive(Debug, Clone, PartialEq)]
pub struct PumpConfig {
    /// 每帧采样数，默认 3200（200 ms @ 16 kHz）。
    pub frame_samples: usize,
    /// 目标采样率，固定 16000。
    pub sample_rate: u32,
    /// 首次重连退避（ms）。
    pub initial_backoff_ms: u64,
    /// 最大重连退避（ms）。
    pub max_backoff_ms: u64,
    /// 单次 `on_idle` 最多补发的静音帧数（防止异常长落后时突发风暴）。
    pub max_silence_burst: u32,
}

impl Default for PumpConfig {
    fn default() -> Self {
        Self {
            frame_samples: 3_200,
            sample_rate: AudioFormat::TARGET_RATE,
            initial_backoff_ms: 500,
            max_backoff_ms: 5_000,
            max_silence_burst: 10,
        }
    }
}

impl PumpConfig {
    /// 单帧毫秒数。
    #[inline]
    pub fn frame_ms(&self) -> u64 {
        (self.frame_samples as u64 * 1000) / self.sample_rate.max(1) as u64
    }
}

/// 采集统计（用于诊断与单测断言）。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct PumpStats {
    /// 累计产出的帧数。
    pub frames_emitted: u64,
    /// 累计产出的采样数（含静音补帧）。
    pub samples_emitted: u64,
    /// 标记为静音的帧数。
    pub silence_frames_emitted: u64,
    /// 因无数据而由 `on_idle` 补出的帧数。
    pub silence_frames_injected: u64,
    /// 因 DATA_DISCONTINUITY 重置半帧的次数。
    pub discontinuity_resets: u64,
    /// 因不连续 / 失效丢弃的半帧采样总数。
    pub partial_samples_discarded: u64,
    /// 设备错误次数。
    pub device_errors: u64,
    /// 设备错误后的成功重连次数（首次建连不计）。
    pub reconnects: u64,
    /// 下游背压丢弃帧数。
    pub backpressure_drops: u64,
    /// `on_idle` 调用次数。
    pub idle_ticks: u64,
    /// 因长时间落后而重锚时钟的次数。
    pub clock_rebases: u64,
}

/// 回环采集状态机（与平台无关，可直接用假时钟驱动测试）。
pub struct LoopbackPump {
    cfg: PumpConfig,
    /// 缓存 `(frame_samples * 1000) / sample_rate`，避免每帧做一次整数除法
    frame_ms: u64,
    framer: PcmFramer,
    base_ms: u64,
    next_seq: u64,
    consecutive_failures: u32,
    awaiting_reconnect: bool,
    stats: PumpStats,
}

struct FrameSink<'a, F: FnMut(PcmEvent) -> EmitStatus> {
    base_ms: u64,
    next_seq: &'a mut u64,
    frame_ms: u64,
    stats: &'a mut PumpStats,
    injected: bool,
    worst: EmitStatus,
    on_frame: &'a mut F,
}

impl<F: FnMut(PcmEvent) -> EmitStatus> FrameSink<'_, F> {
    #[inline]
    fn push(&mut self, frame: FrameData) -> bool {
        let seq = *self.next_seq;
        *self.next_seq = seq + 1;
        let timestamp_ms = self.base_ms + (seq + 1) * self.frame_ms;
        self.stats.frames_emitted += 1;
        self.stats.samples_emitted += frame.pcm.len() as u64;
        if frame.is_silence {
            self.stats.silence_frames_emitted += 1;
        }
        if self.injected {
            self.stats.silence_frames_injected += 1;
        }
        let status = (self.on_frame)(PcmEvent {
            pcm: frame.pcm,
            rms: frame.rms,
            is_silence: frame.is_silence,
            seq,
            timestamp_ms,
        });
        if status == EmitStatus::Dropped {
            self.stats.backpressure_drops += 1;
        }
        self.worst = self.worst.worst(status);
        status != EmitStatus::Closed
    }
}

impl LoopbackPump {
    /// `format` 为设备实际交付格式（可直接传原生格式，内部自动重采样到 16 kHz 单声道）。
    pub fn new(format: AudioFormat, cfg: PumpConfig, now_ms: u64) -> Result<Self, ConvertError> {
        if cfg.frame_samples == 0 {
            return Err(ConvertError::InvalidFrameSize);
        }
        if cfg.sample_rate != AudioFormat::TARGET_RATE {
            return Err(ConvertError::UnsupportedRate(cfg.sample_rate));
        }
        let frame_ms = (cfg.frame_samples as u64 * 1000) / cfg.sample_rate as u64;
        let framer = PcmFramer::new(format, cfg.frame_samples)?;
        Ok(Self {
            cfg,
            frame_ms,
            framer,
            base_ms: now_ms,
            next_seq: 0,
            consecutive_failures: 0,
            awaiting_reconnect: false,
            stats: PumpStats::default(),
        })
    }

    pub fn config(&self) -> &PumpConfig {
        &self.cfg
    }

    pub fn stats(&self) -> &PumpStats {
        &self.stats
    }

    pub fn format(&self) -> AudioFormat {
        self.framer.format()
    }

    /// 更换输入格式（重连 / 回退到设备原生混音格式时调用）。保留统计、退避计数与采样时钟。
    pub fn set_format(&mut self, format: AudioFormat) -> Result<(), ConvertError> {
        self.framer = PcmFramer::new(format, self.cfg.frame_samples)?;
        Ok(())
    }

    /// 当前半帧已有采样数。
    #[inline]
    pub fn pending_samples(&self) -> usize {
        self.framer.pending_len()
    }

    /// 下一帧到期时间（毫秒时间戳）。
    pub fn next_deadline_ms(&self) -> u64 {
        self.base_ms + (self.next_seq + 1) * self.frame_ms
    }

    pub fn base_ms(&self) -> u64 {
        self.base_ms
    }

    /// **零拷贝直写**：返回可直写帧缓冲的字节视图（至少可容纳 `min_samples` 个 i16）。
    /// 配合 [`Self::commit_spare`] 使用；仅限 16 kHz 单声道 i16 直通格式。
    #[inline(always)]
    pub fn spare_bytes(&mut self, min_samples: usize) -> &mut [u8] {
        self.framer.spare_bytes(min_samples)
    }

    /// 提交通过 [`Self::spare_bytes`] 直接写入的采样数，并产出已满的帧。
    #[inline(always)]
    pub fn commit_spare<F: FnMut(PcmEvent) -> EmitStatus>(&mut self, samples: usize, on_frame: &mut F) -> EmitStatus {
        if samples == 0 {
            return EmitStatus::Ok;
        }
        // 快速通道：绝大多数 10 ms 设备包不会凑满一帧，直接推进长度，跳过 sink 构造与产帧检查
        if self.framer.pending_len() + samples < self.cfg.frame_samples {
            self.framer.commit_spare_plain(samples);
            return EmitStatus::Ok;
        }
        let base_ms = self.base_ms;
        let frame_ms = self.frame_ms;
        let Self { framer, next_seq, stats, .. } = self;
        let mut sink = FrameSink {
            base_ms,
            next_seq: &mut *next_seq,
            frame_ms,
            stats: &mut *stats,
            injected: false,
            worst: EmitStatus::Ok,
            on_frame,
        };
        framer.commit_spare(samples, &mut |f| sink.push(f));
        sink.worst
    }

    /// 处理一个已转换好的 16 kHz 单声道 i16 数据包。
    pub fn on_samples<F: FnMut(PcmEvent) -> EmitStatus>(
        &mut self,
        pcm: &[i16],
        flags: PacketFlags,
        now_ms: u64,
        on_frame: &mut F,
    ) -> EmitStatus {
        if flags.discontinuity {
            self.handle_discontinuity(now_ms);
        }
        let base_ms = self.base_ms;
        let frame_ms = self.frame_ms;
        let Self { framer, next_seq, stats, .. } = self;
        let mut sink = FrameSink {
            base_ms,
            next_seq: &mut *next_seq,
            frame_ms,
            stats: &mut *stats,
            injected: false,
            worst: EmitStatus::Ok,
            on_frame,
        };
        if flags.silent {
            framer.push_zeros(pcm.len(), &mut |f| sink.push(f));
        } else {
            framer.push_pcm_i16(pcm, &mut |f| sink.push(f));
        }
        sink.worst
    }

    /// 设备返回 `AUDCLNT_BUFFERFLAGS_SILENT`：缓冲区内容不可信，按 `samples` 个零采样处理。
    pub fn on_silence<F: FnMut(PcmEvent) -> EmitStatus>(&mut self, samples: usize, on_frame: &mut F) -> EmitStatus {
        let base_ms = self.base_ms;
        let frame_ms = self.frame_ms;
        let Self { framer, next_seq, stats, .. } = self;
        let mut sink = FrameSink {
            base_ms,
            next_seq: &mut *next_seq,
            frame_ms,
            stats: &mut *stats,
            injected: false,
            worst: EmitStatus::Ok,
            on_frame,
        };
        framer.push_zeros(samples, &mut |f| sink.push(f));
        sink.worst
    }

    /// 处理一个设备原生格式的原始字节包（自动转换 / 重采样路径）。
    pub fn on_bytes<F: FnMut(PcmEvent) -> EmitStatus>(
        &mut self,
        bytes: &[u8],
        flags: PacketFlags,
        now_ms: u64,
        on_frame: &mut F,
    ) -> EmitStatus {
        if flags.discontinuity {
            self.handle_discontinuity(now_ms);
        }
        let base_ms = self.base_ms;
        let frame_ms = self.frame_ms;
        let native_frames = bytes.len() / self.framer.format().bytes_per_frame();
        let Self { framer, next_seq, stats, .. } = self;
        let mut sink = FrameSink {
            base_ms,
            next_seq: &mut *next_seq,
            frame_ms,
            stats: &mut *stats,
            injected: false,
            worst: EmitStatus::Ok,
            on_frame,
        };
        if flags.silent {
            framer.push_zeros(native_frames, &mut |f| sink.push(f));
        } else {
            framer.push_bytes(bytes, &mut |f| sink.push(f));
        }
        sink.worst
    }

    /// `AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY`：丢弃半帧并重锚时钟（统计 +1）。
    /// 随后把新包交给 [`Self::on_samples`] / [`Self::on_bytes`] 时不要再置 `discontinuity`。
    pub fn begin_discontinuity(&mut self, now_ms: u64) {
        self.handle_discontinuity(now_ms);
    }

    /// 设备事件超时 / 无数据时调用：按采样时钟补齐静音帧。
    ///
    /// 若当前落后墙钟超过 `max_silence_burst` 帧（系统休眠、调试断点等），只重锚时钟，
    /// 不在单次调用里灌入大量静音。
    pub fn on_idle<F: FnMut(PcmEvent) -> EmitStatus>(&mut self, now_ms: u64, on_frame: &mut F) -> EmitStatus {
        self.stats.idle_ticks += 1;
        let frame_ms = self.frame_ms;
        let deadline = self.base_ms + (self.next_seq + 1) * frame_ms;
        let burst_ms = self.cfg.max_silence_burst as u64 * frame_ms;
        if now_ms > deadline.saturating_add(burst_ms) {
            let prev_base = self.base_ms;
            self.rebase(now_ms);
            if self.base_ms != prev_base {
                self.stats.clock_rebases += 1;
            }
            return EmitStatus::Ok;
        }

        let mut worst = EmitStatus::Ok;
        let mut burst = 0u32;
        while burst < self.cfg.max_silence_burst {
            let deadline = self.base_ms + (self.next_seq + 1) * frame_ms;
            if now_ms < deadline {
                break;
            }
            let pad = self.cfg.frame_samples - self.framer.pending_len();
            let base_ms = self.base_ms;
            let Self { framer, next_seq, stats, .. } = self;
            let mut sink = FrameSink {
                base_ms,
                next_seq: &mut *next_seq,
                frame_ms,
                stats: &mut *stats,
                injected: true,
                worst: EmitStatus::Ok,
                on_frame,
            };
            let before = *sink.next_seq;
            framer.push_zeros(pad, &mut |f| sink.push(f));
            let emitted = *sink.next_seq > before;
            let frame_status = sink.worst;
            burst += 1;
            worst = worst.worst(frame_status);
            if worst == EmitStatus::Closed || !emitted {
                break;
            }
        }
        worst
    }

    /// 设备打开失败 / 读包报错（含 `AUDCLNT_E_DEVICE_INVALIDATED` 默认输出设备切换）时调用。
    /// 返回下一次重连前应等待的毫秒数（指数退避，带上限）。
    pub fn on_error(&mut self, _now_ms: u64) -> u64 {
        let discarded = self.framer.discard_partial();
        self.stats.partial_samples_discarded += discarded as u64;
        self.stats.device_errors += 1;
        self.awaiting_reconnect = true;
        self.consecutive_failures = self.consecutive_failures.saturating_add(1);
        let exp = (self.consecutive_failures - 1).min(20);
        self.cfg
            .initial_backoff_ms
            .saturating_mul(1u64 << exp)
            .min(self.cfg.max_backoff_ms)
    }

    /// 设备会话建立成功（首次连接或重连成功）时调用：重置退避，并把采样时钟对齐到当前时刻。
    pub fn on_connected(&mut self, now_ms: u64) {
        if self.awaiting_reconnect {
            self.stats.reconnects += 1;
            self.awaiting_reconnect = false;
        }
        self.consecutive_failures = 0;
        self.rebase(now_ms);
    }

    fn handle_discontinuity(&mut self, now_ms: u64) {
        let discarded = self.framer.discard_partial();
        self.stats.partial_samples_discarded += discarded as u64;
        self.stats.discontinuity_resets += 1;
        self.rebase(now_ms);
    }

    /// 保证 `base_ms` 只前进不后退，从而时间戳严格单调。
    fn rebase(&mut self, now_ms: u64) {
        let emitted_ms = self.next_seq * self.frame_ms;
        let candidate = now_ms.saturating_sub(emitted_ms);
        if candidate > self.base_ms {
            self.base_ms = candidate;
        }
    }
}
