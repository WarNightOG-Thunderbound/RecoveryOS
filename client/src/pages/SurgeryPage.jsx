import { useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Camera, CheckCircle2, ChevronRight, HeartPulse, Pill, Trash2, Video } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { Card, Pill as Tag } from '../components/ui';
import { OPS, ANGLES, MILESTONES, isHeart, opOf, dayNum, todayStr, lines, RED_WORDS, AMB_WORDS } from '../surgdata';
import { drugName, lookupDrug, interactions, timing } from '../meds';
import { classifyWound } from '../woundmodel';
import { ppgEngineHR, fusePulse } from '../ppg';

const empty = () => ({ p: null, log: [], hr: [], ph: [], rx: [] });
const sevOf = r => r.startsWith('Get') ? 'urgent' : r.startsWith('Call') ? 'warn' : 'info';

/* ---------- pulse measurement (rPPG, ported) ---------- */
function measurePulse(video, onProgress, onDone) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  const a = [], live = !!video.srcObject;
  c.width = c.height = 40;
  let t0 = null, last = -1, alive = true;
  const cleanup = () => { alive = false; };
  const tick = () => {
    if (!alive) return;
    const now = live ? performance.now() / 1000 : video.currentTime;
    if (t0 === null) t0 = now;
    if (now !== last && video.videoWidth) {
      last = now;
      x.drawImage(video, video.videoWidth / 4, video.videoHeight / 4, video.videoWidth / 2, video.videoHeight / 2, 0, 0, 40, 40);
      const d = x.getImageData(0, 0, 40, 40).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      a.push({ t: now - t0, r: r / 1600, g: g / 1600, b: b / 1600 });
      onProgress(Math.round(now - t0));
    }
    if (now - t0 < 30 && !video.ended) requestAnimationFrame(tick);
    else { cleanup(); onDone(a); }
  };
  tick();
  return cleanup;
}
function pulseResult(a) {
  const bad = w => ({ err: w });
  if (a.length < 150 || a.filter(s => s.r > 60 && s.r > s.g * 1.5).length < a.length * 0.8)
    return bad('Signal too weak to give a result. Cover the camera and flash fully with a light fingertip, keep still for 30 seconds and try again. If you feel unwell, contact a doctor now.');
  const dur = a[a.length - 1].t;
  if (dur < 12) return bad('Recording too short (' + Math.round(dur) + ' s). Hold for 30 seconds.');
  const fs = (a.length - 1) / dur, ma = (x, k) => { k = Math.max(1, Math.round(k)); const h = k >> 1, c = [0]; x.forEach(v => c.push(c[c.length - 1] + v)); return x.map((_, i) => { const lo = Math.max(0, i - h), hi = Math.min(x.length, i + h + 1); return (c[hi] - c[lo]) / (hi - lo); }); };
  const r = a.map(q => q.r), f1 = ma(r, fs / 3.3), f2 = ma(r, fs / 0.7), from = a.findIndex(q => q.t >= 2);
  const s = r.map((_, i) => f1[i] - f2[i]).slice(from), n = s.length;
  const mean = s.reduce((p, q) => p + q, 0) / n, sd = Math.sqrt(s.reduce((p, q) => p + (q - mean) ** 2, 0) / n);
  const pw = [];
  for (let hz = 0.7; hz <= 3.3; hz += 0.02) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const v = (s[i] - mean) * (0.5 - 0.5 * Math.cos(6.283 * i / (n - 1))); re += v * Math.cos(6.283 * hz * i / fs); im += v * Math.sin(6.283 * hz * i / fs); } pw.push([hz, re * re + im * im]); }
  const med = pw.map(p => p[1]).sort((x, y) => x - y)[pw.length >> 1], top = pw.reduce((p, q) => q[1] > p[1] ? q : p), ratio = Math.sqrt(top[1] / med), bpmS = top[0] * 60, pk = [];
  for (let i = 2; i < n - 2; i++) if (s[i] > 0 && s[i] >= s[i - 1] && s[i] > s[i + 1] && s[i] >= sd * 0.3 && (!pk.length || (i - pk[pk.length - 1]) / fs > 0.4)) pk.push(i);
  const iv = pk.slice(1).map((p, i) => (p - pk[i]) / fs), m = [...iv].sort((x, y) => x - y)[iv.length >> 1];
  if (ratio < 4 || iv.length < 6) return bad('Signal too noisy to count your pulse.');
  if (Math.abs(60 / m - bpmS) / bpmS > 0.15) return bad('Two ways of counting your pulse disagreed, so no number is shown.');
  const bpm = Math.round(bpmS), mu = iv.reduce((p, q) => p + q, 0) / iv.length, cv = Math.sqrt(iv.reduce((p, q) => p + (q - mu) ** 2, 0) / iv.length) / mu;
  const rhythm = dur >= 20 && ratio >= 6 && Math.abs(pk.length / (n / fs * bpmS / 60) - 1) < 0.12, irr = rhythm && cv > 0.15;
  return { bpm, irr, rhythm, dur };
}

