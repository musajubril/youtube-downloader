# TubeVault — Personal YouTube Downloader

A modern full-stack YouTube video, playlist, and audio downloader built with **FastAPI + yt-dlp + bundled FFmpeg** and a **React + TypeScript + Tailwind CSS** frontend. Runs seamlessly both **locally on desktop** (saving directly to any folder on your machine with a concurrent live queue) and **hosted on Vercel** (Vercel Services with Cloud Mode streaming downloads directly to your browser).

- **Live Production App (Vercel):** https://youtube-downloader-zeta-dun.vercel.app
- **GitHub Repository:** https://github.com/musajubril/youtube-downloader

## Features

1. **Quality & Format Picker**
   - **Video**: Up to 4K (`2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p`) in `MP4`, `MKV`, or `WebM` with automatic audio/video merging via bundled FFmpeg (`imageio-ffmpeg`).
   - **Audio Only**: Extract directly to `MP3` (up to `320kbps`), `M4A`, `FLAC`, `WAV`, or `Opus`.
2. **Playlist Manager**
   - Fast playlist inspection with thumbnails, durations, search/filter, **All / None / Invert**, and range selection (e.g. `#1–10`).
   - Save playlist items into a dedicated subfolder (`Downloads/YouTube/<Playlist>/`).
3. **Custom File Naming & Save Location**
   - Choose between keeping the original YouTube title or creating a custom naming pattern with live filename previews.
   - Supported tokens: `{index}`, `{title}`, `{channel}`, `{playlist}`, `{quality}`, `{date}`, and `{id}`, with 1-click presets, sequential or playlist-position numbering, and automatic overwrite protection.
   - Native OS folder picker (`Browse...`) in Local Mode for changing save locations per download or setting a global default.
4. **Live Concurrent Download Queue**
   - Real-time SSE progress, transfer speed, ETA, and phase indicators (*Downloading*, *Merging*, *Converting audio*, *Embedding thumbnail/metadata*) with cancel, retry, clear done, and **Show in Explorer**.
5. **Metadata, Cover Art, Subtitles & Cookies**
   - Automatic thumbnail & metadata tag embedding, optional subtitle language selection (including auto-generated captions), and YouTube cookie support (`cookies.txt` or browser cookies) when YouTube requires sign-in.

## Architecture (Local & Vercel Cloud Mode)

| Mode | Detection | Behavior |
| --- | --- | --- |
| **Local Desktop Mode** | Default when run locally | Saves directly to any local folder with native OS folder picker, concurrent background queue, live SSE progress, and Explorer reveal. |
| **Vercel Cloud Mode** | Automatic (`VERCEL=1`) | Deployed via `vercel.json` **Vercel Services** (Vite frontend + FastAPI backend). Streams converted media directly to your browser's Downloads folder via `POST /api/direct-download` and keeps optional `cookies.txt` in browser `localStorage` only. |

## Local Quick Start (Windows)

Double-click `start.bat` (or run from terminal):

```cmd
start.bat
```

This starts TubeVault at **http://127.0.0.1:8000** and opens it in your browser.

## Development Mode (Hot Reload)

Start the FastAPI backend:
```cmd
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000
```

Start the Vite dev server in another terminal:
```cmd
cd frontend && npm.cmd run dev
```
