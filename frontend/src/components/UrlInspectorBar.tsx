import React from 'react';
import {
  ClipboardPaste,
  Link2,
  Loader2,
  Search,
  Settings,
  X,
  AlertCircle,
} from 'lucide-react';

interface UrlInspectorBarProps {
  url: string;
  onChangeUrl: (val: string) => void;
  onInspect: (urlOverride?: string, forceSingle?: boolean) => void;
  onOpenSettings: () => void;
  isLoading: boolean;
  error: string | null;
}

export const UrlInspectorBar: React.FC<UrlInspectorBarProps> = ({
  url,
  onChangeUrl,
  onInspect,
  onOpenSettings,
  isLoading,
  error,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isLoading) return;
    onInspect();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        const trimmed = text.trim();
        onChangeUrl(trimmed);
        onInspect(trimmed);
      }
    } catch {
      // Clipboard API may be blocked if not focused; user can paste with Ctrl+V
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-surface/90 p-4 shadow-xl shadow-black/20 sm:p-5">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-500">
            <Link2 className="h-4 w-4" />
          </div>
          <input
            type="text"
            value={url}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="Paste a YouTube video, Shorts, or playlist URL..."
            className="w-full rounded-xl border border-border bg-canvas py-3 pl-10 pr-24 text-sm text-white placeholder-slate-500 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
          <div className="absolute inset-y-0 right-2 flex items-center gap-1">
            {url && (
              <button
                type="button"
                onClick={() => onChangeUrl('')}
                title="Clear URL"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-elevated hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handlePaste}
              title="Paste from clipboard & inspect"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-elevated px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Paste</span>
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading || !url.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-accent/20 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-[140px]"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Inspecting...
            </>
          ) : (
            <>
              <Search className="h-4 w-4" />
              Inspect Link
            </>
          )}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          <span>Supports:</span>
          {['Videos (4K / HDR)', 'Playlists', 'YouTube Music', 'Shorts'].map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-border/70 bg-canvas/70 px-2 py-0.5 text-[11px] text-slate-400"
            >
              {tag}
            </span>
          ))}
        </div>
        <span className="hidden text-[11px] text-slate-500 md:inline">
          Press Enter to fetch available qualities & subtitles
        </span>
      </div>

      {error && (
        <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <p className="leading-relaxed">{error}</p>
          </div>
          {/(sign in|cookie|bot|dpapi)/i.test(error) && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500/35"
            >
              <Settings className="h-3.5 w-3.5" />
              Cookie Settings
            </button>
          )}
        </div>
      )}
    </section>
  );
};
