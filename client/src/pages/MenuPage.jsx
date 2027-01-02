import { useRef, useState, useEffect } from 'react';
import { User, RefreshCw, Bell, Download, Upload, Trash2, ExternalLink, LogOut, Smartphone, Sparkles, FileText, Plus } from 'lucide-react';
import { useStore, mutate, push, cloudUser, today } from '../store';
import { auth, db, FB_ENABLED } from '../firebase';
import { signOut } from 'firebase/auth';
import { ref, remove } from 'firebase/database';
import { Card } from '../components/ui';
import { analyzeText, rebuildAutoAlerts, allFindings } from '../analyze';
import { ensurePush, syncPush, removePush } from '../push';
import { AI_PROVIDERS, getAiKeys, setAiKey } from '../ai';
import { driveReady, driveConnected, driveInfo, onDriveChange, connectDrive, backupNow, checkRemoteBackup, restoreBackup } from '../drive';

const DEMO = [
  { name: '(demo) Discharge summary.txt', text: `DISCHARGE SUMMARY — General Hospital. Patient: 58-year-old with type 2 diabetes mellitus, hypertension and high cholesterol. Current medications: Metformin 500 mg twice daily with food, Lisinopril 10 mg every morning, Atorvastatin 20 mg at night, Omeprazole 20 mg before breakfast for acid reflux. Advise: check blood sugar daily, avoid NSAIDs such as ibuprofen, attend BP monitoring clinic in 2 weeks, seek urgent care for chest pain or very high fever.` },
  { name: '(demo) Prescription photo.txt', text: `Rx: Sertraline 50 mg once daily for anxiety. Salbutamol inhaler 2 puffs as needed for asthma. Furosemide 40 mg each morning — water tablet. Review in 4 weeks.` },
];
function loadDemo() {
  const docs = DEMO.map((d, i) => ({
    id: 'demo' + i + Date.now(), name: d.name, size: d.text.length, date: today(),
    text: d.text, a: analyzeText(d.text), analyzed: today(), research: {},
  }));
  mutate(s => {
    const all = [...docs, ...(s.docs || [])];
    return { docs: all, alerts: [...rebuildAutoAlerts(all), ...(s.alerts || []).filter(a => a.kind !== 'auto')] };
  });
}

function DriveCard() {
  const S = useStore();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => onDriveChange(() => setTick(t => t + 1)), []);
  const live = driveConnected(), email = driveInfo().email || S.settings?.driveEmail || '';
  const flagged = !!S.settings?.driveConnected;

  async function connect() {
    setBusy(true); setMsg('');
    try {
      const em = await connectDrive();
      setMsg('Connected' + (em ? ' as ' + em : '') + ' — your data now backs up to Google Drive automatically.');
      try {
        const remote = await checkRemoteBackup();
        if (remote && remote.ts && remote.ts > Date.now() - 864e5) await backupNow();
      } catch (e) {}
    } catch (e) { setMsg(e.message || 'Could not connect to Google Drive.'); }
    setBusy(false); setTick(t => t + 1);
  }
  async function doBackup() {
    setBusy(true); setMsg('');
    try { await backupNow(); setMsg('Backup saved to your Google Drive just now.'); }
    catch (e) { setMsg('Backup failed: ' + (e.message || e)); }
    setBusy(false);
  }
  async function doRestore() {
    setBusy(true); setMsg('');
    try {
      const remote = await checkRemoteBackup();
      if (!remote || !remote.data) { setMsg('No backup found in your Drive yet.'); setBusy(false); return; }
      const when = new Date(remote.ts || 0).toLocaleString();
      if (!confirm('Restore the Drive backup from ' + when + '? This replaces the data on this device.')) { setBusy(false); return; }
      await restoreBackup();
    } catch (e) { setMsg('Restore failed: ' + (e.message || e)); setBusy(false); }
  }

  return (
    <Card title="Google Drive backup" sub="your data lives in YOUR Drive — restores on any device you sign into">
      {!driveReady() ? (
        <p className="muted">Drive backup isn't configured on this build yet — the developer needs to add a Google OAuth client ID. Everything still syncs via Firebase when you're logged in.</p>
      ) : (
        <>
          <p className="muted" style={{ fontSize: '.85rem' }}>
            {live ? <>Connected{email ? ' as ' + email : ''} — backups run automatically.</> : flagged ? 'Was connected before — tap reconnect (Google tokens expire).' : 'Connect once — MaHaHealthHub saves a MaHaHealthHub-Backup.json file to your Drive and keeps it updated.'}
          </p>
          {S.settings?.driveLastBackup && <p className="muted" style={{ fontSize: '.78rem' }}>Last backup: {new Date(S.settings.driveLastBackup).toLocaleString()}</p>}
          <div className="row-gap">
            {!live && <button className="btn primary" onClick={connect} disabled={busy}>{busy ? 'Working…' : 'Connect Google Drive'}</button>}
            {live && <>
              <button className="btn" onClick={doBackup} disabled={busy}>Backup now</button>
              <button className="btn ghost" onClick={doRestore} disabled={busy}>Restore from Drive</button>
            </>}
          </div>
          {msg && <p className="muted" style={{ marginTop: 8 }}>{msg}</p>}
          <p className="muted" style={{ fontSize: '.76rem', marginTop: 8 }}>Only the file MaHaHealthHub-Backup.json is touched — the app cannot see anything else in your Drive. Re-login on any device → reconnect Drive → Restore, and everything comes back.</p>
        </>
      )}
    </Card>
  );
}

