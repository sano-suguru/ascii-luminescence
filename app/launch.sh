#!/bin/sh
# Linux 版の入口（Steam の起動の設定にも、これを書く）。
# Chromium の囲い（サンドボックス）は、利用者の名前空間を作れない環境では起動に失敗するので、その時だけ外して起動する（読むのは、このゲームのファイルだけ）
here=$(dirname "$(readlink -f "$0")")
if command -v unshare >/dev/null 2>&1 && unshare -Ur true 2>/dev/null; then
  exec "$here/ascii-luminescence" "$@"
fi
exec "$here/ascii-luminescence" --no-sandbox "$@"
