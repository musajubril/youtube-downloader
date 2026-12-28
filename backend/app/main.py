from __future__ import annotations

import asyncio
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator
from urllib.parse import quote

import yt_dlp
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

from .config import IS_HOSTED, AppSettings, get_env_cookies_text, get_ffmpeg_path
from .download_manager import download_manager
from .models import (
    DirectDownloadRequest,
    EnqueueRequest,
    InspectRequest,
    InspectResponse,
    QueueItem,
    SystemStatusResponse,
)
from .yt_service import (
    build_ydl_download_opts,
    format_friendly_yt_error,
    inspect_url,
    render_ydl_filename_template,
    sanitize_filename,
    temporary_cookie_file,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    download_manager.attach_loop(asyncio.get_running_loop())
    yield


app = FastAPI(title="TubeVault — Personal YouTube Downloader", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Suggested-Filename"],
)


@app.get("/api/status", response_model=SystemStatusResponse)
def get_status() -> SystemStatusResponse:
    ffmpeg_path = get_ffmpeg_path()
    return SystemStatusResponse(
        yt_dlp_version=yt_dlp.version.__version__,
        ffmpeg_available=bool(ffmpeg_path),
        ffmpeg_path=ffmpeg_path,
        download_dir=download_manager.settings.download_dir,
        max_concurrent_downloads=download_manager.settings.max_concurrent_downloads,
        hosted=IS_HOSTED,
        env_cookies_configured=bool(get_env_cookies_text()),
    )


@app.get("/api/settings", response_model=AppSettings)
def get_settings() -> AppSettings:
    return download_manager.settings


@app.put("/api/settings", response_model=AppSettings)
def put_settings(settings: AppSettings) -> AppSettings:
    try:
        return download_manager.update_settings(settings)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/inspect", response_model=InspectResponse)
async def api_inspect(req: InspectRequest) -> InspectResponse:
    effective_cookies = (req.cookies_text or "").strip() or get_env_cookies_text()

    def _run() -> InspectResponse:
        with temporary_cookie_file(effective_cookies) as cookie_path:
            return inspect_url(
                req.url,
                req.force_single,
                download_manager.settings,
                cookie_file_override=cookie_path,
            )

    try:
        return await asyncio.to_thread(_run)
    except Exception as exc:
        msg = format_friendly_yt_error(str(exc), is_hosted=IS_HOSTED)
        raise HTTPException(status_code=400, detail=msg or "Failed to inspect URL") from exc


@app.post("/api/direct-download")
async def direct_download(req: DirectDownloadRequest) -> StreamingResponse:
    """Stateless download & stream endpoint for hosted/cloud deployments (e.g. Vercel)."""
    work_dir = Path("/tmp" if IS_HOSTED else download_manager.settings.download_dir) / (
        f"_tubevault_stream_{uuid.uuid4().hex[:10]}"
    )
    work_dir.mkdir(parents=True, exist_ok=True)

    opts = req.options.model_copy(deep=True)
    opts.naming_mode = req.naming_mode
    opts.naming_pattern = req.naming_pattern

    if req.naming_mode == "custom" and (req.naming_pattern or "").strip():
        opts.filename_prefix = None
        opts.resolved_template = render_ydl_filename_template(
            req.naming_pattern or "",
            opts,
            index_str=req.index_str or (f"{req.playlist_index:02d}" if req.playlist_index else "01"),
            playlist_title=req.playlist_title,
            is_multi_item=req.is_multi_item,
        )
    else:
        opts.resolved_template = None
        if req.playlist_title and req.add_index_prefix and (req.index_str or req.playlist_index):
            idx_label = req.index_str or f"{req.playlist_index:02d}"
            opts.filename_prefix = f"{idx_label} - "
        else:
            opts.filename_prefix = None

    final_files: list[str] = []

    def _noop_progress(d: dict) -> None:
        if d.get("status") == "finished" and d.get("filename"):
            final_files.append(d["filename"])

    def _noop_pp(d: dict) -> None:
        info_d = d.get("info_dict") or {}
        fp = info_d.get("filepath") or info_d.get("_filename")
        if fp:
            final_files.append(fp)

    def _download_sync() -> Path:
        effective_cookies = (req.cookies_text or "").strip() or get_env_cookies_text()
        with temporary_cookie_file(effective_cookies) as cookie_path:
            ydl_opts = build_ydl_download_opts(
                options=opts,
                output_dir=work_dir,
                progress_hook=_noop_progress,
                postprocessor_hook=_noop_pp,
                settings=download_manager.settings,
                cookie_file_override=cookie_path,
            )
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(req.url.strip(), download=True)
                if info:
                    for rd in info.get("requested_downloads") or []:
                        if rd.get("filepath"):
                            final_files.append(rd["filepath"])

        for candidate in reversed(final_files):
            p = Path(candidate)
            if p.exists() and p.is_file():
                return p

        # Fallback: pick largest media file created in work_dir
        created = [
            p
            for p in work_dir.iterdir()
            if p.is_file() and not p.name.endswith((".part", ".ytdl", ".jpg", ".webp", ".png"))
        ]
        if not created:
            raise ValueError("Download finished but no output file was produced.")
        created.sort(key=lambda p: p.stat().st_size, reverse=True)
        return created[0]

    try:
        output_file = await asyncio.to_thread(_download_sync)
    except Exception as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        msg = format_friendly_yt_error(str(exc), is_hosted=IS_HOSTED)
        raise HTTPException(status_code=400, detail=msg or "Download failed") from exc

    filename = sanitize_filename(output_file.stem, fallback="download") + output_file.suffix
    ascii_fallback = filename.encode("ascii", "ignore").decode("ascii").strip() or f"download{output_file.suffix}"
    encoded_name = quote(filename)
    media_type, _ = mimetypes.guess_type(filename)
    media_type = media_type or "application/octet-stream"
    file_size = output_file.stat().st_size

    def _iter_file():
        try:
            with output_file.open("rb") as fh:
                while True:
                    chunk = fh.read(65536)
                    if not chunk:
                        break
                    yield chunk
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)

    return StreamingResponse(
        _iter_file(),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded_name}',
            "X-Suggested-Filename": encoded_name,
            "Content-Length": str(file_size),
        },
    )


