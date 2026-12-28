# TubeVault — Personal YouTube Downloader

A fast, self-contained local web application to download YouTube videos, playlists, and high-quality audio using **FastAPI + yt-dlp + bundled FFmpeg** and a **React + TypeScript + Tailwind CSS** UI.

## Features

1. **Quality & Format Picker**: Download video up to 4K (2160p, 1440p, 1080p, 720p, 480p, 360p) in MP4, MKV, or WebM, or extract pure audio in MP3 (up to 320kbps), M4A, FLAC, WAV, or Opus.
2. **Playlist Manager**: Preview playlist items, filter by title/channel, pick individual tracks or number ranges, save into a playlist subfolder, and auto-number files (`01 - Title`).
3. **Live Concurrent Download Queue**: Real-time SSE progress bars, download speed, ETA, phase indicators (downloading, merging, embedding), cancel, retry, clear finished, and 1-click **Show in Explorer**.
4. **Metadata, Cover Art & Subtitles**: Embed thumbnails and media metadata tags automatically, and download/embed subtitles in detected languages (with optional auto-generated captions).

## Quick Start

Double-click `start.bat` (or run it from terminal):

```cmd
start.bat
```

This starts TubeVault at **http://127.0.0.1:8000** and opens it in your browser.

## Development Mode (Hot Reload)

Start the backend:
```cmd
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000
```

Start the Vite dev server in another terminal:
```cmd
cd frontend && npm.cmd run dev
```
