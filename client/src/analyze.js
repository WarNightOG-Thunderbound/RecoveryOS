// Document text extraction (lazy CDN libs), analysis, and web research.
import { CONDS, MEDS } from './knowledge';
import { askAI, askAIVision } from './ai';
import { today } from './store';

const enc = encodeURIComponent;
const loadJS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
const jget = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); return r.json(); };

// image file -> JPEG data URL for the vision model
function fileToDataUrl(file, maxW = 1400) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxW / img.width);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

// vision-model transcription — handles handwriting that Tesseract cannot
async function visionTranscribe(file) {
  const dataUrl = await fileToDataUrl(file);
  return askAIVision(
    'Transcribe ALL text visible in this medical document — including handwriting, prescriptions, doctor notes and lab values. Output plain text only, keep line structure. If a word is uncertain write your best guess. Do NOT add commentary or explanation.',
    dataUrl,
    { system: 'You are an expert OCR engine for medical documents. Transcribe faithfully — printed text, handwriting, signatures area (write [signature] if illegible), stamps. Never invent text that is not visible.', maxTokens: 2500 }
  );
}

export async function extractText(file) {
  const name = file.name.toLowerCase();
  if (/\.(txt|md|csv|json)$/.test(name)) return await file.text();
  if (/\.pdf$/.test(name)) {
    await loadJS('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    let out = '';
    for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
      const pg = await pdf.getPage(i);
      const tc = await pg.getTextContent();
      out += tc.items.map(it => it.str).join(' ') + '\n';
    }
    // scanned/image-only PDF (no text layer)? render pages and vision-transcribe
    if (out.trim().length < 40 && pdf.numPages > 0) {
      try {
        const parts = [];
        for (let i = 1; i <= Math.min(pdf.numPages, 5); i++) {
          const pg = await pdf.getPage(i);
          const vp = pg.getViewport({ scale: 1.5 });
          const cv = document.createElement('canvas');
          cv.width = vp.width; cv.height = vp.height;
          await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
          const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
          if (blob) { const t = await visionTranscribe(new File([blob], 'page' + i + '.jpg')); if (t) parts.push(t); }
        }
        const joined = parts.join('\n').trim();
        if (joined.length > out.trim().length) return joined;
      } catch (e) {}
    }
    return out;
  }
  if (/\.(jpe?g|png|webp|bmp)$/.test(name)) {
    // 1) fast private OCR first
    try {
      await loadJS('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
      const r = await window.Tesseract.recognize(file, 'eng');
      const txt = (r.data && r.data.text || '').trim();
      const conf = r.data && r.data.confidence || 0;
      if (txt.length >= 40 && conf >= 50) return txt;
      // 2) poor/garbled/handwriting → vision AI transcription
      try {
        const v = await visionTranscribe(file);
        if (v && v.trim().length > txt.length) return v.trim();
      } catch (e) {}
      return txt;
    } catch (e) {
      // Tesseract failed entirely — go straight to vision
      const v = await visionTranscribe(file);
      if (v) return v.trim();
      throw e;
    }
  }
  throw Error('Unsupported file type — use PDF, TXT, MD, or a photo (JPG/PNG).');
}

export function analyzeText(text) {
  const t = text.slice(0, 200000);
  const conds = [], meds = [], avoids = new Set(), takes = new Set(), reds = [];
  for (const [re, c] of CONDS) if (re.test(t)) { conds.push(c); c.red.forEach(x => reds.push(x)); c.avoid.forEach(x => avoids.add(x)); c.take.forEach(x => takes.add(x)); }
  for (const [re, m] of MEDS) if (re.test(t)) { meds.push(m); m.avoid.forEach(x => avoids.add(x)); m.take.forEach(x => takes.add(x)); if (m.timing) takes.add('Timing: ' + m.n + ' — ' + m.timing); }
  return { conds, meds, avoids: [...avoids].slice(0, 12), takes: [...takes].slice(0, 14), reds: [...new Set(reds)].slice(0, 8) };
}

export async function research(term) {
  try {
    const w = await jget('https://en.wikipedia.org/api/rest_v1/page/summary/' + enc(term.replace(/ /g, '_')));
    if (w.extract) return { text: w.extract.slice(0, 400), url: w.content_urls.desktop.page };
  } catch (e) {}
  try {
    const d = await jget('https://api.duckduckgo.com/?q=' + enc(term) + '&format=json&no_html=1&skip_disambig=1');
    if (d.AbstractText) return { text: d.AbstractText.slice(0, 400), url: d.AbstractURL || ('https://duckduckgo.com/?q=' + enc(term)) };
  } catch (e) {}
  return { text: 'No quick summary found — search "' + term + '" for details.', url: 'https://www.google.com/search?q=' + enc(term) };
}

export async function analyzeDoc(doc, onProgress) {
  const d = { ...doc };
  onProgress && onProgress('extract');
  if (!d.text && d._file) d.text = await extractText(d._file);
  else if (!d.text) throw Error('Original file is gone (files are not kept after reload). Re-upload the document.');
  d.a = analyzeText(d.text);
  // AI supplement: catch medication/condition names the keyword tables miss
  // (common with handwriting transcripts and unfamiliar drug names)
  try {
    const ai = await askAI(
      'From this medical document, list items explicitly written. Reply with ONLY lines in this format:\nMED: <generic drug name>\nCOND: <condition/diagnosis>\nDo not invent anything not in the text. If none, reply NONE.\n\nDocument text:\n"""\n' + d.text.slice(0, 6000) + '\n"""',
      { system: 'You extract structured facts from medical documents. Output only MED:/COND: lines or NONE.', maxTokens: 300 }
    );
    if (ai && !/^none$/im.test(ai.trim())) {
      const have = n => d.a.conds.some(c => c.n.toLowerCase() === n.toLowerCase()) || d.a.meds.some(m => m.n.toLowerCase() === n.toLowerCase());
      for (const line of ai.split('\n')) {
        const mm = line.match(/^\s*(MED|COND):\s*(.+)$/i);
        if (!mm) continue;
        const name = mm[2].replace(/[*_`]/g, '').split(/[,(]/)[0].trim().slice(0, 60);
        if (name.length < 3 || have(name)) continue;
        const entry = { n: name, red: [], avoid: [], take: [] };
        if (mm[1].toUpperCase() === 'MED') d.a.meds.push(entry); else d.a.conds.push(entry);
      }
    }
  } catch (e) {}
  onProgress && onProgress('research');
  d.research = d.research || {};
  const terms = [...d.a.conds.map(c => c.wiki || c.n), ...d.a.meds.map(m => m.n)].slice(0, 3);
  for (const term of terms) {
    const key = term.toLowerCase();
    if (!d.research[key]) d.research[key] = await research(term);
  }
  d.analyzed = today();
  return d;
}

export function rebuildAutoAlerts(docs) {
  const alerts = [];
  const all = { conds: [], meds: [], avoids: new Set(), takes: new Set(), reds: new Set() };
  for (const d of docs) if (d.a) {
    all.conds.push(...d.a.conds); all.meds.push(...d.a.meds);
    d.a.avoids.forEach(x => all.avoids.add(x)); d.a.takes.forEach(x => all.takes.add(x));
    d.a.reds.forEach(x => all.reds.add(x));
  }
  const seen = new Set();
  const rid = () => 'a' + Math.random().toString(36).slice(2);
  for (const c of all.conds) {
    if (seen.has(c.n)) continue; seen.add(c.n);
    alerts.push({ id: rid(), kind: 'auto', sev: 'info', label: c.n + ' — watch for', text: 'Warning signs for ' + c.n + ': ' + c.red.slice(0, 3).join('; ') + '. If any appear, seek care promptly.', keywords: [c.n], on: true });
    if (c.take.length) alerts.push({ id: rid(), kind: 'auto', sev: 'info', label: c.n + ' — daily habits', text: 'For ' + c.n + ': ' + c.take.slice(0, 3).join('; ') + '.', keywords: [c.n], on: true });
  }
  for (const m of all.meds) {
    if (seen.has('m' + m.n)) continue; seen.add('m' + m.n);
    alerts.push({ id: rid(), kind: 'auto', sev: 'info', label: m.n + ' — how to take', text: m.n + ': ' + m.take.join('; ') + (m.timing ? ' Best time: ' + m.timing + '.' : '') + ' Avoid: ' + m.avoid.join('; ') + '.', keywords: [m.n], on: true });
  }
  [...all.avoids].slice(0, 6).forEach(x => alerts.push({ id: rid(), kind: 'auto', sev: 'warn', label: 'Avoid: ' + x.slice(0, 40), text: 'Your documents suggest avoiding: ' + x + '.', keywords: [], on: true }));
  return alerts;
}

export function allFindings(docs) {
  const c = {}, m = {};
  docs.forEach(d => { if (d.a) { d.a.conds.forEach(x => c[x.n] = x); d.a.meds.forEach(x => m[x.n] = x); } });
  return { conds: Object.values(c), meds: Object.values(m) };
}
