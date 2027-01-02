// Web Push subscription + sync to the MaHaHealthHub push worker.
// Requires: Firebase Auth (for ID token), Notification permission granted,
// service worker registered, and a deployed worker URL below.
import { auth, FB_ENABLED } from './firebase';
import { getState } from './store';

// ---- CONFIG -------------------------------------------------------------
// Paste your deployed worker URL here after `wrangler deploy`.
export const WORKER_URL = 'https://recoveryos-push.warnightog-thunderbound.workers.dev';
export const VAPID_PUBLIC = 'BB9KbxddR3cAd3RN9YNBPHG7t58KoqQ4uwUO3jCfzXPErUGGu2zFUvgqXIPY2jbHc3jY27UYQBTXjjImQMhGND8';
// -------------------------------------------------------------------------

const b64uToUint8 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

function pushSupported() {
  return FB_ENABLED && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function post(path, body) {
  const user = auth.currentUser;
  if (!user) return false;
  const token = await user.getIdToken();
  try {
    const r = await fetch(WORKER_URL + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
    return r.ok;
  } catch (e) { return false; }
}

// Called once after login / when permission is granted.
export async function ensurePush() {
  if (!pushSupported() || Notification.permission !== 'granted' || WORKER_URL.includes('YOUR-SUBDOMAIN')) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToUint8(VAPID_PUBLIC) });
    }
    return syncPush();
  } catch (e) { return false; }
}

// Push current alert times + check-in time to the worker. Safe to call often.
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== 'granted' || WORKER_URL.includes('YOUR-SUBDOMAIN')) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return ensurePush();
    const S = getState();
    const times = [
      ...(S.alerts || []).filter(a => a.on !== false && a.time)
        .map(a => ({ t: a.time, label: a.label || 'Reminder' })),
      ...(S.meds || []).flatMap(m => (m.times || []).map(t => ({ t, label: 'Med: ' + m.name + (m.dose ? ' ' + m.dose : '') }))),
      ...(S.settings?.waterTimes || []).filter(Boolean).map(t => ({ t, label: 'Time for water' })),
    ];
    const checkin = S.settings?.notify !== false ? { t: S.settings?.checkinTime || '09:00' } : null;
    const events = (S.appts || [])
      .map(a => { const [d, t] = (a.dt || '').split('T'); return d && t ? { d, t, label: a.title || 'Appointment' } : null; })
      .filter(Boolean);
    return await post('/subscribe', {
      subscription: sub.toJSON(),
      times, checkin, events,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
  } catch (e) { return false; }
}

export async function removePush() {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await post('/unsubscribe', {}); await sub.unsubscribe(); }
  } catch (e) {}
}