function NotifStatus() {
  const [perm, setPerm] = useState('default');
  const pushed = useRef(false);
  const supported = 'Notification' in window;
  useEffect(() => {
    const tick = () => {
      setPerm(supported ? Notification.permission : 'unsupported');
      if (supported && Notification.permission === 'granted' && !pushed.current) {
        pushed.current = true;
        ensurePush();
      }
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => clearInterval(id);
  }, [supported]);
  const ask = async () => {
    if (Notification.permission === 'default') await Notification.requestPermission();
    setPerm(Notification.permission);
    if (Notification.permission === 'granted') ensurePush();
  };
  if (!supported) return <p className="muted" style={{ marginTop: 10 }}>This browser doesn't support notifications — try Chrome, Edge or Safari (iOS: add to home screen first).</p>;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="row-gap" style={{ alignItems: 'center' }}>
        <span className={'pill ' + (perm === 'granted' ? 'ok' : perm === 'denied' ? 'warn' : 'info')}>
          {perm === 'granted' ? 'Notifications allowed' : perm === 'denied' ? 'Notifications blocked' : 'Not asked yet'}
        </span>
        {perm !== 'granted' && <button className="btn sm" onClick={ask}>{perm === 'denied' ? 'Check again' : 'Turn on notifications'}</button>}
      </div>
      {perm === 'denied' && (
        <div className="alert-banner" style={{ marginTop: 10 }}>
          <p><b>Your browser blocked notifications.</b> It won't ask again — enable them manually:</p>
          <ul style={{ margin: '6px 0 0 18px', fontSize: '.85rem' }}>
            <li><b>Android (Chrome):</b> tap the lock/tune icon left of the address bar → Permissions → Notifications → Allow. Or: Chrome menu ⋮ → Site settings → Notifications.</li>
            <li><b>iPhone (Safari):</b> Settings → Notifications → MaHaHealthHub → Allow. If installed to home screen, use Settings → MaHaHealthHub.</li>
            <li><b>Windows (Chrome/Edge):</b> click the lock icon in the address bar → Site settings → Notifications → Allow.</li>
            <li><b>Mac:</b> System Settings → Notifications → find the browser → allow.</li>
          </ul>
          <p style={{ marginBottom: 0 }}>After enabling, tap <b>Check again</b> above — push reminders will start working.</p>
        </div>
      )}
    </div>
  );
}

