// Google Drive backup — user's own Drive becomes the backup + cross-device store.
// Uses Google Identity Services token client + Drive API v3 with drive.file scope
// (app can only see files it created — nothing else in the user's Drive).
// Layout in the user's Drive:
//   Healthnosis/
//     backup.json          full state snapshot (used for restore)
//     profile.json         profile + account info
//     settings.json        app settings
//     checkins.csv         daily check-ins (pain, sleep, symptoms)
//     vitals.csv           BP, weight, blood sugar…
//     heart-rate.csv       rPPG BPM readings
//     face-scans.csv       camera wellness scans
//     psych-screeners.csv  PHQ-9, GAD-7, ASRS…
//     foods.csv            meal logs
//     documents.csv        uploaded document records
//     alerts.csv           alerts + custom watch items
//     water.csv            water intake
//     assistant-chats.csv  assistant conversation history
//     ai-memory.json       facts the assistant remembers
//     medications.json     med list + schedules
//     appointments.csv     follow-ups and tests
//     conditions.json      tracked conditions
//     surgery.json         surgery tracker (profile, logs, wound photos)
//     journal.json         journal entries
//     activity-log.csv     every event merged chronologically
//     README.txt           what this folder is
// Requires GOOGLE_CLIENT_ID (OAuth Web client) in firebase.js.
import { getState, setState } from './store';
import { GOOGLE_CLIENT_ID } from './firebase.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'Healthnosis';
const BACKUP_NAME = 'backup.json';
const LEGACY_NAME = 'MaHaHealthHub-Backup.json';
const OLD_FOLDER_NAME = 'MaHaHealthHub';
const GIS = 'https://accounts.google.com/gsi/client';

let tokenClient = null, accessToken = null, tokenExp = 0, driveEmail = null;
let folderId = null, legacyId = null;
const childIds = {}; // filename -> drive file id (this session)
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
          scheduleRefresh();
          res(accessToken);
        },
      });
    }
    tokenClient.requestAccessToken({ prompt });
  });
}

// proactive token refresh: renew ~5 min before expiry so the session never
// drops mid-use. If silent refresh fails (browser blocks Google's hidden
// iframe), retry once on the user's next interaction instead of spamming popups.
let refreshTimer = null, gestureArmed = false;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (!accessToken) return;
  refreshTimer = setTimeout(silentRefresh, Math.max(30000, tokenExp - Date.now() - 5 * 60000));
}
// silent token fetch that can't hang: GIS may open a popup with no user gesture
// and never call back — cap the wait so callers fail fast instead of stalling.
function silentToken() {
  return Promise.race([getToken(''), new Promise((_, rej) => setTimeout(() => rej(new Error('silent auth timeout')), 20000))]);
}
async function silentRefresh() {
  try { await silentToken(); emit(); scheduleRefresh(); }
  catch (e) { armGestureRetry(); }
}
function armGestureRetry() {
  if (gestureArmed || !getState().settings?.driveConnected) return;
  gestureArmed = true;
  const h = () => { removeEventListener('pointerdown', h); removeEventListener('keydown', h); gestureArmed = false; silentRefresh(); };
  addEventListener('pointerdown', h); addEventListener('keydown', h);
}

async function api(path, opts = {}, retry = true) {
  if (Date.now() > tokenExp) { accessToken = null; await silentToken(); }
  const r = await fetch('https://www.googleapis.com/drive/v3/' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + accessToken, ...(opts.headers || {}) },
  });
  if (r.status === 401 && retry) { accessToken = null; await silentToken(); return api(path, opts, false); }
  if (!r.ok) throw new Error('Drive API ' + r.status);
  return r.status === 204 ? null : r.json();
}

async function findByName(name, parent) {
  const q = "name='" + name + "' and trashed=false" + (parent ? " and '" + parent + "' in parents" : '');
  const j = await api('files?q=' + encodeURIComponent(q) + '&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=1');
  return j.files?.[0] || null;
}

