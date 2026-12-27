#!/bin/bash
# Codex Cloud と Claude Code Cloud 共通。後のシェルで使う PATH も残す。
set -euo pipefail
cd "$(dirname "$0")/.."

BINS=()

# Node：.node-version の版。無ければ nodejs.org から入れる（マシンの種類に合わせ、SHASUMS256 で中身を確かめる）
NODE_V="$(tr -d '[:space:]' < .node-version)"
NODE_DIR="$HOME/.cache/node-v$NODE_V"
case "$(uname -m)" in
  x86_64 | amd64) ARCH=x64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) ARCH="" ;;
esac
install_node() {
  [ -n "$ARCH" ] || return 1
  local tmp name="node-v$NODE_V-linux-$ARCH"
  tmp="$(mktemp -d)"
  curl -sSfL --max-time 300 "https://nodejs.org/dist/v$NODE_V/$name.tar.xz" -o "$tmp/node.tar.xz" &&
    curl -sSfL --max-time 60 "https://nodejs.org/dist/v$NODE_V/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt" &&
    (cd "$tmp" && grep " $name.tar.xz\$" SHASUMS256.txt | sed "s/$name.tar.xz/node.tar.xz/" | sha256sum -c - >/dev/null) &&
    tar -xJf "$tmp/node.tar.xz" -C "$tmp" &&
    mkdir -p "$HOME/.cache" && mv "$tmp/$name" "$NODE_DIR"
  local ok=$?
  rm -rf "$tmp"
  return $ok
}
if [ -x "$NODE_DIR/bin/node" ] || install_node; then
  export PATH="$NODE_DIR/bin:$PATH"
  BINS+=("$NODE_DIR/bin")
elif [ "${1:-}" != --claude ]; then
  echo "Node $NODE_V を用意できなかった" >&2
  exit 1
else
  echo "Node $NODE_V を用意できなかった（$(uname -m)）。環境の Node（$(node --version 2>/dev/null || echo 無し)）で続ける" >&2
fi

# 環境によっては、同梱の pnpm が packageManager の版に切り替わらない。
PNPM_V="$(node -p "require('./package.json').packageManager.split('@')[1]")"
PNPM_DIR="$HOME/.cache/pnpm-$PNPM_V"
if [ ! -x "$PNPM_DIR/bin/pnpm" ] && [ "$(pnpm -v 2>/dev/null || true)" != "$PNPM_V" ]; then
  npm install -g --prefix "$PNPM_DIR" "pnpm@$PNPM_V" --no-audit --no-fund
fi
if [ -x "$PNPM_DIR/bin/pnpm" ]; then
  export PATH="$PNPM_DIR/bin:$PATH"
  BINS+=("$PNPM_DIR/bin")
fi
installed="$(pnpm -v)"
echo "Node $(node -v) / pnpm $installed"
test "$installed" = "$PNPM_V"

if [ "${1:-}" = --claude ]; then
  env_file="${CLAUDE_ENV_FILE:-}"
else
  mkdir -p .build
  env_file=.build/cloud-env.sh
  : > "$env_file"
  echo 'unset AL_CHROMIUM' >> "$env_file"
fi
if [ -n "$env_file" ]; then
  for b in "${BINS[@]}"; do printf 'export PATH=%q:$PATH\n' "$b" >> "$env_file"; done
fi

# 依存は、決めるファイルが前回から変わった時だけ入れ直す
hashes=node_modules/.session-start.sha256
if [ ! -x node_modules/.bin/vitest ] || ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile
  sha256sum tools/cloud-setup.sh .node-version package.json pnpm-lock.yaml pnpm-workspace.yaml > "$hashes" || rm -f "$hashes"
fi

# Claude Code Cloud では用意済みのブラウザを使う。Codex Cloud では CI と同じ物を優先する。
if [ "${1:-}" != --claude ]; then
  if ! pnpm exec playwright install --only-shell chromium; then
    browser="$(command -v chromium)" || exit 1
    echo "Playwright 指定版を取得できないため、$browser を使う。画面写真の基準は更新しないこと。" >&2
    printf 'export AL_CHROMIUM=%q\n' "$browser" >> "$env_file"
  fi
fi
