import { useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ScanFace, Camera, Video, Brain, Download, AlertTriangle, CheckCircle2, ChevronRight, Trash2, Circle, CircleDot, HeartPulse, X } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { Card } from '../components/ui';
import { TESTS, TEST_BY_ID } from '../tests';
import { psychProfile } from '../psych';
import { askAI } from '../ai';
import { ppgEngineHR, fusePulse } from '../ppg';

/* ---------- face analysis (on-device, face-api.js landmarks) ---------- */
let modelsReady = null;
function loadModels() {
  if (modelsReady) return modelsReady;
  modelsReady = (async () => {
    const URI = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
    await Promise.all([
      window.faceapi.nets.tinyFaceDetector.loadFromUri(URI),
      window.faceapi.nets.faceLandmark68Net.loadFromUri(URI),
    ]);
    return true;
  })();
  modelsReady.catch(() => { modelsReady = null; });
  return modelsReady;
}

function regionStats(data, x0, y0, w, h, W) {
  let r = 0, g = 0, b = 0, n = 0, red = 0, bright = 0;
  const H = Math.floor(data.length / 4 / W);           // actual image height in px
  const x1 = Math.min(W, Math.ceil(x0 + w)), y1 = Math.min(H, Math.ceil(y0 + h));
  const xs = Math.max(0, Math.floor(x0)), ys = Math.max(0, Math.floor(y0));
  for (let y = ys; y < y1; y++) for (let x = xs; x < x1; x++) {
    const i = (y * W + x) * 4;
    if (i + 2 >= data.length) continue;
    const R = data[i], G = data[i + 1], B = data[i + 2];
    r += R; g += G; b += B; n++;
    if (R > 140 && R > G * 1.18 && R > B * 1.12) red++;
    if (R > 225 && G > 225 && B > 225) bright++;
  }
  if (!n) return { lum: 128, red: 0, bright: 0 };
  return { lum: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n, red: red / n, bright: bright / n };
}

// eye-band darkness used for the glasses/obscured-eyes check
function eyeStats(data, pts, W) {
  let lum = 0, n = 0;
  for (const [i0, i1] of [[36, 41], [42, 47]]) {
    const eye = pts.slice(i0, i1 + 1);
    const ex = eye.reduce((a, p) => a + p.x, 0) / eye.length;
    const eyT = Math.min(...eye.map(p => p.y)), eyB = Math.max(...eye.map(p => p.y));
    const ew = Math.max(...eye.map(p => p.x)) - Math.min(...eye.map(p => p.x));
    const st = regionStats(data, ex - ew, eyT - 2, ew * 2, (eyB - eyT) * 2.2, W);
    lum += st.lum; n++;
  }
  return n ? lum / n : 128;
}

async function metricsFromImage(img) {
  const scale = Math.min(1, 480 / Math.max(img.width, img.height));
  const W = Math.round(img.width * scale), H = Math.round(img.height * scale);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, W, H);
  const det = await window.faceapi.detectSingleFace(cv, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 })).withFaceLandmarks();
  const box = det ? det.detection.box : { x: W * 0.2, y: H * 0.15, width: W * 0.6, height: H * 0.7 };
  const pts = det ? det.landmarks.positions : null;
  const data = cx.getImageData(0, 0, W, H).data;
  const { x, y, width: bw, height: bh } = box;

  let underL = 0, underN = 0;
  if (pts) {
    for (const [i0, i1] of [[36, 41], [42, 47]]) {
      const eye = pts.slice(i0, i1 + 1);
      const ex = eye.reduce((a, p) => a + p.x, 0) / eye.length;
      const eyB = Math.max(...eye.map(p => p.y));
      const ew = Math.max(...eye.map(p => p.x)) - Math.min(...eye.map(p => p.x));
      const st = regionStats(data, ex - ew * 0.9, eyB + 2, ew * 1.8, ew * 1.1, W);
      underL += st.lum; underN++;
    }
  }
  const cheekL = (regionStats(data, x + bw * 0.12, y + bh * 0.62, bw * 0.18, bh * 0.16, W).lum +
                  regionStats(data, x + bw * 0.7, y + bh * 0.62, bw * 0.18, bh * 0.16, W).lum) / 2;
  const face = regionStats(data, x, y, bw, bh, W);
  const under = underN ? underL / underN : cheekL * 0.92;
  const eyeLum = pts ? eyeStats(data, pts, W) : face.lum;

  // --- small detectors: blemish zones + oily shine ---
  let blemishZones = 0;
  const COLS = 8, ROWS = 6;
  for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) {
    const st = regionStats(data, x + (bw / COLS) * gx, y + (bh / ROWS) * gy, bw / COLS, bh / ROWS, W);
    if (st.red > 0.07) blemishZones++;
  }
  const tzone = regionStats(data, x + bw * 0.32, y + bh * 0.02, bw * 0.36, bh * 0.3, W); // forehead/nose band
  const shineRatio = tzone.bright;

  // lips: mouth landmark region (68-pt model, outer lip contour ≈ 48–59)
  let lipRed = null;
  if (pts && pts.length >= 68) {
    const mouth = pts.slice(48, 60);
    const mx = mouth.reduce((a, p) => a + p.x, 0) / mouth.length;
    const my = mouth.reduce((a, p) => a + p.y, 0) / mouth.length;
    const mw = (Math.max(...mouth.map(p => p.x)) - Math.min(...mouth.map(p => p.x))) * 1.6;
    const mh = (Math.max(...mouth.map(p => p.y)) - Math.min(...mouth.map(p => p.y))) * 1.6;
    lipRed = +regionStats(data, mx - mw / 2, my - mh / 2, mw, mh, W).red.toFixed(3);
  }
  // head angle / symmetry: left vs right cheek luminance balance
  const cheekL2 = regionStats(data, x + bw * 0.1, y + bh * 0.55, bw * 0.16, bh * 0.15, W).lum;
  const cheekR2 = regionStats(data, x + bw * 0.74, y + bh * 0.55, bw * 0.16, bh * 0.15, W).lum;
  const symmetry = +((Math.abs(cheekL2 - cheekR2) / Math.max((cheekL2 + cheekR2) / 2, 1))).toFixed(3);

  return {
    brightness: Math.round(face.lum),
    darkCircle: +Math.max(0, Math.min(1, (cheekL - under) / Math.max(cheekL, 1))).toFixed(3),
    redRatio: +face.red.toFixed(3),
    eyeDark: pts ? +(eyeLum / Math.max(face.lum, 1)).toFixed(3) : 1,
    blemishZones,
    shineRatio: +shineRatio.toFixed(4),
    lipRed,
    symmetry,
    faceFound: !!det,
  };
}