function AiSettings() {
  const [keys, setKeys] = useState(getAiKeys());
  const [open, setOpen] = useState(false);
  const ready = AI_PROVIDERS.filter(p => !p.key || keys[p.id]);
  return (
    <div style={{ marginTop: 12 }}>
      <div className="row-gap" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <span className={'pill ' + (ready.length > 1 ? 'ok' : 'info')}>
          {ready.length} AI provider{ready.length === 1 ? '' : 's'} ready{keys && Object.keys(keys).length ? ' · ' + Object.keys(keys).length + ' key' + (Object.keys(keys).length > 1 ? 's' : '') + ' added' : ''}
        </span>
        <button className="btn sm ghost" onClick={() => setOpen(o => !o)}>{open ? 'Hide providers' : 'Add your own keys (BYOK)'}</button>
      </div>
      <p className="muted" style={{ fontSize: '.78rem', marginTop: 6 }}>Works out of the box with the built-in free provider. Add free keys from Groq, Gemini, OpenRouter etc. for faster/better answers — the app tries each in order and fails over automatically. Keys stay on this device only, never synced.</p>
      {open && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {AI_PROVIDERS.map(p => (
            <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
              <div className="row-gap" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <b style={{ fontSize: '.88rem' }}>{p.name}</b>
                <span className="muted" style={{ fontSize: '.74rem' }}>{p.note}</span>
              </div>
              {p.key ? (
                <div className="row-gap" style={{ marginTop: 8 }}>
                  <input className="inp" type="password" placeholder="Paste free API key" value={keys[p.id] || ''}
                    onChange={e => { const v = e.target.value; setKeys(k => ({ ...k, [p.id]: v })); }}
                    onBlur={e => setAiKey(p.id, e.target.value)} />
                  {p.signup && <a className="btn sm ghost" href={p.signup} target="_blank" rel="noreferrer">Get free key ↗</a>}
                </div>
              ) : (
                <p className="muted" style={{ fontSize: '.76rem', margin: '6px 0 0' }}>Built-in — no key needed. Always used as the final fallback.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function doctorSummary() {
  const S = getStateSafe();
  const f = allFindings(S.docs || []);
  const lines = [
    'RECOVERYOS — DOCTOR SUMMARY', 'Generated: ' + new Date().toLocaleString(), '',
    'PATIENT', (S.user?.name || '') + (S.user?.username ? ' (@' + S.user.username + ')' : ''), '',
    'CONDITIONS FOUND IN DOCUMENTS', ...(f.conds.length ? f.conds.map(c => '- ' + c.n) : ['- none']),
    'SELF-DECLARED CONDITIONS', ...((S.conds || []).length ? S.conds.map(c => '- ' + c) : ['- none']), '',
    'LATEST VITALS',
    ...(['bp', 'weight', 'sugar'].map(t => {
      const v = (S.vitals || []).find(x => x.type === t);
      if (!v) return null;
      return '- ' + { bp: 'Blood pressure', weight: 'Weight', sugar: 'Blood sugar' }[t] + ': ' + (v.type === 'bp' ? v.sys + '/' + v.dia : v.val + (v.type === 'weight' ? ' kg' : ' mg/dL')) + ' (' + v.d + ')';
    }).filter(Boolean)), '',
    'MEDICATIONS',
    ...(S.meds || []).map(m => '- ' + m.name + (m.dose ? ' ' + m.dose : '') + (m.times?.length ? ' at ' + m.times.join(', ') : '')),
    ...(f.meds.length && !(S.meds || []).length ? f.meds.map(m => '- ' + m.n) : []), '',
    'ACTIVE ALERTS', ...(S.alerts || []).filter(a => a.on !== false).map(a => '- [' + a.sev + '] ' + a.text), '',
    'UPCOMING APPOINTMENTS', ...(S.appts || []).filter(a => a.dt >= today()).sort((a, b) => a.dt.localeCompare(b.dt)).map(a => '- ' + a.dt.replace('T', ' ') + ': ' + a.title), '',
    'RECENT CHECK-INS (last 7)', ...(S.journal || []).slice(0, 7).map(j => '- ' + j.d + ': pain ' + j.pain + '/10, mood ' + ['Rough','Okay','Good','Great'][j.mood] + ', energy ' + ['Drained','Low','Steady','Good','Energetic'][j.energy] + ', sleep ' + j.sleep + 'h' + (j.notes ? ' — ' + j.notes : '')),
    '', 'Prepared by MaHaHealthHub — personal recovery companion. Not medical advice.',
  ];
  const b = new Blob([lines.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b);
  a.download = 'recoveryos-summary-' + today() + '.txt'; a.click(); URL.revokeObjectURL(a.href);
}
function printSummary() {
  const S = getStateSafe();
  const f = allFindings(S.docs || []);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sec = (t, items) => '<h2>' + esc(t) + '</h2><ul>' + (items.length ? items.map(i => '<li>' + esc(i) + '</li>').join('') : '<li>none</li>') + '</ul>';
  const html = '<!doctype html><html><head><meta charset="utf-8"><title>MaHaHealthHub doctor summary</title><style>body{font:14px/1.5 system-ui;max-width:700px;margin:30px auto;color:#111}h1{font-size:1.3rem}h2{font-size:1rem;margin-top:20px;border-bottom:1px solid #ccc}li{margin:3px 0}</style></head><body>' +
    '<h1>MaHaHealthHub — Doctor Summary</h1><p>Generated ' + new Date().toLocaleString() + '</p>' +
    sec('Patient', [(S.user?.name || '') + (S.user?.username ? ' (@' + S.user.username + ')' : '')]) +
    sec('Conditions found in documents', f.conds.map(c => c.n)) +
    sec('Self-declared conditions', S.conds || []) +
    sec('Medications', (S.meds || []).map(m => m.name + (m.dose ? ' ' + m.dose : '') + (m.times?.length ? ' at ' + m.times.join(', ') : ''))) +
    sec('Active alerts', (S.alerts || []).filter(a => a.on !== false).map(a => '[' + a.sev + '] ' + a.text)) +
    sec('Upcoming appointments', (S.appts || []).filter(a => a.dt >= today()).sort((a, b) => a.dt.localeCompare(b.dt)).map(a => a.dt.replace('T', ' ') + ': ' + a.title)) +
    sec('Latest vitals', ['bp', 'weight', 'sugar'].map(t => { const v = (S.vitals || []).find(x => x.type === t); return v ? { bp: 'Blood pressure', weight: 'Weight', sugar: 'Blood sugar' }[t] + ': ' + (v.type === 'bp' ? v.sys + '/' + v.dia : v.val + (v.type === 'weight' ? ' kg' : ' mg/dL')) + ' (' + v.d + ')' : null; }).filter(Boolean)) +
    sec('Recent check-ins (last 7)', (S.journal || []).slice(0, 7).map(j => j.d + ': pain ' + j.pain + '/10, mood ' + ['Rough', 'Okay', 'Good', 'Great'][j.mood] + ', energy ' + ['Drained', 'Low', 'Steady', 'Good', 'Energetic'][j.energy] + ', sleep ' + j.sleep + 'h' + (j.notes ? ' — ' + j.notes : ''))) +
    '<p><small>Prepared by MaHaHealthHub — personal recovery companion. Not medical advice.</small></p></body></html>';
  const w = window.open('', '_blank');
  w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
}
function getStateSafe() { return JSON.parse(localStorage.getItem('on1') || '{}'); }

export default function MenuPage({ go }) {
  const S = useStore();
  const [syncMsg, setSyncMsg] = useState('');
  const [condInput, setCondInput] = useState('');
  const imp = useRef();
  const cu = cloudUser();
  const u = S.user || {};

  async function doSync() {
    setSyncMsg('Syncing…');
    try { await push(); setSyncMsg('Synced to cloud.'); }
    catch (e) { setSyncMsg('Sync failed: ' + e.message); }
  }
  function doExport() {
    const b = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = 'orangnight-backup-' + today() + '.json'; a.click(); URL.revokeObjectURL(a.href);
  }
  function doImport(f) {
    const r = new FileReader();
    r.onload = () => { try {
      const d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.docs)) throw 0;
      if (confirm('Replace all MaHaHealthHub data?')) { Object.keys(S).forEach(k => delete S[k]); Object.assign(S, d, { docs: d.docs || [], alerts: d.alerts || [] }); localStorage.setItem('on1', JSON.stringify(S)); location.reload(); }
    } catch (x) { alert('Not a valid backup.'); } };
    r.readAsText(f);
  }
  function addCond() {
    const name = condInput.trim();
    if (!name) return;
    mutate(s => ({ conds: [...new Set([...(s.conds || []), name])].slice(0, 30) }));
    setCondInput('');
  }
  async function doSignOut() {
    localStorage.removeItem('onLocal');
    if (FB_ENABLED && auth.currentUser) await signOut(auth);
    else location.href = '/login.html';
  }
  async function doWipe() {
    if (!window.__wipe) { window.__wipe = true; setSyncMsg('Tap again to erase EVERYTHING'); setTimeout(() => window.__wipe = false, 4000); return; }
    localStorage.removeItem('on1'); localStorage.removeItem('onLocal');
    const cu = cloudUser();
    if (cu && FB_ENABLED) remove(ref(db, 'users/' + cu.uid + '/orangnight')).catch(() => {});
    location.href = '/';
  }

  return (
    <div className="page">
      <div className="page-head"><h1 className="page-title">Menu</h1><p className="page-sub">Account, notifications, data and legal.</p></div>

      <Card title="Account">
        <div className="acct">
          <div className="acct-av"><User size={22} /></div>
          <div><b>{u.username ? '@' + u.username : u.name || 'Guest'}</b><small>{u.email || 'local mode'}{u.isLocal ? ' · no cloud' : ''}</small></div>
        </div>
        <div className="row-gap">
          {cu && <button className="btn" onClick={doSync}><RefreshCw size={15} /> Sync now</button>}
          <button className="btn ghost" onClick={doSignOut}><LogOut size={15} /> {cu ? 'Sign out' : 'Back to sign in'}</button>
        </div>
        {syncMsg && <p className="muted">{syncMsg}</p>}
      </Card>

      <DriveCard />

      <Card title="My conditions" sub="add conditions yourself — they personalise the diet plan, food ratings, prevention card and doctor summary even without documents">
        <div className="row-gap" style={{ marginTop: 0 }}>
          <input className="inp" style={{ flex: 1 }} placeholder="e.g. Type 2 diabetes, Hypertension, Asthma" value={condInput} onChange={e => setCondInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && addCond()} />
          <button className="btn" onClick={addCond} disabled={!condInput.trim()}><Plus size={15} /> Add</button>
        </div>
        {(S.conds || []).length > 0 && (
          <div className="chips">
            {(S.conds || []).map((c, i) => (
              <span key={i} className="pill info" style={{ cursor: 'pointer' }} onClick={() => mutate(s => ({ conds: (s.conds || []).filter((_, j) => j !== i) }))} title="tap to remove">{c} ×</span>
            ))}
          </div>
        )}
        <p className="muted" style={{ fontSize: '.8rem' }}>Conditions found in your documents appear automatically in Insights — these are additions you declare yourself.</p>
      </Card>

      <Card title="Notifications">
        <label className="switch-row">
          <input type="checkbox" checked={S.settings?.notify !== false} onChange={async e => {
            const on = e.target.checked;
            mutate(s => ({ settings: { ...s.settings, notify: on } }));
            if (on) {
              if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
              ensurePush();
            } else removePush();
          }} />
          <span><Bell size={15} /> Daily check-in reminder &amp; alert times</span>
        </label>
        <NotifStatus />
        <label className="muted" style={{ display: 'block', marginTop: 10 }}>
          Daily check-in time
          <input className="inp" type="time" style={{ maxWidth: 140 }} value={S.settings?.checkinTime || '09:00'}
            onChange={e => { mutate(s => ({ settings: { ...s.settings, checkinTime: e.target.value } })); syncPush(); }} />
        </label>
        <label className="muted" style={{ display: 'block', marginTop: 10 }}>
          Water reminder times (optional, up to 4)
          <div className="chips" style={{ marginTop: 6 }}>
            {[0, 1, 2, 3].map(i => (
              <input key={i} className="inp" type="time" style={{ width: 110, margin: 0 }}
                value={(S.settings?.waterTimes || [])[i] || ''}
                onChange={e => {
                  const wt = [...(S.settings?.waterTimes || ['', '', '', ''])];
                  wt[i] = e.target.value;
                  mutate(s => ({ settings: { ...s.settings, waterTimes: wt } }));
                  syncPush();
                }} />
            ))}
          </div>
        </label>
        <p className="muted">In-app reminders work while the app is open; cloud push alerts reach your phone even when it's closed (requires the push worker to be deployed). Requires notification permission.</p>
      </Card>

      <Card title="AI assistant" sub="powers myth checks, symptom assessment, Q&A and meal plans">
        <AiSettings />
      </Card>

      <Card title="Your data">
        <p className="muted">{(S.docs || []).length} documents · {(S.alerts || []).length} alerts · stored locally{cu ? ' + synced to your private cloud node' : ''}.</p>
        <div className="row-gap">
          <button className="btn ghost" onClick={doExport}><Download size={15} /> Download backup</button>
          <button className="btn ghost" onClick={() => imp.current.click()}><Upload size={15} /> Restore</button>
          <button className="btn ghost" onClick={loadDemo}><Sparkles size={15} /> Load demo data</button>
          <input ref={imp} type="file" hidden accept=".json" onChange={e => { if (e.target.files[0]) doImport(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <p className="muted">Demo data adds two sample analysed documents so you can see every panel populated. Delete them anytime from Documents.</p>
        <p className="muted">Documents store extracted text only — original files are not kept.</p>
        <div className="alert-list" style={{ marginTop: 10 }}>
          {[
            ['Documents', (S.docs || []).length + ' files — extracted text + findings'],
            ['Journal & check-ins', (S.journal || []).length + ' entries'],
            ['Face scans', (S.scans || []).length + ' — metrics only, photos never stored'],
            ['Psych tests', (S.tests || []).length + ' results'],
            ['Medicines & appointments', (S.meds || []).length + ' meds · ' + (S.appts || []).length + ' appointments'],
            ['Food log', (S.foods || []).length + ' entries'],
            ['Surgery tracker', S.sx?.p ? 'active — ' + (S.sx.log || []).length + ' check-ins · ' + (S.sx.ph || []).length + ' wound photos (compressed, stored on this device' + (cu ? ' + synced' : '') + ')' : 'not set up'],
            ['Alerts', (S.alerts || []).length + ' rules'],
          ].map(([k, v]) => (
            <div className="log-line" key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><b style={{ fontWeight: 500 }}>{k}</b><span className="muted" style={{ textAlign: 'right' }}>{v}</span></div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: '.8rem' }}>Everything lives in this browser's local storage{cu ? ' and syncs to your private node in Firebase (users/' + (cu.uid || 'you') + ')' : ''}. Download a backup anytime — it contains all of the above.</p>
        <div className="row-gap" style={{ marginTop: 10 }}>
          <button className="btn ghost" onClick={doctorSummary}><FileText size={15} /> Doctor summary (.txt)</button>
          <button className="btn ghost" onClick={printSummary}><FileText size={15} /> Print / PDF</button>
        </div>
      </Card>

      <Card title="Install app">
        <p className="muted">Install MaHaHealthHub for fullscreen use and reliable reminders.</p>
        <p className="muted">Android/Chrome: browser menu → Install app. iPhone/iPad: Share → Add to Home Screen.</p>
      </Card>

      <Card title="Legal">
        {go && <button className="link-line" style={{ display: 'block', background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }} onClick={() => go('guide')}>User guide — every tool explained</button>}
        <a className="link-line" href="/download.html" target="_blank">Get the app — Android, iOS, Windows <ExternalLink size={13} /></a>
        <a className="link-line" href="/legal.html" target="_blank" style={{ marginTop: 8 }}>Terms of use · Privacy · Medical disclaimer <ExternalLink size={13} /></a>
        <a className="link-line" href="/selftest.html" target="_blank" style={{ marginTop: 8, display: 'inline-flex' }}>System self-test <ExternalLink size={13} /></a>
      </Card>

      <Card title="Danger zone" className="danger-zone">
        <button className="btn danger" onClick={doWipe}><Trash2 size={15} /> Erase ALL data</button>
        {syncMsg && <p className="err-text">{syncMsg}</p>}
      </Card>
    </div>
  );
}
