<#
.SYNOPSIS
    会议决策驾驶舱 — Windows 本机编译与测试一键验证脚本。

.DESCRIPTION
    在 Windows 10/11 本机按顺序执行并逐项判定 PASS / FAIL：
      1. 环境体检：Node.js / npm / Rust(cargo, rustc) / MSVC 生成工具 / WebView2 Runtime
      2. npm install（仅 node_modules 缺失或 -ForceInstall 时）
      3. npm test                —— 前端 Node 单测（25 项）
      4. npm run build           —— tsc 严格类型检查 + vite 构建
      5. audio-core cargo test   —— 音频核心 52 项（lib 31 + 内录边界集成 21，含 WASAPI 驱动编译）
      6. src-tauri cargo test    —— Tauri 桌面壳 Windows 分支真实编译 + 壳内单测
    可选：-RunBench 追加内录热路径基准；-FullBuild 追加 npm run tauri build 完整打包。

    每步输出保存到 verify-logs\<时间戳>\NN-步骤名.log，失败时在控制台打印末尾 15 行。
    退出码：0 全部通过 / 1 存在失败步骤 / 2 缺少必要工具。

.PARAMETER SkipFrontend
    跳过前端三步（npm install / npm test / npm run build）。

.PARAMETER SkipTauri
    跳过 Tauri 桌面壳 cargo test。

.PARAMETER RunBench
    追加内录热路径基准（cargo run --release --example loopback_bench）。

.PARAMETER FullBuild
    追加 npm run tauri build 完整打包（MSI / NSIS，耗时最长）；完成后列出各安装包的 MB 大小。

.PARAMETER ForceInstall
    即使 node_modules 已存在也重新执行 npm install。

.PARAMETER SkipInstall
    不自动执行 npm install（node_modules 缺失时前端步骤可能失败）。

.PARAMETER KeepGoing
    某步失败后继续执行后续步骤，最后统一汇总。

.PARAMETER LogDir
    日志输出目录；默认 <仓库根>\verify-logs\<yyyyMMdd-HHmmss>。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1 -RunBench -KeepGoing

.NOTES
    完整环境安装与排错见 docs\BUILD_GUIDE.md 第 1、2、6 节。
#>
[CmdletBinding()]
param(
    [switch]$SkipFrontend,
    [switch]$SkipTauri,
    [switch]$RunBench,
    [switch]$FullBuild,
    [switch]$ForceInstall,
    [switch]$SkipInstall,
    [switch]$KeepGoing,
    [string]$LogDir
)

$ErrorActionPreference = 'Stop'
if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {
    $PSNativeCommandUseErrorActionPreference = $false
}
try {
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = $utf8
    $OutputEncoding = $utf8
} catch { }

$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot 'package.json'))) {
    Write-Host ("[FAIL] 找不到仓库根（缺少 package.json）：{0}" -f $RepoRoot) -ForegroundColor Red
    Write-Host '       请从仓库内运行：powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1'
    exit 2
}
if ([string]::IsNullOrWhiteSpace($LogDir)) {
    $LogDir = Join-Path (Join-Path $RepoRoot 'verify-logs') (Get-Date -Format 'yyyyMMdd-HHmmss')
}
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$script:Results   = New-Object 'System.Collections.Generic.List[object]'
$script:StepIndex = 0
$script:Failed    = $false
$script:BenchLines = New-Object 'System.Collections.Generic.List[string]'
$script:EnvLines   = New-Object 'System.Collections.Generic.List[string]'

# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------

function Write-Section {
    param([string]$Title)
    Write-Host ''
    Write-Host ('=' * 78) -ForegroundColor DarkGray
    Write-Host $Title -ForegroundColor White
    Write-Host ('=' * 78) -ForegroundColor DarkGray
}

function Write-Env {
    param([string]$Text, [string]$Color = 'Gray')
    $script:EnvLines.Add($Text)
    Write-Host $Text -ForegroundColor $Color
}

function Resolve-Tool {
    param([string[]]$Candidates)
    foreach ($name in $Candidates) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($null -ne $cmd) { return $cmd.Path }
    }
    return $null
}

