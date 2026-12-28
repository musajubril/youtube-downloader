from __future__ import annotations

import contextlib
import os
import re
import shutil
import tempfile
from pathlib import Path
from typing import Any, Callable, Iterator, Optional
from urllib.parse import parse_qs, urlparse

import yt_dlp

from .config import AppSettings, get_ffmpeg_path
from .models import (
    DownloadMode,
    DownloadOptions,
    InspectResponse,
    PlaylistEntryItem,
    SubtitleTrack,
    VideoQualityOption,
)

STANDARD_QUALITIES: list[tuple[str, str, Optional[int]]] = [
    ("best", "Best Available", None),
    ("2160p", "4K (2160p)", 2160),
    ("1440p", "2K (1440p)", 1440),
    ("1080p", "Full HD (1080p)", 1080),
    ("720p", "HD (720p)", 720),
    ("480p", "SD (480p)", 480),
    ("360p", "Low (360p)", 360),
]

COMMON_LANG_NAMES: dict[str, str] = {
    "en": "English",
    "en-US": "English (US)",
    "en-GB": "English (UK)",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "pt": "Portuguese",
    "it": "Italian",
    "nl": "Dutch",
    "ru": "Russian",
    "ja": "Japanese",
    "ko": "Korean",
    "zh-Hans": "Chinese (Simplified)",
    "zh-Hant": "Chinese (Traditional)",
    "ar": "Arabic",
    "hi": "Hindi",
    "tr": "Turkish",
    "pl": "Polish",
    "vi": "Vietnamese",
    "id": "Indonesian",
}

INVALID_WIN_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def sanitize_filename(name: str, fallback: str = "YouTube_Download") -> str:
    cleaned = INVALID_WIN_CHARS.sub("_", name or "").strip().strip(".")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned[:120] if cleaned else fallback


def parse_youtube_url_context(url: str) -> tuple[bool, bool, Optional[str]]:
    """Return (is_pure_playlist, has_list_param, playlist_url)."""
    parsed = urlparse(url.strip())
    qs = parse_qs(parsed.query)
    list_id = qs.get("list", [None])[0]
    video_id = qs.get("v", [None])[0]
    path = parsed.path.lower()

    if "/playlist" in path and list_id:
        return True, True, f"https://www.youtube.com/playlist?list={list_id}"

    if list_id:
        playlist_url = f"https://www.youtube.com/playlist?list={list_id}"
        if not video_id and "youtu.be" not in parsed.netloc.lower():
            return True, True, playlist_url
        return False, True, playlist_url

    return False, False, None


def _pick_best_thumbnail(info: dict[str, Any]) -> Optional[str]:
    if info.get("thumbnail"):
        return info["thumbnail"]
    thumbs = info.get("thumbnails") or []
    if not thumbs:
        return None
    # Prefer highest resolution thumbnail with a valid URL
    valid = [t for t in thumbs if isinstance(t, dict) and t.get("url")]
    if not valid:
        return None
    valid.sort(key=lambda t: (t.get("height") or 0) * (t.get("width") or 0), reverse=True)
    return valid[0]["url"]


def _estimate_stream_size(fmt: dict[str, Any], duration: Optional[int]) -> Optional[int]:
    size = fmt.get("filesize") or fmt.get("filesize_approx")
    if size:
        return int(size)
    tbr = fmt.get("tbr")
    if tbr and duration:
        return int((tbr * 1000 / 8) * duration)
    return None


