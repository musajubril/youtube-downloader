from __future__ import annotations

import asyncio
import json
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Optional

import yt_dlp

from .config import AppSettings, load_settings, save_settings
from .models import (
    DownloadOptions,
    DownloadStatus,
    EnqueueRequest,
    QueueItem,
)
from .yt_service import (
    build_ydl_download_opts,
    format_friendly_yt_error,
    format_options_label,
    render_ydl_filename_template,
    sanitize_filename,
)


class DownloadCancelledError(Exception):
    """Raised inside yt-dlp progress hook when user cancels a download."""


class DownloadManager:
    def __init__(self) -> None:
        self.settings: AppSettings = load_settings()
        self._lock = threading.RLock()
        self._items: dict[str, QueueItem] = {}
        self._order: list[str] = []
        self._cancel_flags: dict[str, threading.Event] = {}
        self._executor = ThreadPoolExecutor(
            max_workers=self.settings.max_concurrent_downloads,
            thread_name_prefix="yt-dl",
        )
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._subscribers: set[asyncio.Queue[str]] = set()
        self._last_broadcast_ts: dict[str, float] = {}

    def attach_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def update_settings(self, new_settings: AppSettings) -> AppSettings:
        old_workers = self.settings.max_concurrent_downloads
        self.settings = save_settings(new_settings)
        if self.settings.max_concurrent_downloads != old_workers:
            # Replace executor for newly queued tasks while letting current ones finish
            old_executor = self._executor
            self._executor = ThreadPoolExecutor(
                max_workers=self.settings.max_concurrent_downloads,
                thread_name_prefix="yt-dl",
            )
            old_executor.shutdown(wait=False)
        return self.settings

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard(q)

    def _emit_event(self, event_type: str, payload: Any) -> None:
        if not self._loop or not self._subscribers:
            return
        message = json.dumps({"type": event_type, "data": payload})

        def _push() -> None:
            dead: list[asyncio.Queue[str]] = []
            for sub in list(self._subscribers):
                try:
                    sub.put_nowait(message)
                except asyncio.QueueFull:
                    try:
                        sub.get_nowait()
                        sub.put_nowait(message)
                    except Exception:
                        dead.append(sub)
            for sub in dead:
                self._subscribers.discard(sub)

        try:
            self._loop.call_soon_threadsafe(_push)
        except RuntimeError:
            pass

    def _broadcast_item(self, item: QueueItem, force: bool = False) -> None:
        now = time.monotonic()
        if not force:
            last = self._last_broadcast_ts.get(item.id, 0.0)
            if now - last < 0.15:
                return
        self._last_broadcast_ts[item.id] = now
        self._emit_event("item_update", item.model_dump())

    def list_items(self) -> list[QueueItem]:
        with self._lock:
            return [self._items[i] for i in reversed(self._order) if i in self._items]

    def get_item(self, item_id: str) -> Optional[QueueItem]:
        with self._lock:
            return self._items.get(item_id)

    def enqueue(self, req: EnqueueRequest) -> list[QueueItem]:
        created: list[QueueItem] = []
        base_dir = Path(req.options.output_dir or self.settings.download_dir).expanduser()

        subfolder_name: Optional[str] = None
        if req.options.subfolder:
            subfolder_name = sanitize_filename(req.options.subfolder)
        elif req.playlist_title and req.use_playlist_subfolder:
            subfolder_name = sanitize_filename(req.playlist_title)

        total_items = len(req.items)
        max_num = max(
            [
                (
                    entry.playlist_index
                    if (req.index_mode == "playlist" and entry.playlist_index is not None)
                    else req.index_start + idx - 1
                )
                for idx, entry in enumerate(req.items, start=1)
            ],
            default=total_items,
        )
        pad_width = max(2, len(str(max_num)))

        naming_mode = req.naming_mode or req.options.naming_mode or "original"
        naming_pattern = (
            req.naming_pattern
            if req.naming_pattern is not None
            else req.options.naming_pattern
        )

        for idx, entry in enumerate(req.items, start=1):
            item_id = uuid.uuid4().hex[:12]
            now = time.time()

            item_opts = req.options.model_copy(deep=True)
            item_opts.output_dir = str(base_dir)
            item_opts.subfolder = subfolder_name
            item_opts.naming_mode = naming_mode
            item_opts.naming_pattern = naming_pattern

            if req.index_mode == "playlist" and entry.playlist_index is not None:
                num = entry.playlist_index
            else:
                num = req.index_start + idx - 1
            index_str = f"{num:0{pad_width}d}"

            if naming_mode == "custom" and (naming_pattern or "").strip():
                item_opts.filename_prefix = None
                item_opts.resolved_template = render_ydl_filename_template(
                    naming_pattern or "",
                    item_opts,
                    index_str=index_str,
                    playlist_title=req.playlist_title,
                    is_multi_item=total_items > 1,
                )
            else:
                item_opts.resolved_template = None
                if req.playlist_title and req.add_index_prefix:
                    item_opts.filename_prefix = f"{index_str} - "
                else:
                    item_opts.filename_prefix = None

            queue_item = QueueItem(
                id=item_id,
                url=entry.url.strip(),
                title=entry.title or entry.url.strip(),
                thumbnail=entry.thumbnail,
                channel=entry.channel,
                duration=entry.duration,
                playlist_title=req.playlist_title,
                playlist_index=entry.playlist_index,
                mode=item_opts.mode,
                format_label=format_options_label(item_opts),
                options=item_opts,
                status=DownloadStatus.queued,
                phase="Queued",
                progress=0.0,
                created_at=now,
                updated_at=now,
            )

            with self._lock:
                self._items[item_id] = queue_item
                self._order.append(item_id)
                self._cancel_flags[item_id] = threading.Event()

            created.append(queue_item)
            self._broadcast_item(queue_item, force=True)
            self._executor.submit(self._run_download, item_id)

        return created

    def cancel(self, item_id: str) -> Optional[QueueItem]:
        with self._lock:
            item = self._items.get(item_id)
            if not item:
                return None
            flag = self._cancel_flags.get(item_id)
            if flag:
                flag.set()
            if item.status == DownloadStatus.queued:
                item.status = DownloadStatus.cancelled
                item.phase = "Cancelled"
                item.speed = None
                item.eta = None
                item.updated_at = time.time()
                self._broadcast_item(item, force=True)
            elif item.status in (DownloadStatus.downloading, DownloadStatus.processing):
                item.phase = "Cancelling..."
                item.updated_at = time.time()
                self._broadcast_item(item, force=True)
            return item

    def retry(self, item_id: str) -> Optional[QueueItem]:
        with self._lock:
            item = self._items.get(item_id)
            if not item:
                return None
            if item.status not in (DownloadStatus.failed, DownloadStatus.cancelled):
                return item
            item.status = DownloadStatus.queued
            item.phase = "Queued"
            item.progress = 0.0
            item.speed = None
            item.eta = None
            item.downloaded_bytes = 0
            item.total_bytes = None
            item.error = None
            item.output_path = None
            item.updated_at = time.time()
            self._cancel_flags[item_id] = threading.Event()

        self._broadcast_item(item, force=True)
        self._executor.submit(self._run_download, item_id)
        return item

    def remove(self, item_id: str) -> bool:
        with self._lock:
            item = self._items.get(item_id)
            if not item:
                return False
            flag = self._cancel_flags.get(item_id)
            if flag:
                flag.set()
            self._items.pop(item_id, None)
            if item_id in self._order:
                self._order.remove(item_id)
            self._cancel_flags.pop(item_id, None)
        self._emit_event("item_removed", {"id": item_id})
        return True

    def clear_finished(self) -> int:
        removed_ids: list[str] = []
        with self._lock:
            for item_id in list(self._order):
                item = self._items.get(item_id)
                if item and item.status in (
                    DownloadStatus.completed,
                    DownloadStatus.failed,
                    DownloadStatus.cancelled,
                ):
                    self._items.pop(item_id, None)
                    self._order.remove(item_id)
                    self._cancel_flags.pop(item_id, None)
                    removed_ids.append(item_id)
        if removed_ids:
            self._emit_event("items_cleared", {"ids": removed_ids})
        return len(removed_ids)

    def _run_download(self, item_id: str) -> None:
        with self._lock:
            item = self._items.get(item_id)
            cancel_event = self._cancel_flags.get(item_id)
            if not item or not cancel_event:
                return
            if cancel_event.is_set() or item.status == DownloadStatus.cancelled:
                item.status = DownloadStatus.cancelled
                item.phase = "Cancelled"
                item.updated_at = time.time()
                self._broadcast_item(item, force=True)
                return

            item.status = DownloadStatus.downloading
            item.phase = "Starting..."
            item.updated_at = time.time()
            options: DownloadOptions = item.options.model_copy(deep=True)
            self._broadcast_item(item, force=True)

        target_dir = Path(options.output_dir or self.settings.download_dir).expanduser()
        if options.subfolder:
            target_dir = target_dir / options.subfolder

        final_filepath: list[str] = []

        def progress_hook(d: dict[str, Any]) -> None:
            if cancel_event.is_set():
                raise DownloadCancelledError("Download cancelled by user")

            status = d.get("status")
            with self._lock:
                cur = self._items.get(item_id)
                if not cur:
                    raise DownloadCancelledError("Item removed")

                if status == "downloading":
                    downloaded = int(d.get("downloaded_bytes") or 0)
                    total = d.get("total_bytes") or d.get("total_bytes_estimate")
                    cur.downloaded_bytes = downloaded
                    cur.total_bytes = int(total) if total else cur.total_bytes
                    if total and total > 0:
                        pct = min(99.5, (downloaded / total) * 100.0)
                        cur.progress = round(pct, 1)
                    cur.speed = float(d["speed"]) if d.get("speed") else None
                    cur.eta = int(d["eta"]) if d.get("eta") is not None else None
                    cur.status = DownloadStatus.downloading
                    cur.phase = "Downloading"
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=False)
                elif status == "finished":
                    filename = d.get("filename")
                    if filename:
                        final_filepath.append(filename)
                    cur.status = DownloadStatus.processing
                    cur.phase = "Processing & merging..."
                    cur.progress = 99.5
                    cur.speed = None
                    cur.eta = 0
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=True)

        def postprocessor_hook(d: dict[str, Any]) -> None:
            if cancel_event.is_set():
                raise DownloadCancelledError("Download cancelled by user")

            pp_name = d.get("postprocessor") or ""
            pp_status = d.get("status")
            info_dict = d.get("info_dict") or {}
            fp = info_dict.get("filepath") or info_dict.get("_filename")
            if fp:
                final_filepath.append(fp)

            phase_map = {
                "FFmpegExtractAudio": "Converting audio...",
                "FFmpegMerger": "Merging video & audio...",
                "FFmpegThumbnailsConvertor": "Preparing thumbnail...",
                "EmbedThumbnail": "Embedding thumbnail...",
                "FFmpegMetadata": "Embedding metadata...",
                "FFmpegEmbedSubtitle": "Embedding subtitles...",
                "FFmpegSubtitlesConvertor": "Converting subtitles...",
            }
            label = phase_map.get(pp_name, "Post-processing...")

            with self._lock:
                cur = self._items.get(item_id)
                if not cur:
                    return
                if pp_status in ("started", "processing"):
                    cur.status = DownloadStatus.processing
                    cur.phase = label
                    cur.progress = 99.5
                    cur.speed = None
                    cur.eta = None
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=True)

        try:
            ydl_opts = build_ydl_download_opts(
                options=options,
                output_dir=target_dir,
                progress_hook=progress_hook,
                postprocessor_hook=postprocessor_hook,
                settings=self.settings,
            )

            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(item.url, download=True)
                if info:
                    # Capture resolved title/thumbnail if user enqueued raw URL directly
                    resolved_title = info.get("title")
                    resolved_channel = info.get("uploader") or info.get("channel")
                    resolved_thumb = info.get("thumbnail")
                    resolved_duration = info.get("duration")

                    # Check requested_downloads for final output filepath
                    req_dls = info.get("requested_downloads") or []
                    for rd in req_dls:
                        if rd.get("filepath"):
                            final_filepath.append(rd["filepath"])

                    with self._lock:
                        cur = self._items.get(item_id)
                        if cur:
                            if resolved_title and (cur.title == cur.url or not cur.title):
                                cur.title = resolved_title
                            if resolved_channel and not cur.channel:
                                cur.channel = resolved_channel
                            if resolved_thumb and not cur.thumbnail:
                                cur.thumbnail = resolved_thumb
                            if resolved_duration and not cur.duration:
                                cur.duration = int(resolved_duration)

            # Pick the most recent existing output path
            chosen_path: Optional[str] = None
            for candidate in reversed(final_filepath):
                if candidate and Path(candidate).exists():
                    chosen_path = str(Path(candidate).resolve())
                    break
            if not chosen_path and final_filepath:
                chosen_path = final_filepath[-1]

            with self._lock:
                cur = self._items.get(item_id)
                if cur:
                    cur.status = DownloadStatus.completed
                    cur.phase = "Completed"
                    cur.progress = 100.0
                    cur.speed = None
                    cur.eta = 0
                    cur.output_path = chosen_path or str(target_dir)
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=True)

        except DownloadCancelledError:
            with self._lock:
                cur = self._items.get(item_id)
                if cur:
                    cur.status = DownloadStatus.cancelled
                    cur.phase = "Cancelled"
                    cur.speed = None
                    cur.eta = None
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=True)
        except Exception as exc:
            err_msg = format_friendly_yt_error(str(exc))
            with self._lock:
                cur = self._items.get(item_id)
                if cur:
                    cur.status = DownloadStatus.failed
                    cur.phase = "Failed"
                    cur.speed = None
                    cur.eta = None
                    cur.error = err_msg or "Unknown download error"
                    cur.updated_at = time.time()
                    self._broadcast_item(cur, force=True)


download_manager = DownloadManager()
