from __future__ import annotations

import base64
import json
import os
import shutil
from pathlib import Path
from typing import Optional

try:
    import imageio_ffmpeg
except ImportError:
    imageio_ffmpeg = None

from pydantic import BaseModel, Field

IS_HOSTED = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
BASE_DIR = Path(__file__).resolve().parent.parent
SETTINGS_FILE = (
    Path("/tmp/tubevault_settings.json") if IS_HOSTED else BASE_DIR / "settings.json"
)
DEFAULT_DOWNLOAD_DIR = (
    Path("/tmp/tubevault_downloads")
    if IS_HOSTED
    else Path.home() / "Downloads" / "YouTube"
)


class AppSettings(BaseModel):
    download_dir: str = Field(default_factory=lambda: str(DEFAULT_DOWNLOAD_DIR))
    max_concurrent_downloads: int = Field(default=3, ge=1, le=5)
    default_mode: str = Field(default="video")
    default_video_quality: str = Field(default="1080p")
    default_video_container: str = Field(default="mp4")
    default_audio_format: str = Field(default="mp3")
    default_audio_bitrate: str = Field(default="320")
    embed_thumbnail: bool = Field(default=True)
    embed_metadata: bool = Field(default=True)
    cookies_source: str = Field(
        default="none",
        description="none | chrome | edge | firefox | brave | opera | file",
    )
    cookies_file: Optional[str] = Field(default=None)


def get_env_cookies_text() -> Optional[str]:
    """Optional user-configured YouTube cookies via private environment variable."""
    b64 = (os.environ.get("YOUTUBE_COOKIES_B64") or "").strip()
    if b64:
        try:
            decoded = base64.b64decode(b64).decode("utf-8", errors="replace").strip()
            if decoded:
                return decoded
        except Exception:
            pass
    raw = (os.environ.get("YOUTUBE_COOKIES_TXT") or "").strip()
    return raw or None


def get_ffmpeg_path() -> Optional[str]:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    if imageio_ffmpeg is not None:
        try:
            bundled = imageio_ffmpeg.get_ffmpeg_exe()
            if bundled and Path(bundled).exists():
                return bundled
        except Exception:
            pass
    return None


def load_settings() -> AppSettings:
    if SETTINGS_FILE.exists():
        try:
            data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            settings = AppSettings(**data)
        except Exception:
            settings = AppSettings()
    else:
        settings = AppSettings()
    Path(settings.download_dir).mkdir(parents=True, exist_ok=True)
    return settings


def save_settings(settings: AppSettings) -> AppSettings:
    target_dir = Path(settings.download_dir).expanduser()
    target_dir.mkdir(parents=True, exist_ok=True)
    settings.download_dir = str(target_dir)
    SETTINGS_FILE.write_text(
        settings.model_dump_json(indent=2),
        encoding="utf-8",
    )
    return settings
