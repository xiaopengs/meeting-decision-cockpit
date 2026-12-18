use tauri::WebviewWindow;

#[cfg(target_os = "windows")]
use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_MONITOR, WDA_NONE,
    },
};

pub fn apply_capture_protection(window: &WebviewWindow, enabled: bool) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let raw_hwnd = window.hwnd().map_err(|e| format!("获取 HWND 失败: {e}"))?;
        let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);

        unsafe {
            if !enabled {
                SetWindowDisplayAffinity(hwnd, WDA_NONE)
                    .map_err(|e| format!("关闭防录屏失败: {e}"))?;
                return Ok("disabled".to_string());
            }

            if SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE).is_ok() {
                return Ok("exclude_from_capture".to_string());
            }

            SetWindowDisplayAffinity(hwnd, WDA_MONITOR)
                .map_err(|e| format!("开启防录屏失败: {e}"))?;
            Ok("monitor_blackout_fallback".to_string())
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, enabled);
        Err("当前防录屏 API 仅支持 Windows 平台".to_string())
    }
}