function Get-ToolVersion {
    param([string]$Exe, [string[]]$VersionArgs)
    if (-not $Exe) { return $null }
    try {
        $oldEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $out = & $Exe @VersionArgs 2>&1 | Select-Object -First 1
        $ErrorActionPreference = $oldEap
        if ($null -eq $out) { return $null }
        return ("$out").Trim()
    } catch {
        return $null
    }
}

function Get-RustHost {
    param([string]$Rustc)
    if (-not $Rustc) { return $null }
    try {
        $oldEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $out = & $Rustc -vV 2>&1
        $ErrorActionPreference = $oldEap
        foreach ($l in $out) {
            if ("$l" -match '^host:\s*(.+)$') { return $Matches[1].Trim() }
        }
        return $null
    } catch {
        return $null
    }
}

function Add-SkippedStep {
    param([string]$Name, [string]$Reason = '已跳过')
    $script:StepIndex++
    $script:Results.Add([pscustomobject]@{
        Step     = $script:StepIndex
        Name     = $Name
        Status   = 'SKIP'
        Seconds  = 0.0
        ExitCode = '-'
        Log      = ''
    })
    Write-Host ("[{0}] SKIP  {1} —— {2}" -f ('Step ' + $script:StepIndex), $Name, $Reason) -ForegroundColor DarkGray
}

function Invoke-Step {
    param(
        [string]$Name,
        [string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory,
        [scriptblock]$OnOutput = $null
    )
    if (-not $WorkingDirectory) { $WorkingDirectory = $RepoRoot }
    $script:StepIndex++
    $idx = $script:StepIndex
    $safe = ($Name -replace '[\\/:*?"<>|\s]+', '_')
    $logPath = Join-Path $LogDir ("{0:D2}-{1}.log" -f $idx, $safe)

    Write-Host ''
    Write-Host ("[{0}] {1}" -f ('Step ' + $idx), $Name) -ForegroundColor Cyan
    Write-Host ("      {0} {1}" -f $FilePath, ($Arguments -join ' ')) -ForegroundColor DarkGray

    $lines = New-Object 'System.Collections.Generic.List[string]'
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $oldEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $exitCode = 0
    Push-Location -LiteralPath $WorkingDirectory
    try {
        & $FilePath @Arguments 2>&1 | ForEach-Object {
            $line = if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.ToString() } else { "$_" }
            $lines.Add($line)
            Write-Host $line
            if ($null -ne $OnOutput) { & $OnOutput $line }
        }
        $exitCode = $LASTEXITCODE
    } catch {
        $lines.Add('[script] ' + $_.Exception.Message)
        Write-Host ('[script] ' + $_.Exception.Message) -ForegroundColor Red
        $exitCode = 1
    } finally {
        Pop-Location
        $ErrorActionPreference = $oldEap
        $sw.Stop()
    }
    if ($null -eq $exitCode) { $exitCode = 0 }
    $ok = ($exitCode -eq 0)
    if ($ok) { $status = 'PASS' } else { $status = 'FAIL' }

    try { Set-Content -LiteralPath $logPath -Value $lines -Encoding UTF8 } catch { }
    $script:Results.Add([pscustomobject]@{
        Step     = $idx
        Name     = $Name
        Status   = $status
        Seconds  = [math]::Round($sw.Elapsed.TotalSeconds, 1)
        ExitCode = $exitCode
        Log      = $logPath
    })

    if ($ok) {
        Write-Host ("      PASS  ({0:N1}s)  日志: {1}" -f $sw.Elapsed.TotalSeconds, $logPath) -ForegroundColor Green
    } else {
        $script:Failed = $true
        Write-Host ("      FAIL  exit={0}  ({1:N1}s)  日志: {2}" -f $exitCode, $sw.Elapsed.TotalSeconds, $logPath) -ForegroundColor Red
        $tail = @($lines | Select-Object -Last 15)
        if ($tail.Count -gt 0) {
            Write-Host '      --- 末尾输出 ---' -ForegroundColor DarkYellow
            foreach ($l in $tail) { Write-Host ('      ' + $l) -ForegroundColor DarkYellow }
        }
    }
    return $ok
}

