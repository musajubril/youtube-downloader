import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  ListVideo,
  Music,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { api } from './api';
import { DownloadQueue } from './components/DownloadQueue';
import { FileNamingPanel } from './components/FileNamingPanel';
import { FormatPicker } from './components/FormatPicker';
import { Header } from './components/Header';
import { PlaylistManager } from './components/PlaylistManager';
import { SettingsModal } from './components/SettingsModal';
import { UrlInspectorBar } from './components/UrlInspectorBar';
import { VideoPreviewCard } from './components/VideoPreviewCard';
import type {
  AppSettings,
  DirectDownloadRequest,
  DownloadOptions,
  IndexMode,
  InspectResponse,
  NamingMode,
  QueueItem,
  SystemStatus,
} from './types';

const CLOUD_COOKIES_KEY = 'tubevault_cloud_cookies_txt';

function triggerBrowserDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}

const DEFAULT_OPTIONS: DownloadOptions = {
  mode: 'video',
  video_quality: '1080p',
  video_container: 'mp4',
  audio_format: 'mp3',
  audio_bitrate: '320',
  embed_thumbnail: true,
  embed_metadata: true,
  download_subtitles: false,
  subtitle_langs: ['en'],
  include_auto_subtitles: true,
  embed_subtitles: true,
};