def _extract_qualities(info: dict[str, Any]) -> list[VideoQualityOption]:
    formats = info.get("formats") or []
    duration = info.get("duration")

    audio_formats = [
        f for f in formats if f.get("acodec") not in (None, "none") and f.get("vcodec") in (None, "none")
    ]
    best_audio_size = 0
    if audio_formats:
        audio_formats.sort(key=lambda f: f.get("abr") or f.get("tbr") or 0, reverse=True)
        best_audio_size = _estimate_stream_size(audio_formats[0], duration) or 0

    video_formats = [
        f for f in formats if f.get("vcodec") not in (None, "none") and f.get("height")
    ]

    max_height = max((int(f["height"]) for f in video_formats), default=0)

    def best_for_height(target_h: Optional[int]) -> Optional[dict[str, Any]]:
        if not video_formats:
            return None
        if target_h is None:
            candidates = video_formats
        else:
            exact = [f for f in video_formats if int(f["height"]) == target_h]
            candidates = exact if exact else [f for f in video_formats if int(f["height"]) <= target_h]
        if not candidates:
            return None
        candidates.sort(
            key=lambda f: (
                int(f.get("height") or 0),
                float(f.get("fps") or 0),
                float(f.get("tbr") or 0),
            ),
            reverse=True,
        )
        return candidates[0]

    options: list[VideoQualityOption] = []
    for q_id, label, target_h in STANDARD_QUALITIES:
        if target_h is None:
            best = best_for_height(None)
            v_size = _estimate_stream_size(best, duration) if best else None
            total_size = (
                v_size + (0 if best and best.get("acodec") not in (None, "none") else best_audio_size)
                if v_size
                else None
            )
            best_h = int(best["height"]) if best and best.get("height") else None
            options.append(
                VideoQualityOption(
                    id=q_id,
                    label=f"Best ({best_h}p)" if best_h else label,
                    height=best_h,
                    fps=best.get("fps") if best else None,
                    vcodec=(best.get("vcodec") or "").split(".")[0] if best else None,
                    filesize_approx=total_size,
                    available=True,
                )
            )
            continue

        # Show resolution as available if an exact or close stream exists
        exact_matches = [f for f in video_formats if int(f["height"]) == target_h]
        is_available = bool(exact_matches) or (max_height > 0 and target_h <= max_height)
        best = best_for_height(target_h) if exact_matches else None
        if best is None and is_available:
            best = best_for_height(target_h)

        v_size = _estimate_stream_size(best, duration) if best else None
        total_size = (
            v_size + (0 if best and best.get("acodec") not in (None, "none") else best_audio_size)
            if v_size
            else None
        )
        options.append(
            VideoQualityOption(
                id=q_id,
                label=label,
                height=target_h,
                fps=best.get("fps") if best else None,
                vcodec=(best.get("vcodec") or "").split(".")[0] if best else None,
                filesize_approx=total_size,
                available=is_available,
            )
        )

    return options


def _extract_subtitles(info: dict[str, Any]) -> list[SubtitleTrack]:
    tracks: list[SubtitleTrack] = []
    seen: set[str] = set()

    manual_subs = info.get("subtitles") or {}
    for lang, entries in manual_subs.items():
        if lang == "live_chat":
            continue
        name = COMMON_LANG_NAMES.get(lang)
        if not name and isinstance(entries, list) and entries:
            name = entries[0].get("name") or lang
        tracks.append(SubtitleTrack(lang=lang, name=name or lang, auto_generated=False))
        seen.add(lang)

    auto_subs = info.get("automatic_captions") or {}
    # Keep a curated subset of auto captions (plus original/English) so UI stays snappy
    priority_auto = ["en", "en-orig", "es", "fr", "de", "pt", "it", "ja", "ko", "ar", "hi", "zh-Hans"]
    for lang in priority_auto:
        if lang in auto_subs and lang not in seen:
            entries = auto_subs[lang]
            name = COMMON_LANG_NAMES.get(lang)
            if not name and isinstance(entries, list) and entries:
                name = entries[0].get("name") or lang
            tracks.append(SubtitleTrack(lang=lang, name=f"{name or lang} (Auto)", auto_generated=True))
            seen.add(lang)

    # Sort English first, then manual before auto, then alphabetically
    tracks.sort(
        key=lambda t: (
            0 if t.lang.startswith("en") else 1,
            1 if t.auto_generated else 0,
            t.name.lower(),
        )
    )
    return tracks