function Invoke-VerifyStep {
    param(
        [string]$Name,
        [string]$FilePath,
        [string[]]$Arguments = @(),
        [scriptblock]$OnOutput = $null
    )
    if ($script:Failed -and -not $KeepGoing) {
        Add-SkippedStep -Name $Name -Reason '前序步骤失败，已停止（加 -KeepGoing 可继续）'
        return
    }
    $null = Invoke-Step -Name $Name -FilePath $FilePath -Arguments $Arguments -OnOutput $OnOutput
}

# ---------------------------------------------------------------------------
# 1. 环境体检
# ---------------------------------------------------------------------------
Write-Section '环境信息'

Write-Env ("仓库根          : {0}" -f $RepoRoot)
Write-Env ("操作系统        : {0} / {1}" -f [System.Environment]::OSVersion.VersionString, $env:PROCESSOR_ARCHITECTURE)
Write-Env ("PowerShell      : {0} ({1})" -f $PSVersionTable.PSVersion.ToString(), $PSVersionTable.PSEdition)

$node  = Resolve-Tool @('node.exe', 'node')
$npm   = Resolve-Tool @('npm.cmd', 'npm')
$rustc = Resolve-Tool @('rustc.exe', 'rustc')
$cargo = Resolve-Tool @('cargo.exe', 'cargo')

if ($node) {
    Write-Env ("Node.js         : {0}  [{1}]" -f (Get-ToolVersion $node @('-v')), $node)
} else {
    Write-Env 'Node.js         : [未找到]' 'Red'
}
if ($npm) {
    Write-Env ("npm             : {0}  [{1}]" -f (Get-ToolVersion $npm @('-v')), $npm)
} else {
    Write-Env 'npm             : [未找到]' 'Red'
}

$rustHost = $null
if ($rustc) {
    $rustHost = Get-RustHost $rustc
    Write-Env ("rustc           : {0}  [host: {1}]" -f (Get-ToolVersion $rustc @('-vV')), $rustHost)
    if ($rustHost -and ($rustHost -notmatch 'windows-msvc')) {
        Write-Env ("[提示] rustc host 为 {0}，建议使用 x86_64-pc-windows-msvc 工具链（rustup default stable-x86_64-pc-windows-msvc）。" -f $rustHost) 'Yellow'
    }
} else {
    Write-Env 'rustc           : [未找到]' 'Red'
}
if ($cargo) {
    Write-Env ("cargo           : {0}" -f (Get-ToolVersion $cargo @('-V')))
} else {
    Write-Env 'cargo           : [未找到]' 'Red'
}