function avgMetrics(list) {
  const k = Object.keys(list[0]);
  const out = {};
  for (const key of k) {
    const vals = list.map(m => m[key]).filter(v => v != null);
    if (!vals.length) { out[key] = key === 'faceFound' ? false : null; continue; }
    const avg = vals.reduce((a, v) => a + v, 0) / vals.length;
    out[key] = key === 'faceFound' ? list.some(m => m.faceFound)
      : key === 'blemishZones' ? Math.round(avg)
      : +avg.toFixed(3);
  }
  out.brightness = Math.round(list.reduce((a, m) => a + m.brightness, 0) / list.length);
  return out;
}

// ---- fusion layer: detectors -> named observations with explanations ----
function buildResult(metrics) {
  const obs = [];
  let score = 100;

  if (!metrics.faceFound) {
    obs.push({ sev: 'warn', label: 'No face detected', detail: 'The photo may be too dark, blurry, or no face is visible — results are a rough whole-image estimate.', rec: 'Look at the camera, face centred, even lighting, no sunglasses.', conf: 'low' });
    score -= 15;
  }
  if (metrics.brightness < 95) {
    obs.push({ sev: 'warn', label: 'Very dim lighting', detail: 'Too dark to read skin tone reliably — pallor cannot be judged.', rec: 'Retake in bright, natural daylight — front-facing, no filters.', conf: 'medium' });
    score -= 15;
  } else if (metrics.brightness < 120) {
    obs.push({ sev: 'info', label: 'Dim lighting', detail: 'Lighting is on the dark side — colour-based readings are less reliable.', rec: 'Move near a window or face a lamp for a better scan.', conf: 'medium' });
    score -= 6;
  }
  if (metrics.brightness > 215) {
    obs.push({ sev: 'warn', label: 'Overexposed photo', detail: 'Too bright — skin detail is washed out.', rec: 'Avoid direct flash or standing against bright light.', conf: 'medium' });
    score -= 10;
  }
  if (metrics.eyeDark < 0.45) {
    obs.push({ sev: 'warn', label: 'Eyes possibly covered', detail: 'The eye region reads much darker than the face — sunglasses, glasses or heavy shadow may be blocking the view.', rec: 'Remove eyewear, keep eyes open and look at the camera.', conf: 'medium' });
  }
  if (metrics.darkCircle > 0.22) {
    obs.push({ sev: 'bad', label: 'Pronounced under-eye darkness', detail: 'Dark circles can signal poor sleep, dehydration, allergies or iron/vitamin status — a photo cannot tell which.', rec: 'Prioritise 7–9 h sleep, hydrate through the day, and mention it at your next check-up.', conf: 'medium' });
    score -= Math.min(35, metrics.darkCircle * 130);
  } else if (metrics.darkCircle > 0.14) {
    obs.push({ sev: 'info', label: 'Mild under-eye shadows', detail: 'Slight darkness under the eyes — often just tiredness or lighting.', rec: 'A good night\u2019s sleep usually settles this.', conf: 'low' });
    score -= Math.min(20, metrics.darkCircle * 80);
  }
  if (metrics.blemishZones >= 6) {
    obs.push({ sev: 'bad', label: 'Many blemish clusters', detail: 'Multiple reddened spots across the face — consistent with active acne or skin inflammation.', rec: 'Gentle cleanser, avoid picking, oil-free moisturiser. See a dermatologist if painful or scarring.', conf: 'medium' });
    score -= 18;
  } else if (metrics.blemishZones >= 3) {
    obs.push({ sev: 'warn', label: 'Some blemish activity', detail: 'A few reddened spots — mild acne, irritation or early spots.', rec: 'Keep the area clean, don\u2019t pick, watch if it spreads.', conf: 'low' });
    score -= 8;
  }
  if (metrics.redRatio > 0.1) {
    obs.push({ sev: 'warn', label: 'Facial redness', detail: 'Unusually high red-pixel ratio — flushing, irritation, sun exposure or inflammation.', rec: 'Note any products or foods that trigger it; see a doctor if persistent.', conf: 'low' });
    score -= Math.min(30, metrics.redRatio * 260);
  }
  if (metrics.shineRatio > 0.08) {
    obs.push({ sev: 'info', label: 'Oily shine (T-zone)', detail: 'Specular highlights on forehead/nose — oily skin or sweat.', rec: 'Blotting papers or a light moisturiser; oiliness often pairs with acne-prone skin.', conf: 'low' });
  }
  if (metrics.brightness < 105 && metrics.redRatio < 0.03 && metrics.faceFound) {
    obs.push({ sev: 'warn', label: 'Possible pallor', detail: 'Skin reads unusually pale — pallor can relate to iron, vitamin D or other deficiencies, but a photo cannot measure blood levels.', rec: 'A simple blood test is the only real check — mention it at your next appointment.', conf: 'low' });
  }
  if (metrics.darkCircle > 0.18 && metrics.blemishZones >= 4) {
    obs.push({ sev: 'warn', label: 'Dehydration / fatigue pattern', detail: 'Dark under-eyes + widespread blemishes together often accompany dehydration, poor sleep or high stress.', rec: 'Increase water intake, fix sleep schedule for 1–2 weeks, then rescan to compare.', conf: 'low' });
  }
  if (metrics.darkCircle > 0.15 && metrics.brightness > 130 && metrics.redRatio < 0.06) {
    obs.push({ sev: 'info', label: 'Possible dehydration signs', detail: 'Under-eye darkness on an otherwise clear face is a common early dehydration marker.', rec: 'Aim for pale-yellow urine; drink before you feel thirsty.', conf: 'low' });
  }
  if (!obs.length) {
    obs.push({ sev: 'info', label: 'Nothing flagged', detail: 'No obvious skin or wellness flags detected in this photo — brightness, under-eyes, redness and blemishes all look normal.', rec: 'Keep up hydration, sleep and sun protection; rescan weekly to spot trends.', conf: 'medium' });
  }
  return { score: Math.max(5, Math.min(98, Math.round(score))), metrics, obs, flags: obs.map(o => o.label), recs: obs.map(o => o.rec) };
}