@contextlib.contextmanager
def temporary_cookie_file(cookies_text: Optional[str]) -> Iterator[Optional[str]]:
    cleaned = (cookies_text or "").strip()
    if not cleaned:
        yield None
        return
    tmp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".txt", encoding="utf-8", delete=False
        ) as fh:
            fh.write(cleaned)
            fh.write("\n")
            tmp_path = fh.name
        yield tmp_path
    finally:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def _detect_js_runtimes() -> dict[str, dict[str, str]]:
    """Enable installed JS runtimes (node, deno, bun, quickjs) for yt-dlp EJS challenge solving."""
    runtimes: dict[str, dict[str, str]] = {}
    for name in ("deno", "node", "bun", "quickjs"):
        exe = shutil.which(name)
        if exe:
            runtimes[name] = {"path": exe}
    if not runtimes:
        runtimes["node"] = {}
    return runtimes


def _apply_common_ydl_opts(ydl_opts: dict[str, Any]) -> None:
    ffmpeg_path = get_ffmpeg_path()
    if ffmpeg_path:
        ydl_opts["ffmpeg_location"] = ffmpeg_path
    ydl_opts["js_runtimes"] = _detect_js_runtimes()
    ydl_opts["remote_components"] = ["ejs:github"]


def _apply_cookie_opts(
    ydl_opts: dict[str, Any],
    settings: Optional[AppSettings],
    cookie_file_override: Optional[str] = None,
) -> None:
    if cookie_file_override:
        ydl_opts["cookiefile"] = cookie_file_override
        return
    if not settings:
        return
    src = (settings.cookies_source or "none").lower().strip()
    if src in ("chrome", "edge", "firefox", "brave", "opera"):
        ydl_opts["cookiesfrombrowser"] = (src,)
    elif src == "file":
        if not settings.cookies_file:
            raise ValueError(
                "YouTube Cookies is set to cookies.txt File, but no file path is configured. "
                "Open Settings and select your cookies.txt file."
            )
        cookie_path = Path(settings.cookies_file).expanduser()
        if not cookie_path.exists():
            raise ValueError(
                f"Configured cookies file not found: {cookie_path}. "
                "Open Settings and select a valid cookies.txt file."
            )
        ydl_opts["cookiefile"] = str(cookie_path)


def format_friendly_yt_error(raw_error: str, is_hosted: bool = False) -> str:
    cleaned = re.sub(r"\x1b\[[0-9;]*m", "", raw_error or "").strip()
    lower = cleaned.lower()
    if "could not copy" in lower and "cookie" in lower:
        return (
            f"{cleaned} — On Windows, Chrome/Edge lock their cookie database while open. "
            "Either close the browser, switch to Firefox, or export a cookies.txt file in Settings."
        )
    if "dpapi" in lower or "failed to decrypt" in lower:
        return (
            f"{cleaned} — Modern Chrome/Edge on Windows use App-Bound Encryption for cookies. "
            "Use Firefox cookies or export a cookies.txt file in Settings instead."
        )
    if "sign in" in lower or "confirm you’re not a bot" in lower or "confirm you're not a bot" in lower:
        if is_hosted:
            return (
                "YouTube requires a signed-in session for cloud server IPs. "
                "Click Cookie Settings, load an exported Netscape cookies.txt file from your signed-in YouTube browser tab, and click Save Settings."
            )
        return (
            f"{cleaned} — Open Settings → YouTube Cookies and select Firefox or a cookies.txt file "
            "exported from your signed-in YouTube browser session."
        )
    return cleaned or "Unknown YouTube error"


