import { useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ScanBarcode, Search, Flame, Plus, Trash2, Salad, UtensilsCrossed, Info, X, Camera } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { Card, Pill as Tag } from '../components/ui';
import { allFindings } from '../analyze';
import { DIET_ADVICE } from '../knowledge';
import { askAI, askAIVision } from '../ai';
import { detectPlate } from '../localfood';

const loadJS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
const enc = encodeURIComponent;
const f1 = n => (n == null || isNaN(n)) ? null : Math.round(n * 10) / 10;

const OFF_PRODUCT = c => 'https://world.openfoodfacts.org/api/v2/product/' + enc(c) + '?fields=product_name,product_name_en,nutriments,nutriscore_grade,serving_size';
const OFF_SEARCH = q => 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + enc(q) + '&search_simple=1&action=process&json=1&page_size=6&fields=code,product_name,product_name_en,nutriments,nutriscore_grade';

// fallback common foods (per 100g) — used when the live database is unreachable
const COMMON_FOODS = [
  { name: 'Boiled egg', kcal: 155, sugar: 1.1, salt: 1.5, fat: 11, satfat: 3.3, protein: 13, fiber: 0 },
  { name: 'Brown rice (cooked)', kcal: 123, sugar: 0.6, salt: 0.0, fat: 1.0, satfat: 0.2, protein: 2.7, fiber: 1.6 },
  { name: 'White rice (cooked)', kcal: 130, sugar: 0.1, salt: 0.0, fat: 0.3, satfat: 0.1, protein: 2.7, fiber: 0.4 },
  { name: 'Oats (dry)', kcal: 389, sugar: 1.0, salt: 0.0, fat: 6.9, satfat: 1.2, protein: 16.9, fiber: 10.6 },
  { name: 'Whole wheat bread', kcal: 247, sugar: 6.0, salt: 1.1, fat: 3.4, satfat: 0.7, protein: 13.0, fiber: 7.0 },
  { name: 'White bread', kcal: 265, sugar: 5.0, salt: 1.2, fat: 3.2, satfat: 0.9, protein: 9.0, fiber: 2.7 },
  { name: 'Milk (whole)', kcal: 61, sugar: 4.8, salt: 0.1, fat: 3.3, satfat: 1.9, protein: 3.2, fiber: 0 },
  { name: 'Milk (skim)', kcal: 34, sugar: 5.0, salt: 0.1, fat: 0.1, satfat: 0.1, protein: 3.4, fiber: 0 },
  { name: 'Banana', kcal: 89, sugar: 12.2, salt: 0.0, fat: 0.3, satfat: 0.1, protein: 1.1, fiber: 2.6 },
  { name: 'Apple', kcal: 52, sugar: 10.4, salt: 0.0, fat: 0.2, satfat: 0.0, protein: 0.3, fiber: 2.4 },
  { name: 'Orange', kcal: 47, sugar: 9.4, salt: 0.0, fat: 0.1, satfat: 0.0, protein: 0.9, fiber: 2.4 },
  { name: 'Potato (boiled)', kcal: 87, sugar: 1.9, salt: 0.0, fat: 0.1, satfat: 0.0, protein: 1.9, fiber: 1.8 },
  { name: 'Sweet potato', kcal: 90, sugar: 4.2, salt: 0.1, fat: 0.1, satfat: 0.0, protein: 2.0, fiber: 3.0 },
  { name: 'Chicken breast (cooked)', kcal: 165, sugar: 0, salt: 0.1, fat: 3.6, satfat: 1.0, protein: 31.0, fiber: 0 },
  { name: 'Salmon (cooked)', kcal: 208, sugar: 0, salt: 0.1, fat: 13.0, satfat: 3.1, protein: 20.0, fiber: 0 },
  { name: 'Beef (lean, cooked)', kcal: 250, sugar: 0, salt: 0.1, fat: 15.0, satfat: 6.0, protein: 26.0, fiber: 0 },
  { name: 'Lentils (cooked)', kcal: 116, sugar: 1.8, salt: 0.0, fat: 0.4, satfat: 0.1, protein: 9.0, fiber: 7.9 },
  { name: 'Chickpeas (cooked)', kcal: 164, sugar: 4.8, salt: 0.0, fat: 2.6, satfat: 0.3, protein: 9.0, fiber: 7.6 },
  { name: 'Spinach', kcal: 23, sugar: 0.4, salt: 0.1, fat: 0.4, satfat: 0.1, protein: 2.9, fiber: 2.2 },
  { name: 'Broccoli', kcal: 34, sugar: 1.7, salt: 0.0, fat: 0.4, satfat: 0.1, protein: 2.8, fiber: 2.6 },
  { name: 'Tomato', kcal: 18, sugar: 2.6, salt: 0.0, fat: 0.2, satfat: 0.0, protein: 0.9, fiber: 1.2 },
  { name: 'Avocado', kcal: 160, sugar: 0.7, salt: 0.0, fat: 14.7, satfat: 2.1, protein: 2.0, fiber: 6.7 },
  { name: 'Almonds', kcal: 579, sugar: 4.4, salt: 0.0, fat: 49.9, satfat: 3.8, protein: 21.2, fiber: 12.5 },
  { name: 'Peanut butter', kcal: 588, sugar: 9.4, salt: 0.4, fat: 50.0, satfat: 10.0, protein: 25.0, fiber: 6.0 },
  { name: 'Cheddar cheese', kcal: 403, sugar: 1.3, salt: 1.5, fat: 33.0, satfat: 18.0, protein: 25.0, fiber: 0 },
  { name: 'Yogurt (plain)', kcal: 61, sugar: 4.7, salt: 0.1, fat: 3.3, satfat: 2.1, protein: 3.5, fiber: 0 },
  { name: 'Dark chocolate 70%', kcal: 598, sugar: 24.0, salt: 0.0, fat: 43.0, satfat: 25.0, protein: 7.8, fiber: 11.0 },
  { name: 'White sugar', kcal: 387, sugar: 99.8, salt: 0.0, fat: 0, satfat: 0, protein: 0, fiber: 0 },
  { name: 'Honey', kcal: 304, sugar: 82.0, salt: 0.0, fat: 0, satfat: 0, protein: 0.3, fiber: 0.2 },
  { name: 'Cola (regular)', kcal: 42, sugar: 10.6, salt: 0.0, fat: 0, satfat: 0, protein: 0, fiber: 0 },
  { name: 'Orange juice', kcal: 45, sugar: 8.4, salt: 0.0, fat: 0.2, satfat: 0.0, protein: 0.7, fiber: 0.2 },
  { name: 'Olive oil', kcal: 884, sugar: 0, salt: 0.0, fat: 100, satfat: 14.0, protein: 0, fiber: 0 },
  { name: 'French fries', kcal: 312, sugar: 0.3, salt: 0.5, fat: 15.0, satfat: 2.0, protein: 3.4, fiber: 2.6 },
  { name: 'Pizza (cheese)', kcal: 266, sugar: 3.8, salt: 1.2, fat: 10.0, satfat: 4.5, protein: 11.0, fiber: 1.5 },
  { name: 'Instant noodles', kcal: 470, sugar: 3.0, salt: 5.0, fat: 20.0, satfat: 9.0, protein: 9.0, fiber: 1.0 },
];