/* ---------- wound photo metrics (ported) ---------- */
function photoMetrics(canvas) {
  const x = canvas.getContext('2d');
  const d = x.getImageData(75, 100, 150, 200).data;
  let white = 0;
  for (let i = 0; i < d.length; i += 4) { const lo = Math.min(d[i], d[i + 1], d[i + 2]), hi = Math.max(d[i], d[i + 1], d[i + 2]); if (lo > 195 && hi - lo < 40) white++; }
  const small = document.createElement('canvas'); small.width = 15; small.height = 20;
  const y = small.getContext('2d'); y.drawImage(canvas, 0, 0, 15, 20);
  const e = y.getImageData(0, 0, 15, 20).data, sig = [];
  for (let i = 0; i < e.length; i += 4) sig.push(Math.round((e[i] + e[i + 1] + e[i + 2]) / 3));
  // redness across the same centre region
  const dd = x.getImageData(75, 100, 150, 200).data; let red = 0;
  for (let i = 0; i < dd.length; i += 4) red += dd[i] - (dd[i + 1] + dd[i + 2]) / 2;
  red /= dd.length / 4;
  return { white: white / (d.length / 4) * 100, sig, red };
}
function woundReport(first, rec) {
  if (!first) return { t: 'First photo saved. Changes are measured against it from the next one.', flags: 0 };
  const rows = [];
  if (first.w && rec.w) {
    const dw = Math.round((rec.w - first.w) / first.w * 100);
    rows.push(['Swelling (width)', (dw > 0 ? '+' : '') + dw + '%', dw >= 7]);
  }
  const dr = Math.round(rec.red - first.red);
  rows.push(['Redness', dr >= 12 ? 'increased' : 'no large rise', dr >= 12]);
  const ds = +(rec.white - (first.white ?? rec.white)).toFixed(1);
  rows.push(['White or pale spots', ds >= 1.5 ? 'more than before (pus or glare)' : 'no large rise', ds >= 1.5]);
  const oc = first.sig ? Math.round(rec.sig.reduce((n, v, i) => n + Math.abs(v - first.sig[i]), 0) / rec.sig.length / 2.55) : 0;
  if (oc) rows.push(['Overall picture change', oc + '%', oc >= 15]);
  const flags = rows.filter(r => r[2]).length;
  return { flags, rows, t: rows.map(r => (r[2] ? '⚠ ' : '') + r[0] + ': ' + r[1]).join(' · ') + ' — ' + (flags ? 'Something changed. Check the wound yourself; if it is swollen, red or leaking, call your team today.' : 'No large change measured. This cannot rule out a problem.') };
}

/* ---------- daily score ---------- */
const dayScore = (e, sx) => {
  let s = 100 - (e.pain || 0) * 6 - (e.r.startsWith('Get') ? 60 : e.r.startsWith('Call') ? 25 : 0);
  if ((sx.ph || []).some(q => q.d === e.d && q.flags)) s -= 15;
  return Math.max(0, s);
};
const scores = sx => { const seen = {}; (sx.log || []).filter(e => e.pain != null).forEach(e => { if (!(e.d in seen)) seen[e.d] = dayScore(e, sx); }); return Object.values(seen).reverse(); };

