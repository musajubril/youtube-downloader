export type DownloadMode = 'video' | 'audio';

export type NamingMode = 'original' | 'custom';

export type IndexMode = 'sequential' | 'playlist';

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface VideoQualityOption {
  id: string;
  label: string;
  height?: number | null;
  fps?: number | null;
  vcodec?: string | null;
  filesize_approx?: number | null;
  available: boolean;
}

export interface SubtitleTrack {
  lang: string;
  name: string;
  auto_generated: boolean;
}

export interface PlaylistEntryItem {
  id: string;
  index: number;
  title: string;
  url: string;
  duration?: number | null;
  uploader?: string | null;
  thumbnail?: string | null;
}

export interface InspectResponse {
  kind: 'video' | 'playlist';
  url: string;
  id: string;
  title: string;
  channel?: string | null;
  channel_url?: string | null;
  thumbnail?: string | null;
  duration?: number | null;
  view_count?: number | null;
  upload_date?: string | null;
  description?: string | null;
  has_playlist_context: boolean;
  playlist_url?: string | null;
  qualities: VideoQualityOption[];
  subtitles: SubtitleTrack[];
  entries: PlaylistEntryItem[];
  entry_count: number;
}

export interface DownloadOptions {
  mode: DownloadMode;
  video_quality: string;
  video_container: 'mp4' | 'mkv' | 'webm';
  audio_format: 'mp3' | 'm4a' | 'flac' | 'wav' | 'opus';
  audio_bitrate: string;
  embed_thumbnail: boolean;
  embed_metadata: boolean;
  download_subtitles: boolean;
  subtitle_langs: string[];
  include_auto_subtitles: boolean;
  embed_subtitles: boolean;
  output_dir?: string | null;
  subfolder?: string | null;
  filename_prefix?: string | null;
  naming_mode?: NamingMode;
  naming_pattern?: string | null;
}

export interface DownloadItemInput {
  url: string;
  title?: string | null;
  thumbnail?: string | null;
  channel?: string | null;
  duration?: number | null;
  playlist_index?: number | null;
}

export interface EnqueueRequest {
  items: DownloadItemInput[];
  options: DownloadOptions;
  playlist_title?: string | null;
  use_playlist_subfolder: boolean;
  add_index_prefix: boolean;
  naming_mode: NamingMode;
  naming_pattern?: string | null;
  index_mode: IndexMode;
  index_start: number;
}

export interface QueueItem {
  id: string;
  url: string;
  title: string;
  thumbnail?: string | null;
  channel?: string | null;
  duration?: number | null;
  playlist_title?: string | null;
  playlist_index?: number | null;
  mode: DownloadMode;
  format_label: string;
  options: DownloadOptions;
  status: DownloadStatus;
  phase: string;
  progress: number;
  speed?: number | null;
  eta?: number | null;
  downloaded_bytes: number;
  total_bytes?: number | null;
  output_path?: string | null;
  error?: string | null;
  created_at: number;
  updated_at: number;
}

export interface AppSettings {
  download_dir: string;
  max_concurrent_downloads: number;
  default_mode: DownloadMode;
  default_video_quality: string;
  default_video_container: 'mp4' | 'mkv' | 'webm';
  default_audio_format: 'mp3' | 'm4a' | 'flac' | 'wav' | 'opus';
  default_audio_bitrate: string;
  embed_thumbnail: boolean;
  embed_metadata: boolean;
  cookies_source: 'none' | 'chrome' | 'edge' | 'firefox' | 'brave' | 'opera' | 'file';
  cookies_file?: string | null;
}

export interface DirectDownloadRequest {
  url: string;
  title?: string | null;
  playlist_title?: string | null;
  playlist_index?: number | null;
  index_str?: string | null;
  is_multi_item: boolean;
  naming_mode: NamingMode;
  naming_pattern?: string | null;
  add_index_prefix: boolean;
  options: DownloadOptions;
  cookies_text?: string | null;
}

export interface SystemStatus {
  yt_dlp_version: string;
  ffmpeg_available: boolean;
  ffmpeg_path?: string | null;
  download_dir: string;
  max_concurrent_downloads: number;
  hosted: boolean;
  env_cookies_configured?: boolean;
}