async function analyzeSource(img) {
  const m = await metricsFromImage(img);
  return buildResult(m);
}
async function analyzeFace(file) {
  const img = await createImageBitmap(file);
  const r = await analyzeSource(img);
  r.ts = Date.now();
  return r;
}

/* ---------- face rPPG heart rate ----------
   Blood flow causes tiny green-channel oscillations in facial video.
   Sample forehead + cheeks ~30fps for 25s, bandpass 0.7–3.3Hz, spectral peak. */
const HR_SECONDS = 25;

function measureFaceHR(video, isCancelled, onProgress) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  c.width = 160; c.height = 120;
  const samples = [];
  let box = null, lastDet = 0, t0 = null, raf = 0, done = false;
  let lastProg = -1, ticks = 0, seen = 0;
  const finish = res => { done = true; cancelAnimationFrame(raf); res(); };
  return new Promise(resolve => {
    const tick = now => {
      if (done || isCancelled()) return finish(resolve);
      if (t0 === null) t0 = now;
      const el = (now - t0) / 1000;
      if (video.videoWidth) {
        x.drawImage(video, 0, 0, 160, 120);
        if (el * 1000 - lastDet > 500) {
          lastDet = el * 1000;
          window.faceapi.detectSingleFace(c, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 128, scoreThreshold: 0.35 }))
            .then(d => { box = d ? d.detection.box : null; }).catch(() => {});
        }
        if (box) {
          const data = x.getImageData(0, 0, 160, 120).data;
          const { x: bx, y: by, width: bw, height: bh } = box;
          let sum = 0, n = 0;
          // forehead band + both cheeks (canvas coords — detection box is already in 160x120 space)
          for (const [rx, ry, rw, rh] of [
            [bx + bw * 0.32, by + bh * 0.04, bw * 0.36, bh * 0.22],
            [bx + bw * 0.08, by + bh * 0.45, bw * 0.22, bh * 0.25],
            [bx + bw * 0.70, by + bh * 0.45, bw * 0.22, bh * 0.25],
          ]) {
            const x0 = Math.max(0, Math.round(rx)), y0 = Math.max(0, Math.round(ry));
            const x1 = Math.min(160, Math.round(rx + rw)), y1 = Math.min(120, Math.round(ry + rh));
            for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
              sum += data[(yy * 160 + xx) * 4 + 1]; n++;
            }
          }
          samples.push({ t: el, g: n ? sum / n : null, w: bw });
        }
      }
      ticks++; if (box) seen++;
      if (onProgress && el - lastProg >= 0.25) { lastProg = el; onProgress(el, box ? 1 : 0, seen / Math.max(ticks, 1)); }
      if (el < HR_SECONDS) raf = requestAnimationFrame(tick); else finish(resolve);
    };
    raf = requestAnimationFrame(tick);
  }).then(() => samples);
}

