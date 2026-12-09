/**
 * Google Drive Cloud Synchronization Service
 * 
 * Handles Google OAuth token acquisition via Google Identity Services (GIS),
 * user profile retrieval, and Google Drive file operations (search, create, update, download).
 */

export interface GoogleUser {
  id: string;
  email: string;
  name: string;
  picture: string;
}

export interface DriveBackupMeta {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
}

export interface CloudBackupPayload {
  games: any[];
  disks?: any[];
  roadmap?: any[];
  changelog?: any[];
  theme?: 'light' | 'dark' | 'system' | 'clock' | string;
  colorTheme?: string;
  userAvatar?: string;
  userName?: string;
  language?: string;
  version: string;
  exportedAt?: string;
  timestamp?: number;
}

const BACKUP_FILENAME = 'gaminghub_backup.json';
const SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

/**
 * Default Google OAuth Client ID fallback (used when VITE_GOOGLE_CLIENT_ID is undefined or empty).
 * Replace this with your full Google Cloud Console OAuth Client ID.
 */
export const GOOGLE_CLIENT_ID =
  ((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as string) ||
  ((typeof process !== 'undefined' && process.env?.VITE_GOOGLE_CLIENT_ID) as string) ||
  '777548902573-eh69847qd4looknbrpjj5k2gqv93nikb.apps.googleusercontent.com';

/**
 * Resolves the Google Client ID from environment variables or default constant.
 */
export function getGoogleClientId(): string {
  const envId =
    ((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as string) ||
    ((typeof process !== 'undefined' && process.env?.VITE_GOOGLE_CLIENT_ID) as string) ||
    GOOGLE_CLIENT_ID ||
    '';
  return envId.trim();
}

/**
 * Loads the Google Identity Services script if not yet present
 */
export async function loadGsiScript(): Promise<void> {
  if (typeof window === 'undefined') return;
  if ((window as any).google?.accounts?.oauth2) return;

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', (err) => reject(err));
      if ((window as any).google?.accounts?.oauth2) {
        resolve();
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(script);
  });
}

export class GoogleAuthError extends Error {
  type: string;
  constructor(message: string, type = 'error') {
    super(message);
    this.name = 'GoogleAuthError';
    this.type = type;
  }
}

export function isGoogleAuthCancelled(err: any): boolean {
  if (!err) return false;
  if (err.type === 'popup_closed' || err.type === 'popup_closed_by_user' || err.type === 'access_denied' || err.type === 'user_cancelled') {
    return true;
  }
  const msg = (err.message || String(err)).toLowerCase();
  return (
    msg.includes('popup window closed') ||
    msg.includes('popup_closed') ||
    msg.includes('user closed') ||
    msg.includes('access_denied') ||
    msg.includes('cancelled') ||
    msg.includes('cancelado')
  );
}

export function isGoogleAuthBlocked(err: any): boolean {
  if (!err) return false;
  if (err.type === 'popup_blocked' || err.type === 'popup_blocked_by_browser') {
    return true;
  }
  const msg = (err.message || String(err)).toLowerCase();
  return msg.includes('popup_blocked') || msg.includes('blocked by browser') || msg.includes('bloqueada');
}

/**
 * Detects if the app is currently running inside the Electron desktop application.
 */
export function isElectron(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).electron?.isElectron || typeof (window as any).electron?.loginGoogleDrive === 'function') {
    return true;
  }
  if (navigator.userAgent.toLowerCase().includes('electron')) {
    return true;
  }
  return false;
}

/**
 * Request Google OAuth Access Token.
 * - In Electron Desktop: Uses the native loopback OAuth 2.0 flow via system's default browser (shell.openExternal),
 *   avoiding 400: origin_mismatch and embedded webview restrictions.
 * - In Web Browser: Uses Google Identity Services (GIS) standard web popup flow.
 */
