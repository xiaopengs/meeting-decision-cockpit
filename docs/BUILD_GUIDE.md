# 编译环境与构建指南（BUILD_GUIDE）

> 面向开发者 / 评审者的环境搭建、编译、打包、排错与发布手册。
> 架构与模块说明见 [ARCHITECTURE.md](./ARCHITECTURE.md)，测试验证结论见 [../TEST_REPORT.md](../TEST_REPORT.md)。

## 0. 先选形态：三种构建路径

| 形态 | 入口 | 需要安装 | 构建？ | 产物 / 运行方式 |
| --- | --- | --- | --- | --- |
| ① 高保真原型 | `prototype/meeting_decision_cockpit.html` | 仅浏览器（Chrome / Edge） | **不需要** | 双击打开，或本地 HTTP 服务；发布即 gh-pages 的 `index.html` |
| ② React Web 版 | `index.html` + `src/` | Node.js 20 LTS+、npm | `npm run build` | `dist/`（`npm run dev` 开发端口 1420） |
| ③ Windows 桌面版 | `src-tauri/`（Tauri 2.0） | ② 的全部 + Rust(MSVC) + VS C++ 生成工具 + Windows SDK + WebView2 | `npm run tauri build` | MSI / NSIS 安装包（`src-tauri/target/release/bundle/`） |

只想看界面 / 验证交互：选 ①，30 秒完成。只改前端组件与逻辑：选 ②。要验证 WASAPI 录音、防录屏、桌面壳：选 ③（必须 Windows 10/11 本机）。

## 1. 通用前置

| 项 | 要求 | 说明 |
| --- | --- | --- |
| 操作系统 | 前端：Windows / macOS / Linux；桌面壳：**Windows 10 2004（build 19041）及以上 / Windows 11** | `WDA_EXCLUDEFROMCAPTURE` 需要 2004+，更低版本自动降级 `WDA_MONITOR`；WASAPI 与 Win32 相关模块仅在 `cfg(windows)` 下编译 |
| Git | 2.30+ | 仅克隆仓库时使用 |
| Node.js | **20 LTS 或 22 LTS**（最低 18.18） | Vite 6 要求 Node 18+；仓库验证环境为 Node 22.x、npm 12.x |
| npm | 随 Node 安装 | 无需 pnpm / yarn |
| 磁盘 / 内存 | 建议预留 8 GB 磁盘 / 8 GB 内存 | `node_modules` 约 200 MB；Rust `target/` 首次编译后 2–5 GB |
| 网络 | 能访问 npm registry、crates.io、GitHub | Google Fonts 不可达只影响 DM Sans 字体（自动回退系统字体）；桌面打包首次需下载 NSIS / WiX |

Windows 包管理器（winget）可一次装齐基础环境：

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
```

> 安装完成后**重新打开终端**，再执行 `node -v`、`npm -v` 验证。

## 2. Windows 10/11 桌面版编译环境（一步步）

> 本节只需要在要编译 / 调试 Tauri 桌面壳的机器上执行。若只做前端，可跳过直接看第 3 节。

### 2.1 安装 Microsoft C++ 生成工具（MSVC + Windows SDK）

Tauri 的 Rust 代码在 Windows 上依赖 MSVC 链接器，**不需要完整 Visual Studio**，安装 Build Tools 即可：

```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

或手动运行 Visual Studio Installer → 「生成工具」→ 勾选「**使用 C++ 的桌面开发**」。至少包含：

- MSVC v143 – VS 2022 C++ x64/x86 生成工具
- Windows 11 SDK（或 Windows 10 SDK 10.0.19041+）
- C++ CMake 工具（可选，推荐）

验证（在「x64 Native Tools Command Prompt for VS 2022」中）：

```bat
cl
:: 期望输出：Microsoft (R) C/C++ Optimizing Compiler Version 19.4x ...
```

### 2.2 安装 Rust（MSVC 工具链）

