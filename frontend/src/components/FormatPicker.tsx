import React from 'react';
import {
  Check,
  Film,
  Image as ImageIcon,
  Music,
  Subtitles,
  Tag,
} from 'lucide-react';
import type {
  DownloadOptions,
  SubtitleTrack,
  VideoQualityOption,
} from '../types';
import { formatBytes } from '../utils/format';

interface FormatPickerProps {
  options: DownloadOptions;
  onChange: (next: DownloadOptions) => void;
  qualities: VideoQualityOption[];
  subtitles: SubtitleTrack[];
}

const VIDEO_CONTAINERS: Array<{ id: DownloadOptions['video_container']; label: string; hint: string }> = [
  { id: 'mp4', label: 'MP4', hint: 'Universal' },
  { id: 'mkv', label: 'MKV', hint: 'Best codec' },
  { id: 'webm', label: 'WebM', hint: 'Native YT' },
];

const AUDIO_FORMATS: Array<{
  id: DownloadOptions['audio_format'];
  label: string;
  hint: string;
  lossless?: boolean;
}> = [
  { id: 'mp3', label: 'MP3', hint: 'Universal' },
  { id: 'm4a', label: 'M4A', hint: 'AAC / Apple' },
  { id: 'flac', label: 'FLAC', hint: 'Lossless', lossless: true },
  { id: 'wav', label: 'WAV', hint: 'Uncompressed', lossless: true },
  { id: 'opus', label: 'Opus', hint: 'High efficiency' },
];

const AUDIO_BITRATES = [
  { id: '320', label: '320 kbps', hint: 'Studio' },
  { id: '256', label: '256 kbps', hint: 'High' },
  { id: '192', label: '192 kbps', hint: 'Balanced' },
  { id: '128', label: '128 kbps', hint: 'Compact' },
  { id: 'best', label: 'Original', hint: 'Source VBR' },
];

