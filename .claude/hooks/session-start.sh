#!/bin/bash
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" = true ]; then
  cd "${CLAUDE_PROJECT_DIR:-.}"
  exec bash tools/cloud-setup.sh --claude
fi
