import React from 'react';
import { Calendar, Eye, ListVideo, User } from 'lucide-react';
import type { InspectResponse } from '../types';
import { formatDuration, formatUploadDate, formatViews } from '../utils/format';

interface VideoPreviewCardProps {
  data: InspectResponse;
  onLoadFullPlaylist: (playlistUrl: string) => void;
  isLoading: boolean;
}

export const VideoPreviewCard: React.FC<VideoPreviewCardProps> = ({
  data,
  onLoadFullPlaylist,
  isLoading,
}) => {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {data.has_playlist_context && data.playlist_url && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/20 bg-indigo-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-indigo-200">
            <ListVideo className="h-4 w-4 text-indigo-400" />
            <span>This link belongs to a YouTube playlist.</span>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => onLoadFullPlaylist(data.playlist_url!)}
            className="rounded-lg bg-indigo-500 px-3 py-1 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            Load Full Playlist
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-border bg-canvas sm:w-64">
          {data.thumbnail ? (
            <img
              src={data.thumbnail}
              alt={data.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-slate-500">
              No thumbnail
            </div>
          )}
          {data.duration != null && (
            <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
              {formatDuration(data.duration)}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-md bg-accent-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
              Single Video
            </span>
            <h2 className="mt-2 line-clamp-2 text-base font-semibold leading-snug text-white sm:text-lg">
              {data.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
            {data.channel && (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                <User className="h-3.5 w-3.5 text-slate-500" />
                {data.channel}
              </span>
            )}
            {data.view_count != null && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Eye className="h-3.5 w-3.5 text-slate-500" />
                {formatViews(data.view_count)}
              </span>
            )}
            {data.upload_date && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {formatUploadDate(data.upload_date)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
