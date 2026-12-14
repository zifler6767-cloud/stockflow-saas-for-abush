import {
  authFetch,
  getAuthUserSnapshot,
  getInMemoryAuthToken,
} from './auth-client';

const SESSION_KEY_STORAGE = 'sf_marketplace_session_key';
const SESSION_NAME_STORAGE = 'sf_marketplace_session_name';

export function getMarketplaceSessionKey(): string {
  const authUser = getAuthUserSnapshot();
  if (authUser?.uid) {
    return authUser.uid;
  }
  try {
    let existing = window.localStorage.getItem(SESSION_KEY_STORAGE);
    if (!existing) {
      existing = `xaridor-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(SESSION_KEY_STORAGE, existing);
    }
    return existing;
  } catch {
    return 'guest-buyer';
  }
}

export function getMarketplaceDisplayName(): string {
  const authUser = getAuthUserSnapshot();
  if (authUser?.name) {
    return authUser.name;
  }
  try {
    return window.localStorage.getItem(SESSION_NAME_STORAGE) || 'Mehmon xaridor';
  } catch {
    return 'Mehmon xaridor';
  }
}

export function setMarketplaceDisplayName(name: string): void {
  try {
    if (name.trim()) {
      window.localStorage.setItem(SESSION_NAME_STORAGE, name.trim());
    }
  } catch {
    // ignore storage errors
  }
}

export async function marketplaceFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('x-marketplace-session', getMarketplaceSessionKey());
  headers.set('x-marketplace-name', encodeURIComponent(getMarketplaceDisplayName()));
  return authFetch(url, { ...options, headers });
}

export function marketplaceUploadJsonWithProgress<T = unknown>(
  url: string,
  payload: unknown,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    xhr.setRequestHeader('x-marketplace-session', getMarketplaceSessionKey());
    xhr.setRequestHeader('x-marketplace-name', encodeURIComponent(getMarketplaceDisplayName()));

    const token = getInMemoryAuthToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data: { error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        resolve(data as T);
      } else {
        reject(new Error(data.error || 'Yuborishda xatolik yuz berdi.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Tarmoq xatoligi: faylni yuborib bo‘lmadi.'));
    };

    xhr.send(JSON.stringify(payload));
  });
}
