import type {
  AppSettings,
  DirectDownloadRequest,
  EnqueueRequest,
  InspectResponse,
  QueueItem,
  SystemStatus,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getStatus: () => request<SystemStatus>('/api/status'),

  getSettings: () => request<AppSettings>('/api/settings'),

  updateSettings: (settings: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  inspectUrl: (url: string, forceSingle = false, cookiesText?: string | null) =>
    request<InspectResponse>('/api/inspect', {
      method: 'POST',
      body: JSON.stringify({
        url,
        force_single: forceSingle,
        cookies_text: cookiesText?.trim() || null,
      }),
    }),

  directDownload: async (
    payload: DirectDownloadRequest,
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; filename: string }> => {
    const res = await fetch('/api/direct-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      let message = `Download failed (${res.status})`;
      try {
        const body = await res.json();
        if (body?.detail) {
          message =
            typeof body.detail === 'string'
              ? body.detail
              : JSON.stringify(body.detail);
        }
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }

    const suggestedHeader = res.headers.get('X-Suggested-Filename');
    let filename = 'download';
    if (suggestedHeader) {
      try {
        filename = decodeURIComponent(suggestedHeader);
      } catch {
        filename = suggestedHeader;
      }
    } else {
      const cd = res.headers.get('Content-Disposition') || '';
      const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const asciiMatch = cd.match(/filename="([^"]+)"/i);
      if (utf8Match?.[1]) {
        filename = decodeURIComponent(utf8Match[1]);
      } else if (asciiMatch?.[1]) {
        filename = asciiMatch[1];
      }
    }

    const blob = await res.blob();
    return { blob, filename };
  },

  getQueue: () => request<QueueItem[]>('/api/queue'),

  enqueueDownloads: (payload: EnqueueRequest) =>
    request<QueueItem[]>('/api/downloads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelDownload: (id: string) =>
    request<QueueItem>(`/api/downloads/${id}/cancel`, { method: 'POST' }),

  retryDownload: (id: string) =>
    request<QueueItem>(`/api/downloads/${id}/retry`, { method: 'POST' }),

  removeDownload: (id: string) =>
    request<{ removed: boolean }>(`/api/downloads/${id}`, { method: 'DELETE' }),

  clearFinished: () =>
    request<{ cleared: number }>('/api/downloads/clear-finished', { method: 'POST' }),

  revealInExplorer: (id: string) =>
    request<{ opened: boolean }>(`/api/downloads/${id}/reveal`, { method: 'POST' }),

  openDownloadDir: () =>
    request<{ opened: boolean }>('/api/open-download-dir', { method: 'POST' }),

  browseFolder: (initialDir?: string) =>
    request<{ path: string | null; cancelled: boolean }>('/api/browse-folder', {
      method: 'POST',
      body: JSON.stringify({ initial_dir: initialDir ?? null }),
    }),

  browseCookieFile: (initialDir?: string) =>
    request<{ path: string | null; cancelled: boolean }>('/api/browse-file', {
      method: 'POST',
      body: JSON.stringify({ initial_dir: initialDir ?? null }),
    }),
};