def inspect_url(
    url: str,
    force_single: bool = False,
    settings: Optional[AppSettings] = None,
    cookie_file_override: Optional[str] = None,
) -> InspectResponse:
    clean_url = url.strip()
    is_pure_playlist, has_list_param, playlist_url = parse_youtube_url_context(clean_url)

    # Pure /playlist URLs inspect as playlist immediately;
    # watch?v=...&list=... inspects as single video with a 1-click "Load Full Playlist" banner
    inspect_as_playlist = is_pure_playlist and not force_single

    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "ignoreerrors": inspect_as_playlist,
    }
    _apply_common_ydl_opts(ydl_opts)
    _apply_cookie_opts(ydl_opts, settings, cookie_file_override=cookie_file_override)

    if inspect_as_playlist:
        ydl_opts["extract_flat"] = "in_playlist"
        ydl_opts["noplaylist"] = False
    else:
        ydl_opts["noplaylist"] = True

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(clean_url, download=False)

    if not info:
        raise ValueError("Could not extract information from that URL. Please verify it is a valid YouTube link.")

    is_playlist_result = info.get("_type") == "playlist" or bool(info.get("entries"))

    if is_playlist_result:
        raw_entries = [e for e in (info.get("entries") or []) if e]
        entries: list[PlaylistEntryItem] = []
        for idx, entry in enumerate(raw_entries, start=1):
            entry_id = entry.get("id") or f"item-{idx}"
            entry_url = entry.get("url") or entry.get("webpage_url") or ""
            if entry_url and not entry_url.startswith("http"):
                entry_url = f"https://www.youtube.com/watch?v={entry_url}"
            elif not entry_url and entry_id:
                entry_url = f"https://www.youtube.com/watch?v={entry_id}"

            title = entry.get("title") or f"Video {idx}"
            if title in ("[Deleted video]", "[Private video]"):
                continue

            thumb = _pick_best_thumbnail(entry)
            if not thumb and entry_id:
                thumb = f"https://i.ytimg.com/vi/{entry_id}/hqdefault.jpg"

            entries.append(
                PlaylistEntryItem(
                    id=entry_id,
                    index=idx,
                    title=title,
                    url=entry_url,
                    duration=int(entry["duration"]) if entry.get("duration") else None,
                    uploader=entry.get("uploader") or entry.get("channel"),
                    thumbnail=thumb,
                )
            )

        cover_thumb = _pick_best_thumbnail(info) or (entries[0].thumbnail if entries else None)
        default_qualities = [
            VideoQualityOption(id=q_id, label=label, height=h, available=True)
            for q_id, label, h in STANDARD_QUALITIES
        ]
        return InspectResponse(
            kind="playlist",
            url=info.get("webpage_url") or clean_url,
            id=str(info.get("id") or "playlist"),
            title=info.get("title") or "YouTube Playlist",
            channel=info.get("uploader") or info.get("channel"),
            channel_url=info.get("uploader_url") or info.get("channel_url"),
            thumbnail=cover_thumb,
            description=info.get("description"),
            has_playlist_context=True,
            playlist_url=info.get("webpage_url") or playlist_url or clean_url,
            qualities=default_qualities,
            subtitles=[
                SubtitleTrack(lang="en", name="English", auto_generated=False),
                SubtitleTrack(lang="es", name="Spanish", auto_generated=False),
                SubtitleTrack(lang="fr", name="French", auto_generated=False),
                SubtitleTrack(lang="de", name="German", auto_generated=False),
                SubtitleTrack(lang="ar", name="Arabic", auto_generated=False),
            ],
            entries=entries,
            entry_count=len(entries),
        )

    # Single video result
    return InspectResponse(
        kind="video",
        url=info.get("webpage_url") or clean_url,
        id=str(info.get("id") or ""),
        title=info.get("title") or "YouTube Video",
        channel=info.get("uploader") or info.get("channel"),
        channel_url=info.get("uploader_url") or info.get("channel_url"),
        thumbnail=_pick_best_thumbnail(info),
        duration=int(info["duration"]) if info.get("duration") else None,
        view_count=info.get("view_count"),
        upload_date=info.get("upload_date"),
        description=(info.get("description") or "")[:600],
        has_playlist_context=has_list_param,
        playlist_url=playlist_url,
        qualities=_extract_qualities(info),
        subtitles=_extract_subtitles(info),
        entries=[],
        entry_count=1,
    )