function Spark({ values, color = 'var(--acc)' }) {
  if (!values || values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values) || 1;
  const pts = values.map((v, i) => `${(i * 100 / (values.length - 1)).toFixed(1)},${(58 - (v - lo) / (hi - lo || 1) * 50).toFixed(1)}`).join(' ');
  return <svg viewBox="0 0 100 64" width="100%" preserveAspectRatio="none" style={{ height: 64 }}><polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function ProfileForm({ p, onSave, onErase }) {
  const [f, setF] = useState(p || { op: 0, date: today(), until: '', meds: '', watch: '', other: '' });
  return (
    <div className="page">
      <h1 className="page-title">{p ? 'My surgery' : 'Your surgery'}</h1>
      <Card>
        <label className="muted" style={{ fontSize: '.85rem' }}>Operation</label>
        <select className="inp" value={f.op} onChange={e => setF({ ...f, op: +e.target.value })}>{OPS.map((o, i) => <option key={i} value={i}>{o.n}</option>)}</select>
        <div className="row2">
          <div><label className="muted" style={{ fontSize: '.85rem' }}>Date of surgery</label><input className="inp" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="muted" style={{ fontSize: '.85rem' }}>Doctor expects recovery by</label><input className="inp" type="date" value={f.until} onChange={e => setF({ ...f, until: e.target.value })} /></div>
        </div>
        <label className="muted" style={{ fontSize: '.85rem' }}>Medicines you take (one per line)</label>
        <textarea className="area" rows={3} value={f.meds} onChange={e => setF({ ...f, meds: e.target.value })} />
        <label className="muted" style={{ fontSize: '.85rem' }}>What your doctor told you to watch for (one per line)</label>
        <textarea className="area" rows={3} value={f.watch} onChange={e => setF({ ...f, watch: e.target.value })} />
        <label className="muted" style={{ fontSize: '.85rem' }}>Other conditions or allergies</label>
        <textarea className="area" rows={2} value={f.other} onChange={e => setF({ ...f, other: e.target.value })} />
        <div className="row-gap">
          <button className="btn primary" onClick={() => { if (!f.date) return; onSave(f); }}>Save and start tracking</button>
          {onErase && <button className="btn ghost" onClick={onErase}>Start over and erase my data</button>}
        </div>
      </Card>
      <p className="legal-note" style={{ textAlign: 'left' }}>Prototype, not a medical device. Your surgical team's advice always comes first. Not a substitute for medical care.</p>
    </div>
  );
}

export default function SurgeryPage() {
  const S = useStore();
  const sx = S.sx || empty();
  const p = sx.p;
  const op = opOf(sx);
  const opIdx = p ? p.op : 0;
  const [tab, setTab] = useState('today');
  const [msg, setMsg] = useState('');
  const [checks, setChecks] = useState({});
  const [say, setSay] = useState('');
  const [angle, setAngle] = useState(0);
  const [camErr, setCamErr] = useState('');
  const [camOn, setCamOn] = useState(false);
  const [pulseMsg, setPulseMsg] = useState('');
  const [pulseBusy, setPulseBusy] = useState(false);
  const [woundMsg, setWoundMsg] = useState('');
  const [medText, setMedText] = useState('');
  const videoRef = useRef(); const streamRef = useRef(); const fileRef = useRef(); const vidFileRef = useRef();
  const measStop = useRef(); const tapPts = useRef([]); const [tapCount, setTapCount] = useState(0);
  const [preview, setPreview] = useState(null); // {img, canvas metrics pending save}
  const [woundAI, setWoundAI] = useState(null); // {state: 'loading'|'done'|'err', risk, band, note}
  const setSx = fn => mutate(s => { const cur = s.sx || empty(); return { sx: fn(cur) }; });

  useEffect(() => () => { try { streamRef.current?.getTracks().forEach(t => t.stop()); measStop.current && measStop.current(); } catch (e) {} }, []);

  const angles = op ? ANGLES[op.s] || [] : [];
  const medsLines = lines(p?.meds);
  const watchLines = lines(p?.watch);
  const heart = op ? isHeart(opIdx) : false;
  const last = (sx.log || [])[0];
  const gap = last ? Math.floor((new Date(todayStr()) - new Date(last.d)) / 864e5) : 0;
  const streakN = (() => { const days = new Set((sx.log || []).map(e => e.d)); let s = 0, d = new Date(); if (!days.has(d.toLocaleDateString('en-CA'))) d.setDate(d.getDate() - 1); while (days.has(d.toLocaleDateString('en-CA'))) { s++; d.setDate(d.getDate() - 1); } return s; })();

  function stopStream() { try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch (e) {} streamRef.current = null; setCamOn(false); if (videoRef.current) videoRef.current.srcObject = null; }
  async function openCam() {
    setCamErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      setCamOn(true);
      await new Promise(r => setTimeout(r, 60));
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      return true;
    } catch (e) {
      const denied = e.name === 'NotAllowedError' || e.name === 'SecurityError';
      setCamErr('Camera unavailable: ' + (e.message || e) + (denied ? ' — camera permission is blocked. Enable it in your browser site settings (lock icon in the address bar → Camera → Allow), or use the photo/file option instead.' : ' — use the photo/file option instead.'));
      return false;
    }
  }

  /* ---------- check-in ---------- */
  function sharpPain() {
    setSx(cur => ({ ...cur, log: [{ d: today(), pain: null, r: 'Reported sharp pain' }, ...(cur.log || [])] }));
    setMsg({ sev: 'urgent', title: 'Sharp or sudden pain needs a person, now', body: 'If it is in your chest, you cannot breathe, or it is severe, call emergency services. Otherwise call your surgical team straight away.' });
  }
  function saveCheckin() {
    if (checks.pain === undefined || checks.pain === '') { setMsg({ sev: 'warn', title: 'Choose your pain level', body: 'Then save again.' }); return; }
    const yes = (op?.q || []).filter((q, i) => checks['q' + i]);
    const wYes = watchLines.filter((w, i) => checks['w' + i]);
    const tp = +checks.tp, pain = +checks.pain;
    const prev = (sx.log || []).find(e => e.pain != null);
    let r = ['ok', 'No warning signs ticked', 'This does not mean all is well. Call your team if you are worried.'];
    if (checks.em || yes.some(q => q[0] === '!')) r = ['red', 'Get emergency medical help now', 'Call your local emergency number or go to emergency care.'];
    else if (yes.length || wYes.length || tp >= 38 || checks.mv === '2' || pain >= 8 || (prev && pain - prev.pain >= 2)) r = ['amb', 'Call your surgical team today', 'If you cannot reach them, go to urgent care.'];
    const note = lines(say).length ? say.trim().slice(0, 300) : '';
    const redHit = RED_WORDS.test(note), ambHit = !redHit && AMB_WORDS.test(note);
    if (redHit) r = ['red', 'Get emergency medical help now', 'Call your local emergency number or go to emergency care.'];
    else if (ambHit && r[0] === 'ok') r = ['amb', 'Call your surgical team today', 'If you cannot reach them, go to urgent care.'];
    const entry = { d: today(), pain, mv: checks.mv || '0', tp: checks.tp || null, r: r[1], n: yes.map(q => q.replace('!', '')).join(' ') + (wYes.length ? ' ' + wYes.join(' ') : '') + (note ? ' | ' + note : ''), meds: medsLines.filter((m, i) => checks['m' + i]).length };
    setSx(cur => ({ ...cur, log: [entry, ...(cur.log || [])] }));
    setMsg({ sev: r[0], title: r[1], body: r[2] }); setChecks({}); setSay('');
  }

  /* ---------- pulse ---------- */
  async function startPulse() {
    setPulseMsg(''); setPulseBusy(true);
    const ok = await openCam();
    if (!ok) { setPulseBusy(false); return; }
    try {
      const tr = streamRef.current.getVideoTracks()[0];
      const caps = tr.getCapabilities && tr.getCapabilities();
      if (caps && caps.torch) await tr.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {});
    } catch (e) {}
    measStop.current = measurePulse(videoRef.current, s => setPulseMsg('Reading… ' + s + ' s'), a => {
      stopStream(); setPulseBusy(false);
      const res = pulseResult(a);
      // second estimator: trained PPG engine (ppg_combined) on the same RGB frames.
      // Agreement within 5 BPM -> fused, higher-confidence reading.
      const lib = ppgEngineHR(a, { windowSec: 6, hopSec: 3 });
      const fused = fusePulse(res.err ? null : res.bpm, lib);
      const bpmF = fused && !fused.disagree ? fused.bpm : null;
      if (res.err && !bpmF) setPulseMsg(res.err);
      else {
        const bpm = bpmF || res.bpm;
        const old = (sx.hr || []).map(h => h.bpm).sort((x, y) => x - y), base = old[old.length >> 1];
        const jump = old.length > 2 && Math.abs(bpm - base) >= 15;
        const flag = res.irr || jump || bpm > 110 || bpm < 50;
        setSx(cur => ({ ...cur, hr: [{ d: today(), bpm, irr: res.irr, m: fused && fused.fused ? 'fused' : 'single' }, ...(cur.hr || [])] }));
        setPulseMsg((res.rhythm ? (res.irr ? 'Beats look irregular.' : 'Beats look regular.') : 'Rhythm not checked: it needs a clean 30-second recording.') +
          (fused && fused.fused ? ' Dual-method verified.' : '') +
          (fused && fused.disagree ? ' Two methods disagreed — treat this reading with caution.' : '') +
          (jump ? ' This differs from your usual ' + base + '.' : '') +
          (flag ? ' Rest, measure again, and call your care team today. With chest pain, fainting or breathlessness, call emergency services.' : ' A normal reading cannot rule out a problem.') +
          ' — ' + bpm + ' bpm');
      }
    });
  }
  function pulseFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f || !videoRef.current) return;
    stopStream();
    videoRef.current.src = URL.createObjectURL(f);
    videoRef.current.onloadeddata = () => { videoRef.current.play(); setPulseBusy(true); measStop.current = measurePulse(videoRef.current, s => setPulseMsg('Reading… ' + s + ' s'), a => { setPulseBusy(false); const res = pulseResult(a); const lib = ppgEngineHR(a, { windowSec: 6, hopSec: 3 }); const fused = fusePulse(res.err ? null : res.bpm, lib); const bpm = fused && !fused.disagree ? fused.bpm : res.bpm; setPulseMsg(res.err && !fused ? res.err : ('Pulse: ' + bpm + ' bpm' + (fused && fused.fused ? ' (dual-method verified)' : '') + '. ' + (res.rhythm ? (res.irr ? 'Beats look irregular.' : 'Beats look regular.') : 'Rhythm not checked.'))); }); };
  }

  /* ---------- wound photo ---------- */
  function snapWound() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const full = document.createElement('canvas'); full.width = full.height = 448;
    full.getContext('2d').drawImage(v, 0, 0, 448, 448);
    const c = document.createElement('canvas'); c.width = 300; c.height = 400;
    const x = c.getContext('2d');
    const k = Math.max(300 / v.videoWidth, 400 / v.videoHeight);
    x.drawImage(v, (300 - v.videoWidth * k) / 2, (400 - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k);
    setPreview({ img: c.toDataURL('image/jpeg', 0.5), canvas: c, full });
    tapPts.current = []; setTapCount(0); setWoundMsg(''); stopStream();
    classifyPreview(full);
  }
  function woundFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 300; c.height = 400;
      const x = c.getContext('2d'); const k = Math.max(300 / img.width, 400 / img.height);
      x.drawImage(img, (300 - img.width * k) / 2, (400 - img.height * k) / 2, img.width * k, img.height * k);
      setPreview({ img: c.toDataURL('image/jpeg', 0.5), canvas: c, full: img });
      tapPts.current = []; setTapCount(0); setWoundMsg('');
      classifyPreview(img);
    };
    img.src = URL.createObjectURL(f);
  }
  /* on-device infection-risk model (EfficientNet-B0, SurgWound) — runs in browser, ~20MB lazy load */
  function classifyPreview(src) {
    setWoundAI({ state: 'loading' });
    classifyWound(src)
      .then(r => setWoundAI({ state: 'done', ...r }))
      .catch(() => setWoundAI({ state: 'err' }));
  }
  function tapWound(e) {
    if (!preview || tapPts.current.length >= 2) return;
    const b = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - b.left) / b.width * 300;
    tapPts.current.push(px);
    setTapCount(tapPts.current.length);
    if (tapPts.current.length === 2) setWoundMsg('Width marked — now save the photo.');
  }
  function saveWound() {
    if (!preview || !angles[angle]) return;
    const name = angles[angle];
    const m = photoMetrics(preview.canvas);
    const w = tapPts.current.length === 2 ? Math.abs(tapPts.current[1] - tapPts.current[0]) : null;
    const rec = { a: name, d: today(), img: preview.img, w, red: m.red, white: m.white, sig: m.sig };
    if (woundAI && woundAI.state === 'done') rec.ai = { risk: woundAI.risk, band: woundAI.band };
    const baseline = (sx.ph || []).filter(q => q.a === name && q.d !== today()).at(-1) || null;
    const rp = woundReport(baseline, rec);
    rec.flags = rp.flags + (woundAI?.band === 'high' ? 1 : 0);
    setSx(cur => ({ ...cur, ph: [rec, ...(cur.ph || [])].slice(0, 20) }));
    const aiLine = woundAI?.state === 'done'
      ? (woundAI.band === 'low' ? 'AI wound scan: low infection-risk features. ' : woundAI.band === 'medium' ? 'AI wound scan: some infection-risk features — watch it daily. ' : 'AI wound scan: HIGH infection-risk features — contact your surgical team today if you have not already. ')
      : '';
    setWoundMsg(aiLine + rp.t + (angles[angle + 1] ? ' Next angle: ' + angles[angle + 1] : ' All angles done.'));
    setPreview(null); setTapCount(0); tapPts.current = []; setWoundAI(null);
    if (angles[angle + 1]) setAngle(angle + 1);
  }

  /* ---------- medicines ---------- */
  function addMeds() {
    const linesIn = medText.split('\n').map(l => l.trim()).filter(Boolean);
    if (!linesIn.length) return;
    let added = 0;
    const rx = [...(sx.rx || [])];
    for (const l of linesIn) {
      const name = drugName(l);
      if (!rx.some(m => m.name.toLowerCase() === name.toLowerCase())) { rx.push({ line: l.slice(0, 120), name }); added++; }
    }
    setMedText(''); setSx(cur => ({ ...cur, rx: [...(cur.rx || []), ...rx.filter(m => !(cur.rx || []).some(x => x.name.toLowerCase() === m.name.toLowerCase()))] }));
    if (added) setTimeout(() => lookupAll(rx), 300);
  }
  async function lookupAll(rxList) {
    for (const m of rxList) {
      let cur;
      setSx(c => { cur = c.rx.find(x => x.name === m.name); return c; });
      if (!cur || cur.res || cur.busy) continue;
      setSx(c => ({ ...c, rx: c.rx.map(x => x.name === m.name ? { ...x, busy: true } : x) }));
      try { m.res = await lookupDrug(m.name); } catch (e) { m.res = { name: m.name, ok: false, err: 'Lookup failed (offline?). Try again when connected.' }; }
      const clipRes = r => r && { ...r, boxed_warning: r.boxed_warning && [clip(r.boxed_warning[0], 500)], warnings: r.warnings && [clip(r.warnings[0], 700)], warnings_and_cautions: r.warnings_and_cautions && [clip(r.warnings_and_cautions[0], 700)], contraindications: r.contraindications && [clip(r.contraindications[0], 500)], drug_interactions: r.drug_interactions && [clip(r.drug_interactions[0], 700)], purpose: r.purpose && [clip(r.purpose[0], 400)], indications_and_usage: r.indications_and_usage && [clip(r.indications_and_usage[0], 400)], dosage_and_administration: r.dosage_and_administration && [clip(r.dosage_and_administration[0], 500)], adverse_reactions: r.adverse_reactions && [clip(r.adverse_reactions[0], 500)] };
      m.res = clipRes(m.res);
      setSx(c => ({ ...c, rx: c.rx.map(x => x.name === m.name ? { ...x, busy: false, res: m.res } : x) }));
    }
  }
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
  const rxHits = interactions(sx.rx || []);

  const tabs = p ? [['today', 'Today'], ['scan', 'Scan'], ['progress', 'Progress'], ['meds', 'Medicines'], ['profile', 'My surgery']] : [['profile', 'My surgery']];

  /* ---------- profile setup ---------- */
  if (tab === 'profile' || !p) {
    return <ProfileForm p={p} onSave={f => {
      mutate(s => {
        const cur = s.sx || empty();
        const changed = cur.p && cur.p.op !== +f.op;
        return { sx: { ...cur, p: { ...f, op: +f.op }, log: changed ? [] : cur.log, hr: changed ? [] : cur.hr, ph: changed ? [] : cur.ph, rx: cur.rx || [] } };
      });
      setTab('today');
    }} onErase={p ? () => { mutate(s => ({ sx: empty() })); setTab('profile'); } : null} />;
  }

  const d = dayNum(sx);
  const tot = p.until ? Math.round((new Date(p.until) - new Date(p.date)) / 864e5) : 0;
  const milestone = MILESTONES[opIdx];
  const stageText = milestone ? milestone[2].filter(x => d >= x[0]).at(-1)?.[1] : null;

  return (
    <div className="page">
      <div className="subtabs">
        {tabs.map(([k, n]) => <button key={k} className={'subtab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{n}</button>)}
      </div>

      {tab === 'today' && (
        <>
          <h1 className="page-title">Day {d} after {op.n.toLowerCase()}</h1>
          {gap > 1 && <div className="sev-warn box-sm">No check-in for {gap} days. How are you now?</div>}
          <button className="btn" style={{ borderColor: 'rgba(240,128,127,.5)', color: 'var(--red)' }} onClick={sharpPain}><AlertTriangle size={15} /> I have sharp or sudden pain</button>
          {msg && <div className={'sev-' + msg.sev + ' box-sm'}><b>{msg.title}</b><br />{msg.body}</div>}

          <Card title="Questions for your surgery" sub="tick what is true today — questions starting with ! are emergency-level">
            <label className="chk"><input type="checkbox" checked={!!checks.em} onChange={e => setChecks({ ...checks, em: e.target.checked })} /> Chest pain, fainting or trouble breathing</label>
            {op.q.map((q, i) => <label className="chk" key={i}><input type="checkbox" checked={!!checks['q' + i]} onChange={e => setChecks({ ...checks, ['q' + i]: e.target.checked })} /> {q.replace('!', '')}{q[0] === '!' && <span style={{ color: 'var(--red)' }}> !</span>}</label>)}
            {watchLines.length > 0 && <h3 style={{ margin: '14px 0 6px', fontSize: '.95rem' }}>From your doctor</h3>}
            {watchLines.map((w, i) => <label className="chk" key={'w' + i}><input type="checkbox" checked={!!checks['w' + i]} onChange={e => setChecks({ ...checks, ['w' + i]: e.target.checked })} /> {w}</label>)}
            <div className="row2" style={{ marginTop: 12 }}>
              <div><label className="muted" style={{ fontSize: '.82rem' }}>Worst pain today, 0–10</label>
                <select className="inp" value={checks.pain ?? ''} onChange={e => setChecks({ ...checks, pain: e.target.value })}><option value="">Choose</option>{[...Array(11).keys()].map(i => <option key={i} value={i}>{i}</option>)}</select></div>
              <div><label className="muted" style={{ fontSize: '.82rem' }}>Pain when moving</label>
                <select className="inp" value={checks.mv ?? '0'} onChange={e => setChecks({ ...checks, mv: e.target.value })}><option value="0">Same as usual</option><option value="1">Worse than yesterday</option><option value="2">Sharp or stabbing</option></select></div>
            </div>
            <label className="muted" style={{ fontSize: '.82rem' }}>Temperature °C, if you have a thermometer</label>
            <input className="inp" type="number" step="0.1" value={checks.tp ?? ''} onChange={e => setChecks({ ...checks, tp: e.target.value })} />
          </Card>

          {medsLines.length > 0 && (
            <Card title="Medicines taken today" sub="tick what you took">
              {medsLines.map((m, i) => <label className="chk" key={i}><input type="checkbox" checked={!!checks['m' + i]} onChange={e => setChecks({ ...checks, ['m' + i]: e.target.checked })} /> {m}</label>)}
            </Card>
          )}

          <Card title="How are you, in your own words?" sub="checked for warning words on this device — it does not understand everything">
            <textarea className="area" rows={3} value={say} onChange={e => setSay(e.target.value)} placeholder="e.g. pain is worse today, fever since morning…" />
          </Card>

          <button className="btn primary" onClick={saveCheckin}>Save today's check-in</button>

          <Card title="Your rhythm" sub={`${streakN}-day check-in streak`}>
            <Spark values={scores(sx).slice(0, 14).reverse()} />
            <p className="muted" style={{ fontSize: '.78rem', marginTop: 4 }}>Daily check score out of 100 (symptoms, not healing)</p>
            {(() => { const pv = (sx.log || []).filter(e => e.pain != null).map(e => e.pain).reverse(); return pv.length > 1 ? <><Spark values={pv} color="var(--amber)" /><p className="muted" style={{ fontSize: '.78rem' }}>Pain, last {pv.length} check-ins (0 = none)</p></> : null; })()}
          </Card>
        </>
      )}

      {tab === 'scan' && (
        <>
          <h1 className="page-title">Scan</h1>
          <div className="cam-wrap" style={{ display: camOn ? 'block' : 'none', minHeight: 160 }}>
            <video ref={videoRef} playsInline muted style={{ width: '100%' }} />
          </div>
          {heart && (
            <Card title="Pulse and rhythm" sub="for heart surgeries — sit still, cover the back camera and flash with one fingertip for 30 seconds">
              {pulseMsg && <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{pulseMsg}</p>}
              <div className="row-gap">
                <button className="btn" onClick={startPulse} disabled={pulseBusy}><HeartPulse size={16} /> {pulseBusy ? 'Measuring…' : 'Measure with camera and flash'}</button>
                <label className="btn ghost" style={{ cursor: 'pointer' }}>Or choose a 30s video<input type="file" accept="video/*" ref={vidFileRef} onChange={pulseFile} style={{ display: 'none' }} /></label>
              </div>
              <p className="muted" style={{ fontSize: '.78rem', marginTop: 8 }}>iPhone tip: record 30 s of video with the flash on in your Camera app, then choose it above — some phones can't switch the flash from a web page.</p>
            </Card>
          )}
          {angles.length > 0 ? (
            <Card title="Photo scan" sub="same distance and light each day — photograph only the operated area. Never photograph genitals, breasts, buttocks or a child's private areas.">
              <div className="chips">{angles.map((a, i) => <Tag key={a} tone={sx.ph?.some(q => q.a === a && q.d === today()) ? 'ok' : 'info'}>{a}{sx.ph?.some(q => q.a === a && q.d === today()) ? ' ✓' : ''}</Tag>)}
                <select className="inp" style={{ width: 'auto', margin: 0, padding: '4px 8px' }} value={angle} onChange={e => setAngle(+e.target.value)}>{angles.map((a, i) => <option key={i} value={i}>{a}</option>)}</select>
              </div>
              {camErr && <p className="err-text">{camErr}</p>}
              {!preview ? (
                <>
                  <div className="row-gap">
                    <button className="btn" onClick={async () => { if (await openCam()) { await new Promise(r => setTimeout(r, 300)); } }}><Camera size={16} /> Open camera</button>
                    <button className="btn" onClick={() => { const v = videoRef.current; if (v && v.videoWidth) snapWound(); }} disabled={!videoRef.current?.videoWidth}>Capture</button>
                    <label className="btn ghost" style={{ cursor: 'pointer' }}>Or take a photo<input type="file" accept="image/*" capture="environment" onChange={woundFile} style={{ display: 'none' }} /></label>
                  </div>
                  {woundMsg && <p className="muted" style={{ marginTop: 8 }}>{woundMsg}</p>}
                </>
              ) : (
                <div>
                  {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
                  <img src={preview.img} alt="wound preview" onClick={tapWound} style={{ width: '100%', borderRadius: 10, cursor: 'crosshair', display: 'block' }} />
                  <p className="muted" style={{ fontSize: '.8rem', marginTop: 6 }}>{tapCount === 0 ? 'Optional: tap the left edge, then the right edge of the wound at its widest point to measure swelling.' : tapCount === 1 ? 'Now tap the right edge.' : 'Width marked.'}</p>
                  {woundAI?.state === 'loading' && <p className="muted" style={{ fontSize: '.82rem' }}>Analysing wound with on-device AI (first run downloads the model)…</p>}
                  {woundAI?.state === 'done' && (
                    <p style={{ fontSize: '.85rem', margin: '6px 0', color: woundAI.band === 'high' ? 'var(--red, #e5484d)' : woundAI.band === 'medium' ? 'var(--warn, #e8a13c)' : 'var(--green, #3fb950)' }}>
                      {woundAI.note} ({Math.round(woundAI.risk * 100)}% risk score — on-device model, not a diagnosis)
                    </p>
                  )}
                  <div className="row-gap">
                    <button className="btn primary" onClick={saveWound}><CheckCircle2 size={15} /> Save photo ({angles[angle]})</button>
                    <button className="btn ghost" onClick={() => { setPreview(null); setWoundAI(null); stopStream(); }}>Discard</button>
                  </div>
                </div>
              )}
              {(sx.ph || []).length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <p className="muted" style={{ fontSize: '.82rem', marginBottom: 6 }}>Recent photos</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(sx.ph || []).slice(0, 6).map((q, i) => <img key={i} src={q.img} alt={q.a + ' ' + q.d} title={q.a + ' · ' + q.d + (q.flags ? ' · ' + q.flags + ' flags' : '')} style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />)})
                  </div>
                </div>
              )}
            </Card>
          ) : (
            <Card><p className="muted">No photo scan for this surgery, to protect your privacy. Use the daily questions.</p></Card>
          )}
        </>
      )}

      {tab === 'progress' && (
        <>
          <h1 className="page-title">Progress</h1>
          <Card>
            <h2 style={{ margin: 0 }}>Day {d}{tot > 0 ? ' of about ' + tot : ''}</h2>
            {tot > 0 && <><progress max={tot} value={d} style={{ width: '100%', marginTop: 10 }} /><p className="muted" style={{ fontSize: '.78rem' }}>Time passed, not a measure of healing.</p></>}
          </Card>
          {milestone && stageText && (
            <Card title="Your stage" sub="general guidance — your surgeon's advice comes first">
              <p>Day {d}: {stageText}</p>
              <a href={milestone[0]} target="_blank" rel="noopener" style={{ fontSize: '.82rem' }}>Source: {milestone[1]} ↗</a>
            </Card>
          )}
          <Card title="Trends">
            <p className="muted" style={{ fontSize: '.82rem' }}>Daily check score</p><Spark values={scores(sx).slice(0, 14).reverse()} />
            {(sx.log || []).filter(e => e.pain != null).map(e => e.pain).length > 1 && <><p className="muted" style={{ fontSize: '.82rem', marginTop: 10 }}>Pain</p><Spark values={(sx.log || []).filter(e => e.pain != null).map(e => e.pain).reverse()} color="var(--amber)" /></>}
            {heart && (sx.hr || []).length > 1 && <><p className="muted" style={{ fontSize: '.82rem', marginTop: 10 }}>Pulse</p><Spark values={(sx.hr || []).map(h => h.bpm).reverse()} color="var(--red)" /></>}
          </Card>
          {(sx.ph || []).length > 0 && angles.length > 0 && (
            <Card title="Photos: first and latest">
              {angles.map(a => {
                const ms = (sx.ph || []).filter(q => q.a === a);
                return ms.length ? <div key={a} style={{ marginBottom: 10 }}><b style={{ fontSize: '.88rem' }}>{a}</b><div style={{ display: 'flex', gap: 8, marginTop: 4 }}>{[ms[0], ms.at(-1)].map((q, i) => <img key={i} src={q.img} alt={a} style={{ width: 90, height: 120, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />)}</div></div> : null;
              })}
            </Card>
          )}
          <Card title="History">
            {(sx.log || []).length === 0 ? <p className="muted">Your first check-in will appear here.</p> :
              (sx.log || []).slice(0, 20).map((e, i) => <p key={i} className="log-line"><small>{e.d}</small> {e.pain != null ? 'pain ' + e.pain + '. ' : ''}<b>{e.r}</b>. <small>{e.n || ''}</small></p>)}
          </Card>
        </>
      )}

      {tab === 'meds' && (
        <>
          <h1 className="page-title">Medicines</h1>
          <Card title="Add medicines" sub="paste your prescription or discharge summary — one medicine per line. Fetches the official US label (openFDA / DailyMed / RxNav, free public APIs) and checks dangerous combinations.">
            <p className="muted" style={{ fontSize: '.85rem' }}><b>It is not a pharmacist or doctor.</b> Labels are US data and it cannot check every interaction — always confirm with your surgical team or pharmacist.</p>
            <textarea className="area" rows={4} value={medText} onChange={e => setMedText(e.target.value)} placeholder={'Apixaban 5 mg twice daily\nMetformin 500 mg with breakfast\nParacetamol 1 g as needed'} />
            <button className="btn" onClick={addMeds} disabled={!medText.trim()}><Pill size={16} /> Add medicines</button>
          </Card>
          {(sx.rx || []).map((m, i) => (
            <Card key={i}>
              <b>{m.line}</b>
              {m.busy ? <p className="muted">Looking up official sources…</p> : !m.res ? (
                <button className="btn ghost" style={{ marginTop: 8, width: 'auto' }} onClick={() => lookupAll([m])}>Look up label</button>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <div className="chips" style={{ margin: '0 0 8px' }}>
                    {m.res.ok && <Tag tone="ok">US FDA label</Tag>}
                    {m.res.clean && m.res.clean !== m.name && <Tag tone="info">{m.res.clean}</Tag>}
                    {!m.res.ok && <Tag tone="warn">not found</Tag>}
                  </div>
                  {m.res.err && <div className="sev-warn box-sm">{m.res.err}</div>}
                  {m.res.boxed_warning?.[0] && <div className="sev-urgent box-sm"><b>⚠ BOXED WARNING (FDA)</b><br />{m.res.boxed_warning[0]}</div>}
                  {m.res.warnings?.[0] && <div className="sev-warn box-sm"><b>Warnings</b><br />{m.res.warnings[0]}</div>}
                  {m.res.drug_interactions?.[0] && <div className="sev-warn box-sm"><b>Drug interactions (label)</b><br />{m.res.drug_interactions[0]}</div>}
                  {m.res.dosage_and_administration?.[0] && <div className="sev-info box-sm"><b>Dosage &amp; administration</b><br />{m.res.dosage_and_administration[0]}</div>}
                  {timing(m.res.clean || m.name) && <p className="muted" style={{ fontSize: '.85rem' }}><b>Timing tip:</b> {timing(m.res.clean || m.name)} Always follow your prescription and pharmacist.</p>}
                  {m.res.dailymed && <a href={m.res.dailymed} target="_blank" rel="noopener" style={{ fontSize: '.82rem' }}>Official label on DailyMed ↗</a>}
                </div>
              )}
              <button className="icon-btn danger" style={{ marginTop: 8 }} onClick={() => setSx(cur => ({ ...cur, rx: (cur.rx || []).filter((_, j) => j !== i) }))}><Trash2 size={15} /></button>
            </Card>
          ))}
          {(sx.rx || []).length > 1 && (
            <Card title="Interaction check">
              {rxHits.length ? rxHits.map((h, i) => <div key={i} className="sev-urgent box-sm"><b>{h.pair}</b><br />{h.t}</div>) : <div className="sev-info box-sm">No known dangerous combinations detected — this only covers known pairs plus label mentions, not a complete check. Your pharmacist can run a full screen.</div>}
              {rxHits.length > 0 && <p className="err-text">Tell your surgical team or pharmacist about all of these before your next dose.</p>}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
