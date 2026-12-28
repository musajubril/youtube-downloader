#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
VENV_PY="$BACKEND/.venv/bin/python"
VENV_PIP="$BACKEND/.venv/bin/pip"
URL="http://127.0.0.1:8000"

echo "========================================================"
echo "  TubeVault - Personal YouTube Downloader (Local Mode)"
echo "========================================================"
echo

# 1. Open browser immediately if already running
if curl -sf "$URL/api/status" >/dev/null 2>&1; then
  echo "TubeVault is already running at $URL — opening browser..."
  if command -v open >/dev/null 2>&1; then open "$URL"; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"; fi
  exit 0
fi

# 2. Setup Python venv on first run
if [ ! -x "$VENV_PY" ]; then
  echo "[1/3] Creating Python virtual environment..."
  python3 -m venv "$BACKEND/.venv"
  echo "[2/3] Installing Python packages (yt-dlp, FastAPI, bundled FFmpeg)..."
  "$VENV_PIP" install -r "$BACKEND/requirements.txt"
fi

# 3. Build frontend on first run
if [ ! -f "$FRONTEND/dist/index.html" ]; then
  echo "[3/3] Building frontend UI bundle..."
  (cd "$FRONTEND" && [ -d node_modules ] || npm install; cd "$FRONTEND" && npm run build)
fi

echo "Starting local TubeVault server at $URL"
echo "Press Ctrl+C to stop."

(
  for _ in $(seq 1 30); do
    if curl -sf "$URL/api/status" >/dev/null 2>&1; then
      if command -v open >/dev/null 2>&1; then open "$URL"; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"; fi
      exit 0
    fi
    sleep 0.5
  done
) &

exec "$VENV_PY" -m uvicorn app.main:app --app-dir "$BACKEND" --host 127.0.0.1 --port 8000
