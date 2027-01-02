import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { onAuthStateChanged } from 'firebase/auth';
import App from './App';
import { auth, FB_ENABLED } from './firebase';
import { bindUser, localMode, getState } from './store';
import { ensurePush, syncPush } from './push';
import { initDrive, autoBackupTick, driveConnected, checkRemoteBackup, restoreBackup, warmDrive } from './drive';
import './styles.css';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-logo">MH</div>
      <div className="splash-bar"><i /></div>
      <small>MaHaHealthHub</small>
    </div>
  );
}

function Gate() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!FB_ENABLED) { localMode(); setReady(true); return; }
    return onAuthStateChanged(auth, u => {
      if (u) {
        localStorage.removeItem('onLocal');
        setUser(u); bindUser(u); ensurePush();
      } else if (localStorage.getItem('onLocal')) {
        localMode(); setUser({ uid: 'local', isLocal: true });
      } else {
        location.replace('/login.html');
        return;
      }
      // populate S.user with profile
      import('./store').then(m => m.pull && m.pull());
      setReady(true);
      // Drive backup: silent reconnect + offer restore if cloud copy is newer.
      // Wait for the first user gesture — GIS opens a popup for consent and
      // browsers block popups that aren't triggered by a click/keypress.
      const onGesture = fn => {
        const h = () => { removeEventListener('pointerdown', h); removeEventListener('keydown', h); fn(); };
        addEventListener('pointerdown', h); addEventListener('keydown', h);
      };
      onGesture(() => initDrive().then(async () => {
        if (!driveConnected()) return;
        try {
          const remote = await checkRemoteBackup();
          if (remote && remote.ts && remote.ts > (getState()._cts || 0) + 30000) {
            if (confirm('Found a newer MaHaHealthHub backup in your Google Drive (' + new Date(remote.ts).toLocaleString() + '). Restore it to this device?')) await restoreBackup();
          }
        } catch (e) {}
      }));
    });
  }, []);

  if (!ready) return <Splash />;
  return <App />;
}

// daily reminder + timed alerts ticker
setInterval(() => {
  const S = getState();
  if (S.settings?.notify === false || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date(), key = now.toLocaleDateString('en-CA') + now.getHours() + ':' + now.getMinutes();
  if (now.getHours() === 9 && now.getMinutes() === 0 && !S._reminded && (S.docs || []).length) {
    S._reminded = key; localStorage.setItem('on1', JSON.stringify(S));
    try { new Notification('MaHaHealthHub', { body: 'How are you feeling today? Open Insights for a quick check.', icon: '/icon.svg' }); } catch (e) {}
  }
  for (const a of S.alerts || []) if (a.on !== false && a.time) {
    const [h, m] = a.time.split(':').map(Number);
    if (now.getHours() === h && now.getMinutes() === m && a._last !== key) {
      a._last = key; localStorage.setItem('on1', JSON.stringify(S));
      try { new Notification('MaHaHealthHub alert: ' + a.label, { body: a.text.slice(0, 140), icon: '/icon.svg' }); } catch (e) {}
    }
  }
  // keep the push worker's schedule in sync when alert times change
  const sig = JSON.stringify([(S.alerts || []).filter(a => a.on !== false && a.time).map(a => a.time + a.label),
    (S.meds || []).flatMap(m => (m.times || []).map(t => t + m.name)),
    (S.appts || []).map(a => a.dt + a.title),
    S.settings?.notify !== false ? S.settings?.checkinTime || '09:00' : null]);
  if (sig !== S._pushSig) { S._pushSig = sig; syncPush(); }
}, 30000);

// auto-backup to Google Drive every 60s when connected and data changed
setInterval(() => { autoBackupTick().catch(() => {}); }, 60000);

// PWA — root SW only; drop the legacy /app/sw.js if an old install left it registered
if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => {
      const urls = [r.active, r.installing, r.waiting].filter(Boolean).map(x => x.scriptURL);
      if (urls.length && !urls.includes(location.origin + '/sw.js')) r.unregister();
    })).catch(() => {});
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
// warm the Google Identity script so the Drive consent popup stays inside the click gesture
addEventListener('load', () => warmDrive());

createRoot(document.getElementById('root')).render(<Gate />);