export async function requestGoogleAccessToken(explicitClientId?: string): Promise<string> {
  const clientId = explicitClientId || getGoogleClientId();
  if (!clientId) {
    throw new GoogleAuthError('Google OAuth Client ID não configurado no ambiente (VITE_GOOGLE_CLIENT_ID).', 'missing_client_id');
  }

  // 1. Electron Native Desktop Flow (Loopback Server via default system browser)
  if (isElectron()) {
    try {
      if (typeof (window as any).electron?.loginGoogleDrive === 'function') {
        const response = await (window as any).electron.loginGoogleDrive(clientId);
        if (response && response.success && response.accessToken) {
          return response.accessToken;
        }
        if (response && response.error) {
          if (response.error.includes('cancelada') || response.error.includes('expirou')) {
            throw new GoogleAuthError(response.error, 'user_cancelled');
          }
          throw new GoogleAuthError(response.error, 'electron_oauth_failed');
        }
      }
    } catch (err: any) {
      if (isGoogleAuthCancelled(err) || err instanceof GoogleAuthError) {
        throw err;
      }
      console.warn('[GoogleAuth] Native Electron OAuth error, attempting web fallback:', err);
    }
  }

  // 2. Web Browser Flow (Google Identity Services)
  await loadGsiScript();

  if (!(window as any).google?.accounts?.oauth2) {
    throw new GoogleAuthError('Google Identity Services não está disponível no navegador.', 'gsi_unavailable');
  }

  return new Promise((resolve, reject) => {
    try {
      const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES,
        callback: (response: any) => {
          if (response.error) {
            if (response.error === 'popup_closed_by_user' || response.error === 'access_denied') {
              reject(new GoogleAuthError('A janela de autenticação foi fechada antes da conclusão.', response.error));
              return;
            }
            reject(new GoogleAuthError(response.error_description || response.error || 'Falha na autorização com a Conta Google', response.error));
            return;
          }
          if (response.access_token) {
            resolve(response.access_token);
          } else {
            reject(new GoogleAuthError('Nenhum token de acesso retornado pelo Google.', 'no_token'));
          }
        },
        error_callback: (err: any) => {
          const errType = err?.type || (err?.message?.includes('closed') ? 'popup_closed' : 'auth_error');
          if (errType === 'popup_closed' || errType === 'popup_closed_by_user') {
            reject(new GoogleAuthError('A janela de login do Google foi fechada.', 'popup_closed'));
            return;
          }
          if (errType === 'popup_blocked' || errType === 'popup_blocked_by_browser') {
            reject(new GoogleAuthError('O popup do Google foi bloqueado pelo seu navegador. Por favor, permita popups para este site.', 'popup_blocked'));
            return;
          }
          reject(new GoogleAuthError(err?.message || 'A autenticação do Google foi cancelada ou interrompida.', errType));
        }
      });

      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err: any) {
      reject(err);
    }
  });
}

/**
 * Fetch Google User Info using the Access Token
 */
export async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUser> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Erro ao obter perfil do Google: ${res.statusText}`);
  }

  const data = await res.json();
  return {
    id: data.sub,
    email: data.email,
    name: data.name || data.email,
    picture: data.picture || '',
  };
}

/**
 * Search for the backup file in Google Drive (checks appDataFolder and standard drive)
 */
export async function searchBackupFile(accessToken: string, filename = BACKUP_FILENAME): Promise<DriveBackupMeta | null> {
  const query = encodeURIComponent(`name = '${filename}' and trashed = false`);
  const spaces = 'drive,appDataFolder';
  const url = `https://www.googleapis.com/drive/v3/files?spaces=${spaces}&q=${query}&fields=files(id,name,size,modifiedTime,parents)&pageSize=10`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Erro ao buscar arquivo no Google Drive: ${res.statusText}`);
  }

  const data = await res.json();
  if (data.files && data.files.length > 0) {
    const sorted = data.files.sort((a: any, b: any) => {
      const timeA = a.modifiedTime ? new Date(a.modifiedTime).getTime() : 0;
      const timeB = b.modifiedTime ? new Date(b.modifiedTime).getTime() : 0;
      return timeB - timeA;
    });
    return sorted[0];
  }

  return null;
}

/**
 * Create a new backup file in Google Drive using multipart upload
 */
export async function createBackupFile(
  accessToken: string,
  payload: CloudBackupPayload,
  filename = BACKUP_FILENAME,
  saveInAppData = true
): Promise<DriveBackupMeta> {
  const metadata = {
    name: filename,
    mimeType: 'application/json',
    parents: saveInAppData ? ['appDataFolder'] : [],
  };

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const jsonBody = JSON.stringify(payload, null, 2);

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    jsonBody +
    closeDelimiter;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartRequestBody,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Erro ao salvar arquivo no Google Drive: ${res.statusText}`);
  }

  return await res.json();
}

/**
 * Update an existing backup file in Google Drive
 */
export async function updateBackupFile(
  accessToken: string,
  fileId: string,
  payload: CloudBackupPayload
): Promise<DriveBackupMeta> {
  const jsonBody = JSON.stringify(payload, null, 2);

  const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,size,modifiedTime`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: jsonBody,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Erro ao atualizar arquivo no Google Drive: ${res.statusText}`);
  }

  return await res.json();
}

/**
 * Download and parse backup JSON file from Google Drive
 */
export async function downloadBackupFile(accessToken: string, fileId: string): Promise<CloudBackupPayload> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Erro ao baixar arquivo do Google Drive: ${res.statusText}`);
  }

  const data = await res.json();
  return data;
}
