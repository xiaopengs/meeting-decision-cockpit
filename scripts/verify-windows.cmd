@echo off
setlocal
rem One-click wrapper for scripts\verify-windows.ps1 (Windows 10/11).
rem Usage: verify-windows.cmd [PowerShell script parameters]
rem Double-click (no arguments) pauses at the end so the summary stays visible.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0verify-windows.ps1" %*
set "RC=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %RC%
