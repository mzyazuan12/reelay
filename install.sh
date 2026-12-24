#!/bin/bash
# Installs Reelay into ~/.reelay and starts setup.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
TARGET="${REELAY_HOME:-$HOME/.reelay}"
MODEL="$TARGET/models/ggml-base.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"
MODEL_SHA="60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe"

if [ "$(uname)" = Darwin ]; then
  missing=()
  command -v node >/dev/null || missing+=(node)
  command -v ffmpeg >/dev/null || missing+=(ffmpeg)
  command -v yt-dlp >/dev/null || missing+=(yt-dlp)
  command -v whisper-cli >/dev/null || missing+=(whisper.cpp)
  if [ ${#missing[@]} -gt 0 ]; then
    command -v brew >/dev/null || { echo "Install Homebrew from https://brew.sh first, then run this again."; exit 1; }
    echo "Installing ${missing[*]}..."
    brew install "${missing[@]}"
  fi
fi
command -v node >/dev/null || { echo "Install Node 20 or newer first."; exit 1; }
[ "$(node -p 'parseInt(process.versions.node)')" -ge 20 ] || { echo "Reelay needs Node 20 or newer."; exit 1; }

mkdir -p "$TARGET/models"
chmod 700 "$TARGET"

if [ ! -f "$MODEL" ] && command -v whisper-cli >/dev/null; then
  echo "Downloading the speech model (148 MB, once)..."
  if curl -fL --progress-bar "$MODEL_URL" -o "$MODEL.part" && echo "$MODEL_SHA  $MODEL.part" | shasum -a 256 -c - >/dev/null; then
    mv "$MODEL.part" "$MODEL"
  else
    rm -f "$MODEL.part"
    echo "Skipped speech-to-text. Reelay still reads the video and caption."
  fi
fi

echo "Installing Reelay..."
rm -rf "$TARGET/app.new"
mkdir -p "$TARGET/app.new"
cp -R "$HERE/bin" "$HERE/src" "$HERE/shortcut" "$HERE/assets" "$HERE/package.json" "$HERE/package-lock.json" "$TARGET/app.new/"
(cd "$TARGET/app.new" && npm ci --omit=dev --silent --no-audit --no-fund)
rm -rf "$TARGET/app"
mv "$TARGET/app.new" "$TARGET/app"
mkdir -p "$HOME/.local/bin"
ln -sf "$TARGET/app/bin/reelay.js" "$HOME/.local/bin/reelay"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "Tip: add ~/.local/bin to your PATH to use the reelay command anywhere." ;; esac

# "install.sh instagram" sets up the Instagram chat, "install.sh" alone the share button.
[ "${1:-}" = "--no-setup" ] || node "$TARGET/app/bin/reelay.js" setup "$@"
