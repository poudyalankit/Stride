#!/bin/zsh
set -e
cd "$(dirname "$0")/.."
if ! command -v node >/dev/null; then
  export PATH="/Applications/ChatGPT.app/Contents/Resources:$PATH"
fi
node scripts/build.js
node scripts/local.js --serve
