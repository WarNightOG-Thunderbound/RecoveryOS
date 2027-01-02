// Google Drive backup — user's own Drive becomes the backup + cross-device store.
// Uses Google Identity Services token client + Drive API v3 with drive.file scope
// (app can only see files it created — nothing else in the user's Drive).
// Requires GOOGLE_CLIENT_ID (OAuth Web client) in firebase.js.
import { getState, setState } from './store';
import { GOOGLE_CLIENT_ID } from './firebase.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FILE_NAME = 'MaHaHealthHub-Backup.json';
const GIS = 'https://accounts.google.com/gsi/client';

let tokenClient = null, accessToken = null, tokenExp = 0, driveEmail = null, fileId = null;
const listeners = new Set();
export const driveReady = () => !!GOOGLE_CLIENT_ID;
export const driveConnected = () => !!accessToken;
export const driveInfo = () => ({ email: driveEmail, connected: !!accessToken });
export function onDriveChange(l) { listeners.add(l); return () => listeners.delete(l); }
const emit = () => listeners.forEach(l => l());

function loadGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = GIS; s.onload = res; s.onerror = () => rej(new Error('Google sign-in failed to load'));
    document.head.appendChild(s);
  });
}

function getToken(prompt) {
  return new Promise((res, rej) => {
    if (!tokenClient) {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPE,
        callback: r => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          accessToken = r.access_token;
          tokenExp = Date.now() + (r.expires_in || 3600) * 1000 - 60000;
          res(accessToken);
        },
      });
    }
    tokenClient.requestAccessToken({ prompt });
  });
}

async function api(path, opts = {}, retry = true) {
  if (Date.now() > tokenExp) await getToken('');
  const r = await fetch('https://www.googleapis.com/drive/v3/' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + accessToken, ...(opts.headers || {}) },
  });
  if (r.status === 401 && retry) { accessToken = null; await getToken(''); return api(path, opts, false); }
  if (!r.ok) throw new Error('Drive API ' + r.status);
  return r.status === 204 ? null : r.json();
}

// find our backup file id (created by this app only)
async function findFile() {
  if (fileId) return fileId;
  const j = await api("files?q=name='" + FILE_NAME + "' and trashed=false&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=1");
  fileId = j.files?.[0]?.id || null;
  return fileId;
}

function backupPayload() {
  const S = getState();
  const data = { ...S };
  delete data._pushSig; delete data._reminded;
  return JSON.stringify({ app: 'recoveryos', v: 1, ts: Date.now(), email: driveEmail, data });
}

export function warmDrive() { return driveReady() ? loadGIS().catch(() => {}) : Promise.resolve(); }

export async function connectDrive() {
  if (!driveReady()) throw new Error('Drive backup is not configured yet — the developer needs to add a Google OAuth client ID.');
  await loadGIS();
  await getToken('select_account');
  // fetch user email via tokeninfo (free, no extra scope needed)
  try {
    const ti = await (await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + accessToken)).json();
    driveEmail = ti.email || null;
  } catch (e) {}
  setState(s => ({ settings: { ...s.settings, driveConnected: true, driveEmail: driveEmail || '' } }));
  emit();
  return driveEmail;
}

export async function backupNow() {
  if (!accessToken) return false;
  const body = backupPayload();
  const id = await findFile();
  if (id) {
    await api('files/' + id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  } else {
    // create then upload media
    const meta = await api('files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FILE_NAME, mimeType: 'application/json' }),
    });
    fileId = meta.id;
    await api('files/' + fileId + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  }
  setState(s => ({ settings: { ...s.settings, driveLastBackup: Date.now() } }));
  emit();
  return true;
}

export async function checkRemoteBackup() {
  if (!accessToken) return null;
  const id = await findFile();
  if (!id) return null;
  const meta = await api('files/' + id + '?fields=modifiedTime,size');
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media', { headers: { Authorization: 'Bearer ' + accessToken } });
  if (!r.ok) throw new Error('Drive download ' + r.status);
  const j = await r.json();
  return { ts: j.ts || 0, data: j.data, modifiedTime: meta.modifiedTime };
}

export async function restoreBackup() {
  const remote = await checkRemoteBackup();
  if (!remote || !remote.data) return false;
  const clean = { ...remote.data };
  clean._cts = Date.now();
  localStorage.setItem('on1', JSON.stringify(clean));
  location.reload();
  return true;
}

// silent reconnect on app start (prompt:'' works while consent is valid)
export async function initDrive() {
  const S = getState();
  if (!driveReady() || !S.settings?.driveConnected) return;
  try {
    await loadGIS();
    await getToken('');
    emit();
  } catch (e) { /* consent expired — user reconnects from Menu */ }
}

// auto-backup: call periodically; uploads only when state actually changed
let lastHash = '';
export async function autoBackupTick() {
  if (!accessToken) return;
  const S = getState();
  const hash = JSON.stringify(S).length + '|' + (S._cts || 0) + '|' + (S.journal || []).length + '|' + (S.foods || []).length + '|' + (S.docs || []).length + '|' + (S.assistant || []).length;
  if (hash === lastHash) return;
  lastHash = hash;
  try { await backupNow(); } catch (e) { /* retry next tick */ }
}