$vsPath = $null
$vsWhere = $null
if (${env:ProgramFiles(x86)}) {
    $vsWhere = Join-Path (Join-Path (Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio') 'Installer') 'vswhere.exe'
}
if ($vsWhere -and (Test-Path -LiteralPath $vsWhere)) {
    try {
        $oldEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $vsOut = @(& $vsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null)
        $ErrorActionPreference = $oldEap
        if ($vsOut.Count -gt 0 -and -not [string]::IsNullOrWhiteSpace("$($vsOut[0])")) {
            $vsPath = ("$($vsOut[0])").Trim()
        }
    } catch { $vsPath = $null }
}
if ($vsPath) {
    Write-Env ("MSVC 生成工具   : 已找到  [{0}]" -f $vsPath)
} else {
    Write-Env 'MSVC 生成工具   : [未检测到 VC Tools]  若 cargo 链接失败，请安装 VS 2022 Build Tools 的「使用 C++ 的桌面开发」' 'Yellow'
}

$wv2 = $null
$wv2Keys = @(
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
)
foreach ($k in $wv2Keys) {
    try {
        $pv = (Get-ItemProperty -LiteralPath $k -Name 'pv' -ErrorAction Stop).pv
        if ($pv -and ("$pv" -ne '0.0.0.0')) { $wv2 = "$pv"; break }
    } catch { }
}
if ($wv2) {
    Write-Env ("WebView2 Runtime: 已安装  [{0}]" -f $wv2)
} else {
    Write-Env 'WebView2 Runtime: [未检测到]  运行桌面壳需要（Win11 一般已内置；仅跑前端 / audio-core 可忽略）' 'Yellow'
}

$missing = New-Object 'System.Collections.Generic.List[string]'
if ((-not $SkipFrontend) -or $FullBuild) {
    if (-not $node) { $missing.Add('Node.js') }
    if (-not $npm)  { $missing.Add('npm') }
}
if (-not $cargo) { $missing.Add('cargo (Rust)') }
if (-not $rustc) { $missing.Add('rustc (Rust)') }

try { Set-Content -LiteralPath (Join-Path $LogDir '00-env.log') -Value $script:EnvLines -Encoding UTF8 } catch { }

if ($missing.Count -gt 0) {
    Write-Host ''
    Write-Host ("[FAIL] 缺少必要工具：{0}" -f ($missing -join '、')) -ForegroundColor Red
    Write-Host '       环境安装见 docs\BUILD_GUIDE.md 第 1–2 节；装完后请重新打开终端再运行本脚本。'
    exit 2
}

# ---------------------------------------------------------------------------
# 2. 验证步骤
# ---------------------------------------------------------------------------
Write-Section '开始验证'
Write-Host ("日志目录: {0}" -f $LogDir) -ForegroundColor DarkGray

$audioManifest = Join-Path (Join-Path (Join-Path $RepoRoot 'src-tauri') 'audio-core') 'Cargo.toml'
$tauriManifest = Join-Path (Join-Path $RepoRoot 'src-tauri') 'Cargo.toml'

if (-not $SkipFrontend) {
    $hasModules = Test-Path -LiteralPath (Join-Path $RepoRoot 'node_modules')
    if ($ForceInstall -or (-not $hasModules)) {
        if ($SkipInstall) {
            Add-SkippedStep -Name 'npm install' -Reason '已指定 -SkipInstall 且 node_modules 不存在（前端步骤可能失败）'
        } else {
            Invoke-VerifyStep -Name 'npm install（安装前端依赖）' -FilePath $npm -Arguments @('install')
        }
    } else {
        Add-SkippedStep -Name 'npm install' -Reason 'node_modules 已存在（需重装加 -ForceInstall）'
    }
    Invoke-VerifyStep -Name 'npm test（前端 Node 单测 25 项）' -FilePath $npm -Arguments @('test')
    Invoke-VerifyStep -Name 'npm run build（tsc 类型检查 + vite 构建）' -FilePath $npm -Arguments @('run', 'build')
} else {
    Add-SkippedStep -Name '前端验证（npm install / test / build）' -Reason '已指定 -SkipFrontend'
}

# 音频核心：lib 31 + 边界集成 21 = 52 项；Windows 上会编译 wasapi_driver.rs
Invoke-VerifyStep -Name 'audio-core cargo test（音频核心 52 项：单测 + 内录边界）' -FilePath $cargo -Arguments @('test', '--manifest-path', $audioManifest)

# Tauri 桌面壳：Windows 分支（WASAPI 采集 / WDA 防录屏 / 命令注册）真实编译 + voiceprint 单测
if (-not $SkipTauri) {
    Invoke-VerifyStep -Name 'src-tauri cargo test（Tauri 壳 Windows 分支 + 壳内单测）' -FilePath $cargo -Arguments @('test', '--manifest-path', $tauriManifest)
} else {
    Add-SkippedStep -Name 'src-tauri cargo test' -Reason '已指定 -SkipTauri'
}

if ($RunBench) {
    Invoke-VerifyStep -Name 'loopback_bench（内录热路径基准 release）' -FilePath $cargo -Arguments @('run', '--release', '--manifest-path', $audioManifest, '--example', 'loopback_bench') -OnOutput {
        param($line)
        if ($line -match 'legacy|optimized|speedup') { $script:BenchLines.Add(("$line").Trim()) }
    }
}

if ($FullBuild) {
    if (-not (Test-Path -LiteralPath (Join-Path (Join-Path $RepoRoot 'src-tauri') 'icons'))) {
        Write-Host '[提示] 未发现 src-tauri\icons，tauri build 可能提示缺少图标；可先准备 logo.png 后执行 npm run tauri icon .\logo.png（见 docs\BUILD_GUIDE.md 2.5）。' -ForegroundColor DarkYellow
    }
    Invoke-VerifyStep -Name 'npm run tauri build（完整打包 MSI / NSIS）' -FilePath $npm -Arguments @('run', 'tauri', 'build')
    if (-not $script:Failed) {
        $bundleDir = Join-Path (Join-Path (Join-Path (Join-Path $RepoRoot 'src-tauri') 'target') 'release') 'bundle'
        if (Test-Path -LiteralPath $bundleDir) {
            Write-Host ''
            Write-Host '安装包产物（体积）：' -ForegroundColor Cyan
            $arts = @(Get-ChildItem -LiteralPath $bundleDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -eq '.msi' -or $_.Extension -eq '.exe' })
            if ($arts.Count -gt 0) {
                foreach ($a in ($arts | Sort-Object Length -Descending)) {
                    Write-Host ("  {0,8:N2} MB  {1}" -f ($a.Length / 1MB), $a.FullName)
                }
            } else {
                Write-Host '  （未找到 .msi / .exe 产物，请检查打包输出）' -ForegroundColor DarkYellow
            }
        }
    }
}

# ---------------------------------------------------------------------------
# 3. 汇总
# ---------------------------------------------------------------------------
Write-Section '验证汇总'
$rows = @()
foreach ($r in $script:Results) {
    $rows += [pscustomobject]@{
        步骤   = $r.Step
        结果   = $r.Status
        耗时秒 = $r.Seconds
        退出码 = $r.ExitCode
        名称   = $r.Name
    }
}
Write-Host (($rows | Format-Table -AutoSize | Out-String -Width 220).TrimEnd())

if ($script:Failed) {
    Write-Host ''
    Write-Host ("[FAIL] 存在失败步骤，日志目录: {0}" -f $LogDir) -ForegroundColor Red
    foreach ($r in ($script:Results | Where-Object { $_.Status -eq 'FAIL' })) {
        Write-Host ("  - Step {0}  {1}  (exit={2})  {3}" -f $r.Step, $r.Name, $r.ExitCode, $r.Log) -ForegroundColor Red
    }
    Write-Host '  常见原因：未装 VS Build Tools / Windows SDK（缺少 link.exe）、WebView2 未安装、Node 版本过低、网络无法访问 crates.io。'
    Write-Host '  排错见 docs\BUILD_GUIDE.md 第 6 节；修复后重新运行本脚本即可。'
    exit 1
}

Write-Host ''
Write-Host ("[OK] 验证通过，日志目录: {0}" -f $LogDir) -ForegroundColor Green
if ($script:BenchLines.Count -gt 0) {
    Write-Host '内录基准结果（单帧 = 200 ms / 3200 采样）:' -ForegroundColor Cyan
    foreach ($l in $script:BenchLines) { Write-Host ('  ' + $l) }
}
Write-Host ''
Write-Host '下一步：Windows 真机功能验证（脚本不自动启动界面）' -ForegroundColor Cyan
Write-Host '  npm run tauri dev'
Write-Host '  1) 播放音乐 / 会议音频（扬声器为默认输出设备），主面板切「实时字幕」，确认字幕随声音滚动；'
Write-Host '  2) 暂停或静音约 20 秒，确认不再产生新字幕帧（<350 RMS 的静音帧被过滤）；'
Write-Host '  3) 切系统默认输出设备或拔插耳机，采集线程应在 ≤5 秒内自动重连；'
Write-Host '  4) 另开一台设备屏幕共享，本应用主窗口应不可见（WDA_EXCLUDEFROMCAPTURE）。'
exit 0
