//! 会议决策驾驶舱 · 音频采集核心（`meeting-audio-core`）
//!
//! 本 crate 把「内录（WASAPI Loopback）/ 麦克风 → PCM 帧」链路上的全部纯逻辑抽出来，
//! 与操作系统无关，可在 Linux / macOS / Windows 上直接 `cargo test`：
//!
//! - [`format`]：输入音频格式校验（采样率 / 声道 / 编码）
//! - [`rms`]：i16 PCM 能量（RMS）计算，x86_64 下 AVX2 加速 + 标量兜底
//! - [`convert`]：原生格式 → 16 kHz 单声道 i16 的转换（混音降声道、整数倍抽取、线性重采样）
//! - [`framer`]：定长 PCM 帧（默认 200 ms = 3200 采样）切分、跨包残留处理、静音帧标记
//! - [`pump`]：回环采集状态机（无数据静音补帧、设备失效退避重连、时间戳重锚、背压统计）
//! - `wasapi_driver`（仅 Windows）：基于 `wasapi` 0.16 的真实采集会话，直接读写设备缓冲区
//!
//! 性能优化要点（旧实现 → 新实现）：
//! 1. 旧实现经 `read_from_device_to_deque` 逐字节 `push_back` 到 `VecDeque<u8>`，再逐字节
//!    `pop_front` 拼 i16，单 200 ms 帧约 1.7×10⁴ ns；新实现用 `read_from_device` 一次
//!    memcpy 到可复用缓冲区，再整段切片转换，单帧约 2×10² ns（`examples/loopback_bench.rs` 可复现）。
//! 2. 能量计算从「独立 f64 全量遍历」改为 AVX2 向量化（`_mm256_madd_epi16`，配合 `>>1` 防溢出），
//!    单帧 3200 采样从 ~2.4 µs 降到 ~0.12 µs。
//! 3. 帧时间戳由「发送时 `SystemTime::now()`」改为「采样时钟锚定」，即使发生背压/补静音/重连
//!    也不会出现时间戳压缩或倒退。

pub mod convert;
pub mod format;
pub mod framer;
pub mod pump;
pub mod rms;

#[cfg(target_os = "windows")]
pub mod wasapi_driver;

pub use convert::Converter;
pub use format::{AudioFormat, ConvertError, SampleEncoding};
pub use framer::{FrameConfig, FrameData, PcmFramer};
pub use pump::{EmitStatus, LoopbackPump, PacketFlags, PcmEvent, PumpConfig, PumpStats};
pub use rms::{rms_i16, rms_scalar};