def format_options_label(options: DownloadOptions) -> str:
    if options.mode == DownloadMode.audio:
        if options.audio_format in ("flac", "wav"):
            return f"{options.audio_format.upper()} Lossless"
        br = "Best" if options.audio_bitrate == "best" else f"{options.audio_bitrate}kbps"
        return f"{options.audio_format.upper()} · {br}"
    q = "Best" if options.video_quality == "best" else options.video_quality
    return f"{q} · {options.video_container.upper()}"


def format_quality_token(options: DownloadOptions) -> str:
    if options.mode == DownloadMode.audio:
        if options.audio_format in ("flac", "wav"):
            return options.audio_format.upper()
        return f"{options.audio_bitrate}kbps" if options.audio_bitrate != "best" else "best-audio"
    return options.video_quality


def render_ydl_filename_template(
    pattern: str,
    options: DownloadOptions,
    *,
    index_str: Optional[str] = None,
    playlist_title: Optional[str] = None,
    is_multi_item: bool = False,
) -> str:
    """Convert a user naming pattern with {tokens} into a Windows-safe yt-dlp outtmpl stem."""
    raw = (pattern or "").strip()
    if not raw:
        raw = "{index} - {title}" if (is_multi_item and index_str) else "{title}"

    # Prevent accidental overwrites when downloading multiple items without a unique token
    unique_tokens = ("{index}", "{title}", "{id}")
    if is_multi_item and index_str and not any(tok in raw for tok in unique_tokens):
        raw = f"{raw} - {{index}}"

    token_map: dict[str, str] = {
        "{index}": index_str or "01",
        "{title}": "%(title).120B",
        "{channel}": "%(channel,uploader|Unknown).60B",
        "{playlist}": sanitize_filename(playlist_title or "Playlist"),
        "{quality}": sanitize_filename(format_quality_token(options)),
        "{date}": "%(upload_date>%Y-%m-%d|undated)s",
        "{id}": "%(id)s",
    }

    # Split preserving recognized tokens so literal text is sanitized & % escaped safely
    token_regex = re.compile(
        r"(\{index\}|\{title\}|\{channel\}|\{playlist\}|\{quality\}|\{date\}|\{id\})"
    )
    parts = token_regex.split(raw)
    rendered_parts: list[str] = []
    for part in parts:
        if part in token_map:
            rendered_parts.append(token_map[part])
        elif part:
            # Sanitize forbidden Windows filename chars in literal text & escape %
            safe_lit = INVALID_WIN_CHARS.sub("_", part).replace("%", "%%")
            rendered_parts.append(safe_lit)

    stem = "".join(rendered_parts).strip().strip(".")
    return stem or "%(title).120B"


