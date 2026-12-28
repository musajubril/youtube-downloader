import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Folder,
  FolderOpen,
  Hash,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { api } from '../api';
import type {
  DownloadOptions,
  IndexMode,
  InspectResponse,
  NamingMode,
} from '../types';

interface FileNamingPanelProps {
  inspected: InspectResponse;
  options: DownloadOptions;
  selectedPlaylistIds: Set<string>;
  usePlaylistSubfolder: boolean;
  isHosted?: boolean;
  saveDir: string;
  defaultSaveDir: string;
  onChangeSaveDir: (dir: string) => void;
  onSetDefaultSaveDir: (dir: string) => Promise<void>;
  namingMode: NamingMode;
  onChangeNamingMode: (mode: NamingMode) => void;
  namingPattern: string;
  onChangeNamingPattern: (pattern: string) => void;
  addIndexPrefix: boolean;
  onChangeAddIndexPrefix: (val: boolean) => void;
  indexMode: IndexMode;
  onChangeIndexMode: (mode: IndexMode) => void;
  indexStart: number;
  onChangeIndexStart: (start: number) => void;
}

const PLAYLIST_PRESETS = [
  { label: '01 - Title', pattern: '{index} - {title}' },
  { label: 'Episode 01', pattern: 'Episode {index}' },
  { label: 'Episode 01 - Title', pattern: 'Episode {index} - {title}' },
  { label: 'Playlist - 01 - Title', pattern: '{playlist} - {index} - {title}' },
  { label: 'Channel - 01 - Title', pattern: '{channel} - {index} - {title}' },
];

const VIDEO_PRESETS = [
  { label: 'Channel - Title', pattern: '{channel} - {title}' },
  { label: 'Title [Quality]', pattern: '{title} [{quality}]' },
  { label: 'Date - Title', pattern: '{date} - {title}' },
];

const VARIABLES = [
  { token: '{index}', label: 'Index', playlistOnly: true },
  { token: '{title}', label: 'Title', playlistOnly: false },
  { token: '{channel}', label: 'Channel', playlistOnly: false },
  { token: '{playlist}', label: 'Playlist', playlistOnly: true },
  { token: '{quality}', label: 'Quality', playlistOnly: false },
  { token: '{date}', label: 'Date', playlistOnly: false },
  { token: '{id}', label: 'Video ID', playlistOnly: false },
];

function sanitizePreview(str: string): string {
  return str
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatUploadDateIso(yyyymmdd?: string | null): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) {
    return new Date().toISOString().slice(0, 10);
  }
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

