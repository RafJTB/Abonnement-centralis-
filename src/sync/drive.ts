/**
 * Accès au fichier de synchro dans le dossier caché de l'appli (Google Drive, appDataFolder).
 * Ce dossier n'est visible que par cette appli : elle ne voit aucun autre fichier du Drive.
 */
import { SYNC_FILE_NAME } from './merge';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class AuthExpiredError extends Error {
  constructor() {
    super('Connexion Google expirée');
    this.name = 'AuthExpiredError';
  }
}

export class DriveError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'DriveError';
  }
}

export interface RemoteFile {
  id: string;
  text: string;
}

/** Interface minimale : permet de remplacer Google Drive par un faux dans les tests. */
export interface SyncStore {
  read(): Promise<RemoteFile | null>;
  write(text: string, fileId: string | null): Promise<string>;
  /** Compte Google connecté : e-mail et nom affiché (même appel, aucune autorisation de plus). */
  whoAmI(): Promise<{ email: string | null; name: string | null } | null>;
}

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  } catch {
    throw new DriveError(0, 'Pas de connexion internet');
  }
  if (res.status === 401) throw new AuthExpiredError();
  if (!res.ok) {
    let detail = '';
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
    } catch {
      /* corps illisible */
    }
    if (res.status === 403 && /has not been used|disabled/i.test(detail)) {
      throw new DriveError(403, 'L’API Google Drive n’est pas activée dans le projet Google Cloud.');
    }
    throw new DriveError(res.status, detail || `Erreur Google Drive (${res.status})`);
  }
  return res;
}

export function googleDriveStore(getToken: () => string | null): SyncStore {
  const token = () => {
    const t = getToken();
    if (!t) throw new AuthExpiredError();
    return t;
  };

  return {
    async read() {
      const q = encodeURIComponent(`name='${SYNC_FILE_NAME}' and trashed=false`);
      const list = await call(token(), `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`);
      const { files } = (await list.json()) as { files: { id: string }[] };
      const file = files[0];
      if (!file) return null;
      const media = await call(token(), `${API}/files/${file.id}?alt=media`);
      return { id: file.id, text: await media.text() };
    },

    async write(text, fileId) {
      if (fileId) {
        await call(token(), `${UPLOAD}/files/${fileId}?uploadType=media`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: text,
        });
        return fileId;
      }
      const boundary = `abonnements${Math.random().toString(36).slice(2)}`;
      const metadata = { name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
      const res = await call(token(), `${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      return ((await res.json()) as { id: string }).id;
    },

    async whoAmI() {
      try {
        const res = await call(token(), `${API}/about?fields=user(emailAddress,displayName)`);
        const user = ((await res.json()) as { user?: { emailAddress?: string; displayName?: string } }).user;
        return { email: user?.emailAddress ?? null, name: user?.displayName ?? null };
      } catch (e) {
        if (e instanceof AuthExpiredError) throw e;
        return null;
      }
    },
  };
}