@app.get("/api/queue", response_model=list[QueueItem])
def get_queue() -> list[QueueItem]:
    return download_manager.list_items()


@app.post("/api/downloads", response_model=list[QueueItem])
def enqueue_downloads(req: EnqueueRequest) -> list[QueueItem]:
    try:
        return download_manager.enqueue(req)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/downloads/{item_id}/cancel", response_model=QueueItem)
def cancel_download(item_id: str) -> QueueItem:
    item = download_manager.cancel(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    return item


@app.post("/api/downloads/{item_id}/retry", response_model=QueueItem)
def retry_download(item_id: str) -> QueueItem:
    item = download_manager.retry(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    return item


@app.delete("/api/downloads/{item_id}")
def delete_download(item_id: str) -> dict[str, bool]:
    ok = download_manager.remove(item_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Queue item not found")
    return {"removed": True}


@app.post("/api/downloads/clear-finished")
def clear_finished() -> dict[str, int]:
    count = download_manager.clear_finished()
    return {"cleared": count}


@app.post("/api/downloads/{item_id}/reveal")
def reveal_in_explorer(item_id: str) -> dict[str, bool]:
    item = download_manager.get_item(item_id)
    if not item or not item.output_path:
        raise HTTPException(status_code=404, detail="Output file not available")
    target = Path(item.output_path)
    if not target.exists():
        # Fall back to parent folder
        parent = target.parent
        if parent.exists():
            target = parent
        else:
            raise HTTPException(status_code=404, detail="File or folder no longer exists on disk")

    try:
        if sys.platform == "win32":
            if target.is_file():
                subprocess.Popen(["explorer", "/select,", str(target)])
            else:
                os.startfile(str(target))
        elif sys.platform == "darwin":
            subprocess.Popen(["open", "-R", str(target)])
        else:
            subprocess.Popen(["xdg-open", str(target.parent if target.is_file() else target)])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not open folder: {exc}") from exc

    return {"opened": True}


@app.post("/api/open-download-dir")
def open_download_dir() -> dict[str, bool]:
    target = Path(download_manager.settings.download_dir).expanduser()
    target.mkdir(parents=True, exist_ok=True)
    try:
        if sys.platform == "win32":
            os.startfile(str(target))
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(target)])
        else:
            subprocess.Popen(["xdg-open", str(target)])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not open folder: {exc}") from exc
    return {"opened": True}


@app.post("/api/browse-folder")
async def browse_folder(payload: dict[str, str | None] | None = None) -> dict[str, str | bool | None]:
    initial_dir = (payload or {}).get("initial_dir") or download_manager.settings.download_dir
    init_path = Path(initial_dir).expanduser()
    if not init_path.exists():
        init_path = Path.home() / "Downloads"

    picker_script = (
        "import sys, tkinter as tk; from tkinter import filedialog; "
        "root = tk.Tk(); root.withdraw(); root.attributes('-topmost', True); "
        "path = filedialog.askdirectory(initialdir=sys.argv[1], title='Select Download Folder'); "
        "root.destroy(); print(path or '', end='')"
    )

    def _run_picker() -> str:
        proc = subprocess.run(
            [sys.executable, "-c", picker_script, str(init_path)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        return (proc.stdout or "").strip()

    try:
        selected = await asyncio.to_thread(_run_picker)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not open folder picker: {exc}") from exc

    if not selected:
        return {"path": None, "cancelled": True}

    resolved = str(Path(selected).resolve())
    return {"path": resolved, "cancelled": False}


@app.post("/api/browse-file")
async def browse_file(payload: dict[str, str | None] | None = None) -> dict[str, str | bool | None]:
    initial_dir = (payload or {}).get("initial_dir") or str(Path.home() / "Downloads")
    init_path = Path(initial_dir).expanduser()
    if init_path.is_file():
        init_path = init_path.parent
    if not init_path.exists():
        init_path = Path.home() / "Downloads"

    picker_script = (
        "import sys, tkinter as tk; from tkinter import filedialog; "
        "root = tk.Tk(); root.withdraw(); root.attributes('-topmost', True); "
        "path = filedialog.askopenfilename("
        "initialdir=sys.argv[1], "
        "title='Select YouTube cookies.txt File', "
        "filetypes=[('Cookies text file', '*.txt'), ('All files', '*.*')]"
        "); "
        "root.destroy(); print(path or '', end='')"
    )

    def _run_picker() -> str:
        proc = subprocess.run(
            [sys.executable, "-c", picker_script, str(init_path)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        return (proc.stdout or "").strip()

    try:
        selected = await asyncio.to_thread(_run_picker)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not open file picker: {exc}") from exc

    if not selected:
        return {"path": None, "cancelled": True}

    resolved = str(Path(selected).resolve())
    return {"path": resolved, "cancelled": False}


@app.get("/api/events")
async def sse_events() -> StreamingResponse:
    queue = download_manager.subscribe()

    async def event_stream() -> AsyncGenerator[str, None]:
        try:
            # Send full initial snapshot on connect
            snapshot = [item.model_dump() for item in download_manager.list_items()]
            yield f"data: {json.dumps({'type': 'snapshot', 'data': snapshot})}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            download_manager.unsubscribe(queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# Serve built frontend automatically when available
FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