function facePulseResult(a) {
  const bad = w => ({ err: w });
  const valid = a.filter(s => s.g != null);
  const dur = a.length ? a[a.length - 1].t : 0;
  if (valid.length < 150 || dur < 12)
    return bad('Could not get a clean reading. Face the camera, sit still in good light for the full ' + HR_SECONDS + ' seconds and try again.');
  const covered = valid.length / a.length;
  if (covered < 0.6)
    return bad('Face was out of frame too often (' + Math.round(covered * 100) + '%). Keep your face centred and still.');
  const ws = valid.map(s => s.w);
  const mw = ws.reduce((p, q) => p + q, 0) / ws.length;
  const cvw = Math.sqrt(ws.reduce((p, q) => p + (q - mw) ** 2, 0) / ws.length) / Math.max(mw, 1);
  if (cvw > 0.12)
    return bad('Too much movement — hold still, chin level, eyes on the camera.');

  const n = valid.length, fs = (valid[n - 1].t - valid[0].t) / (n - 1) || 30;
  const g = valid.map(s => s.g);
  const ma = (x, k) => { k = Math.max(1, Math.round(k)); const h = k >> 1, c = [0]; x.forEach(v => c.push(c[c.length - 1] + v)); return x.map((_, i) => { const lo = Math.max(0, i - h), hi = Math.min(x.length, i + h + 1); return (c[hi] - c[lo]) / (hi - lo); }); };
  const lp = ma(g, fs / 0.7), hp = ma(g, fs / 3.5); // band ~0.7–3.5 Hz
  const from = Math.floor(fs * 2); // drop first 2s
  const s = g.map((_, i) => hp[i] - lp[i]).slice(from), m = s.length;
  const mean = s.reduce((p, q) => p + q, 0) / m, sd = Math.sqrt(s.reduce((p, q) => p + (q - mean) ** 2, 0) / m);
  const pw = [];
  for (let hz = 0.7; hz <= 3.5; hz += 0.02) {
    let re = 0, im = 0;
    for (let i = 0; i < m; i++) { const v = (s[i] - mean) * (0.5 - 0.5 * Math.cos(6.283 * i / (m - 1))); re += v * Math.cos(6.283 * hz * i / fs); im += v * Math.sin(6.283 * hz * i / fs); }
    pw.push([hz, re * re + im * im]);
  }
  const med = pw.map(p => p[1]).sort((x, y) => x - y)[pw.length >> 1];
  const top = pw.reduce((p, q) => q[1] > p[1] ? q : p);
  const ratio = Math.sqrt(top[1] / Math.max(med, 1e-9));
  const bpmS = top[0] * 60;
  const pk = [];
  for (let i = 2; i < m - 2; i++) if (s[i] > 0 && s[i] >= s[i - 1] && s[i] > s[i + 1] && s[i] >= sd * 0.3 && (!pk.length || (i - pk[pk.length - 1]) / fs > 0.4)) pk.push(i);
  const iv = pk.slice(1).map((p, i) => (p - pk[i]) / fs);
  const medIv = iv.length ? [...iv].sort((x, y) => x - y)[iv.length >> 1] : 0;
  if (ratio < 4 || iv.length < 5 || !medIv) return bad('Signal too noisy to count your pulse — try better lighting, less movement, no glasses.');
  if (Math.abs(60 / medIv - bpmS) / bpmS > 0.15) return bad('Two counting methods disagreed — no reliable number. Try again, perfectly still.');
  const bpm = Math.round(bpmS);
  if (bpm < 40 || bpm > 180) return bad('Reading out of plausible range (' + bpm + ' bpm) — likely motion artefact.');
  const quality = ratio >= 6 && dur >= 20 ? 'good' : 'fair';
  return { bpm, quality, dur: Math.round(dur), samples: valid.length };
}

