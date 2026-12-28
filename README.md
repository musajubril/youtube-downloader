# TubeVault — Personal YouTube Video, Playlist & Audio Downloader

> **A full-stack YouTube downloader studio for videos up to 4K, selective playlists, and studio-grade audio — with custom filename templates, live download telemetry, embedded cover art/metadata/subtitles, and automatic dual support for Local Desktop Mode and Vercel Cloud Mode.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?logo=vercel&logoColor=white)](https://youtube-downloader-zeta-dun.vercel.app)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.12+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 18](https://img.shields.io/badge/React-18_+_Vite-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7_Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![yt-dlp + FFmpeg](https://img.shields.io/badge/Engine-yt--dlp_+_Bundled_FFmpeg-FF3B5C)](https://github.com/yt-dlp/yt-dlp)

**Live Production App:** [https://youtube-downloader-zeta-dun.vercel.app](https://youtube-downloader-zeta-dun.vercel.app)  
**GitHub Repository:** [https://github.com/musajubril/youtube-downloader](https://github.com/musajubril/youtube-downloader)

---

## Table of Contents

- [Why TubeVault Exists](#why-tubevault-exists)
- [Product Walkthrough](#product-walkthrough)
- [System Architecture](#system-architecture)
- [Dual Runtime: Local Desktop vs. Vercel Cloud Mode](#dual-runtime-local-desktop-vs-vercel-cloud-mode)
- [Custom File Naming Engine](#custom-file-naming-engine)
- [Supported Formats & Post-Processing](#supported-formats--post-processing)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Quick Start (Local & Development)](#quick-start-local--development)
- [YouTube Sign-In & Cookies Guide](#youtube-sign-in--cookies-guide)
- [Deployment (Vercel Services)](#deployment-vercel-services)
- [Testing & Verification](#testing--verification)

---

## Why TubeVault Exists

Downloading YouTube videos, music, and playlists usually forces an annoying trade-off: ad-heavy web converters capped at 720p, or complex `yt-dlp` command-line flags that require manual FFmpeg `PATH` installation and fragile shell escaping.

**TubeVault** replaces both with a clean, self-hosted web studio that handles the messy details automatically:

1. **Zero manual FFmpeg setup** — Bundles platform-specific FFmpeg binaries via `imageio-ffmpeg` (falling back to system `ffmpeg` if installed), so 1080p/4K video+audio muxing and MP3/FLAC/M4A extraction work immediately out of the box.
2. **Smart playlist control** — Fast flat playlist inspection loads large playlists in seconds, lets you filter, pick individual items or numeric ranges (`#1–10`), save into dedicated playlist folders, and rename every file using a live-previewed naming pattern.
3. **Real-time download telemetry** — Multi-threaded download queue with live Server-Sent Events (SSE) progress bars, transfer speed, ETA, processing phase indicators, cancel, retry, and 1-click file reveal in Windows Explorer.
4. **Runs anywhere** — Automatically detects whether it is running on your local machine (`LOCAL` mode) or hosted on Vercel (`CLOUD` mode) and adapts storage, streaming downloads, and cookie handling seamlessly.

---

## Product Walkthrough

Every workflow lives inside a single two-column workspace (Inspector & Options on the left, live Download Queue on the right):

| Surface | What You Can Do |
| :--- | :--- |
| **1. URL Inspector Bar** | Paste any YouTube video, Shorts, YouTube Music, or playlist URL (with a 1-click **Paste** button and keyboard `Enter` submit). If you paste a video URL that belongs to a playlist (`watch?v=...&list=...`), TubeVault inspects the single video first and displays a 1-click **Load Full Playlist** banner. |
| **2. Playlist Manager** | Displays playlist cover art, title, channel, total video count, and selected duration. Filter items by keyword, toggle **All / None / Invert**, pick a numeric range (e.g. `#1–10`), and choose whether to save items into a dedicated playlist subfolder (`Downloads/YouTube/<Playlist>/`). |
| **3. Save Location & File Naming** | Choose where files are saved using a direct path input or native OS **Browse...** folder picker (with **Set as default** and **Reset** shortcuts). Then decide whether to **Keep original video name** (with optional track numbering) or **Create a new naming format** using clickable tokens, presets, and a live preview of the exact output filenames before downloading. |
| **4. Format, Quality & Media Enhancements** | Switch between **Video** (`Best`, `4K 2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p` in `MP4`, `MKV`, or `WebM` with detected availability, FPS badges, and estimated file sizes) and **Audio Only** (`MP3`, `M4A`, `FLAC`, `WAV`, `Opus` with bitrate selection). Toggle **Embed Thumbnail**, **Embed Metadata**, and **Subtitles** (auto-detected language tracks, optional auto-generated captions, embedded or `.srt`). |
| **5. Live Download Queue** | Displays queued, active, processing, completed, cancelled, and failed downloads with progress bars, live speed (`MB/s`), ETA, and current post-processing phase (*Downloading*, *Merging video & audio*, *Converting audio*, *Embedding thumbnail/metadata*). Supports **Cancel**, **Retry**, **Remove**, **Clear Done**, and **Show in Explorer**. |
| **6. Settings & Diagnostics Modal** | Configure the default download folder (with **Browse**), max concurrent downloads (`1–5`), and YouTube cookie authentication (browser cookies or `cookies.txt`), plus inspect live `yt-dlp` version and bundled FFmpeg path status. |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (React 18 + TypeScript + Vite + Tailwind)"]
    UI["Workspace UI<br/>UrlInspectorBar · PlaylistManager<br/>FileNamingPanel · FormatPicker · DownloadQueue"]
    LocalStore["Browser localStorage<br/>(Cloud Mode cookies.txt only)"]
  end

  subgraph Backend["Backend (FastAPI + Python 3.12+)"]
    API["REST & Streaming API<br/>/api/inspect · /api/downloads · /api/direct-download<br/>/api/events · /api/settings · /api/status"]
    YTSvc["yt_service.py<br/>URL/Playlist Parser · Quality Estimator<br/>Template Renderer · yt-dlp Option Builder"]
    DLQ["download_manager.py<br/>ThreadPoolExecutor Queue + Cancel Events<br/>Throttled SSE Broadcaster (Local Mode)"]
    Stream["Direct Stream Handler<br/>/tmp Workdir → 64 KB Chunked StreamingResponse<br/>Auto-Cleanup in finally (Cloud Mode)"]
  end

  subgraph MediaEngine["Media Pipeline"]
    YTDLP["yt-dlp<br/>Extraction & Fragment Download"]
    FFMPEG["Bundled FFmpeg (imageio-ffmpeg)<br/>Muxing · Audio Conversion · Subtitle Embed"]
    Cover["Pillow + Mutagen<br/>WebP → JPG Cover Art & ID3/MP4 Tags"]
  end

  subgraph Targets["Output Destination"]
    Disk["Local Folder + OS Explorer<br/>(Local Desktop Mode)"]
    BrowserDL["Browser Downloads Folder<br/>(Vercel Cloud Mode)"]
  end

  UI <-->|"JSON / SSE / Blob"| API
  LocalStore -.->|"Per-request HTTPS"| API
  API --> YTSvc
  API -->|"LOCAL"| DLQ --> YTDLP
  API -->|"CLOUD (VERCEL=1)"| Stream --> YTDLP
  YTDLP --> FFMPEG --> Cover
  Cover -->|"Local Mode"| Disk
  Cover -->|"Cloud Mode (Streamed)"| BrowserDL
```

---

## Dual Runtime: Local Desktop vs. Vercel Cloud Mode

TubeVault inspects `VERCEL` / `VERCEL_ENV` at startup (`backend/app/config.py`) and exposes `hosted: boolean` via `GET /api/status`, allowing the exact same codebase to run optimally in both environments:

| Capability | Local Desktop Mode (`LOCAL`) | Vercel Cloud Mode (`CLOUD`) |
| :--- | :--- | :--- |
| **Where files go** | Any local folder on disk (default `~/Downloads/YouTube`, customizable per download) | Streamed directly to your browser's Downloads folder via `POST /api/direct-download` |
| **Large file delivery** | Written directly to local disk | Chunked `StreamingResponse` (64 KB chunks), bypassing Vercel's 4.5 MB buffered body cap |
| **Writable storage** | `backend/settings.json` + chosen local directory | Ephemeral `/tmp/tubevault_*` cleaned up immediately after each request |
| **Queue & progress** | Backend `ThreadPoolExecutor` (1–5 concurrent) pushing live updates over SSE (`GET /api/events`) | Client-managed sequential queue calling `/api/direct-download` with abort/retry support |
| **OS integrations** | Native Windows folder/file dialogs (`tkinter`), **Open Downloads**, **Show in Explorer** | Automatically hidden to prevent unsupported server OS calls |
| **YouTube cookies** | Browser cookies (Firefox/Chrome/Edge/Brave/Opera) or local `cookies.txt` file path | Optional `cookies.txt` stored only in browser `localStorage`, sent per request to a short-lived temp file and deleted immediately |

---

## Custom File Naming Engine

When inspecting any video or playlist, the **Save Location & File Naming** panel lets you choose between:

- **Keep original video name** — Uses each video's YouTube title, with an optional playlist number prefix (`01 - Title`) in either **Sequential** (`01, 02, 03...` from any starting number) or **Original playlist position** mode.
- **Create new naming format** — Compose custom filenames with clickable variable chips, 1-click presets, and a real-time preview of the first 3 output files.

### Supported Template Tokens

| Token | Resolves To | Example Output |
| :--- | :--- | :--- |
| `{index}` | Zero-padded item number (playlist mode) | `01`, `02`, `10` |
| `{title}` | Original YouTube video title (trimmed to 120 bytes) | `Intro to Async Python` |
| `{channel}` | Channel / uploader name | `CodeLab` |
| `{playlist}` | Sanitized playlist title | `Python Masterclass` |
| `{quality}` | Selected video height or audio bitrate/codec | `1080p`, `320kbps`, `FLAC` |
| `{date}` | Upload date (`YYYY-MM-DD`) | `2026-03-15` |
| `{id}` | YouTube 11-character video ID | `dQw4w9WgXcQ` |

### Built-In Safety Guarantees
- **Overwrite protection for playlists**: If you enter a fixed custom name without a unique token (`{index}`, `{title}`, or `{id}`) for a multi-video playlist — for example typing `Lecture` — TubeVault automatically appends ` - {index}` (`Lecture - 01.mp4`, `Lecture - 02.mp4`, …) and displays a live notice in the preview.
- **Windows & cross-platform sanitization**: Strips forbidden characters (`< > : " / \ | ? *`) and trailing dots/spaces, and escapes literal `%` characters (`100%` → `100%%`) before passing templates to `yt-dlp`'s `outtmpl` engine.

---

## Supported Formats & Post-Processing

| Mode | Options | Post-Processing Behavior |
| :--- | :--- | :--- |
| **Video** | Resolutions: `Best`, `4K (2160p)`, `2K (1440p)`, `Full HD (1080p)`, `HD (720p)`, `SD (480p)`, `Low (360p)`<br/>Containers: `MP4`, `MKV`, `WebM` | Selects highest matching video + audio streams and muxes them via FFmpeg (`merge_output_format`). |
| **Audio Only** | Formats: `MP3`, `M4A`, `FLAC`, `WAV`, `Opus`<br/>Bitrates: `320`, `256`, `192`, `128 kbps`, or `Original` VBR | Extracts `bestaudio/best` and transcodes with `FFmpegExtractAudio`. Bitrate selector automatically hides for lossless `FLAC`/`WAV`. |
| **Cover Art** | Optional **Embed Thumbnail** toggle | Downloads thumbnail, converts WebP → JPG (`FFmpegThumbnailsConvertor` + Pillow), and embeds via `EmbedThumbnail` / Mutagen. Automatically skipped on containers that reject embedded art (`WAV`, `WebM`). |
| **Metadata** | Optional **Embed Metadata** toggle | Writes title, artist/channel, upload date, and description tags via `FFmpegMetadata`. |
| **Subtitles** | Video mode **Download Subtitles** toggle | Auto-detects manual and auto-generated caption tracks during inspection. Supports embedding tracks directly into the video (`FFmpegEmbedSubtitle`) or saving separate `.srt` files (`FFmpegSubtitlesConvertor`). |

---

## API Reference

All endpoints are served under `/api/*` by FastAPI ([backend/app/main.py](backend/app/main.py)):

| Method | Endpoint | Mode | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/status` | Both | Returns `yt-dlp` version, FFmpeg availability & binary path, active download directory, concurrency limit, and `hosted` flag. |
| `GET` / `PUT` | `/api/settings` | Both | Reads or persists `AppSettings` (download directory, concurrency `1–5`, defaults, cookie source/path). |
| `POST` | `/api/inspect` | Both | Inspects a YouTube video or playlist URL (`extract_flat='in_playlist'` for fast playlist previews) and returns metadata, available qualities with size estimates, detected subtitle tracks, and playlist entries. |
| `GET` | `/api/queue` | Local | Returns the current download queue snapshot ordered newest-first. |
| `POST` | `/api/downloads` | Local | Enqueues one or more videos/playlist entries with quality, subfolder, and naming-pattern rules onto the `ThreadPoolExecutor`. |
| `POST` | `/api/downloads/{id}/cancel` | Local | Signals a per-item `threading.Event` checked inside `yt-dlp` progress/postprocessor hooks to abort cleanly. |
| `POST` | `/api/downloads/{id}/retry` | Local | Resets a failed or cancelled item and resubmits it to the worker pool. |
| `DELETE` | `/api/downloads/{id}` | Local | Cancels (if active) and removes an item from the queue. |
| `POST` | `/api/downloads/clear-finished` | Local | Removes all completed, failed, and cancelled items. |
| `POST` | `/api/downloads/{id}/reveal` | Local | Highlights the downloaded file in Windows Explorer / macOS Finder / Linux file manager. |
| `GET` | `/api/events` | Local | Server-Sent Events (SSE) stream emitting initial queue snapshot, throttled progress updates, and removal/clear events. |
| `POST` | `/api/direct-download` | Cloud / Both | Stateless download + FFmpeg conversion into an isolated temp directory, streamed back as an HTTP attachment (`64 KB` chunks) with UTF-8 `Content-Disposition`, followed by automatic temp cleanup. |
| `POST` | `/api/browse-folder` | Local | Opens a native OS folder selection dialog and returns the chosen path. |
| `POST` | `/api/browse-file` | Local | Opens a native OS file picker filtered to `*.txt` for selecting `cookies.txt`. |
| `POST` | `/api/open-download-dir` | Local | Opens the configured download folder in the OS file manager. |

---

## Project Structure

```text
youtube-downloader/
├── vercel.json                        # Vercel Services config (Vite frontend + FastAPI backend)
├── start.bat                          # One-click Windows launcher (auto-setup, starts server & opens browser)
├── start.sh                           # One-click macOS/Linux launcher (auto-setup, starts server & opens browser)
├── create-shortcut.bat                # Optional Windows Desktop shortcut creator for TubeVault
├── .gitignore                         # Excludes .venv, node_modules, dist, settings.json, cookies.txt
├── README.md                          # Project documentation
├── backend/
│   ├── main.py                        # Vercel FastAPI entrypoint (exports `app`)
│   ├── requirements.txt               # FastAPI, Uvicorn, Pydantic, yt-dlp, imageio-ffmpeg, Mutagen, Pillow
│   ├── app/
│   │   ├── main.py                    # REST routes, SSE event stream, direct-download streamer, static mount
│   │   ├── config.py                  # Local vs. Vercel Cloud detection, settings persistence, FFmpeg lookup
│   │   ├── models.py                  # Pydantic v2 schemas for inspect, naming, queue, and direct downloads
│   │   ├── yt_service.py              # URL context parser, quality/subtitle extraction, naming renderer, yt-dlp opts
│   │   └── download_manager.py        # Thread-safe concurrent queue, cancel/retry lifecycle, SSE pub/sub
│   └── tests/
│       └── test_app.py                # Unit tests for FFmpeg, URL parsing, quality/subs, and yt-dlp templates
└── frontend/
    ├── index.html                     # App shell & Inter / JetBrains Mono font links
    ├── package.json                   # React 18, TypeScript, Vite 6, Tailwind CSS 3, Lucide icons
    ├── vite.config.ts                 # Vite dev server with `/api` proxy to `127.0.0.1:8000`
    └── src/
        ├── App.tsx                    # Main workspace orchestrating Local SSE & Cloud streaming download modes
        ├── api.ts                     # Typed fetch client for REST + direct blob download endpoints
        ├── types.ts                   # TypeScript interfaces mirroring backend Pydantic models
        ├── utils/format.ts            # Formatters for bytes, speed, ETA, duration, views, and dates
        └── components/
            ├── Header.tsx             # Brand bar, LOCAL/CLOUD badge, FFmpeg/yt-dlp status, Downloads & Settings
            ├── UrlInspectorBar.tsx    # Paste/submit bar with 1-click Cookie Settings recovery on auth errors
            ├── VideoPreviewCard.tsx   # Single-video card with metadata & "Load Full Playlist" switch banner
            ├── PlaylistManager.tsx    # Searchable playlist table with All/None/Invert, range picker & subfolder toggle
            ├── FileNamingPanel.tsx    # Save location browser, original vs. custom naming builder & live preview
            ├── FormatPicker.tsx       # Video/Audio switcher, resolution/bitrate cards, cover art, metadata & subtitles
            ├── DownloadQueue.tsx      # Real-time queue cards with progress bars, telemetry & action controls
            └── SettingsModal.tsx      # Local/Cloud-aware settings dialog for folder, concurrency & YouTube cookies
```

---

## Quick Start (Local & Development)

### Prerequisites
- **Python 3.12+** (tested on Python 3.12 & 3.14)
- **Node.js 20+** and **npm**
- *(No separate FFmpeg or `yt-dlp` installation required — both are installed inside the Python virtual environment.)*

### 1. One-Click Run (Recommended — Auto-Installs on First Launch)

**Windows:** Double-click **`start.bat`** (or run `start.bat` in terminal).  
**macOS / Linux:** Run `./start.sh` (make executable first with `chmod +x start.sh`).

On first launch, the script automatically creates `backend/.venv`, installs Python dependencies (including `yt-dlp` and bundled FFmpeg), builds `frontend/dist`, starts the local server at **http://127.0.0.1:8000**, and opens your browser once the server is ready. If TubeVault is already running, it simply opens the browser tab.

*(Optional on Windows: double-click **`create-shortcut.bat`** once to put a clickable **TubeVault** icon on your Desktop.)*

### 2. Manual Setup (Optional)

```powershell
# Backend setup
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt

# Frontend setup & production bundle
cd ..\frontend
npm install
npm run build
```

### 3. Development Mode (Hot Reload)

Run the FastAPI backend with auto-reload in terminal 1:

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000
```

Run the Vite dev server (proxies `/api/*` to port `8000`) in terminal 2:

```powershell
cd frontend
npm run dev
```

Open **http://localhost:5173**.

---

## YouTube Sign-In & Cookies Guide

YouTube periodically asks anonymous or cloud datacenter requests to sign in (`Sign in to confirm you're not a bot`) or requires authentication for age-restricted videos and private playlists. TubeVault supports legitimate session cookies in both modes:

- **Windows / Local Mode (Recommended)**:
  1. Export a Netscape `cookies.txt` file from your signed-in YouTube browser tab (for example with the *"Get cookies.txt LOCALLY"* extension).
  2. Open **Settings → YouTube Cookies → Use cookies.txt File**, click **Browse**, select the file, and save.
  - *(Alternatively, if you use **Firefox**, selecting **Use Firefox Cookies** works directly without exporting. Chrome and Edge on Windows lock and App-Bound-encrypt their cookie databases while open, so `cookies.txt` or Firefox is more reliable.)*
- **Vercel Cloud Mode**:
  1. Open **Settings → YouTube cookies.txt** and click **Load .txt file** (or paste the contents) and press **Save Settings**. Cookies are kept strictly in your browser's `localStorage`, sent per request over HTTPS, written to an ephemeral temp file only for the duration of that call, and immediately deleted.
  2. *(Optional for personal deployments)* You can also set a private `YOUTUBE_COOKIES_B64` (base64-encoded `cookies.txt`) environment variable in your Vercel project settings so your hosted personal instance authenticates automatically without re-uploading per browser.

---

## Deployment (Vercel Services)

This repository includes a ready-to-deploy [`vercel.json`](vercel.json) configured with **Vercel Services** (Beta) so the Vite frontend and FastAPI backend ship atomically in one Vercel project:

- `frontend` (`root: "frontend"`, `framework: "vite"`) serves static assets with an SPA catch-all rewrite to `/index.html`.
- `backend` (`root: "backend"`, `framework: "fastapi"`, `entrypoint: "main:app"`) builds from `backend/requirements.txt` on Vercel's Python runtime with Fluid Compute (`maxDuration: 300s`).
- Top-level rewrites send `/api/(.*)` to `backend` and `/(.*)` to `frontend`.

Every push to `main` automatically triggers a production deployment on Vercel at **[https://youtube-downloader-zeta-dun.vercel.app](https://youtube-downloader-zeta-dun.vercel.app)**.

---

## Testing & Verification

Run the backend unit tests (FFmpeg discovery, URL/playlist parsing, Windows sanitization, quality/subtitle extraction, and live `yt_dlp.YoutubeDL.prepare_filename` verification of custom naming patterns):

```powershell
backend\.venv\Scripts\python.exe backend\tests\test_app.py
```

Run TypeScript type-checking and Vite production build verification:

```powershell
cd frontend
npm run build
```
