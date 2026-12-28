import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Film,
  FolderOpen,
  ListMusic,
  Loader2,
  Music,
  RotateCcw,
  Settings,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { QueueItem } from '../types';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';

interface DownloadQueueProps {
  items: QueueItem[];
  isHosted?: boolean;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onReveal: (id: string) => void;
  onClearFinished: () => void;
  onOpenSettings: () => void;
}

export const DownloadQueue: React.FC<DownloadQueueProps> = ({
  items,
  isHosted = false,
  onCancel,
  onRetry,
  onRemove,
  onReveal,
  onClearFinished,
  onOpenSettings,
}) => {
  const counts = items.reduce(
    (acc, item) => {
      if (item.status === 'downloading' || item.status === 'processing') acc.active += 1;
      else if (item.status === 'queued') acc.queued += 1;
      else if (item.status === 'completed') acc.completed += 1;
      else acc.stopped += 1;
      return acc;
    },
    { active: 0, queued: 0, completed: 0, stopped: 0 },
  );

  const hasFinished = counts.completed + counts.stopped > 0;

  return (
    <aside className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)]">
      {/* Queue Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-white">Download Queue</h2>
            <span className="rounded-md bg-elevated px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-300 tabular-nums">
              {items.length}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
            {counts.active} active · {counts.queued} queued · {counts.completed} done
          </p>
        </div>

        {hasFinished && (
          <button
            type="button"
            onClick={onClearFinished}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            <Trash2 className="h-3 w-3" />
            Clear Done
          </button>
        )}
      </div>

      {/* Queue List */}
      <div className="flex-1 divide-y divide-border/60 overflow-y-auto">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-canvas text-slate-500">
              <ListMusic className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-300">
              Queue is empty
            </p>
            <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-slate-500">
              Paste a YouTube video or playlist link on the left to inspect and start downloading.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const isActive =
              item.status === 'downloading' || item.status === 'processing';
            const isQueued = item.status === 'queued';
            const isCompleted = item.status === 'completed';
            const isFailed = item.status === 'failed';
            const isCancelled = item.status === 'cancelled';

            const barColor = isCompleted
              ? 'bg-emerald-500'
              : isFailed
                ? 'bg-rose-500'
                : isCancelled
                  ? 'bg-slate-600'
                  : item.status === 'processing'
                    ? 'bg-amber-400'
                    : 'bg-accent';

            return (
              <div key={item.id} className="p-3.5 transition hover:bg-elevated/30">
                <div className="flex items-start gap-3">
                  {/* Thumbnail */}
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-canvas">
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        {item.mode === 'audio' ? (
                          <Music className="h-4 w-4" />
                        ) : (
                          <Film className="h-4 w-4" />
                        )}
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[9px] font-semibold text-slate-200">
                      {item.mode === 'audio' ? 'AUD' : 'VID'}
                    </span>
                  </div>

                  {/* Meta */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        title={item.title}
                        className="line-clamp-1 text-xs font-semibold text-white"
                      >
                        {item.title}
                      </p>

                      {/* Action Buttons */}
                      <div className="flex shrink-0 items-center gap-1">
                        {isCompleted && !isHosted && (
                          <button
                            type="button"
                            onClick={() => onReveal(item.id)}
                            title="Show in Explorer"
                            className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-1 text-emerald-300 transition hover:bg-emerald-500/20"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(isActive || isQueued) && (
                          <button
                            type="button"
                            onClick={() => onCancel(item.id)}
                            title="Cancel download"
                            className="rounded-md border border-border bg-canvas p-1 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-400"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(isFailed || isCancelled) && (
                          <button
                            type="button"
                            onClick={() => onRetry(item.id)}
                            title="Retry download"
                            className="rounded-md border border-border bg-canvas p-1 text-slate-300 transition hover:border-accent hover:text-accent"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(isCompleted || isFailed || isCancelled) && (
                          <button
                            type="button"
                            onClick={() => onRemove(item.id)}
                            title="Remove from list"
                            className="rounded-md p-1 text-slate-500 transition hover:bg-elevated hover:text-slate-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-slate-300">
                        {item.format_label}
                      </span>
                      {item.playlist_title && (
                        <span className="max-w-[140px] truncate rounded border border-indigo-500/25 bg-indigo-500/10 px-1.5 py-0.5 text-indigo-300">
                          {item.playlist_title}
                        </span>
                      )}
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${barColor} ${
                          item.status === 'processing' ? 'animate-pulse' : ''
                        }`}
                        style={{
                          width: `${Math.max(
                            isQueued ? 0 : 4,
                            Math.min(100, item.progress),
                          )}%`,
                        }}
                      />
                    </div>

                    {/* Live telemetry row */}
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 truncate">
                        {isCompleted && (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        )}
                        {isFailed && (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        )}
                        {isCancelled && (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                        {isQueued && (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                        {isActive && (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                        )}
                        <span
                          className={`truncate ${
                            isCompleted
                              ? 'text-emerald-400'
                              : isFailed
                                ? 'text-rose-400'
                                : item.status === 'processing'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                          }`}
                        >
                          {item.phase}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                        {item.status === 'downloading' && (
                          <>
                            {item.speed ? <span>{formatSpeed(item.speed)}</span> : null}
                            {item.eta != null ? <span>ETA {formatEta(item.eta)}</span> : null}
                            <span className="font-semibold text-white">
                              {item.progress.toFixed(0)}%
                            </span>
                          </>
                        )}
                        {item.status === 'completed' && item.total_bytes ? (
                          <span>{formatBytes(item.total_bytes)}</span>
                        ) : null}
                      </div>
                    </div>

                    {isFailed && item.error && (
                      <div className="mt-1.5 space-y-1.5 rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 py-2 text-[10px] leading-snug text-rose-200">
                        <p>{item.error}</p>
                        {/(sign in|cookie|bot|dpapi)/i.test(item.error) && (
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-rose-500/35"
                          >
                            <Settings className="h-3 w-3" />
                            Open Cookie Settings
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