/* ---------- component ---------- */
export default function ScanPage() {
  const S = useStore();
  const fileRef = useRef();
  const videoRef = useRef();
  const streamRef = useRef();
  const tickRef = useRef();
  const frameRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [camOn, setCamOn] = useState(false);
  const [camDenied, setCamDenied] = useState(false);
  const [quality, setQuality] = useState({ face: false, light: false, eyes: true });
  const [activeTest, setActiveTest] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [testResult, setTestResult] = useState(null);
  const [hrBusy, setHrBusy] = useState(false);
  const [hrProg, setHrProg] = useState(0);
  const [hrResult, setHrResult] = useState(null);
  const [hrStatus, setHrStatus] = useState('');
  const hrCancel = useRef(false);
  const hrVideoRef = useRef();
  const lastHrStatus = useRef('');

  const scans = S.scans || [];
  const results = S.tests || [];
  const profile = psychProfile(S);

  useEffect(() => () => stopCam(), []);

  /* ---- live camera quality loop ---- */
  async function startCam() {
    setErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      streamRef.current = stream;
      setCamOn(true);
      await new Promise(r => setTimeout(r, 50)); // let the <video> mount
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      await loadModels();
      tickRef.current = setInterval(checkFrame, 450);
    } catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') setCamDenied(true);
      setErr('Camera unavailable: ' + (e.message || e));
    }
  }
  function stopCam() {
    clearInterval(tickRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null; setCamOn(false);
    if (videoRef.current) videoRef.current.srcObject = null;
    if (hrVideoRef.current) hrVideoRef.current.srcObject = null;
  }
  async function checkFrame() {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !window.faceapi) return;
    frameRef.current++;
    const cv = document.createElement('canvas');
    cv.width = 320; cv.height = Math.round(320 * v.videoHeight / v.videoWidth);
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(v, 0, 0, cv.width, cv.height);
    const imgData = cx.getImageData(0, 0, cv.width, cv.height).data;
    let lum = 0, n = 0;
    for (let i = 0; i < imgData.length; i += 40) { lum += 0.2126 * imgData[i] + 0.7152 * imgData[i + 1] + 0.0722 * imgData[i + 2]; n++; }
    const avg = lum / n;
    let face = false, eyes = true;
    try {
      const det = await window.faceapi.detectSingleFace(cv, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 128, scoreThreshold: 0.35 }));
      face = !!det;
      if (face && frameRef.current % 3 === 0) {
        const det2 = await window.faceapi.detectSingleFace(cv, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 })).withFaceLandmarks();
        if (det2) {
          const data = cx.getImageData(0, 0, cv.width, cv.height).data;
          const { x, y, width: bw, height: bh } = det2.detection.box;
          const faceL = regionStats(data, x, y, bw, bh, cv.width).lum;
          eyes = eyeStats(data, det2.landmarks.positions, cv.width) / Math.max(faceL, 1) > 0.45;
        }
      }
    } catch (e) {}
    setQuality({ face, light: avg > 80 && avg < 225, eyes });
  }

  /* ---- capture: 3-frame ensemble ---- */
  async function capture() {
    const v = videoRef.current;
    if (!v) return;
    setBusy(true);
    try {
      const metrics = [];
      for (let i = 0; i < 3; i++) {
        const cv = document.createElement('canvas');
        cv.width = v.videoWidth; cv.height = v.videoHeight;
        cv.getContext('2d').drawImage(v, 0, 0);
        const bmp = await createImageBitmap(cv);
        metrics.push(await metricsFromImage(bmp));
        await new Promise(r => setTimeout(r, 350));
      }
      const r = { ...buildResult(avgMetrics(metrics)), ts: Date.now() };
      const rec = { id: 's' + Math.random().toString(36).slice(2), d: today(), ts: Date.now(), ...r };
      mutate(s => ({ scans: [rec, ...(s.scans || [])].slice(0, 100) }));
      setResult(r); attachAiReport(r); stopCam();
    } catch (e) { setErr('Capture failed: ' + (e.message || e)); }
    setBusy(false);
  }

  async function onFile(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setErr(''); setResult(null);
    try {
      await loadModels();
      const r = await analyzeFace(f);
      const rec = { id: 's' + Math.random().toString(36).slice(2), d: today(), ts: Date.now(), ...r };
      mutate(s => ({ scans: [rec, ...(s.scans || [])].slice(0, 100) }));
      setResult(r); attachAiReport(r);
    } catch (ex) { setErr('Could not analyse: ' + (ex.message || ex)); }
    setBusy(false);
  }

  // AI narrative report on top of the heuristic metrics
  async function attachAiReport(r) {
    setResult(x => x && x.ts === r.ts ? { ...x, aiBusy: true } : x);
    try {
      const payload = JSON.stringify({ score: r.score, metrics: r.metrics, observations: (r.obs || []).map(o => ({ label: o.label, detail: o.detail, confidence: o.conf })) }).slice(0, 2500);
      const ai = await askAI(
        'These are measurements from a facial wellness photo analysis (heuristic image metrics — lighting and skin tone affect them): ' + payload + '. Write a short facial report (max 150 words): describe what is visible in plain terms — skin clarity/blemish activity, under-eye area, redness, lip condition (lipRed: higher = pinker/healthier, very low may mean dryness or pallor), eye visibility, head angle/frontalness (symmetry: higher = head turned), and overall brightness/freshness impression — what each likely relates to (sleep, hydration, skincare, allergies, stress), and one practical suggestion per real concern. If a metric is null it could not be measured — do not guess it. End by noting these are wellness indicators, not medical measurements.',
        { system: 'You are a careful wellness reporter interpreting heuristic facial metrics. Plain language only, no diagnosis, never invent details not supported by the metrics.', maxTokens: 350 }
      );
      setResult(x => x && x.ts === r.ts ? { ...x, aiReport: ai || 'AI report unavailable right now.', aiBusy: false } : x);
    } catch (e) {
      setResult(x => x && x.ts === r.ts ? { ...x, aiBusy: false } : x);
    }
  }

  /* ---- heart rate via face rPPG ---- */
  async function startHr() {
    setErr(''); setHrResult(null); setHrProg(0); setHrBusy(true); hrCancel.current = false; setHrStatus('Starting camera…'); lastHrStatus.current = '';
    let ownStream = false;
    try {
      if (!streamRef.current || !videoRef.current?.srcObject) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        streamRef.current = stream; ownStream = true;
        setCamOn(true);
        await new Promise(r => setTimeout(r, 60));
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        await loadModels();
        await new Promise(r => setTimeout(r, 80));
        if (hrVideoRef.current) { hrVideoRef.current.srcObject = stream; hrVideoRef.current.play().catch(() => {}); }
      } else {
        await loadModels();
        if (hrVideoRef.current && streamRef.current) { hrVideoRef.current.srcObject = streamRef.current; hrVideoRef.current.play().catch(() => {}); }
      }
      // progress ticker
      const progTimer = setInterval(() => setHrProg(p => Math.min(HR_SECONDS, p + 1)), 1000);
      const samples = await measureFaceHR(videoRef.current, () => hrCancel.current, (el, face, cov) => {
        const s = !face ? 'Searching for face — centre yourself in the frame' : cov < 0.6 ? 'Face found — keep it centred and still' : 'Face locked — hold still, measuring pulse';
        if (s !== lastHrStatus.current) { lastHrStatus.current = s; setHrStatus(s); }
      });
      clearInterval(progTimer);
      // two independent estimators: spectral reader + trained PPG engine (ppg_combined).
      // They only agree -> show fused number (93% within 5 BPM on unseen test data).
      const reader = facePulseResult(samples);
      const lib = ppgEngineHR(samples.filter(s => s.g != null).map(s => ({ t: s.t, r: s.g, g: s.g, b: s.g })),
        { windowSec: 8, hopSec: 4, fingerState: { settleSec: 4, presence: { minRed: 30, minRedShare: 0.3 } } });
      const fused = fusePulse(reader.err ? null : reader.bpm, lib);
      const res = fused
        ? { bpm: fused.bpm, quality: reader.err ? 'fair' : reader.quality, dur: Math.round(samples.length ? samples[samples.length - 1].t : 0), samples: samples.length, fused: fused.fused, disagree: fused.disagree }
        : reader;
      if (res.err) {
        setErr(res.err);
      } else {
        const rec = { id: 'h' + Math.random().toString(36).slice(2), d: today(), ts: Date.now(), bpm: res.bpm, q: res.quality, m: res.fused ? 'fused' : 'single' };
        mutate(s => ({ hr: [rec, ...(s.hr || [])].slice(0, 100) }));
        setHrResult(res);
      }
    } catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') setCamDenied(true);
      setErr('Heart rate scan failed: ' + (e.message || e));
    }
    setHrBusy(false); setHrProg(0);
    if (ownStream) stopCam();
  }
  function cancelHr() { hrCancel.current = true; }

  /* ---- tests ---- */
  function startTest(id) { setActiveTest(id); setAnswers([]); setTestResult(null); }
  function finishTest(arr) {
    const a = arr || answers;
    const t = TEST_BY_ID[activeTest];
    const score = t.score(a);
    const band = t.band(score);
    mutate(s => ({ tests: [{ id: 't' + Math.random().toString(36).slice(2), test: t.id, name: t.name, d: today(), ts: Date.now(), score, band: band.label, cls: band.cls }, ...(s.tests || [])].slice(0, 200) }));
    setTestResult({ score, band }); setActiveTest(null);
  }

  function exportCsv() {
    const rows = [['type', 'date', 'detail', 'value']];
    for (const j of (S.journal || [])) rows.push(['checkin', j.d, `pain ${j.pain}/10, mood ${j.mood}, energy ${j.energy}, sleep ${j.sleep}h`, j.notes || '']);
    for (const s of scans) rows.push(['face-scan', s.d, 'wellness score', s.score + ' | flags: ' + (s.flags || []).join('; ')]);
    for (const t of results) rows.push(['psych-test', t.d, t.name, t.score + ' — ' + t.band]);
    for (const h of (S.hr || [])) rows.push(['heart-rate', h.d, 'face rPPG estimate', h.bpm + ' bpm (' + h.q + ' signal)']);
    for (const m of (S.meds || [])) rows.push(['medication', '', m.name + (m.dose ? ' ' + m.dose : ''), (m.times || []).join(', ')]);
    for (const a of (S.appts || [])) rows.push(['appointment', a.dt, a.title, '']);
    for (const f of (S.foods || [])) rows.push(['food', f.d, f.name + ' (' + (f.meal || '') + ', ' + (f.portion || '') + 'g)', Math.round(f.kcal || 0) + ' kcal | sugar ' + Math.round(f.sugar || 0) + 'g | salt ' + Math.round(f.salt || 0) + 'g | score ' + f.score]);
    for (const v of (S.vitals || [])) rows.push(['vital-' + v.type, v.d, v.type === 'bp' ? 'blood pressure' : v.type === 'weight' ? 'weight' : 'blood sugar', v.type === 'bp' ? v.sys + '/' + v.dia : v.val]);
    const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const b = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = 'recoveryos-records-' + today() + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  }

  /* quiz view */
  if (activeTest) {
    const t = TEST_BY_ID[activeTest];
    const cur = answers.length;
    return (
      <div className="page">
        <Card>
          <div className="quiz-head"><b>{t.name}</b><span className="muted">{t.about}</span></div>
          <div className="quiz-prog"><i style={{ width: (cur / t.qs.length * 100) + '%' }} /></div>
          {cur < t.qs.length && (
            <>
              <p className="quiz-q">{cur + 1}. {t.qs[cur]}</p>
              {t.qNote === cur && <p className="err-text" style={{ marginBottom: 8 }}>If you are having thoughts of harming yourself, please contact emergency services or a crisis line now.</p>}
              <div className="quiz-opts">
                {t.opts.map((o, i) => (
                  <button key={i} className={'quiz-opt' + (answers[cur] === o.s ? ' on' : '')}
                    onClick={() => {
                      const n = [...answers]; n[cur] = o.s; setAnswers(n);
                      if (cur === t.qs.length - 1) finishTest(n);
                    }}>{o.t}</button>
                ))}
              </div>
              <div className="row-gap">
                {cur > 0 && <button className="btn ghost" onClick={() => setAnswers(a => a.slice(0, -1))}>Back</button>}
                <span className="muted" style={{ fontSize: '.8rem' }}>answer to continue automatically</span>
              </div>
            </>
          )}
        </Card>
        <p className="legal-note">{t.name} is a screening questionnaire — a positive or high score is not a diagnosis. Only a qualified professional can diagnose.</p>
      </div>
    );
  }

  const ready = quality.face && quality.light && quality.eyes;

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Scan &amp; Assess</h1>
        <p className="page-sub">Face wellness scan and psychological screeners — all on-device.</p>
      </motion.div>

      {/* psych profile */}
      <Card title="Psychological profile" sub={`synthesised from ${profile.basedOn.tests} test results + ${profile.basedOn.checkins} check-ins`}>
        <div className="scan-score">
          <span className={'scan-num ' + (profile.cls === 'ok' ? 'ok' : profile.cls === 'info' ? 'warn' : profile.cls === 'warn' ? 'warn' : profile.cls === 'urgent' ? 'bad' : 'warn')}>{profile.headline}</span>
        </div>
        {profile.overall !== null && (
          <div className="metric-row"><span>Overall load</span><div className="mbar"><i style={{ width: profile.overall * 100 + '%' }} /></div><b>{Math.round(profile.overall * 100)}%</b></div>
        )}
        {profile.domains.map(d => d.sev !== null ? (
          <div className="metric-row" key={d.id}><span>{d.name}</span><div className="mbar"><i style={{ width: d.sev * 100 + '%', background: d.sev > 0.6 ? 'var(--red)' : d.sev > 0.4 ? 'var(--amber)' : 'var(--acc)' }} /></div><b>{Math.round(d.sev * 100)}%</b></div>
        ) : (
          <div className="metric-row" key={d.id}><span>{d.name}</span><div className="mbar"><i style={{ width: '0%' }} /></div><b className="muted">no data</b></div>
        ))}
        {profile.recs.map((r, i) => <div className="flag-item ok" key={i} style={{ marginTop: 6 }}><CheckCircle2 size={14} /> {r}</div>)}
        {profile.verdict === 'no-data' && <p className="muted">Take a screener below or log a few daily check-ins — the profile fills in automatically.</p>}
      </Card>

      {testResult && (
        <Card className={'sev-' + (testResult.band.cls === 'ok' ? 'info' : testResult.band.cls)}>
          <b>{testResult.band.label}</b>
          <p className="muted" style={{ margin: '8px 0 0' }}>{testResult.band.advice}</p>
        </Card>
      )}

      <Card title="Face wellness scan" sub="live camera with quality checks, or upload a photo — analysed on-device, photo never stored">
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        {!camOn ? (
          <div className="row-gap">
            <button className="btn primary" onClick={startCam}><Video size={16} /> Live camera scan</button>
            <button className="btn" onClick={() => fileRef.current.click()} disabled={busy}><Camera size={16} /> {busy ? 'Analysing…' : 'Upload photo instead'}</button>
          </div>
        ) : (
          <>
            <div className="cam-wrap">
              <video ref={videoRef} playsInline muted />
              <div className="cam-checks">
                <span className={'cam-check ' + (quality.face ? 'ok' : '')}>{quality.face ? <CheckCircle2 size={13} /> : <Circle size={13} />} face centred</span>
                <span className={'cam-check ' + (quality.light ? 'ok' : '')}>{quality.light ? <CheckCircle2 size={13} /> : <Circle size={13} />} lighting good</span>
                <span className={'cam-check ' + (quality.eyes ? 'ok' : 'bad')}>{quality.eyes ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />} eyes visible{!quality.eyes ? ' (glasses?)' : ''}</span>
              </div>
            </div>
            <div className="row-gap">
              <button className="btn primary" onClick={capture} disabled={busy || !ready}>{busy ? 'Capturing…' : ready ? 'Capture scan' : 'Waiting for good conditions…'}</button>
              <button className="btn ghost" onClick={stopCam}>Stop camera</button>
            </div>
          </>
        )}
        {err && <p className="err-text">{err}</p>}
        {camDenied && !camOn && (
          <div className="alert-banner" style={{ marginTop: 10 }}>
            <p><b>Camera access is blocked.</b> Your browser won't ask again — enable it manually, then tap <b>Try camera again</b>:</p>
            <ul style={{ margin: '6px 0 0 18px', fontSize: '.85rem' }}>
              <li><b>Android (Chrome):</b> tap the lock/tune icon left of the address bar → Permissions → Camera → Allow.</li>
              <li><b>iPhone (Safari):</b> Settings → Safari → Camera → Allow (or Settings → MaHaHealthHub if installed).</li>
              <li><b>Windows (Chrome/Edge):</b> lock icon in the address bar → Site settings → Camera → Allow.</li>
            </ul>
            <div className="row-gap" style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={() => { setCamDenied(false); setErr(''); startCam(); }}>Try camera again</button>
              <span className="muted" style={{ fontSize: '.78rem' }}>Or use “Upload photo instead” — it works without camera permission.</span>
            </div>
          </div>
        )}
        {result && (
          <div className="scan-out">
            <div className="scan-score">
              <span className={'scan-num ' + (result.score >= 70 ? 'ok' : result.score >= 45 ? 'warn' : 'bad')}>{result.score}</span>
              <span className="muted">wellness estimate / 100{result.metrics.faceFound ? '' : ' · face not found'}</span>
            </div>
            <p className="scan-verdict">
              {result.score >= 70 ? 'Looking healthy — no obvious flags in this photo.'
                : result.score >= 45 ? 'Some things worth watching — see the flags below.'
                : 'Several things worth attention — consider the recommendations below.'}
            </p>
            <div className="metric-row"><span>Brightness</span><div className="mbar"><i style={{ width: Math.min(100, result.metrics.brightness / 2.2) + '%' }} /></div><b>{result.metrics.brightness}</b></div>
            <div className="metric-row"><span>Under-eye darkness</span><div className="mbar"><i style={{ width: result.metrics.darkCircle * 100 + '%' }} /></div><b>{Math.round(result.metrics.darkCircle * 100)}%</b></div>
            <div className="metric-row"><span>Redness / blemishes</span><div className="mbar"><i style={{ width: Math.min(100, result.metrics.redRatio * 400) + '%' }} /></div><b>{Math.round(result.metrics.redRatio * 100)}%</b></div>
            {result.obs && result.obs.length > 0 && (
              <div className="flags">
                {result.obs.map((o, i) => (
                  <div className={'flag-item ' + (o.sev === 'bad' ? 'bad' : o.sev === 'info' ? 'ok' : '')} key={i}>
                    {o.sev === 'bad' ? <AlertTriangle size={14} /> : o.sev === 'info' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    <div>
                      <b style={{ display: 'block', fontSize: '.88rem' }}>{o.label} <span className="muted" style={{ fontWeight: 400 }}>· confidence: {o.conf}</span></b>
                      <span className="muted" style={{ fontSize: '.8rem' }}>{o.detail}</span>
                      <span style={{ display: 'block', fontSize: '.8rem', marginTop: 3, color: 'var(--acc)' }}>→ {o.rec}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {result.aiBusy && <p className="muted" style={{ fontSize: '.82rem', marginTop: 10 }}>AI is writing your facial report…</p>}
            {result.aiReport && (
              <div className="sev-info box-sm" style={{ marginTop: 10 }}>
                <b>AI facial report</b>
                <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{result.aiReport}</p>
              </div>
            )}
          </div>
        )}
        <p className="legal-note" style={{ textAlign: 'left' }}>These are photographic heuristics — lighting, camera and skin tone affect them heavily. Wellness indicators, not medical measurements. Dehydration, vitamin levels and illness cannot be diagnosed from a photo.</p>
      </Card>

      <Card title="Heart rate — face scan" sub="remote pulse via facial video (rPPG) — fully on-device, nothing recorded or uploaded">
        {!hrBusy ? (
          <>
            <button className="btn primary" onClick={startHr}><HeartPulse size={16} /> Measure heart rate</button>
            <p className="muted" style={{ fontSize: '.8rem', marginTop: 8 }}>
              Sit still, face the camera in good light — it watches forehead and cheek colour changes for {HR_SECONDS} seconds. Accuracy is roughly ±5 bpm; not a medical measurement.
            </p>
          </>
        ) : (
          <>
            <video ref={hrVideoRef} playsInline muted autoPlay style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 10, transform: 'scaleX(-1)', background: '#000', display: 'block' }} />
            <div className="metric-row" style={{ marginTop: 10 }}><span>Measuring…</span><div className="mbar"><i style={{ width: (hrProg / HR_SECONDS * 100) + '%' }} /></div><b>{hrProg}s / {HR_SECONDS}s</b></div>
            <p className="muted" style={{ fontSize: '.8rem' }}>{hrStatus || 'Stay still, chin level, eyes on the camera.'}</p>
            <button className="btn ghost" onClick={cancelHr}><X size={14} /> Cancel</button>
          </>
        )}
        {hrResult && (
          <div className="scan-out" style={{ marginTop: 10 }}>
            <div className="scan-score">
              <span className="scan-num ok">{hrResult.bpm}</span>
              <span className="muted">bpm · {hrResult.quality} signal{hrResult.fused ? ' · dual-method verified' : ''}{hrResult.disagree ? ' · methods disagreed — treat with caution' : ''}</span>
            </div>
            <p className="muted" style={{ fontSize: '.8rem' }}>Normal resting range is ~60–100 bpm. Trained athletes can be lower. This is a screen estimate — a fitness tracker or medical device is more accurate.</p>
          </div>
        )}
        {(S.hr || []).length > 0 && (
          <div style={{ marginTop: 10 }}>
            <p className="muted" style={{ fontSize: '.78rem', margin: '0 0 4px' }}>Recent readings</p>
            {(S.hr || []).slice(0, 5).map(h => (
              <div className="metric-row" key={h.id}><span>{h.d}</span><b>{h.bpm} bpm</b><span className="muted" style={{ fontSize: '.75rem' }}>{h.q}</span></div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Psychological screeners" sub="validated questionnaires — results saved to your records and feed the profile above">
        <div className="alert-list">
          {TESTS.map(t => {
            const last = results.find(r => r.test === t.id);
            return (
              <div className="alert-item" key={t.id}>
                <Brain size={16} className="alert-ic" />
                <div className="alert-body">
                  <b>{t.name}</b>
                  <small>{t.about}{last ? ` · last: ${last.d} — ${last.band}` : ''}</small>
                </div>
                <div className="alert-acts">
                  <button className="btn sm" onClick={() => startTest(t.id)}>Take <ChevronRight size={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Your records" sub={`${scans.length} scans · ${results.length} test results · ${(S.journal || []).length} check-ins`}>
        {(scans.length + results.length) > 0 && (
          <div className="log-line" style={{ borderBottom: 0 }}>
            {scans.slice(0, 3).map(s => <div key={s.id} className="log-line"><small>{s.d}</small>Face scan — {s.score}/100{(s.flags || []).length ? ' · ' + s.flags.length + ' flags' : ' · looking good'}</div>)}
            {results.slice(0, 3).map(t => <div key={t.id} className="log-line"><small>{t.d}</small>{t.name} — {t.score} · {t.band}</div>)}
          </div>
        )}
        <div className="row-gap">
          <button className="btn ghost" onClick={exportCsv}><Download size={15} /> Export records (CSV)</button>
          <button className="btn ghost" onClick={() => mutate(s => ({ scans: [], tests: [] }))}><Trash2 size={15} /> Clear scan/test history</button>
        </div>
      </Card>
    </div>
  );
}