export function App() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspected, setInspected] = useState<InspectResponse | null>(null);

  const [options, setOptions] = useState<DownloadOptions>(DEFAULT_OPTIONS);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<Set<string>>(
    new Set(),
  );
  const [usePlaylistSubfolder, setUsePlaylistSubfolder] = useState(true);
  const [addIndexPrefix, setAddIndexPrefix] = useState(true);
  const [namingMode, setNamingMode] = useState<NamingMode>('original');
  const [namingPattern, setNamingPattern] = useState('Episode {index} - {title}');
  const [indexMode, setIndexMode] = useState<IndexMode>('sequential');
  const [indexStart, setIndexStart] = useState(1);
  const [saveDir, setSaveDir] = useState('');
  const [cloudCookiesText, setCloudCookiesText] = useState<string>(() => {
    try {
      return localStorage.getItem(CLOUD_COOKIES_KEY) || '';
    } catch {
      return '';
    }
  });
  const cloudAbortControllers = useRef<Map<string, AbortController>>(new Map());
  const cloudPayloads = useRef<Map<string, DirectDownloadRequest>>(new Map());

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [enqueuing, setEnqueuing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const isHosted = Boolean(status?.hosted);

  const handleChangeCloudCookies = (val: string) => {
    setCloudCookiesText(val);
    try {
      if (val.trim()) localStorage.setItem(CLOUD_COOKIES_KEY, val);
      else localStorage.removeItem(CLOUD_COOKIES_KEY);
    } catch {
      // ignore storage errors
    }
    showToast(val.trim() ? 'Cookies saved in browser' : 'Cookies cleared');
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // Initial metadata + settings load
  useEffect(() => {
    api.getStatus().then(setStatus).catch(() => {});
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setSaveDir((prev) => prev || s.download_dir);
        setOptions((prev) => ({
          ...prev,
          mode: s.default_mode,
          video_quality: s.default_video_quality,
          video_container: s.default_video_container,
          audio_format: s.default_audio_format,
          audio_bitrate: s.default_audio_bitrate,
          embed_thumbnail: s.embed_thumbnail,
          embed_metadata: s.embed_metadata,
        }));
      })
      .catch(() => {});
  }, []);

  // Live SSE queue subscription (Local Mode only; Cloud Mode manages downloads client-side)
  useEffect(() => {
    if (!status || status.hosted) return;

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      es = new EventSource('/api/events');
      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === 'snapshot') {
            setQueue(parsed.data as QueueItem[]);
          } else if (parsed.type === 'item_update') {
            const updated = parsed.data as QueueItem;
            setQueue((prev) => {
              const idx = prev.findIndex((i) => i.id === updated.id);
              if (idx === -1) return [updated, ...prev];
              const copy = [...prev];
              copy[idx] = updated;
              return copy;
            });
          } else if (parsed.type === 'item_removed') {
            const removedId = parsed.data.id as string;
            setQueue((prev) => prev.filter((i) => i.id !== removedId));
          } else if (parsed.type === 'items_cleared') {
            const ids = new Set<string>(parsed.data.ids as string[]);
            setQueue((prev) => prev.filter((i) => !ids.has(i.id)));
          }
        } catch {
          // ignore keep-alive or malformed messages
        }
      };

      es.onerror = () => {
        es?.close();
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };

    connect();
    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [status]);

  const handleInspect = async (urlOverride?: string, forceSingle = false) => {
    const targetUrl = (urlOverride ?? urlInput).trim();
    if (!targetUrl) return;

    setInspecting(true);
    setInspectError(null);
    try {
      const result = await api.inspectUrl(
        targetUrl,
        forceSingle,
        isHosted ? cloudCookiesText : null,
      );
      setInspected(result);

      // Auto-select best matching quality if current choice isn't available
      if (result.qualities.length > 0) {
        setOptions((prev) => {
          const curMatch = result.qualities.find(
            (q) => q.id === prev.video_quality && q.available,
          );
          if (curMatch) return prev;
          const fallback =
            result.qualities.find((q) => q.id === '1080p' && q.available) ||
            result.qualities.find((q) => q.available) ||
            result.qualities[0];
          return { ...prev, video_quality: fallback.id };
        });
      }

      // Auto-select first subtitle track if subtitles exist
      if (result.subtitles.length > 0) {
        setOptions((prev) => {
          const hasAny = prev.subtitle_langs.some((l) =>
            result.subtitles.some((t) => t.lang === l),
          );
          if (hasAny) return prev;
          return { ...prev, subtitle_langs: [result.subtitles[0].lang] };
        });
      }

      if (result.kind === 'playlist') {
        setSelectedPlaylistIds(new Set(result.entries.map((e) => e.id)));
        setNamingMode('original');
        setNamingPattern('Episode {index} - {title}');
        setIndexMode('sequential');
        setIndexStart(1);
      } else {
        setSelectedPlaylistIds(new Set());
        setNamingMode('original');
        setNamingPattern('{channel} - {title}');
      }
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Failed to inspect YouTube link.',
      );
    } finally {
      setInspecting(false);
    }
  };

  const activeCount = useMemo(
    () =>
      queue.filter(
        (q) =>
          q.status === 'downloading' ||
          q.status === 'processing' ||
          q.status === 'queued',
      ).length,
    [queue],
  );

  const selectedDownloadCount = useMemo(() => {
    if (!inspected) return 0;
    if (inspected.kind === 'playlist') return selectedPlaylistIds.size;
    return 1;
  }, [inspected, selectedPlaylistIds]);

  const formatSummaryLabel = useMemo(() => {
    if (options.mode === 'audio') {
      if (options.audio_format === 'flac' || options.audio_format === 'wav') {
        return `${options.audio_format.toUpperCase()} Lossless`;
      }
      return `${options.audio_format.toUpperCase()} · ${
        options.audio_bitrate === 'best'
          ? 'Best'
          : `${options.audio_bitrate}kbps`
      }`;
    }
    const q = options.video_quality === 'best' ? 'Best' : options.video_quality;
    return `${q} · ${options.video_container.toUpperCase()}`;
  }, [options]);

  const effectiveSaveDir =
    saveDir.trim() || settings?.download_dir || 'Downloads\\YouTube';

  const runCloudDownload = async (
    itemId: string,
    payload: DirectDownloadRequest,
  ) => {
    const controller = new AbortController();
    cloudAbortControllers.current.set(itemId, controller);
    setQueue((prev) =>
      prev.map((q) =>
        q.id === itemId
          ? {
              ...q,
              status: 'processing',
              phase: 'Downloading & converting on server...',
              progress: 35,
              error: null,
              updated_at: Date.now() / 1000,
            }
          : q,
      ),
    );
    try {
      const { blob, filename } = await api.directDownload(
        { ...payload, cookies_text: cloudCookiesText.trim() || null },
        controller.signal,
      );
      triggerBrowserDownload(blob, filename);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === itemId
            ? {
                ...q,
                status: 'completed',
                phase: `Saved ${filename}`,
                progress: 100,
                total_bytes: blob.size,
                updated_at: Date.now() / 1000,
              }
            : q,
        ),
      );
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      setQueue((prev) =>
        prev.map((q) =>
          q.id === itemId
            ? {
                ...q,
                status: isAbort ? 'cancelled' : 'failed',
                phase: isAbort ? 'Cancelled' : 'Failed',
                error: isAbort
                  ? null
                  : err instanceof Error
                    ? err.message
                    : 'Download failed',
                updated_at: Date.now() / 1000,
              }
            : q,
        ),
      );
    } finally {
      cloudAbortControllers.current.delete(itemId);
    }
  };

  const handleStartDownload = async () => {
    if (!inspected || selectedDownloadCount === 0 || enqueuing) return;
    setEnqueuing(true);
    const requestOptions: DownloadOptions = {
      ...options,
      output_dir: saveDir.trim() || settings?.download_dir || null,
    };
    try {
      if (isHosted) {
        const entriesToRun =
          inspected.kind === 'playlist'
            ? inspected.entries.filter((e) => selectedPlaylistIds.has(e.id))
            : [
                {
                  id: inspected.id,
                  index: 1,
                  title: inspected.title,
                  url: inspected.url,
                  duration: inspected.duration,
                  uploader: inspected.channel,
                  thumbnail: inspected.thumbnail,
                },
              ];

        const maxNum = entriesToRun.reduce((max, entry, idx) => {
          const num =
            indexMode === 'playlist' ? entry.index : indexStart + idx;
          return Math.max(max, num);
        }, indexStart);
        const padWidth = Math.max(2, String(maxNum).length);

        const jobs: Array<{ id: string; payload: DirectDownloadRequest }> = [];
        const newItems: QueueItem[] = entriesToRun.map((entry, idx) => {
          const itemId = `cloud-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
          const num =
            indexMode === 'playlist' ? entry.index : indexStart + idx;
          const indexStr = String(num).padStart(padWidth, '0');
          const payload: DirectDownloadRequest = {
            url: entry.url,
            title: entry.title,
            playlist_title:
              inspected.kind === 'playlist' ? inspected.title : null,
            playlist_index: entry.index,
            index_str: indexStr,
            is_multi_item: entriesToRun.length > 1,
            naming_mode: namingMode,
            naming_pattern: namingMode === 'custom' ? namingPattern : null,
            add_index_prefix: addIndexPrefix,
            options: requestOptions,
            cookies_text: cloudCookiesText.trim() || null,
          };
          cloudPayloads.current.set(itemId, payload);
          jobs.push({ id: itemId, payload });
          const now = Date.now() / 1000;
          return {
            id: itemId,
            url: entry.url,
            title: entry.title,
            thumbnail: entry.thumbnail,
            channel: entry.uploader ?? inspected.channel,
            duration: entry.duration,
            playlist_title:
              inspected.kind === 'playlist' ? inspected.title : null,
            playlist_index: entry.index,
            mode: requestOptions.mode,
            format_label: formatSummaryLabel,
            options: requestOptions,
            status: 'queued',
            phase: 'Queued',
            progress: 0,
            downloaded_bytes: 0,
            created_at: now,
            updated_at: now,
          };
        });

        setQueue((prev) => [...newItems.reverse(), ...prev]);
        showToast(
          `Started ${jobs.length} download${jobs.length === 1 ? '' : 's'}`,
        );

        // Run cloud downloads sequentially so browser saves each file cleanly
        void (async () => {
          for (const job of jobs) {
            await runCloudDownload(job.id, job.payload);
          }
        })();
        return;
      }

      if (inspected.kind === 'playlist') {
        const chosen = inspected.entries.filter((e) =>
          selectedPlaylistIds.has(e.id),
        );
        await api.enqueueDownloads({
          items: chosen.map((e) => ({
            url: e.url,
            title: e.title,
            thumbnail: e.thumbnail,
            channel: e.uploader ?? inspected.channel,
            duration: e.duration,
            playlist_index: e.index,
          })),
          options: requestOptions,
          playlist_title: inspected.title,
          use_playlist_subfolder: usePlaylistSubfolder,
          add_index_prefix: addIndexPrefix,
          naming_mode: namingMode,
          naming_pattern: namingMode === 'custom' ? namingPattern : null,
          index_mode: indexMode,
          index_start: indexStart,
        });
        showToast(
          `Queued ${chosen.length} video${chosen.length === 1 ? '' : 's'} from playlist`,
        );
      } else {
        await api.enqueueDownloads({
          items: [
            {
              url: inspected.url,
              title: inspected.title,
              thumbnail: inspected.thumbnail,
              channel: inspected.channel,
              duration: inspected.duration,
            },
          ],
          options: requestOptions,
          use_playlist_subfolder: false,
          add_index_prefix: false,
          naming_mode: namingMode,
          naming_pattern: namingMode === 'custom' ? namingPattern : null,
          index_mode: 'sequential',
          index_start: 1,
        });
        showToast(`Added "${inspected.title}" to queue`);
      }
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Failed to start download.',
      );
    } finally {
      setEnqueuing(false);
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const prevDefault = settings?.download_dir;
    const saved = await api.updateSettings(next);
    setSettings(saved);
    if (!saveDir || saveDir === prevDefault) {
      setSaveDir(saved.download_dir);
    }
    const updatedStatus = await api.getStatus();
    setStatus(updatedStatus);
    showToast('Settings saved');
  };

  const handleSetDefaultSaveDir = async (dir: string) => {
    if (!settings) return;
    await handleSaveSettings({ ...settings, download_dir: dir });
    setSaveDir(dir);
  };

  return (
    <div className="min-h-screen pb-12">
      <Header
        status={status}
        activeCount={activeCount}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenDownloadDir={() => api.openDownloadDir().catch(() => {})}
      />

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <UrlInspectorBar
          url={urlInput}
          onChangeUrl={setUrlInput}
          onInspect={handleInspect}
          onOpenSettings={() => setSettingsOpen(true)}
          isLoading={inspecting}
          error={inspectError}
        />

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Workspace */}
          <div className="space-y-5 lg:col-span-7 xl:col-span-8">
            {inspected ? (
              <>
                {inspected.kind === 'video' ? (
                  <VideoPreviewCard
                    data={inspected}
                    isLoading={inspecting}
                    onLoadFullPlaylist={(plUrl) => {
                      setUrlInput(plUrl);
                      handleInspect(plUrl, false);
                    }}
                  />
                ) : (
                  <PlaylistManager
                    data={inspected}
                    selectedIds={selectedPlaylistIds}
                    onChangeSelected={setSelectedPlaylistIds}
                    useSubfolder={usePlaylistSubfolder}
                    onChangeUseSubfolder={setUsePlaylistSubfolder}
                  />
                )}

                <FileNamingPanel
                  inspected={inspected}
                  options={options}
                  selectedPlaylistIds={selectedPlaylistIds}
                  usePlaylistSubfolder={usePlaylistSubfolder}
                  isHosted={isHosted}
                  saveDir={effectiveSaveDir}
                  defaultSaveDir={settings?.download_dir ?? ''}
                  onChangeSaveDir={setSaveDir}
                  onSetDefaultSaveDir={handleSetDefaultSaveDir}
                  namingMode={namingMode}
                  onChangeNamingMode={setNamingMode}
                  namingPattern={namingPattern}
                  onChangeNamingPattern={setNamingPattern}
                  addIndexPrefix={addIndexPrefix}
                  onChangeAddIndexPrefix={setAddIndexPrefix}
                  indexMode={indexMode}
                  onChangeIndexMode={setIndexMode}
                  indexStart={indexStart}
                  onChangeIndexStart={setIndexStart}
                />

                <FormatPicker
                  options={options}
                  onChange={setOptions}
                  qualities={inspected.qualities}
                  subtitles={inspected.subtitles}
                />

                {/* Primary Download Action Bar */}
                <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-accent/30 bg-gradient-to-r from-surface via-surface to-accent/[0.08] p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-400">
                      {isHosted ? (
                        <>
                          Ready to download directly to your{' '}
                          <span className="font-mono text-slate-200">
                            Browser Downloads
                          </span>
                        </>
                      ) : (
                        <>
                          Ready to save to{' '}
                          <span className="font-mono text-slate-200" title={effectiveSaveDir}>
                            {effectiveSaveDir}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-300">
                      Format:{' '}
                      <span className="font-mono font-semibold text-white">
                        {formatSummaryLabel}
                      </span>
                      {options.embed_thumbnail ? ' · Cover art' : ''}
                      {options.embed_metadata ? ' · Metadata' : ''}
                      {options.mode === 'video' && options.download_subtitles
                        ? ` · Subtitles (${options.subtitle_langs.join(', ')})`
                        : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={enqueuing || selectedDownloadCount === 0}
                    onClick={handleStartDownload}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    {inspected.kind === 'playlist'
                      ? `Download ${selectedDownloadCount} Video${
                          selectedDownloadCount === 1 ? '' : 's'
                        }`
                      : options.mode === 'audio'
                        ? 'Download Audio'
                        : 'Download Video'}
                  </button>
                </div>
              </>
            ) : (
              /* Clean Empty / Welcome Feature Overview */
              <div className="rounded-2xl border border-border bg-surface/60 p-6 sm:p-8">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
                  <Sparkles className="h-4 w-4" />
                  Ready to download
                </div>
                <h2 className="mt-2 text-xl font-bold text-white">
                  Paste any YouTube link above to get started
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-400">
                  TubeVault inspects the link locally using yt-dlp and bundled FFmpeg so you can pick exact video quality, extract studio-grade audio, or cherry-pick tracks from full playlists.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-canvas/70 p-4">
                    <Film className="h-5 w-5 text-accent" />
                    <h3 className="mt-2.5 text-xs font-semibold text-white">
                      Up to 4K Video
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      Choose 2160p, 1440p, 1080p, or 720p in MP4, MKV, or WebM with automatic audio merging.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-canvas/70 p-4">
                    <Music className="h-5 w-5 text-emerald-400" />
                    <h3 className="mt-2.5 text-xs font-semibold text-white">
                      Crisp Audio Extraction
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      Convert directly to MP3 320kbps, M4A, Opus, WAV, or FLAC with embedded cover art & tags.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-canvas/70 p-4">
                    <ListVideo className="h-5 w-5 text-indigo-400" />
                    <h3 className="mt-2.5 text-xs font-semibold text-white">
                      Smart Playlists
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      Filter, select ranges, save into dedicated playlist folders, and number tracks automatically.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Live Download Queue */}
          <div className="lg:col-span-5 xl:col-span-4">
            <DownloadQueue
              items={queue}
              isHosted={isHosted}
              onCancel={(id) => {
                if (isHosted) {
                  cloudAbortControllers.current.get(id)?.abort();
                  setQueue((prev) =>
                    prev.map((q) =>
                      q.id === id
                        ? { ...q, status: 'cancelled', phase: 'Cancelled' }
                        : q,
                    ),
                  );
                } else {
                  api.cancelDownload(id).catch(() => {});
                }
              }}
              onRetry={(id) => {
                if (isHosted) {
                  const payload = cloudPayloads.current.get(id);
                  if (payload) void runCloudDownload(id, payload);
                } else {
                  api.retryDownload(id).catch(() => {});
                }
              }}
              onRemove={(id) => {
                if (isHosted) {
                  cloudAbortControllers.current.get(id)?.abort();
                  cloudPayloads.current.delete(id);
                  setQueue((prev) => prev.filter((q) => q.id !== id));
                } else {
                  api.removeDownload(id).catch(() => {});
                }
              }}
              onReveal={(id) => api.revealInExplorer(id).catch(() => {})}
              onClearFinished={() => {
                if (isHosted) {
                  setQueue((prev) =>
                    prev.filter(
                      (q) =>
                        q.status === 'queued' ||
                        q.status === 'downloading' ||
                        q.status === 'processing',
                    ),
                  );
                } else {
                  api.clearFinished().catch(() => {});
                }
              }}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </div>
        </div>
      </main>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        status={status}
        cloudCookiesText={cloudCookiesText}
        onChangeCloudCookiesText={handleChangeCloudCookies}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-surface px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