function normProduct(p) {
  const n = p.nutriments || {};
  return {
    name: p.product_name_en || p.product_name || 'Unknown product',
    code: p.code,
    kcal: f1(n['energy-kcal_100g']),
    sugar: f1(n.sugars_100g), salt: f1(n.salt_100g), fat: f1(n.fat_100g),
    satfat: f1(n['saturated-fat_100g']), protein: f1(n.proteins_100g), fiber: f1(n.fiber_100g),
    nutri: p.nutriscore_grade || null,
  };
}

// personalized rating vs user's conditions
function rateFood(p, conds) {
  let score = 100; const reasons = [];
  const has = re => conds.some(c => re.test(c.n));
  const diabetic = has(/diabet/i), bp = has(/hypertension|high blood pressure/i), chol = has(/cholesterol|statin/i),
        heart = has(/heart|cardiac|bypass|stent/i), kidney = has(/ckd|chronic kidney|renal/i),
        weight = has(/obesity|bmi|weight/i);

  const mult = diabetic ? 1.6 : bp ? 1.2 : 1;
  if (p.sugar != null && p.sugar > 5 * mult) { score -= Math.min(35, (p.sugar - 5 * mult) * 4); reasons.push('high sugar' + (diabetic ? ' — risky with diabetes' : '')); }
  if (p.salt != null && p.salt > (bp ? 0.9 : 1.4)) { score -= Math.min(35, (p.salt - (bp ? 0.9 : 1.4)) * 25); reasons.push('high salt' + (bp ? ' — risky with blood pressure' : '')); }
  if (p.satfat != null && p.satfat > (chol || heart ? 3 : 5)) { score -= Math.min(30, (p.satfat - (chol || heart ? 3 : 5)) * 6); reasons.push('high saturated fat' + (chol || heart ? ' — risky with cholesterol/heart' : '')); }
  if (p.kcal != null && p.kcal > 400) { score -= 12; reasons.push('calorie-dense'); }
  if (weight && p.kcal != null && p.kcal > 300) { score -= 10; reasons.push('heavy on calories for weight goals'); }
  if (kidney && p.protein != null && p.protein > 20) { score -= 10; reasons.push('very high protein — check renal diet'); }
  if (p.nutri === 'e' || p.nutri === 'd') { score -= 12; reasons.push('Nutri-Score ' + p.nutri.toUpperCase()); }
  if (p.fiber != null && p.fiber >= 3) { score += 8; reasons.push('good fibre'); }
  if (p.protein != null && p.protein >= 8 && p.sugar != null && p.sugar <= 5) { score += 6; reasons.push('good protein, low sugar'); }
  score = Math.max(5, Math.min(98, Math.round(score)));
  const label = score >= 75 ? 'Great choice' : score >= 55 ? 'OK in moderation' : score >= 35 ? 'Limit this' : 'Best avoided';
  const cls = score >= 75 ? 'ok' : score >= 55 ? 'info' : score >= 35 ? 'warn' : 'urgent';
  return { score, label, cls, reasons: reasons.length ? reasons : ['balanced nutrition profile for you'] };
}