export const FileNamingPanel: React.FC<FileNamingPanelProps> = ({
  inspected,
  options,
  selectedPlaylistIds,
  usePlaylistSubfolder,
  isHosted = false,
  saveDir,
  defaultSaveDir,
  onChangeSaveDir,
  onSetDefaultSaveDir,
  namingMode,
  onChangeNamingMode,
  namingPattern,
  onChangeNamingPattern,
  addIndexPrefix,
  onChangeAddIndexPrefix,
  indexMode,
  onChangeIndexMode,
  indexStart,
  onChangeIndexStart,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);
  const isPlaylist = inspected.kind === 'playlist';
  const isCustomSaveDir =
    Boolean(saveDir.trim()) &&
    saveDir.trim().toLowerCase() !== defaultSaveDir.trim().toLowerCase();

  const ext =
    options.mode === 'audio' ? options.audio_format : options.video_container;

  const qualityToken =
    options.mode === 'audio'
      ? options.audio_format === 'flac' || options.audio_format === 'wav'
        ? options.audio_format.toUpperCase()
        : options.audio_bitrate === 'best'
          ? 'best-audio'
          : `${options.audio_bitrate}kbps`
      : options.video_quality;

  const selectedEntries = useMemo(() => {
    if (!isPlaylist) return [];
    const chosen = inspected.entries.filter((e) => selectedPlaylistIds.has(e.id));
    return chosen.length > 0 ? chosen : inspected.entries.slice(0, 3);
  }, [isPlaylist, inspected.entries, selectedPlaylistIds]);

  const autoIndexAdded = useMemo(() => {
    if (!isPlaylist || namingMode !== 'custom') return false;
    const trimmed = namingPattern.trim();
    if (!trimmed) return false;
    const hasUnique =
      trimmed.includes('{index}') ||
      trimmed.includes('{title}') ||
      trimmed.includes('{id}');
    return !hasUnique && selectedEntries.length > 1;
  }, [isPlaylist, namingMode, namingPattern, selectedEntries.length]);

  const previews = useMemo(() => {
    const folderPrefix =
      !isHosted && isPlaylist && usePlaylistSubfolder
        ? `${sanitizePreview(inspected.title)}/`
        : '';

    const buildStem = (
      title: string,
      channel: string,
      videoId: string,
      dateIso: string,
      indexStr: string,
      isMulti: boolean,
    ) => {
      if (namingMode === 'original') {
        const prefix = isPlaylist && addIndexPrefix ? `${indexStr} - ` : '';
        return sanitizePreview(`${prefix}${title}`);
      }

      let raw = namingPattern.trim();
      if (!raw) {
        raw = isPlaylist ? '{index} - {title}' : '{title}';
      }
      if (
        isMulti &&
        !raw.includes('{index}') &&
        !raw.includes('{title}') &&
        !raw.includes('{id}')
      ) {
        raw = `${raw} - {index}`;
      }

      const replaced = raw
        .replace(/\{index\}/g, indexStr)
        .replace(/\{title\}/g, title)
        .replace(/\{channel\}/g, channel)
        .replace(/\{playlist\}/g, inspected.title)
        .replace(/\{quality\}/g, qualityToken)
        .replace(/\{date\}/g, dateIso)
        .replace(/\{id\}/g, videoId);

      return sanitizePreview(replaced) || sanitizePreview(title);
    };

    if (!isPlaylist) {
      const stem = buildStem(
        inspected.title,
        inspected.channel || 'Unknown',
        inspected.id || 'video',
        formatUploadDateIso(inspected.upload_date),
        '01',
        false,
      );
      return [`${stem}.${ext}`];
    }

    const total = selectedEntries.length;
    const maxNum = selectedEntries.reduce((max, entry, idx) => {
      const num =
        indexMode === 'playlist' ? entry.index : indexStart + idx;
      return Math.max(max, num);
    }, indexStart);
    const padWidth = Math.max(2, String(maxNum).length);

    return selectedEntries.slice(0, 3).map((entry, idx) => {
      const num =
        indexMode === 'playlist' ? entry.index : indexStart + idx;
      const indexStr = String(num).padStart(padWidth, '0');
      const stem = buildStem(
        entry.title,
        entry.uploader || inspected.channel || 'Unknown',
        entry.id,
        formatUploadDateIso(null),
        indexStr,
        total > 1,
      );
      return `${folderPrefix}${stem}.${ext}`;
    });
  }, [
    isPlaylist,
    usePlaylistSubfolder,
    inspected,
    namingMode,
    namingPattern,
    addIndexPrefix,
    indexMode,
    indexStart,
    qualityToken,
    ext,
    selectedEntries,
  ]);

  const insertToken = (token: string) => {
    const el = inputRef.current;
    if (!el) {
      onChangeNamingPattern(
        namingPattern ? `${namingPattern} ${token}` : token,
      );
      return;
    }
    const start = el.selectionStart ?? namingPattern.length;
    const end = el.selectionEnd ?? namingPattern.length;
    const next =
      namingPattern.slice(0, start) + token + namingPattern.slice(end);
    onChangeNamingPattern(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const presets = isPlaylist ? PLAYLIST_PRESETS : VIDEO_PRESETS;
  const availableVars = VARIABLES.filter((v) => isPlaylist || !v.playlistOnly);

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">
            Save Location & File Naming
          </h3>
          {isPlaylist && (
            <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
              Playlist Naming
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-400">
          {isPlaylist
            ? 'Choose where to save, and decide whether to keep original YouTube titles or create a custom naming format.'
            : 'Choose where to save, and keep the original video title or set a custom file name.'}
        </p>
      </div>

      {/* Save Location Row */}
      {isHosted ? (
        <div className="flex items-start gap-2 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-[11px] text-indigo-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span>
            Cloud Mode streams converted files directly into your browser&apos;s Downloads folder using the filename format below.
          </span>
        </div>
      ) : (
        <div className="rounded-xl border border-border/80 bg-canvas/60 p-3.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="download-save-location"
              className="text-xs font-medium text-slate-300"
            >
              Save Location
            </label>
            {isCustomSaveDir && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  disabled={savingDefault}
                  onClick={async () => {
                    setSavingDefault(true);
                    try {
                      await onSetDefaultSaveDir(saveDir.trim());
                    } finally {
                      setSavingDefault(false);
                    }
                  }}
                  className="text-emerald-400 transition hover:text-emerald-300 disabled:opacity-50"
                >
                  {savingDefault ? 'Saving...' : 'Set as default'}
                </button>
                <span className="text-slate-600">•</span>
                <button
                  type="button"
                  onClick={() => onChangeSaveDir(defaultSaveDir)}
                  className="inline-flex items-center gap-1 text-slate-400 transition hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Folder className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="download-save-location"
                type="text"
                value={saveDir}
                onChange={(e) => onChangeSaveDir(e.target.value)}
                placeholder={defaultSaveDir}
                className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-500 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <button
              type="button"
              disabled={browsing}
              onClick={async () => {
                setBrowsing(true);
                try {
                  const res = await api.browseFolder(saveDir || defaultSaveDir);
                  if (res.path) {
                    onChangeSaveDir(res.path);
                  }
                } finally {
                  setBrowsing(false);
                }
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-elevated px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              {browsing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              )}
              Browse...
            </button>
          </div>
        </div>
      )}

      {/* Choice Cards: Keep Original vs Custom Format */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onChangeNamingMode('original')}
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
            namingMode === 'original'
              ? 'border-accent bg-accent-muted text-white'
              : 'border-border bg-canvas/70 text-slate-300 hover:border-slate-600 hover:bg-elevated'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <FileText
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                namingMode === 'original' ? 'text-accent' : 'text-slate-400'
              }`}
            />
            <div>
              <div className="text-xs font-semibold">
                Keep original video name
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Use each video&apos;s YouTube title as-is
              </div>
            </div>
          </div>
          {namingMode === 'original' && (
            <Check className="h-4 w-4 shrink-0 text-accent" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeNamingMode('custom');
            if (!namingPattern.trim()) {
              onChangeNamingPattern(
                isPlaylist ? 'Episode {index} - {title}' : '{channel} - {title}',
              );
            }
          }}
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
            namingMode === 'custom'
              ? 'border-accent bg-accent-muted text-white'
              : 'border-border bg-canvas/70 text-slate-300 hover:border-slate-600 hover:bg-elevated'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Wand2
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                namingMode === 'custom' ? 'text-accent' : 'text-slate-400'
              }`}
            />
            <div>
              <div className="text-xs font-semibold">
                Create new naming format
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Define a custom pattern or rename files
              </div>
            </div>
          </div>
          {namingMode === 'custom' && (
            <Check className="h-4 w-4 shrink-0 text-accent" />
          )}
        </button>
      </div>

      {/* Original Mode: Playlist Numbering Controls */}
      {namingMode === 'original' && isPlaylist && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-canvas/60 px-3.5 py-2.5 text-xs">
          <label className="flex cursor-pointer items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={addIndexPrefix}
              onChange={(e) => onChangeAddIndexPrefix(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border bg-canvas accent-accent"
            />
            <Hash className="h-3.5 w-3.5 text-slate-400" />
            Prefix filenames with number (e.g. <span className="font-mono text-slate-300">01 - Title</span>)
          </label>

          {addIndexPrefix && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Numbering style"
                value={indexMode}
                onChange={(e) => onChangeIndexMode(e.target.value as IndexMode)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] text-slate-200 outline-none focus:border-accent"
              >
                <option value="sequential">Sequential (01, 02...)</option>
                <option value="playlist">Original playlist #</option>
              </select>
              {indexMode === 'sequential' && (
                <div className="flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px]">
                  <span className="text-slate-400">Start:</span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    aria-label="Starting number"
                    value={indexStart}
                    onChange={(e) =>
                      onChangeIndexStart(Math.max(0, parseInt(e.target.value, 10) || 0))
                    }
                    className="w-12 bg-transparent font-mono text-white outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Custom Naming Pattern Builder */}
      {namingMode === 'custom' && (
        <div className="space-y-3 rounded-xl border border-border/80 bg-canvas/60 p-3.5">
          <div>
            <label
              htmlFor="custom-naming-pattern"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Naming Pattern
            </label>
            <input
              id="custom-naming-pattern"
              ref={inputRef}
              type="text"
              value={namingPattern}
              onChange={(e) => onChangeNamingPattern(e.target.value)}
              placeholder={
                isPlaylist
                  ? 'e.g. Episode {index} - {title} or Lecture {index}'
                  : 'e.g. My Custom Name or {channel} - {title}'
              }
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </div>

          {/* Insert Variables */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-400">
              Insert:
            </span>
            {availableVars.map((v) => (
              <button
                key={v.token}
                type="button"
                onClick={() => insertToken(v.token)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[11px] text-slate-200 transition hover:border-accent hover:text-white"
              >
                <span className="text-accent">+</span>
                <span>{v.token}</span>
              </button>
            ))}
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
              <Sparkles className="h-3 w-3 text-amber-400" />
              Presets:
            </span>
            {presets.map((preset) => {
              const active = namingPattern.trim() === preset.pattern;
              return (
                <button
                  key={preset.pattern}
                  type="button"
                  onClick={() => onChangeNamingPattern(preset.pattern)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-accent bg-accent-muted text-white'
                      : 'border-border bg-elevated/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Numbering options for playlists */}
          {isPlaylist && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border/70 pt-3 text-xs">
              <span className="text-[11px] font-medium text-slate-400">
                {'{index}'} numbering:
              </span>
              <select
                aria-label="Custom pattern numbering style"
                value={indexMode}
                onChange={(e) => onChangeIndexMode(e.target.value as IndexMode)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] text-slate-200 outline-none focus:border-accent"
              >
                <option value="sequential">Sequential (01, 02, 03...)</option>
                <option value="playlist">Original playlist position</option>
              </select>

              {indexMode === 'sequential' && (
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px]">
                  <span className="text-slate-400">Start at:</span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    aria-label="Custom pattern starting number"
                    value={indexStart}
                    onChange={(e) =>
                      onChangeIndexStart(
                        Math.max(0, parseInt(e.target.value, 10) || 0),
                      )
                    }
                    className="w-12 bg-transparent font-mono text-white outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {autoIndexAdded && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Auto-appending <code className="font-mono"> - {'{index}'}</code>{' '}
                so playlist videos don&apos;t overwrite each other.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Live Output Filename Preview */}
      <div className="rounded-xl border border-border/70 bg-canvas/80 px-3.5 py-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {isPlaylist
            ? `Filename Preview (${
                selectedEntries.length > 3
                  ? `first 3 of ${selectedEntries.length}`
                  : `${previews.length} file${previews.length === 1 ? '' : 's'}`
              })`
            : 'Filename Preview'}
        </div>
        <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-300">
          {previews.map((name, i) => (
            <li key={`${name}-${i}`} className="truncate" title={name}>
              <span className="mr-1.5 text-slate-600">•</span>
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