// find or create the Healthnosis folder
async function ensureFolder() {
  if (folderId) return folderId;
  let f = await findByName(FOLDER_NAME, null);
  if (!f) {
    // pre-rebrand folder — rename it in place so existing backups carry over
    const old = await findByName(OLD_FOLDER_NAME, null);
    if (old && (await api('files/' + old.id + '?fields=mimeType')).mimeType === 'application/vnd.google-apps.folder') {
      await api('files/' + old.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER_NAME }) }).catch(() => {});
      f = old;
    }
  }
  if (f && (await api('files/' + f.id + '?fields=mimeType')).mimeType === 'application/vnd.google-apps.folder') {
    folderId = f.id;
  } else {
    const meta = await api('files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    });
    folderId = meta.id;
  }
  return folderId;
}

// create-or-update a file inside the folder; caches ids for the session
async function putChild(name, body, mime) {
  await ensureFolder();
  let id = childIds[name];
  if (!id) {
    const f = await findByName(name, folderId);
    id = f ? f.id : null;
    if (id) childIds[name] = id;
  }
  if (id) {
    await api('files/' + id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': mime }, body });
    return;
  }
  const meta = await api('files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parents: [folderId], mimeType: mime }),
  });
  childIds[name] = meta.id;
  await api('files/' + meta.id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': mime }, body });
}

/* ---------- export builders ---------- */
const csvCell = v => {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
function toCSV(rows) {
  rows = rows || [];
  if (!rows.length) return '';
  const keys = [...new Set(rows.flatMap(r => Object.keys(r || {})))];
  return [keys.join(','), ...rows.map(r => keys.map(k => csvCell(r[k])).join(','))].join('\n');
}

function activityLog(S) {
  const rows = [];
  const push = (d, ts, type, detail) => { if (d || ts) rows.push({ time: ts || (d ? d + ' 00:00' : ''), type, detail }); };
  for (const e of S.log || []) push(e.d, e.ts, 'check-in', [e.pain != null ? 'pain ' + e.pain : null, e.r, e.n].filter(Boolean).join(' | '));
  for (const v of S.vitals || []) push(v.d, v.ts, 'vital', (v.type || '') + ': ' + (v.type === 'bp' ? v.sys + '/' + v.dia : v.val));
  for (const h of S.hr || []) push(h.d, h.ts, 'heart-rate', h.bpm + ' bpm' + (h.m ? ' (' + h.m + ')' : ''));
  for (const s of S.scans || []) push(s.d, s.ts, 'face-scan', 'wellness score ' + s.score);
  for (const t of S.tests || []) push(t.d, t.ts, 'screener', (t.name || '') + ' ' + (t.score ?? ''));
  for (const f of S.foods || []) push(f.d, f.ts, 'food', (f.name || '') + ' ~' + Math.round(f.kcal || 0) + ' kcal');
  for (const d of S.docs || []) push(d.d, d.ts, 'document', d.name || '');
  for (const a of S.alerts || []) push(a.d, a.ts, 'alert', a.text || a.title || '');
  for (const w of S.waterLog || []) push(w.d, w.ts, 'water', w.n + ' glasses');
  for (const c of S.conds || []) push(c.d, c.ts, 'condition', c.name || '');
  for (const a of S.appts || []) push(null, null, 'appointment', (a.dt || '') + ' ' + (a.title || ''));
  for (const m of S.meds || []) push(null, null, 'medication', m.name || '');
  for (const m of S.assistant || []) push(null, m.ts, 'assistant', String(m.q || m.text || m.a || '').slice(0, 160));
  for (const j of S.journal || []) push(j.d, j.ts, 'journal', String(j.text || j.body || '').slice(0, 160));
  rows.sort((a, b) => String(a.time).localeCompare(String(b.time)));
  return rows;
}

function driveExports() {
  const S = getState();
  const files = [];
  const J = (name, obj) => files.push([name, JSON.stringify(obj, null, 1), 'application/json']);
  const C = (name, rows) => files.push([name + '.csv', toCSV(rows), 'text/csv']);
  J('profile.json', { profile: S.profile || {}, account: S.user || {} });
  J('settings.json', S.settings || {});
  C('checkins', S.log);
  C('vitals', S.vitals);
  C('heart-rate', S.hr);
  C('face-scans', S.scans);
  C('psych-screeners', S.tests);
  C('foods', S.foods);
  C('documents', S.docs);
  C('alerts', S.alerts);
  C('water', [...(S.waterLog || []), ...(S.water ? [S.water] : [])]);
  C('assistant-chats', S.assistant);
  J('ai-memory.json', S.aiMemory || {});
  J('medications.json', S.meds || []);
  C('appointments', S.appts);
  J('conditions.json', S.conds || []);
  J('surgery.json', S.surg || {});
  J('journal.json', S.journal || []);
  C('activity-log', activityLog(S));
  files.push(['README.txt',
    'Healthnosis Drive backup\n' +
    '==========================\n\n' +
    'This folder is a complete portable copy of a Healthnosis account.\n' +
    'It was created automatically by the app — you can read every file directly,\n' +
    'and it survives even if the app account is deleted.\n\n' +
    'backup.json       full app state — used to restore into a fresh account\n' +
    '*.csv / *.json    the same data split into readable per-feature files\n' +
    'activity-log.csv  every event (check-ins, vitals, scans, meals, alerts…) in time order\n\n' +
    'Exported: ' + new Date().toISOString() + '\n' +
    'Account: ' + (driveEmail || 'unknown') + '\n',
    'text/plain']);
  return files;
}

function backupPayload() {
  const S = getState();
  const data = { ...S };
  delete data._pushSig; delete data._reminded;
  return JSON.stringify({ app: 'healthnosis', v: 2, ts: Date.now(), email: driveEmail, data });
}

// locate the backup.json used for restore: folder child first, legacy root file second
async function findBackupFile() {
  let f = await findByName(FOLDER_NAME, null);
  if (!f) f = await findByName(OLD_FOLDER_NAME, null);
  if (f) {
    const mf = await api('files/' + f.id + '?fields=mimeType');
    if (mf.mimeType === 'application/vnd.google-apps.folder') {
      folderId = f.id;
      const b = await findByName(BACKUP_NAME, folderId);
      if (b) return b;
    }
  }
  if (!legacyId) {
    const l = await findByName(LEGACY_NAME, null);
    legacyId = l ? l.id : null;
  }
  return legacyId ? { id: legacyId } : null;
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
  await ensureFolder();
  // full state snapshot (restore source)
  await putChild(BACKUP_NAME, backupPayload(), 'application/json');
  // readable per-feature exports + merged activity log
  for (const [name, body, mime] of driveExports()) {
    try { await putChild(name, body, mime); } catch (e) { /* one bad file shouldn't kill the backup */ }
  }
  // trash the old single-file backup if it exists — folder layout replaces it
  try {
    if (!legacyId) { const l = await findByName(LEGACY_NAME, null); legacyId = l ? l.id : null; }
    if (legacyId) { await api('files/' + legacyId, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); legacyId = null; }
  } catch (e) {}
  setState(s => ({ settings: { ...s.settings, driveLastBackup: Date.now() } }));
  emit();
  return true;
}

export async function checkRemoteBackup() {
  if (!accessToken) return null;
  const f = await findBackupFile();
  if (!f) return null;
  const meta = await api('files/' + f.id + '?fields=modifiedTime,size');
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?alt=media', { headers: { Authorization: 'Bearer ' + accessToken } });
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

// silent reconnect on app start (prompt:'' works while consent is valid).
// Caller should invoke inside a user gesture — GIS may need a popup for consent.
export async function initDrive() {
  const S = getState();
  if (!driveReady() || !S.settings?.driveConnected) return;
  try {
    await loadGIS();
    await silentRefresh();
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
