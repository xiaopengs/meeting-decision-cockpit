#!/usr/bin/env bash
# 安装端到端测试使用的 Pi 1.10.0 RPC 运行时（不污染项目依赖）。
# 用法：bash scripts/setup-agent-e2e.sh
# 可通过 MEETING_PI_HOME 改安装根目录（默认 ~/.cache/mdc-e2e），NPM_REGISTRY 改 npm 源。
set -euo pipefail

VERSION="${PI_VERSION:-1.10.0}"
HOME_DIR="${MEETING_PI_HOME:-$HOME/.cache/mdc-e2e}"
DEST="$HOME_DIR/pi-$VERSION"
REGISTRY="${NPM_REGISTRY:-https://registry.npmjs.org}"

if [ -x "$DEST/node_modules/.bin/pi" ]; then
  echo "Pi 已安装：$DEST"
  "$DEST/node_modules/.bin/pi" --version
  exit 0
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "需要 Node.js / npm（Node >= 20）。" >&2
  exit 1
fi

mkdir -p "$DEST"
if [ ! -f "$DEST/package.json" ]; then
  cat > "$DEST/package.json" <<'JSON'
{
  "name": "mdc-e2e-runtime",
  "private": true,
  "version": "1.0.0"
}
JSON
fi

echo "安装 @earendil-works/pi-coding-agent@$VERSION 到 $DEST ..."
(
  cd "$DEST"
  npm install --no-audit --no-fund --registry="$REGISTRY" "@earendil-works/pi-coding-agent@$VERSION"
)

if [ ! -x "$DEST/node_modules/.bin/pi" ]; then
  echo "安装完成但未找到 $DEST/node_modules/.bin/pi，请检查 npm 输出。" >&2
  exit 1
fi

echo "完成：$DEST/node_modules/.bin/pi"
"$DEST/node_modules/.bin/pi" --version