export const FormatPicker: React.FC<FormatPickerProps> = ({
  options,
  onChange,
  qualities,
  subtitles,
}) => {
  const isLosslessAudio =
    options.audio_format === 'flac' || options.audio_format === 'wav';

  const thumbnailSupported =
    options.mode === 'audio'
      ? options.audio_format !== 'wav'
      : options.video_container !== 'webm';

  const toggleSubtitleLang = (lang: string) => {
    const exists = options.subtitle_langs.includes(lang);
    const nextLangs = exists
      ? options.subtitle_langs.filter((l) => l !== lang)
      : [...options.subtitle_langs, lang];
    onChange({
      ...options,
      subtitle_langs: nextLangs.length > 0 ? nextLangs : [lang],
    });
  };

  return (
    <div className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      {/* Mode Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Format & Quality</h3>
          <p className="text-xs text-slate-400">
            Choose video resolution or extract pure audio
          </p>
        </div>
        <div className="inline-grid grid-cols-2 rounded-xl border border-border bg-canvas p-1">
          <button
            type="button"
            onClick={() => onChange({ ...options, mode: 'video' })}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              options.mode === 'video'
                ? 'bg-accent text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Video
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...options, mode: 'audio' })}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              options.mode === 'audio'
                ? 'bg-accent text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            Audio Only
          </button>
        </div>
      </div>

      {/* Video Options */}
      {options.mode === 'video' ? (
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-400">
              Resolution
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {qualities.map((q) => {
                const selected = options.video_quality === q.id;
                const disabled = !q.available;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange({ ...options, video_quality: q.id })}
                    className={`group relative flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                      selected
                        ? 'border-accent bg-accent-muted text-white'
                        : disabled
                          ? 'cursor-not-allowed border-border/40 bg-canvas/40 text-slate-600'
                          : 'border-border bg-canvas/80 text-slate-200 hover:border-slate-600 hover:bg-elevated'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{q.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-accent" />}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                      {disabled ? (
                        <span>Unavailable</span>
                      ) : (
                        <>
                          {q.filesize_approx ? (
                            <span className="tabular-nums">
                              ~{formatBytes(q.filesize_approx)}
                            </span>
                          ) : (
                            <span>Auto</span>
                          )}
                          {q.fps && q.fps > 35 && (
                            <span className="rounded bg-white/10 px-1 text-[9px] text-slate-200">
                              {Math.round(q.fps)}fps
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-400">
              Container
            </label>
            <div className="flex flex-wrap gap-2">
              {VIDEO_CONTAINERS.map((c) => {
                const selected = options.video_container === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChange({ ...options, video_container: c.id })}
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                      selected
                        ? 'border-accent bg-accent-muted text-white'
                        : 'border-border bg-canvas/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="font-mono font-semibold">{c.label}</span>
                    <span className="text-[11px] text-slate-400">{c.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Audio Options */
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-400">
              Audio Format
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {AUDIO_FORMATS.map((fmt) => {
                const selected = options.audio_format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onChange({ ...options, audio_format: fmt.id })}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                      selected
                        ? 'border-accent bg-accent-muted text-white'
                        : 'border-border bg-canvas/80 text-slate-200 hover:border-slate-600 hover:bg-elevated'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-xs font-semibold">
                        {fmt.label}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 text-accent" />}
                    </div>
                    <span className="mt-0.5 text-[10px] text-slate-400">
                      {fmt.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {!isLosslessAudio && (
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-400">
                Audio Quality / Bitrate
              </label>
              <div className="flex flex-wrap gap-2">
                {AUDIO_BITRATES.map((br) => {
                  const selected = options.audio_bitrate === br.id;
                  return (
                    <button
                      key={br.id}
                      type="button"
                      onClick={() => onChange({ ...options, audio_bitrate: br.id })}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition ${
                        selected
                          ? 'border-accent bg-accent-muted text-white'
                          : 'border-border bg-canvas/80 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="font-mono font-medium">{br.label}</span>
                      <span className="text-[10px] text-slate-400">{br.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Divider */}
      <div className="border-t border-border/80 pt-4">
        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Metadata, Cover Art & Subtitles
        </h4>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label
            className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 transition ${
              !thumbnailSupported
                ? 'cursor-not-allowed border-border/40 bg-canvas/40 opacity-50'
                : options.embed_thumbnail
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : 'border-border bg-canvas/70 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <ImageIcon className="h-4 w-4 text-slate-400" />
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Embed Thumbnail
                </div>
                <div className="text-[11px] text-slate-400">
                  {thumbnailSupported
                    ? 'Save cover art inside file'
                    : `Not supported for ${options.mode === 'audio' ? 'WAV' : 'WebM'}`}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!thumbnailSupported}
              checked={thumbnailSupported && options.embed_thumbnail}
              onChange={(e) =>
                onChange({ ...options, embed_thumbnail: e.target.checked })
              }
              className="h-4 w-4 rounded border-border bg-canvas accent-emerald-500"
            />
          </label>

          <label
            className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 transition ${
              options.embed_metadata
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-border bg-canvas/70 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Tag className="h-4 w-4 text-slate-400" />
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Embed Metadata
                </div>
                <div className="text-[11px] text-slate-400">
                  Title, channel, date & tags
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={options.embed_metadata}
              onChange={(e) =>
                onChange({ ...options, embed_metadata: e.target.checked })
              }
              className="h-4 w-4 rounded border-border bg-canvas accent-emerald-500"
            />
          </label>
        </div>

        {/* Subtitles (video mode) */}
        {options.mode === 'video' && (
          <div className="mt-2.5 rounded-xl border border-border bg-canvas/70 p-3.5">
            <label className="flex cursor-pointer items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Subtitles className="h-4 w-4 text-slate-400" />
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Download Subtitles / Captions
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {subtitles.length > 0
                      ? `${subtitles.length} track${subtitles.length === 1 ? '' : 's'} detected`
                      : 'Request preferred language tracks if available'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={options.download_subtitles}
                onChange={(e) =>
                  onChange({ ...options, download_subtitles: e.target.checked })
                }
                className="h-4 w-4 rounded border-border bg-canvas accent-accent"
              />
            </label>

            {options.download_subtitles && (
              <div className="mt-3 space-y-3 border-t border-border/70 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {(subtitles.length > 0
                    ? subtitles
                    : [
                        { lang: 'en', name: 'English', auto_generated: false },
                        { lang: 'es', name: 'Spanish', auto_generated: false },
                        { lang: 'fr', name: 'French', auto_generated: false },
                        { lang: 'de', name: 'German', auto_generated: false },
                        { lang: 'ar', name: 'Arabic', auto_generated: false },
                      ]
                  ).map((track) => {
                    const active = options.subtitle_langs.includes(track.lang);
                    return (
                      <button
                        key={track.lang}
                        type="button"
                        onClick={() => toggleSubtitleLang(track.lang)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'border-accent bg-accent-muted text-white'
                            : 'border-border bg-surface text-slate-400 hover:border-slate-600 hover:text-slate-200'
                        }`}
                      >
                        {track.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={options.embed_subtitles}
                      onChange={(e) =>
                        onChange({
                          ...options,
                          embed_subtitles: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-border bg-canvas accent-accent"
                    />
                    Embed inside video file
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={options.include_auto_subtitles}
                      onChange={(e) =>
                        onChange({
                          ...options,
                          include_auto_subtitles: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-border bg-canvas accent-accent"
                    />
                    Allow auto-generated captions
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
