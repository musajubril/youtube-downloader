from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import AppSettings, get_ffmpeg_path
from app.models import DownloadMode, DownloadOptions, EnqueueRequest, DownloadItemInput
from app.yt_service import (
    _extract_qualities,
    _extract_subtitles,
    build_ydl_download_opts,
    format_options_label,
    parse_youtube_url_context,
    render_ydl_filename_template,
    sanitize_filename,
)


def run_tests() -> None:
    # 1. FFmpeg detection
    ffmpeg = get_ffmpeg_path()
    assert ffmpeg and Path(ffmpeg).exists(), f"FFmpeg missing: {ffmpeg}"

    # 2. URL context parsing
    assert parse_youtube_url_context("https://www.youtube.com/watch?v=dQw4w9WgXcQ") == (
        False,
        False,
        None,
    )
    is_pure, has_list, pl_url = parse_youtube_url_context(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL12345"
    )
    assert not is_pure and has_list and pl_url == "https://www.youtube.com/playlist?list=PL12345"

    is_pure2, has_list2, pl_url2 = parse_youtube_url_context(
        "https://www.youtube.com/playlist?list=PL99999"
    )
    assert is_pure2 and has_list2 and pl_url2 == "https://www.youtube.com/playlist?list=PL99999"

    # 3. Filename sanitization for Windows
    assert sanitize_filename('My: "Great" <Playlist>/Name?*') == "My_ _Great_ _Playlist__Name__"

    # 4. Quality & subtitle extraction from sample yt-dlp info
    sample_info = {
        "duration": 180,
        "formats": [
            {"vcodec": "avc1.640028", "acodec": "none", "height": 1080, "fps": 60, "tbr": 4000},
            {"vcodec": "avc1.4d401f", "acodec": "none", "height": 720, "fps": 30, "tbr": 2000},
            {"vcodec": "none", "acodec": "mp4a.40.2", "abr": 128, "tbr": 128},
        ],
        "subtitles": {"en": [{"name": "English"}], "es": [{"name": "Spanish"}]},
        "automatic_captions": {"fr": [{"name": "French"}], "en": [{"name": "English"}]},
    }
    qualities = _extract_qualities(sample_info)
    q_map = {q.id: q for q in qualities}
    assert q_map["best"].height == 1080
    assert q_map["1080p"].available is True and q_map["1080p"].fps == 60
    assert q_map["2160p"].available is False
    assert q_map["1080p"].filesize_approx and q_map["1080p"].filesize_approx > 0

    subs = _extract_subtitles(sample_info)
    assert [s.lang for s in subs] == ["en", "es", "fr"]
    assert subs[0].auto_generated is False
    assert subs[2].auto_generated is True

    # 5. Build yt-dlp opts for Video + Subtitles + Thumbnail + Metadata
    video_opts = DownloadOptions(
        mode=DownloadMode.video,
        video_quality="1080p",
        video_container="mp4",
        embed_thumbnail=True,
        embed_metadata=True,
        download_subtitles=True,
        subtitle_langs=["en"],
        embed_subtitles=True,
    )
    ydl_video = build_ydl_download_opts(
        video_opts,
        Path.cwd() / "_tmp_test_check",
        lambda d: None,
        lambda d: None,
        AppSettings(cookies_source="edge"),
    )
    assert ydl_video["merge_output_format"] == "mp4"
    assert ydl_video["cookiesfrombrowser"] == ("edge",)
    pp_keys = [p["key"] for p in ydl_video["postprocessors"]]
    assert "FFmpegEmbedSubtitle" in pp_keys
    assert "EmbedThumbnail" in pp_keys
    assert "FFmpegMetadata" in pp_keys
    assert format_options_label(video_opts) == "1080p · MP4"

    # 6. Build yt-dlp opts for Audio (MP3 320k + WAV without thumbnail)
    audio_mp3 = DownloadOptions(
        mode=DownloadMode.audio,
        audio_format="mp3",
        audio_bitrate="320",
        embed_thumbnail=True,
        embed_metadata=True,
    )
    ydl_mp3 = build_ydl_download_opts(
        audio_mp3, Path.cwd() / "_tmp_test_check", lambda d: None, lambda d: None
    )
    mp3_pps = [p["key"] for p in ydl_mp3["postprocessors"]]
    assert "FFmpegExtractAudio" in mp3_pps
    assert "EmbedThumbnail" in mp3_pps
    assert "FFmpegMetadata" in mp3_pps
    assert format_options_label(audio_mp3) == "MP3 · 320kbps"

    audio_wav = DownloadOptions(mode=DownloadMode.audio, audio_format="wav", embed_thumbnail=True)
    ydl_wav = build_ydl_download_opts(
        audio_wav, Path.cwd() / "_tmp_test_check", lambda d: None, lambda d: None
    )
    wav_pps = [p["key"] for p in ydl_wav["postprocessors"]]
    assert "EmbedThumbnail" not in wav_pps
    assert format_options_label(audio_wav) == "WAV Lossless"

    # 7. Custom naming patterns + yt-dlp prepare_filename verification
    import yt_dlp

    tpl_playlist = render_ydl_filename_template(
        "Episode {index} - {title} [{quality}] 100%",
        video_opts,
        index_str="03",
        playlist_title="Python: Course",
        is_multi_item=True,
    )
    assert "Episode 03 - %(title).120B [1080p] 100%%" == tpl_playlist

    # Collision protection when multi-item pattern lacks unique token
    tpl_fixed = render_ydl_filename_template(
        "Lecture",
        video_opts,
        index_str="02",
        playlist_title="Course",
        is_multi_item=True,
    )
    assert tpl_fixed == "Lecture - 02"

    # Verify yt-dlp actually prepares filenames cleanly from our template (including {date} & {channel})
    tpl_full = render_ydl_filename_template(
        "{playlist} - {index} - {channel} - {date} - {title}",
        video_opts,
        index_str="01",
        playlist_title="My:Playlist",
        is_multi_item=True,
    )
    with yt_dlp.YoutubeDL({"outtmpl": f"{tpl_full}.%(ext)s", "windowsfilenames": True, "quiet": True}) as ydl:
        fname = ydl.prepare_filename(
            {
                "id": "abc123",
                "title": "Intro Video",
                "channel": "CodeLab",
                "upload_date": "20260315",
                "ext": "mp4",
            }
        )
        assert fname == "My_Playlist - 01 - CodeLab - 2026-03-15 - Intro Video.mp4", f"Got: {fname}"

    # Cleanup temp folder
    tmp = Path.cwd() / "_tmp_test_check"
    if tmp.exists():
        tmp.rmdir()

    print("ALL UNIT TESTS PASSED")


if __name__ == "__main__":
    run_tests()