def build_ydl_download_opts(
    options: DownloadOptions,
    output_dir: Path,
    progress_hook: Callable[[dict[str, Any]], None],
    postprocessor_hook: Callable[[dict[str, Any]], None],
    settings: Optional[AppSettings] = None,
    cookie_file_override: Optional[str] = None,
) -> dict[str, Any]:
    ffmpeg_path = get_ffmpeg_path()
    output_dir.mkdir(parents=True, exist_ok=True)

    if options.resolved_template:
        outtmpl = str(output_dir / f"{options.resolved_template}.%(ext)s")
    else:
        prefix = f"{options.filename_prefix}" if options.filename_prefix else ""
        outtmpl = str(output_dir / f"{prefix}%(title).120B.%(ext)s")

    postprocessors: list[dict[str, Any]] = []

    ydl_opts: dict[str, Any] = {
        "outtmpl": outtmpl,
        "noplaylist": True,
        "windowsfilenames": True,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "progress_hooks": [progress_hook],
        "postprocessor_hooks": [postprocessor_hook],
        "concurrent_fragment_downloads": 4,
        "retries": 5,
        "fragment_retries": 5,
    }
    _apply_common_ydl_opts(ydl_opts)
    _apply_cookie_opts(ydl_opts, settings, cookie_file_override=cookie_file_override)

    if options.mode == DownloadMode.audio:
        ydl_opts["format"] = "bestaudio/best"
        preferred_quality = "0" if options.audio_bitrate == "best" else options.audio_bitrate
        postprocessors.append(
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": options.audio_format,
                "preferredquality": preferred_quality,
            }
        )
        # Thumbnail embedding is well supported for mp3, m4a, flac, opus (not wav)
        if options.embed_thumbnail and options.audio_format in ("mp3", "m4a", "flac", "opus"):
            ydl_opts["writethumbnail"] = True
            postprocessors.append(
                {
                    "key": "FFmpegThumbnailsConvertor",
                    "format": "jpg",
                    "when": "before_dl",
                }
            )
            postprocessors.append({"key": "EmbedThumbnail", "already_have_thumbnail": False})
        if options.embed_metadata:
            postprocessors.append({"key": "FFmpegMetadata", "add_metadata": True})
    else:
        height_map = {
            "2160p": 2160,
            "1440p": 1440,
            "1080p": 1080,
            "720p": 720,
            "480p": 480,
            "360p": 360,
        }
        max_h = height_map.get(options.video_quality)

        if options.video_container == "mp4":
            if max_h:
                ydl_opts["format"] = (
                    f"bestvideo[height<={max_h}][ext=mp4]+bestaudio[ext=m4a]/"
                    f"bestvideo[height<={max_h}]+bestaudio/"
                    f"best[height<={max_h}]/best"
                )
            else:
                ydl_opts["format"] = (
                    "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"
                )
            ydl_opts["merge_output_format"] = "mp4"
        elif options.video_container == "webm":
            if max_h:
                ydl_opts["format"] = (
                    f"bestvideo[height<={max_h}][ext=webm]+bestaudio[ext=webm]/"
                    f"bestvideo[height<={max_h}]+bestaudio/"
                    f"best[height<={max_h}]/best"
                )
            else:
                ydl_opts["format"] = (
                    "bestvideo[ext=webm]+bestaudio[ext=webm]/bestvideo+bestaudio/best"
                )
            ydl_opts["merge_output_format"] = "webm"
        else:  # mkv
            if max_h:
                ydl_opts["format"] = (
                    f"bestvideo[height<={max_h}]+bestaudio/best[height<={max_h}]/best"
                )
            else:
                ydl_opts["format"] = "bestvideo+bestaudio/best"
            ydl_opts["merge_output_format"] = "mkv"

        # Subtitles for video mode
        if options.download_subtitles and options.subtitle_langs:
            ydl_opts["writesubtitles"] = True
            ydl_opts["writeautomaticsub"] = options.include_auto_subtitles
            ydl_opts["subtitleslangs"] = options.subtitle_langs
            ydl_opts["subtitlesformat"] = "srt/vtt/best"
            if options.embed_subtitles:
                postprocessors.append({"key": "FFmpegEmbedSubtitle", "already_have_subtitle": False})
            else:
                postprocessors.append({"key": "FFmpegSubtitlesConvertor", "format": "srt"})

        # Embed thumbnail (supported cleanly for mp4 and mkv)
        if options.embed_thumbnail and options.video_container in ("mp4", "mkv"):
            ydl_opts["writethumbnail"] = True
            postprocessors.append(
                {
                    "key": "FFmpegThumbnailsConvertor",
                    "format": "jpg",
                    "when": "before_dl",
                }
            )
            postprocessors.append({"key": "EmbedThumbnail", "already_have_thumbnail": False})

        if options.embed_metadata:
            postprocessors.append({"key": "FFmpegMetadata", "add_metadata": True})

    if postprocessors:
        ydl_opts["postprocessors"] = postprocessors

    return ydl_opts
