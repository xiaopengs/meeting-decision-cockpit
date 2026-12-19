use std::fmt;

/// 支持的 PCM 采样编码（小端）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SampleEncoding {
    /// 16-bit 有符号整数（WASAPI 最常见的整数采集格式）
    Int16,
    /// 32-bit 有符号整数（含 24-in-32 容器，按高 16 位截取）
    Int32,
    /// 32-bit IEEE 浮点（Windows 共享模式设备混音格式的默认编码）
    Float32,
}

impl SampleEncoding {
    pub fn bytes(self) -> usize {
        match self {
            SampleEncoding::Int16 => 2,
            SampleEncoding::Int32 | SampleEncoding::Float32 => 4,
        }
    }
}

/// 采集端（设备）交付的音频格式。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AudioFormat {
    pub sample_rate: u32,
    pub channels: u16,
    pub encoding: SampleEncoding,
}

impl AudioFormat {
    /// ASR 约定输入采样率。
    pub const TARGET_RATE: u32 = 16_000;
    /// ASR 约定输入声道数（单声道）。
    pub const TARGET_CHANNELS: u16 = 1;

    /// 构造并校验格式。
    pub fn new(sample_rate: u32, channels: u16, encoding: SampleEncoding) -> Result<Self, ConvertError> {
        let fmt = Self { sample_rate, channels, encoding };
        fmt.validate()?;
        Ok(fmt)
    }

    /// 校验取值范围，避免后续转换出现除零 / 越界 / 内存放大。
    ///
    /// 边界：声道 1..=8；采样率 8 000..=192 000 Hz。
    pub fn validate(&self) -> Result<(), ConvertError> {
        if self.channels == 0 || self.channels > 8 {
            return Err(ConvertError::UnsupportedChannels(self.channels));
        }
        if self.sample_rate < 8_000 || self.sample_rate > 192_000 {
            return Err(ConvertError::UnsupportedRate(self.sample_rate));
        }
        Ok(())
    }

    /// 单帧（每声道各一个采样）字节数。
    pub fn bytes_per_frame(&self) -> usize {
        self.channels as usize * self.encoding.bytes()
    }

    /// 是否已是目标格式（16 kHz / 单声道 / i16），可走直通快路径。
    pub fn is_target(&self) -> bool {
        self.sample_rate == Self::TARGET_RATE
            && self.channels == Self::TARGET_CHANNELS
            && self.encoding == SampleEncoding::Int16
    }

    /// 目标格式常量：16 kHz、单声道、i16。
    pub fn target() -> Self {
        Self {
            sample_rate: Self::TARGET_RATE,
            channels: Self::TARGET_CHANNELS,
            encoding: SampleEncoding::Int16,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConvertError {
    UnsupportedChannels(u16),
    UnsupportedRate(u32),
    InvalidFrameSize,
    FormatMismatch,
}

impl fmt::Display for ConvertError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ConvertError::UnsupportedChannels(c) => write!(f, "不支持的声道数: {c}（允许 1..=8）"),
            ConvertError::UnsupportedRate(r) => write!(f, "不支持的采样率: {r} Hz（允许 8000..=192000）"),
            ConvertError::InvalidFrameSize => write!(f, "帧长必须大于 0"),
            ConvertError::FormatMismatch => write!(f, "音频格式不匹配"),
        }
    }
}

impl std::error::Error for ConvertError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_validation_boundaries() {
        assert!(AudioFormat::new(16_000, 1, SampleEncoding::Int16).unwrap().is_target());
        assert_eq!(AudioFormat::new(16_000, 0, SampleEncoding::Int16), Err(ConvertError::UnsupportedChannels(0)));
        assert_eq!(AudioFormat::new(16_000, 9, SampleEncoding::Int16), Err(ConvertError::UnsupportedChannels(9)));
        assert_eq!(AudioFormat::new(7_999, 1, SampleEncoding::Int16), Err(ConvertError::UnsupportedRate(7_999)));
        assert_eq!(AudioFormat::new(192_001, 1, SampleEncoding::Int16), Err(ConvertError::UnsupportedRate(192_001)));
        assert!(AudioFormat::new(8_000, 8, SampleEncoding::Float32).is_ok());
        assert!(AudioFormat::new(192_000, 2, SampleEncoding::Int32).is_ok());
    }

    #[test]
    fn bytes_per_frame_matches_encoding() {
        let f = AudioFormat { sample_rate: 48_000, channels: 2, encoding: SampleEncoding::Float32 };
        assert_eq!(f.bytes_per_frame(), 8);
        let g = AudioFormat { sample_rate: 48_000, channels: 6, encoding: SampleEncoding::Int16 };
        assert_eq!(g.bytes_per_frame(), 12);
    }
}