export default function FuelPage() {
  const S = useStore();
  const foods = S.foods || [];
  const docs = S.docs || [];
  const found = allFindings(docs).conds;
  const conds = [...found, ...(S.conds || []).filter(n => !found.some(c => c.n.toLowerCase() === n.toLowerCase())).map(n => ({ n }))];
  const [product, setProduct] = useState(null);
  const [rating, setRating] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [localScan, setLocalScan] = useState(false); // on-device model running/loading
  const localRef = useRef();
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [portion, setPortion] = useState(100);
  const [meal, setMeal] = useState('snack');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [aiNotes, setAiNotes] = useState('');
  const [ateMsg, setAteMsg] = useState('');
  const html5Ref = useRef(); const busyRef = useRef(false); const photoRef = useRef();

  // compress any image to a small JPEG data URL for the vision model
  function toDataUrl(file, maxW = 768) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxW / img.width);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }

  async function scanFoodPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true); setErr(''); setProduct(null); setRating(null); setAiNotes(''); setAteMsg('');
    try {
      const dataUrl = await toDataUrl(file);
      const sys = 'You are a food nutrition estimator. Look at the photo and estimate the food shown. Reply with ONLY a JSON object, no markdown, no commentary.';
      const prompt = 'Identify the food in this photo and estimate nutrition for the visible portion. Reply with ONLY this JSON:\n{"name":"<food name>","portion_g":<estimated grams of the visible food>,"kcal":<total kcal for that portion>,"protein_g":<g>,"carbs_g":<g>,"fat_g":<g>,"satfat_g":<g>,"sugar_g":<g>,"salt_g":<g>,"fiber_g":<g>,"confidence":"low|medium|high","notes":"<one sentence on what you see>"}\nBase estimates on typical servings; if multiple foods, name the main one and include the plate total.';
      const out = await askAIVision(prompt, dataUrl, { system: sys, maxTokens: 500 });
      if (!out) throw new Error('AI vision unavailable — try the barcode scanner or search instead');
      const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
      const pg = Math.max(20, +j.portion_g || 150);
      const per100 = v => f1((+v || 0) * 100 / pg);
      const p = {
        name: j.name || 'Photo scan', code: null, ai: true, nutri: null,
        kcal: per100(j.kcal), sugar: per100(j.sugar_g), salt: per100(j.salt_g), fat: per100(j.fat_g),
        satfat: per100(j.satfat_g ?? (+j.fat_g || 0) * 0.35), protein: per100(j.protein_g), fiber: per100(j.fiber_g),
      };
      setProduct(p); setRating(rateFood(p, conds)); setPortion(Math.round(pg));
      setAiNotes((j.notes ? j.notes + ' ' : '') + '(AI estimate' + (j.confidence ? ', ' + j.confidence + ' confidence' : '') + ' — verify if it matters)');
    } catch (err) {
      setErr('Photo scan failed: ' + (err.message || err));
    }
    setPhotoBusy(false);
  }

  // on-device COCO-SSD scan — zero API cost, works offline after first load
  async function scanLocalPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setLocalScan(true); setErr(''); setProduct(null); setRating(null); setAiNotes(''); setAteMsg('');
    try {
      const bmp = await createImageBitmap(file);
      const det = await detectPlate(bmp);
      bmp.close && bmp.close();
      if (!det) {
        setErr('No recognizable food items found — try "Snap food photo" (cloud AI) or the search box.');
      } else {
        const p = {
          name: det.name, code: null, ai: true, local: true, nutri: null,
          kcal: det.kcal, sugar: det.sugar, salt: det.salt, fat: det.fat,
          satfat: det.satfat, protein: det.protein, fiber: det.fiber,
          items: det.items, confidence: det.confidence,
        };
        setProduct(p); setRating(rateFood(p, conds)); setPortion(det.portion_g);
        setAiNotes('Detected on-device (free, private): ' + det.items.map(i => i.name + ' ' + Math.round(i.score * 100) + '%').join(', ') +
          ' — portion & macros are estimates from a local table, not lab data.');
      }
    } catch (err2) {
      setErr('Local scan failed (' + (err2.message || err2) + ') — try "Snap food photo" instead.');
    }
    setLocalScan(false);
  }

  useEffect(() => () => { try { html5Ref.current && html5Ref.current.stop(); } catch (e) {} }, []);

  async function fetchProduct(code) {
    const r = await fetch(OFF_PRODUCT(code));
    const j = await r.json();
    if (j.status !== 1 || !j.product) throw Error('Product not found in Open Food Facts');
    const p = normProduct(j.product);
    setProduct(p); setRating(rateFood(p, conds)); setResults([]);
  }
  async function search() {
    if (!query.trim()) return;
    setErr(''); setResults([]);
    const q = query.trim().toLowerCase();
    // 1) live database (retry once — it rate-limits)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const j = await (await fetch(OFF_SEARCH(query.trim()))).json();
        const prods = (j.products || []).map(normProduct).filter(p => p.kcal != null);
        if (prods.length) { setResults(prods.slice(0, 6)); return; }
        break;
      } catch (e) {
        if (attempt === 0) await new Promise(r => setTimeout(r, 1200));
        else setErr('Live food database unreachable — showing common foods instead.');
      }
    }
    // 2) built-in fallback matches
    const hits = COMMON_FOODS.filter(f => f.name.toLowerCase().includes(q) || q.split(/\s+/).some(w => w.length > 2 && f.name.toLowerCase().includes(w)));
    if (hits.length) setResults(hits.slice(0, 6).map(f => ({ ...f, code: null })));
    else setErr('No match for "' + query.trim() + '" — try a simpler name like "egg" or "oats".');
  }

  async function startScan() {
    setErr('');
    try {
      await loadJS('https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js');
      const h = new window.Html5Qrcode('qr-reader');
      html5Ref.current = h;
      setScanning(true); busyRef.current = false;
      await h.start({ facingMode: 'environment' }, { fps: 8, qrbox: { width: 220, height: 220 } },
        async code => {
          if (busyRef.current) return; busyRef.current = true;
          try { await h.stop(); } catch (e) {}
          setScanning(false);
          try { await fetchProduct(code); } catch (e) { setErr('Scanned ' + code + ' but product not found.'); }
        },
        () => {});
    } catch (e) { setErr('Camera scan failed: ' + (e.message || e) + ' — use search instead.'); setScanning(false); }
  }
  function stopScan() { try { html5Ref.current && html5Ref.current.stop(); } catch (e) {} setScanning(false); }

  function logFood() {
    if (!product) return;
    const k = portion / 100;
    const sc = portion === 100 ? rating : rateFood({ ...product, kcal: f1(product.kcal * k), sugar: f1(product.sugar * k), salt: f1(product.salt * k), fat: f1(product.fat * k), satfat: f1(product.satfat * k), protein: f1(product.protein * k), fiber: f1(product.fiber * k), nutri: product.nutri }, conds);
    mutate(s => ({ foods: [{ id: 'f' + Math.random().toString(36).slice(2), d: today(), ts: Date.now(), name: product.name, code: product.code, meal, portion, kcal: f1(product.kcal * k), sugar: f1(product.sugar * k), salt: f1(product.salt * k), fat: f1(product.fat * k), satfat: f1(product.satfat * k), protein: f1(product.protein * k), fiber: f1(product.fiber * k), nutri: product.nutri, score: sc.score, label: sc.label }, ...(s.foods || [])].slice(0, 300) }));
    setProduct(null); setRating(null); setPortion(100);
  }

  const todayKcal = foods.filter(f => f.d === today()).reduce((a, f) => a + (f.kcal || 0), 0);
  const diet = DIET_ADVICE.filter(d => conds.some(c => d.re.test(c.n)));

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Fuel</h1>
        <p className="page-sub">Scan food barcodes, log meals, eat for your conditions.</p>
      </motion.div>

      {/* scanner */}
      <Card title="Food scanner" sub="photograph your plate — AI estimates nutrition, rated for YOUR conditions">
        <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden onChange={scanFoodPhoto} />
        <input ref={localRef} type="file" accept="image/*" capture="environment" hidden onChange={scanLocalPhoto} />
        {!scanning && (
          <>
            <div className="row-gap">
              <button className="btn primary" onClick={() => photoRef.current.click()} disabled={photoBusy || localScan}><Camera size={16} /> {photoBusy ? 'Analysing photo…' : localScan ? 'Loading on-device AI…' : 'Snap food photo'}</button>
              <button className="btn" onClick={() => localRef.current.click()} disabled={photoBusy || localScan} title="Free on-device object detection — no API, private"><ScanBarcode size={16} /> Offline AI scan</button>
              <button className="btn" onClick={startScan}><ScanBarcode size={16} /> Barcode</button>
            </div>
            <div className="row2" style={{ marginTop: 10 }}>
              <input className="inp" placeholder="or search: chocolate, oats…" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && search()} />
              <button className="btn" onClick={search} disabled={!query.trim()}><Search size={15} /> Search</button>
            </div>
          </>
        )}
        <div className="cam-wrap" style={{ display: scanning ? 'block' : 'none', minHeight: 280, marginTop: 10 }}>
          <div id="qr-reader" />
        </div>
        {scanning && <button className="btn ghost" onClick={stopScan}><X size={15} /> Stop camera</button>}
        {err && <p className="err-text">{err}</p>}
        {aiNotes && <p className="muted" style={{ fontSize: '.78rem', marginTop: 8 }}><Info size={11} style={{ verticalAlign: -1 }} /> {aiNotes}</p>}
        {ateMsg && <div className="sev-info box-sm" style={{ marginTop: 8 }}>{ateMsg}</div>}

        {results.length > 0 && (
          <div className="alert-list" style={{ marginTop: 12 }}>
            {results.map((p, i) => {
              const r = rateFood(p, conds);
              return (
                <button key={i} className="alert-item" style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => { setProduct(p); setRating(r); setResults([]); }}>
                  <UtensilsCrossed size={16} className="alert-ic" />
                  <div className="alert-body"><b>{p.name}</b><small>{p.kcal ?? '—'} kcal/100g{p.nutri ? ' · Nutri-Score ' + p.nutri.toUpperCase() : ''}</small></div>
                  <Tag tone={r.cls}>{r.score}</Tag>
                </button>
              );
            })}
          </div>
        )}

        {product && rating && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="food-card">
            <div className="food-head">
              <div><b>{product.name}</b><small className="muted"> per 100g{product.code ? ' · #' + product.code : ''}</small></div>
              {product.nutri && <span className={'nutri n' + product.nutri.toUpperCase()}>{product.nutri.toUpperCase()}</span>}
            </div>
            <div className="food-macros">
              <span><b>{product.kcal ?? '—'}</b> kcal</span>
              <span><b>{product.sugar ?? '—'}</b>g sugar</span>
              <span><b>{product.salt ?? '—'}</b>g salt</span>
              <span><b>{product.fat ?? '—'}</b>g fat</span>
              <span><b>{product.satfat ?? '—'}</b>g sat fat</span>
              <span><b>{product.protein ?? '—'}</b>g protein</span>
              <span><b>{product.fiber ?? '—'}</b>g fibre</span>
            </div>
            <div className={'food-rating ' + rating.cls}>
              <b>{rating.label} — {rating.score}/100 for you</b>
              {rating.reasons.map((r, i) => <span key={i}>· {r}</span>)}
            </div>
            <div className="row-gap">
              <input className="inp" type="number" min="10" max="1000" step="10" value={portion} onChange={e => setPortion(+e.target.value)} style={{ maxWidth: 110 }} title="portion in grams" />
              <select className="inp" value={meal} onChange={e => setMeal(e.target.value)} style={{ maxWidth: 130 }}>
                <option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="snack">Snack</option>
              </select>
              {product.ai ? (
                <>
                  <button className="btn primary" onClick={() => { logFood(); setAteMsg('Logged to your food table.'); }}><Plus size={15} /> I ate this</button>
                  <button className="btn ghost" onClick={() => { setProduct(null); setRating(null); setAiNotes(''); setAteMsg('Noted — left off the log.'); }}>Leave it</button>
                </>
              ) : (
                <button className="btn primary" onClick={logFood}><Plus size={15} /> Log {portion}g</button>
              )}
              <button className="btn ghost" onClick={() => { setProduct(null); setRating(null); setAiNotes(''); }}>Clear</button>
            </div>
          </motion.div>
        )}
      </Card>

      {/* today's intake */}
      {foods.length > 0 && (
        <Card title="Today's intake" sub={todayKcal ? Math.round(todayKcal) + ' kcal logged' : 'nothing logged yet today'}>
          {foods.filter(f => f.d === today()).slice(0, 8).map(f => (
            <div className="log-line" key={f.id}>
              <small>{f.meal}</small> {f.name} — {Math.round(f.kcal || 0)} kcal · score {f.score}
            </div>
          ))}
          {!foods.some(f => f.d === today()) && <p className="muted">Scan and log your first food today.</p>}
        </Card>
      )}

      {/* food log */}
      <Card title="Food log" sub={`${foods.length} entries — tap delete to remove`}>
        {foods.length === 0 ? <p className="muted">Nothing logged yet — scan a barcode above.</p> : (
          <div className="alert-list">
            {foods.slice(0, 30).map(f => (
              <div className="alert-item" key={f.id}>
                <Flame size={15} className="alert-ic" />
                <div className="alert-body">
                  <b>{f.name}</b>
                  <small>{f.d} · {f.meal} · {f.portion}g · {Math.round(f.kcal || 0)} kcal · {Math.round(f.sugar || 0)}g sugar · {Math.round(f.salt || 0)}g salt · score {f.score}</small>
                </div>
                <div className="alert-acts">
                  <button className="icon-btn danger" onClick={() => mutate(s => ({ foods: (s.foods || []).filter(x => x.id !== f.id) }))}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* diet planner */}
      <Card title="Your diet plan" sub={diet.length ? 'built from your detected conditions' : 'upload documents first — the plan adapts to your conditions'}>
        {diet.length === 0 && <p className="muted">No conditions detected yet. Upload a medical document in Documents and this becomes personalised.</p>}
        {diet.map((d, i) => (
          <div key={i} style={{ marginBottom: 16 }}>
            <b style={{ display: 'block', marginBottom: 6 }}>{conds.find(c => d.re.test(c.n))?.n || 'General'}</b>
            <div className="chips">
              {d.eat.map(x => <Tag key={x} tone="ok">Eat: {x}</Tag>)}
              {d.limit.map(x => <Tag key={x} tone="warn">Limit: {x}</Tag>)}
              {d.avoid.map(x => <Tag key={x} tone="info">Avoid: {x}</Tag>)}
            </div>
            <p className="muted" style={{ fontSize: '.82rem', marginTop: 4 }}><Info size={11} style={{ verticalAlign: -1 }} /> {d.note}</p>
          </div>
        ))}
        {diet.length > 0 && (
          <div className="sev-info box-sm">
            <b>Today\u2019s plate</b><br />½ plate vegetables or salad · ¼ lean protein (eggs, fish, beans, chicken) · ¼ whole grains or starchy veg · water with meals. Adjust portions to your weight goals.
          </div>
        )}
        <AiMealPlan conds={conds.map(c => c.n)} />
      </Card>
    </div>
  );
}

function AiMealPlan({ conds }) {
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState(null);
  const gen = async () => {
    setBusy(true); setPlan(null);
    const condTxt = conds.length ? 'The person has: ' + conds.join(', ') + '. ' : '';
    const ans = await askAI(
      `${condTxt}Write a simple 1-day meal plan (breakfast, lunch, dinner, snack) that fits these conditions. Use everyday foods, give rough portions, and keep it under 180 words. End with one hydration tip.`,
      { system: 'You are a practical diet assistant. Keep advice general, flag that a dietitian/doctor should confirm major changes, and never suggest stopping medication.', maxTokens: 400 }
    );
    setBusy(false);
    setPlan(ans || 'The meal planner is unavailable right now — try again in a moment.');
  };
  return (
    <div style={{ marginTop: 14 }}>
      <button className="btn sm" onClick={gen} disabled={busy}><Salad size={14} /> {busy ? 'Planning…' : plan ? 'Regenerate AI meal plan' : 'Generate AI meal plan'}</button>
      {plan && <div className="sev-info box-sm" style={{ marginTop: 10 }}><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{plan}</p></div>}
    </div>
  );
}
