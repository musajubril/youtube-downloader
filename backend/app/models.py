from __future__ import annotations

from enum import Enum
from typing import Literal, Optional
from pydantic import BaseModel, Field


class DownloadMode(str, Enum):
    video = "video"
    audio = "audio"


class DownloadStatus(str, Enum):
    queued = "queued"
    downloading = "downloading"
    processing = "processing"
    completed = "completed"
    failed = "failed"
    cancelled = "cancelled"


class InspectRequest(BaseModel):
    url: str = Field(..., min_length=5)
    force_single: bool = Field(
        default=False,
        description="If true and URL contains both a video and playlist, inspect only the single video.",
    )
    cookies_text: Optional[str] = None


class VideoQualityOption(BaseModel):
    id: str  # e.g. "best", "2160p", "1440p", "1080p", "720p", "480p", "360p"
    label: str
    height: Optional[int] = None
    fps: Optional[float] = None
    vcodec: Optional[str] = None
    filesize_approx: Optional[int] = None
    available: bool = True


class SubtitleTrack(BaseModel):
    lang: str
    name: str
    auto_generated: bool = False


class PlaylistEntryItem(BaseModel):
    id: str
    index: int
    title: str
    url: str
    duration: Optional[int] = None
    uploader: Optional[str] = None
    thumbnail: Optional[str] = None


class InspectResponse(BaseModel):
    kind: Literal["video", "playlist"]
    url: str
    id: str
    title: str
    channel: Optional[str] = None
    channel_url: Optional[str] = None
    thumbnail: Optional[str] = None
    duration: Optional[int] = None
    view_count: Optional[int] = None
    upload_date: Optional[str] = None
    description: Optional[str] = None
    has_playlist_context: bool = False
    playlist_url: Optional[str] = None
    qualities: list[VideoQualityOption] = Field(default_factory=list)
    subtitles: list[SubtitleTrack] = Field(default_factory=list)
    entries: list[PlaylistEntryItem] = Field(default_factory=list)
    entry_count: int = 0


class DownloadOptions(BaseModel):
    mode: DownloadMode = DownloadMode.video
    video_quality: str = "1080p"  # best, 2160p, 1440p, 1080p, 720p, 480p, 360p
    video_container: Literal["mp4", "mkv", "webm"] = "mp4"
    audio_format: Literal["mp3", "m4a", "flac", "wav", "opus"] = "mp3"
    audio_bitrate: str = "320"  # 320, 256, 192, 128, best
    embed_thumbnail: bool = True
    embed_metadata: bool = True
    download_subtitles: bool = False
    subtitle_langs: list[str] = Field(default_factory=lambda: ["en"])
    include_auto_subtitles: bool = True
    embed_subtitles: bool = True
    output_dir: Optional[str] = None
    subfolder: Optional[str] = None
    filename_prefix: Optional[str] = None
    naming_mode: Literal["original", "custom"] = "original"
    naming_pattern: Optional[str] = None
    resolved_template: Optional[str] = None


class DownloadItemInput(BaseModel):
    url: str
    title: Optional[str] = None
    thumbnail: Optional[str] = None
    channel: Optional[str] = None
    duration: Optional[int] = None
    playlist_index: Optional[int] = None


class EnqueueRequest(BaseModel):
    items: list[DownloadItemInput] = Field(..., min_length=1)
    options: DownloadOptions = Field(default_factory=DownloadOptions)
    playlist_title: Optional[str] = None
    use_playlist_subfolder: bool = True
    add_index_prefix: bool = True
    naming_mode: Literal["original", "custom"] = "original"
    naming_pattern: Optional[str] = None
    index_mode: Literal["sequential", "playlist"] = "sequential"
    index_start: int = Field(default=1, ge=0, le=9999)


class QueueItem(BaseModel):
    id: str
    url: str
    title: str
    thumbnail: Optional[str] = None
    channel: Optional[str] = None
    duration: Optional[int] = None
    playlist_title: Optional[str] = None
    playlist_index: Optional[int] = None
    mode: DownloadMode
    format_label: str
    options: DownloadOptions
    status: DownloadStatus = DownloadStatus.queued
    phase: str = "Queued"
    progress: float = 0.0
    speed: Optional[float] = None  # bytes/sec
    eta: Optional[int] = None  # seconds
    downloaded_bytes: int = 0
    total_bytes: Optional[int] = None
    output_path: Optional[str] = None
    error: Optional[str] = None
    created_at: float
    updated_at: float


class DirectDownloadRequest(BaseModel):
    url: str = Field(..., min_length=5)
    title: Optional[str] = None
    playlist_title: Optional[str] = None
    playlist_index: Optional[int] = None
    index_str: Optional[str] = None
    is_multi_item: bool = False
    naming_mode: Literal["original", "custom"] = "original"
    naming_pattern: Optional[str] = None
    add_index_prefix: bool = True
    options: DownloadOptions = Field(default_factory=DownloadOptions)
    cookies_text: Optional[str] = None


class SystemStatusResponse(BaseModel):
    yt_dlp_version: str
    ffmpeg_available: bool
    ffmpeg_path: Optional[str] = None
    download_dir: str
    max_concurrent_downloads: int
    hosted: bool = False
    env_cookies_configured: bool = False
