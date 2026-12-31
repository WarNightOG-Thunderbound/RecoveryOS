// Document text extraction (lazy CDN libs), analysis, and web research.
import { CONDS, MEDS } from './knowledge';
import { today } from './store';

const enc = encodeURIComponent;
const loadJS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
const jget = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); return r.json(); };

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
    return out;
  }
  if (/\.(jpe?g|png|webp|bmp)$/.test(name)) {
    await loadJS('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    const r = await window.Tesseract.recognize(file, 'eng');
    return r.data.text || '';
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
