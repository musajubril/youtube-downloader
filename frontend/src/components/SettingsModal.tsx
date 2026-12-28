import React, { useEffect, useState } from 'react';
import { Check, Folder, FolderOpen, Loader2, Save, X } from 'lucide-react';
import { api } from '../api';
import type { AppSettings, SystemStatus } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings | null;
  status: SystemStatus | null;
  cloudCookiesText: string;
  onChangeCloudCookiesText: (val: string) => void;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  status,
  cloudCookiesText,
  onChangeCloudCookiesText,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [cookiesDraft, setCookiesDraft] = useState(cloudCookiesText);
  const [saving, setSaving] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [browsingCookie, setBrowsingCookie] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHosted = Boolean(status?.hosted);

  useEffect(() => {
    if (settings) setDraft(settings);
    setCookiesDraft(cloudCookiesText);
  }, [settings, cloudCookiesText, open]);

  if (!open || !draft) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (isHosted) {
        onChangeCloudCookiesText(cookiesDraft);
      } else {
        await onSave(draft);
      }
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Settings</h2>
            <p className="text-xs text-slate-400">
              Storage folder, concurrency & engine diagnostics
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-elevated hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {!isHosted && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Download Directory
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Folder className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={draft.download_dir}
                      onChange={(e) =>
                        setDraft({ ...draft, download_dir: e.target.value })
                      }
                      className="w-full rounded-xl border border-border bg-canvas py-2.5 pl-9 pr-3 font-mono text-xs text-white outline-none focus:border-accent"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={browsing}
                    onClick={async () => {
                      setBrowsing(true);
                      setError(null);
                      try {
                        const res = await api.browseFolder(draft.download_dir);
                        if (res.path) {
                          setDraft({ ...draft, download_dir: res.path });
                        }
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Could not open folder picker',
                        );
                      } finally {
                        setBrowsing(false);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-elevated px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
                  >
                    {browsing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    Browse
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Folder will be created automatically if it does not exist.
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-300">
                    Max Concurrent Downloads
                  </label>
                  <span className="font-mono font-semibold text-accent">
                    {draft.max_concurrent_downloads} simultaneous
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={draft.max_concurrent_downloads}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      max_concurrent_downloads: Number(e.target.value),
                    })
                  }
                  className="w-full accent-accent"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                  <span>1 (Gentle)</span>
                  <span>3 (Balanced)</span>
                  <span>5 (Fast)</span>
                </div>
              </div>
            </>
          )}

          {isHosted ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-300">
                    YouTube cookies.txt
                  </label>
                  {cookiesDraft.trim() ? (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      Loaded ({cookiesDraft.trim().split(/\r?\n/).filter((l) => l && !l.startsWith('#')).length} cookies)
                    </span>
                  ) : status?.env_cookies_configured ? (
                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                      Server env active
                    </span>
                  ) : null}
                </div>
                <label className="cursor-pointer rounded-lg border border-border bg-elevated px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-slate-500 hover:text-white">
                  Load .txt file
                  <input
                    type="file"
                    accept=".txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        setCookiesDraft(String(reader.result || ''));
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
              <textarea
                rows={4}
                value={cookiesDraft}
                onChange={(e) => setCookiesDraft(e.target.value)}
                placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	..."
                className="w-full rounded-xl border border-border bg-canvas p-3 font-mono text-[11px] text-white placeholder-slate-600 outline-none focus:border-accent"
              />
              <div className="flex items-start justify-between gap-2 text-[11px] leading-relaxed text-slate-400">
                <ol className="list-decimal space-y-0.5 pl-4">
                  <li>Sign in to <code className="font-mono text-slate-300">youtube.com</code> in your browser.</li>
                  <li>Export Netscape <code className="font-mono text-slate-300">cookies.txt</code> (e.g. with <em>Get cookies.txt LOCALLY</em>).</li>
                  <li>Click <strong>Load .txt file</strong> above and press <strong>Save Settings</strong>. Stored only in your browser.</li>
                </ol>
                {cookiesDraft && (
                  <button
                    type="button"
                    onClick={() => setCookiesDraft('')}
                    className="shrink-0 text-[11px] text-rose-400 hover:text-rose-300"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                YouTube Cookies (for sign-in / age-restricted / private playlists)
              </label>
              <select
                value={draft.cookies_source || 'none'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    cookies_source: e.target.value as AppSettings['cookies_source'],
                  })
                }
                className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-xs text-white outline-none focus:border-accent"
              >
                <option value="none">None (Anonymous)</option>
                <option value="file">Use cookies.txt File (Recommended for Chrome / Edge)</option>
                <option value="firefox">Use Firefox Cookies (Works while open)</option>
                <option value="chrome">Use Chrome Cookies (Often blocked on Windows Chrome 127+)</option>
                <option value="edge">Use Microsoft Edge Cookies (Must close Edge on Windows)</option>
                <option value="brave">Use Brave Cookies</option>
                <option value="opera">Use Opera Cookies</option>
              </select>

              {(draft.cookies_source === 'chrome' || draft.cookies_source === 'edge') && (
                <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                  <strong>Windows note:</strong> Chrome 127+ and Edge lock and App-Bound-encrypt their cookie database while open. If you see <em>Could not copy cookie database</em>, switch to <strong>Use cookies.txt File</strong> (export once from Chrome/Edge) or <strong>Use Firefox Cookies</strong>.
                </div>
              )}

              {draft.cookies_source === 'file' && (
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={draft.cookies_file ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, cookies_file: e.target.value })
                    }
                    placeholder="C:\Users\...\cookies.txt"
                    className="w-full flex-1 rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    disabled={browsingCookie}
                    onClick={async () => {
                      setBrowsingCookie(true);
                      setError(null);
                      try {
                        const res = await api.browseCookieFile(
                          draft.cookies_file || undefined,
                        );
                        if (res.path) {
                          setDraft({ ...draft, cookies_file: res.path });
                        }
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Could not open file picker',
                        );
                      } finally {
                        setBrowsingCookie(false);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-elevated px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
                  >
                    {browsingCookie ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    Browse
                  </button>
                </div>
              )}
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                <strong className="text-slate-400">Windows tip:</strong>{' '}
                <code className="font-mono text-slate-300">cookies.txt</code> (exported from your signed-in YouTube browser tab) or{' '}
                <strong className="text-slate-400">Firefox</strong> is the most reliable option, since Chrome/Edge lock and encrypt cookie databases while open.
              </p>
            </div>
          )}

          {status && (
            <div className="rounded-xl border border-border bg-canvas/80 p-3.5 text-xs">
              <div className="font-semibold text-slate-300">Engine Status</div>
              <div className="mt-2 space-y-1.5 font-mono text-[11px] text-slate-400">
                <div className="flex justify-between gap-2">
                  <span>yt-dlp version:</span>
                  <span className="text-slate-200">{status.yt_dlp_version}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>FFmpeg:</span>
                  <span
                    className={
                      status.ffmpeg_available
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }
                  >
                    {status.ffmpeg_available ? 'Bundled & Ready' : 'Not found'}
                  </span>
                </div>
                {status.ffmpeg_path && (
                  <p className="truncate text-[10px] text-slate-500" title={status.ffmpeg_path}>
                    {status.ffmpeg_path}
                  </p>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-canvas px-4 py-2 text-xs font-medium text-slate-300 transition hover:text-white"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover disabled:opacity-50"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