1. 下载并运行 [rustup-init.exe (x86_64-pc-windows-msvc)](https://win.rustup.rs/x86_64)，或 `winget install --id Rustlang.Rustup -e`。
2. 安装时保持默认 host `x86_64-pc-windows-msvc`，并确保「Add cargo to PATH」。
3. 确认工具链不是 GNU，必须是 MSVC：

```powershell
rustup show
# 期望：active toolchain = stable-x86_64-pc-windows-msvc
# 若显示了 gnu，执行：
rustup toolchain install stable-x86_64-pc-windows-msvc
rustup default stable-x86_64-pc-windows-msvc
```

版本要求：Tauri 2 的 MSRV 为 **Rust ≥ 1.77.2**，建议直接使用当前 stable。检查：

```powershell
rustc --version
cargo --version
```

> 提示：不要使用 `stable-x86_64-pc-windows-gnu`。GNU 工具链的链接器与 WebView2 / Tauri 的导入库不兼容，会出现大量 `link` 错误。

### 2.3 安装 WebView2 Runtime

Windows 11 与已装新版 Edge 的 Windows 10 通常已自带；如缺失：

```powershell
winget install --id Microsoft.EdgeWebView2Runtime -e
```

或从微软官网下载 Evergreen Bootstrapper 安装。运行时缺失时桌面窗口会空白或启动失败。

### 2.4 安装项目依赖并启动桌面壳

```powershell
cd <仓库路径>\meeting-decision-cockpit
npm install                # 安装前端依赖与 @tauri-apps/cli（本地 devDependency，无需全局装 tauri-cli）
npm run tauri dev          # 自动执行 npm run dev（Vite :1420）并编译启动 Rust 壳
```

首次 Rust 编译需要下载并编译 Tauri 依赖，通常 3–10 分钟；之后增量编译在秒级。

- Vite 开发端口固定为 `1420`（`strictPort: true`），被占用会直接报错，见第 6 节排错。
- 桌面壳 `beforeDevCommand` 会自行拉起前端，不需要另开终端跑 `npm run dev`。

### 2.5 打包安装包

```powershell
npm run tauri build
```

- 产物位于 `src-tauri/target/release/bundle/`：`msi/`（WiX）与 `nsis/`（安装程序 `.exe`），以本机实际生成为准。
- 首次打包时 Tauri CLI 会联网下载 WiX / NSIS 工具；离线环境需提前准备或仅选用已在缓存中的目标。
- **图标**：仓库当前未提交 `src-tauri/icons/`。若构建时提示找不到图标，准备一张 1024×1024 PNG 后执行 `npm run tauri icon .\logo.png` 生成整套图标再构建。
- 中文 `productName` / 标识符在 `src-tauri/tauri.conf.json` 中配置；安装包名称与版本号随 `package.json` / `tauri.conf.json` 的 `version`。

#### 安装包体积与优化（估算）

| 组成 | 估算大小 | 说明 |
| --- | --- | --- |
| 前端 `dist/`（实测） | **276 KB**（gzip 80 KB） | JS 218 KB（gzip 70.9 KB）+ CSS 45.8 KB（gzip 9.5 KB）；Vite 已 tree-shake，无进一步压缩空间 |
| 可执行文件（release） | 约 **4–7 MB** | 已启用 `[profile.release]`：`strip = true`、`lto = true`、`opt-level = "s"`、`panic = "abort"`、`codegen-units = 1`（未启用时通常 12–20 MB） |
| NSIS 安装包（主分发） | 约 **2–4 MB** | LZMA 压缩；默认 `webviewInstallMode = downloadBootstrapper`，**不含** WebView2 运行时 |
| MSI 安装包（GPO 分发） | 约 **3–5 MB** | WiX，通常比 NSIS 略大 |
| 安装后磁盘占用 | 约 **8–15 MB** | WebView2 复用系统已装版本（Win11 内置、Win10 按需由引导器安装） |

- 上表除前端 `dist/` 为 Linux 容器实测外，其余为 Tauri 2 同量级应用的经验区间；以本机 `npm run tauri build` 实际产物为准。用 `verify-windows.ps1 -FullBuild` 时脚本会在结束后列出每个 `.msi` / `.exe` 的 MB 大小。
- **不建议**勾选 WebView2 离线安装器（`offlineInstaller` / 固定版会让安装包 +100 MB 以上）；仅当目标机完全无法联网时才用 `embedBootstrapper`（约 +2 MB）。
- 只想要一个安装包可执行 `npm run tauri build -- --bundles nsis`（减少打包时间，不改变体积构成）。
- 依赖侧已收敛：`tokio` 仅启用 `sync`（未用 `full`）；`audio-core` 除 Windows 下 `wasapi` 外无其他依赖；前端仅 `react / react-dom / zustand / lucide-react` 四个运行时依赖。
- **打包前置**：当前仓库未提交 `src-tauri/icons/`，Windows 资源编译 / 打包需要图标；请先按上方「图标」说明用 1024×1024 PNG 执行 `npm run tauri icon .\logo.png` 生成整套图标。

### 2.6 运行时系统设置（录音与防录屏）

- **麦克风权限**：设置 → 隐私和安全性 → 麦克风 → 允许桌面应用访问麦克风。
- **双轨内录**：系统回环（WASAPI Loopback）采集的是**默认播放设备**的输出。Teams / Zoom / 腾讯会议需将扬声器设为当前默认输出设备；无需安装虚拟声卡。
- **采集格式**：代码以共享模式（Shared）打开设备，请求 16 kHz / 16-bit / 单声道；若会议软件正以独占模式占用声卡，回环线程会按 500 ms 自动重连。
- **防录屏**：应用启动时自动对主窗口开启 `WDA_EXCLUDEFROMCAPTURE`，在 Teams / Zoom / 腾讯会议 / OBS 的屏幕共享里该窗口不可见；Win10 2004 以下降级为黑块（`WDA_MONITOR`）。

### 2.7 运行 Rust 单元测试与音频基准（Windows）

```powershell
# 1) Tauri 壳内单测（voiceprint 等）
cd src-tauri
cargo test

# 2) 音频核心 meeting-audio-core：52 项单测 + 边界集成测试
cd audio-core
cargo test
cargo run --release --example loopback_bench   # 内录热路径基准（~17.1 µs → ~175 ns / 200 ms 帧）

# 3) 仅校验 Windows 驱动（Linux 交叉检查同样可用）
cargo check --target x86_64-pc-windows-msvc
```

`voiceprint.rs` 内含余弦相似度与三级阈值（0.78 / 0.65）单测。`audio-core` 为独立 crate（不依赖 Tauri），Linux 也能直接跑 `cargo test` 与基准，覆盖零拷贝帧切分、AVX-512/AVX2 RMS、格式回退转换与内录状态机 21 项边界（无播放静音、长休眠、数据不连续、设备失效/切换重连、背压、下游关闭、1 小时时钟零漂移等）。首次运行会编译整个依赖树，耗时与首次 `tauri dev` 相近。

### 2.8 一键编译验证脚本（推荐先跑）

仓库自带 Windows 一键验证脚本，自动完成「环境体检 → 前端单测与构建 → 音频核心 52 项测试 → Tauri 壳 Windows 分支编译与单测」，并逐项给出 PASS / FAIL：

```powershell
# 在仓库根执行（PowerShell）
powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1

# 或双击 scripts\verify-windows.cmd（结束时暂停显示汇总；带参数时用法与 ps1 一致）
```

| 可选参数 | 作用 |
| --- | --- |
| `-RunBench` | 追加内录热路径基准 `loopback_bench`（release，输出 legacy / optimized / speedup） |
| `-FullBuild` | 追加 `npm run tauri build` 完整打包（MSI / NSIS，最耗时；结束后列出各安装包 MB 大小） |
| `-SkipFrontend` | 跳过 `npm install / npm test / npm run build` 三步 |
| `-SkipTauri` | 跳过 `src-tauri` 的 `cargo test` |
| `-ForceInstall` / `-SkipInstall` | 强制重装 / 不自动安装 `node_modules` |
| `-KeepGoing` | 某步失败后继续跑完后续步骤，最后统一汇总 |
| `-LogDir <路径>` | 指定日志目录（默认 `verify-logs\<yyyyMMdd-HHmmss>\`，已被 `.gitignore` 忽略） |

- 退出码：`0` 全部通过；`1` 有步骤失败（控制台回显失败步骤末尾 15 行与日志路径）；`2` 缺少 Node.js / Rust 等必要工具。
- 环境体检会打印 Node.js、npm、rustc host、cargo、MSVC 生成工具（`vswhere`）与 WebView2 Runtime 版本；缺失项只提示不自动安装。
- 验证通过后脚本会列出 4 条真机功能自查项（实时字幕、静音过滤、切换默认输出设备重连、防录屏）；界面仍需手动 `npm run tauri dev` 启动验证。
- 脚本的 `src-tauri cargo test` 步骤会在本机首次真实编译 Windows 分支（`audio_capture.rs` / `privacy.rs` / `wasapi_driver.rs`），即 Linux 容器无法覆盖的部分。

## 3. 仅前端 / 跨平台（macOS、Linux、容器）

```bash
npm install
npm run dev        # 开发服务器 http://localhost:1420
npm run build      # tsc 严格类型检查 + vite build → dist/
npm run preview    # 预览 dist/（默认 4173 端口）
npm test           # 运行 25 项 node:test 用例（约 0.1 s）
```

- 以上命令**不依赖 Rust / Windows**，是日常开发与 CI 的主力路径。
- 原型无需构建：`python3 -m http.server 4322` 后访问 `http://127.0.0.1:4322/prototype/meeting_decision_cockpit.html`（直接双击 `file://` 也可以，因为原型没有跨文件请求）。
- Linux 上若要编译 Tauri 壳（非本仓库主路径），需先安装 Tauri v2 的 Linux 系统依赖：`libwebkit2gtk-4.1-dev`、`build-essential`、`curl`、`wget`、`file`、`libxdo-dev`、`libssl-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`。即使如此，`audio_capture.rs` / `privacy.rs` 的 Windows 分支也不会被编译，无法验证录音与防录屏。

> 当前仓库的验证边界：React 构建、25 项 Node 单测、原型交互走查均在 Linux 容器完成；**Tauri 桌面壳的 Windows 编译与真机运行需按第 2 节在 Windows 本机执行**。

## 4. 常用命令速查

| 命令 | 作用 | 备注 |
| --- | --- | --- |
| `npm install` | 安装依赖 | 首次或 `package.json` 变化后执行 |
| `npm run dev` | Vite 开发服务器 | 端口 1420，`strictPort` |
| `npm run build` | `tsc && vite build` | `tsc` 为 `noEmit` 严格检查；产物在 `dist/` |
| `npm run preview` | 预览 `dist/` | 用于验证构建产物 |
| `npm test` | `node --test tests/*.test.mjs` | 25 项全部通过为正常（约 0.1 s） |
| `npm run tauri dev` | 开发模式启动 Windows 桌面壳 | 需 Rust + VS Build Tools + WebView2 |
| `npm run tauri build` | 打包 MSI / NSIS | 产物在 `src-tauri/target/release/bundle/` |
| `cargo test`（`src-tauri/` 下） | Rust 壳内单测（voiceprint 等） | 需 Windows / Rust 环境 |
| `cargo test`（`src-tauri/audio-core/` 下） | 音频核心 52 项单测+边界测试 | 纯逻辑，Linux/Windows 均可；不依赖声卡 |
| `cargo run --release --example loopback_bench` | 内录热路径基准 | 单帧 3200 采样，对比旧字节队列链路 |
| `cargo check --target x86_64-pc-windows-msvc` | 校验 Windows WASAPI 驱动编译 | 需安装该 rustup target |
| `powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows.ps1` | **一键编译验证**（环境体检 + 前端 + 音频核心 + Tauri 壳） | 支持 `-RunBench` / `-FullBuild` / `-KeepGoing`，详见 2.8 节 |

## 5. 环境自检清单

在 Windows 上从零验证时，按顺序确认：

| # | 检查项 | 命令 | 期望 |
| --- | --- | --- | --- |
| 1 | Node | `node -v` | `v20.x` / `v22.x` |
| 2 | npm | `npm -v` | 10.x / 11.x / 12.x 均可 |
| 3 | Rust | `rustc --version` | `rustc 1.77.2` 以上，stable |
| 4 | 工具链为 MSVC | `rustup show active-toolchain` | `stable-x86_64-pc-windows-msvc` |
| 5 | C++ 链接器 | 在 x64 Native Tools 命令行执行 `cl` | 输出 MSVC 版本号 |
| 6 | WebView2 | 设置 → 应用 → 已安装的应用 搜索 “WebView2” | 存在 Edge WebView2 Runtime |
| 7 | 前端构建 | `npm run build` | 生成 `dist/index.html` 与 `assets/` |
| 8 | 单元测试 | `npm test` | `# tests 25`、`# pass 25`、`# fail 0` |
| 9 | 桌面壳 | `npm run tauri dev` | 弹出「会议决策驾驶舱」窗口，无 Rust 报错 |
| 10 | Rust 单测 | `cd src-tauri && cargo test` | `voiceprint` 测试全部通过 |
| 11 | 音频核心测试 | `cd src-tauri/audio-core && cargo test` | lib 31 + 边界集成 21 全部通过 |
| 12 | 音频基准 | `cargo run --release --example loopback_bench` | 新链路 ~0.2 µs/帧，较旧链路约 100× |

## 6. 常见问题排查

| 现象 / 报错 | 原因 | 解决 |
| --- | --- | --- |
| `error: linker 'link.exe' not found`、`failed to find tool. Is 'cl.exe' installed?` | 未安装 VS C++ 生成工具，或 Rust 用 GNU 工具链 | 按 2.1 安装 Build Tools（勾选 C++ 桌面开发）；`rustup default stable-x86_64-pc-windows-msvc`；重启终端 |
| 大量 `LNK` / `cannot find -l...` | 工具链为 `windows-gnu` | 同上，切换到 MSVC host |
| `error: failed to run custom build command for tauri-build` 与图标相关提示 | `src-tauri/icons/` 缺失 | `npm run tauri icon .\logo.png` 生成图标后重试 |
| `Port 1420 is already in use` / Vite 直接退出 | `strictPort` 冲突（上一实例未退出） | 结束占用进程：`netstat -ano \| findstr :1420` → `taskkill /PID <pid> /F`；如需改端口，同时改 `vite.config.ts` 的 `server.port` 与 `tauri.conf.json` 的 `devUrl` |
| 窗口打开后空白 / 启动即退出 | WebView2 Runtime 缺失或未装 Edge | 按 2.3 安装 WebView2 |
| `npm install` 很慢或 `ETIMEDOUT` / 证书错误 | 网络访问 registry 受限 | 临时用镜像：`npm config set registry https://registry.npmmirror.com`；公司代理：`npm config set proxy http://host:port` |
| `cargo` 拉取 crates 超时 | crates.io 网络受限 | 在 `%USERPROFILE%\.cargo\config.toml` 配置镜像（见下） |
| PowerShell 报 `...npm.ps1 cannot be loaded`（执行策略） | Windows PowerShell 默认禁止脚本 | 改用 `cmd`，或执行 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| 编译报路径过长（`MAX_PATH`） | 仓库路径太深 | 把仓库放到短路径（如 `C:\src\mdc`），或以管理员执行 `reg add "HKLM\SYSTEM\CurrentControlSet\Control\FileSystem" /v LongPathsEnabled /t REG_DWORD /d 1 /f` 后重启 |
| 打包时下载 NSIS / WiX 失败 | 首次打包需要联网拉取工具链 | 配置代理后重试；或只构建单目标（`npm run tauri build -- --bundles nsis`） |
| 页面字体与截图略有差异 | Google Fonts 被阻断，回退到 Segoe UI / 微软雅黑 | 功能不受影响；离线演示可把 DM Sans 下载到本地改用 `@font-face` |
| 回环轨录不到对方声音 | 会议软件输出设备不是系统默认播放设备，或被独占占用 | 把会议软件扬声器设为默认输出设备；关闭声卡独占模式后等待 500 ms 自动重连 |
| 防录屏未生效 | 系统低于 Windows 10 2004，或共享端使用非 GDI/DXGI 捕获 | 2004 以下仅降级为 `WDA_MONITOR` 黑块；升级系统可获透明隐身 |

可选的 crates 镜像配置（`%USERPROFILE%\.cargo\config.toml`，使用 rsproxy 稀疏索引）：

```toml
[source.crates-io]
replace-with = "rsproxy-sparse"

[source.rsproxy-sparse]
registry = "sparse+https://rsproxy.cn/index/"

[net]
git-fetch-with-cli = true
```

## 7. 版本基线

| 组件 | 版本 / 要求 | 备注 |
| --- | --- | --- |
| Node.js | ≥ 18.18，推荐 20 LTS / 22 LTS | 验证环境：v22.22.3，npm 12.2.1 |
| Vite | 6.0.x（`package.json` `^6.0.3`） | `@vitejs/plugin-react` 4.3.x |
| React / TypeScript | React 18.3.1 / TypeScript 5.7.2 | `tsc --noEmit` 严格模式 |
| Tauri | 2.x（CLI `^2.1.0`，`tauri` crate 2） | 配置随 `tauri.conf.json` |
| Rust | ≥ 1.77.2（Tauri 2 MSRV），建议 stable | host：`x86_64-pc-windows-msvc` |
| Windows SDK | 10.0.19041+（MSVC v143） | 由 VS Build Tools 提供 |
| WebView2 | Evergreen Runtime | Win11 内置 |
| 测试环境 | Node 内置 `node --test` | 25 项，0.1 s 左右 |

## 8. 持续集成与发布

### 8.1 CI 建议（仓库当前未内置 workflow）

如果接入 GitHub Actions，可按两条独立流水线配置：

```yaml
# .github/workflows/ci.yml（建议模板）
name: ci
on: [push, pull_request]
jobs:
  web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm install
      - run: npm test
      - run: npm run build
  desktop:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: dtolnay/rust-toolchain@stable
      - run: npm install
      - run: npm run tauri build
```

说明：`web` job 覆盖类型检查、25 项单测与打包；`desktop` job 使用 GitHub 托管的 `windows-latest`（已含 MSVC 与 WebView2）验证 Rust 编译与安装包产出。

### 8.2 GitHub Pages 发布（在线原型）

GitHub Pages 的 `gh-pages` 分支根目录只保留 `index.html`（即单文件原型）、`.nojekyll` 与 `README.md`。原型更新后同步步骤：

```bash
# 在 main 分支仓库根目录执行
git fetch origin gh-pages
git worktree add -B gh-pages .gh-pages FETCH_HEAD
cp prototype/meeting_decision_cockpit.html .gh-pages/index.html
cd .gh-pages
git add index.html
git commit -m "deploy: 同步原型"
git push origin gh-pages
cd ..
git worktree remove .gh-pages
```

推送后约 1 分钟生效：<https://xiaopengs.github.io/meeting-decision-cockpit/>。由于原型是单文件（内联 CSS/JS/图标），无构建产物与相对资源依赖，`.nojekyll` 保证下划线开头资源不被 Jekyll 处理。

### 8.3 截图更新（可选）

README 引用的原型截图位于 `docs/screenshots/*.webp`，统一为 1440×900（1x）WebP。截取时用本地服务打开原型，按页签点击后截图并转 WebP（如 `PIL.Image.save(..., 'WEBP', quality=84, method=6)`），命名与 README 表格中的文件名保持一致。
