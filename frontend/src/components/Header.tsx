import React from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Settings,
  AlertTriangle,
} from 'lucide-react';
import type { SystemStatus } from '../types';

interface HeaderProps {
  status: SystemStatus | null;
  activeCount: number;
  onOpenSettings: () => void;
  onOpenDownloadDir: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  status,
  activeCount,
  onOpenSettings,
  onOpenDownloadDir,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-rose-600 shadow-lg shadow-accent/25">
            <Download className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">
                TubeVault
              </h1>
              <span
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                  status?.hosted
                    ? 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300'
                    : 'border-border bg-elevated text-slate-400'
                }`}
              >
                {status?.hosted ? 'CLOUD' : 'LOCAL'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Personal YouTube Video, Playlist & Audio Studio
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {status && (
            <div className="hidden items-center gap-2 rounded-lg border border-border bg-surface/90 px-3 py-1.5 text-xs md:flex">
              {status.ffmpeg_available ? (
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  FFmpeg ready
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  FFmpeg missing
                </span>
              )}
              <span className="text-slate-600">•</span>
              <span className="font-mono text-slate-400">
                yt-dlp {status.yt_dlp_version}
              </span>
            </div>
          )}

          {activeCount > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-muted px-2.5 py-1.5 text-xs font-medium text-accent">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
              <span className="tabular-nums">{activeCount} active</span>
            </div>
          )}

          {!status?.hosted && (
            <button
              type="button"
              onClick={onOpenDownloadDir}
              title={
                status?.download_dir
                  ? `Open ${status.download_dir}`
                  : 'Open downloads folder'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-elevated"
            >
              <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">Downloads</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-elevated"
          >
            <Settings className="h-3.5 w-3.5 text-slate-400" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
};
