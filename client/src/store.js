// Tiny external store backed by localStorage + optional RTDB sync.
import { useSyncExternalStore } from 'react';
import { ref, set, get } from 'firebase/database';
import { db, FB_ENABLED } from './firebase';

const KEY = 'on1';
let S = { docs: [], alerts: [], profile: {}, settings: { notify: true }, log: [], user: null, _cts: 0, journal: [], meds: [], appts: [], scans: [], tests: [], vitals: [], water: null, waterLog: [], conds: [] };
try { S = Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}

const listeners = new Set();
let syncTimer = null;

export function getState() { return S; }
export function setState(patch) {
  S = { ...S, ...(typeof patch === 'function' ? patch(S) : patch) };
  persist();
  listeners.forEach(l => l());
}
export function mutate(fn) {
  const next = fn(S);
  if (next !== undefined) S = { ...S, ...next };
  persist();
  listeners.forEach(l => l());
}
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  scheduleSync();
}
export function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }
export function useStore() { return useSyncExternalStore(subscribe, getState); }

// ---- cloud sync (only for real signed-in users) ----
let currentUser = null;
export function bindUser(user) {
  currentUser = user;
  if (user && user.uid !== 'local') pull();
}
export async function pull() {
  if (!currentUser || !FB_ENABLED) return;
  try {
    const snap = await get(ref(db, 'users/' + currentUser.uid + '/orangnight'));
    const v = snap.val();
    if (v && v.data && (v.ts || 0) >= (S._cts || 0)) {
      S = { ...S, ...v.data, docs: v.data.docs || [], alerts: v.data.alerts || [] };
      S._cts = v.ts || 0;
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
      listeners.forEach(l => l());
    }
  } catch (e) {}
  try {
    const p = await get(ref(db, 'users/' + currentUser.uid + '/profile'));
    if (p.exists()) { S.user = p.val(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} listeners.forEach(l => l()); }
  } catch (e) {}
}
export async function push() {
  if (!currentUser || !FB_ENABLED || currentUser.uid === 'local') return false;
  await set(ref(db, 'users/' + currentUser.uid + '/orangnight'), { data: S, ts: Date.now() });
  S._cts = Date.now();
  return true;
}
function scheduleSync() {
  if (!currentUser || currentUser.uid === 'local' || !FB_ENABLED) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => push().catch(() => {}), 4000);
}

export const today = () => new Date().toLocaleDateString('en-CA');
export const uid = () => (currentUser && currentUser.uid) || 'local';
export function localMode() {
  currentUser = { uid: 'local', email: 'local@device', isLocal: true };
}
export function cloudUser() { return currentUser && !currentUser.isLocal ? currentUser : null; }
