import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  FolderPlus,
  ListVideo,
  Search,
  Square,
  User,
} from 'lucide-react';
import type { InspectResponse } from '../types';
import { formatDuration } from '../utils/format';

interface PlaylistManagerProps {
  data: InspectResponse;
  selectedIds: Set<string>;
  onChangeSelected: (next: Set<string>) => void;
  useSubfolder: boolean;
  onChangeUseSubfolder: (val: boolean) => void;
}

export const PlaylistManager: React.FC<PlaylistManagerProps> = ({
  data,
  selectedIds,
  onChangeSelected,
  useSubfolder,
  onChangeUseSubfolder,
}) => {
  const [filterText, setFilterText] = useState('');
  const [rangeStart, setRangeStart] = useState('1');
  const [rangeEnd, setRangeEnd] = useState(String(Math.min(10, data.entries.length || 1)));

  const filteredEntries = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return data.entries;
    return data.entries.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        (item.uploader ?? '').toLowerCase().includes(q) ||
        String(item.index).includes(q),
    );
  }, [data.entries, filterText]);

  const toggleItem = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onChangeSelected(next);
  };

  const selectAllVisible = () => {
    const next = new Set(selectedIds);
    filteredEntries.forEach((e) => next.add(e.id));
    onChangeSelected(next);
  };

  const deselectAllVisible = () => {
    const next = new Set(selectedIds);
    filteredEntries.forEach((e) => next.delete(e.id));
    onChangeSelected(next);
  };

  const invertSelection = () => {
    const next = new Set<string>();
    data.entries.forEach((e) => {
      if (!selectedIds.has(e.id)) next.add(e.id);
    });
    onChangeSelected(next);
  };

  const applyRange = () => {
    const s = Math.max(1, parseInt(rangeStart, 10) || 1);
    const e = Math.max(s, parseInt(rangeEnd, 10) || data.entries.length);
    const next = new Set<string>();
    data.entries.forEach((entry) => {
      if (entry.index >= s && entry.index <= e) {
        next.add(entry.id);
      }
    });
    onChangeSelected(next);
  };

  const totalSelectedDuration = useMemo(() => {
    return data.entries.reduce(
      (sum, entry) => (selectedIds.has(entry.id) ? sum + (entry.duration ?? 0) : sum),
      0,
    );
  }, [data.entries, selectedIds]);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {/* Playlist Header */}
      <div className="flex flex-col gap-4 border-b border-border p-4 sm:flex-row sm:p-5">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-border bg-canvas sm:w-52">
          {data.thumbnail ? (
            <img
              src={data.thumbnail}
              alt={data.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-600">
              <ListVideo className="h-8 w-8" />
            </div>
          )}
          <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 font-mono text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
            <ListVideo className="h-3 w-3 text-accent" />
            {data.entry_count} videos
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
              Playlist
            </span>
            <h2 className="mt-1.5 line-clamp-2 text-base font-semibold text-white sm:text-lg">
              {data.title}
            </h2>
            {data.channel && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                <User className="h-3.5 w-3.5 text-slate-500" />
                {data.channel}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={useSubfolder}
                onChange={(e) => onChangeUseSubfolder(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border bg-canvas accent-accent"
              />
              <FolderPlus className="h-3.5 w-3.5 text-slate-400" />
              Save into playlist folder
            </label>
          </div>
        </div>
      </div>

      {/* Selection & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-canvas/50 px-4 py-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter playlist videos..."
            className="w-full rounded-lg border border-border bg-surface py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={selectAllVisible}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            All
          </button>
          <button
            type="button"
            onClick={deselectAllVisible}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            None
          </button>
          <button
            type="button"
            onClick={invertSelection}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            Invert
          </button>

          <div className="ml-1 flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1">
            <span className="text-[11px] text-slate-500">#</span>
            <input
              type="number"
              min={1}
              max={data.entries.length}
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="w-11 bg-transparent text-center font-mono text-xs text-white outline-none"
            />
            <span className="text-slate-500">–</span>
            <input
              type="number"
              min={1}
              max={data.entries.length}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="w-11 bg-transparent text-center font-mono text-xs text-white outline-none"
            />
            <button
              type="button"
              onClick={applyRange}
              className="rounded bg-elevated px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-accent hover:text-white"
            >
              Pick
            </button>
          </div>
        </div>
      </div>

      {/* Selected Summary Strip */}
      <div className="flex items-center justify-between border-b border-border/60 bg-surface px-4 py-2 text-[11px] text-slate-400">
        <span className="tabular-nums">
          <strong className="text-white">{selectedIds.size}</strong> of{' '}
          {data.entries.length} selected
        </span>
        {totalSelectedDuration > 0 && (
          <span className="font-mono tabular-nums">
            Total duration: {formatDuration(totalSelectedDuration)}
          </span>
        )}
      </div>

      {/* Playlist Video List */}
      <div className="max-h-[380px] divide-y divide-border/50 overflow-y-auto">
        {filteredEntries.map((entry) => {
          const checked = selectedIds.has(entry.id);
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => toggleItem(entry.id)}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition ${
                checked ? 'bg-accent/[0.06]' : 'hover:bg-elevated/60'
              }`}
            >
              <div className="shrink-0 text-slate-400">
                {checked ? (
                  <CheckSquare className="h-4 w-4 text-accent" />
                ) : (
                  <Square className="h-4 w-4 text-slate-600" />
                )}
              </div>

              <span className="w-7 shrink-0 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                {String(entry.index).padStart(2, '0')}
              </span>

              <div className="relative h-10 w-18 shrink-0 overflow-hidden rounded-md border border-border/70 bg-canvas">
                {entry.thumbnail ? (
                  <img
                    src={entry.thumbnail}
                    alt=""
                    loading="lazy"
                    className="h-full w-16 object-cover"
                  />
                ) : (
                  <div className="h-full w-16 bg-elevated" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-xs font-medium ${
                    checked ? 'text-white' : 'text-slate-300'
                  }`}
                >
                  {entry.title}
                </p>
                {entry.uploader && (
                  <p className="truncate text-[11px] text-slate-500">
                    {entry.uploader}
                  </p>
                )}
              </div>

              <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                {formatDuration(entry.duration)}
              </span>
            </button>
          );
        })}

        {filteredEntries.length === 0 && (
          <div className="py-10 text-center text-xs text-slate-500">
            No playlist videos match "{filterText}"
          </div>
        )}
      </div>
    </div>
  );
};
