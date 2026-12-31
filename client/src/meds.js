// Medicine label lookup + interaction screening — ported from the standalone tracker.
// Uses free public APIs: RxNav, openFDA, DailyMed.

const enc = encodeURIComponent;
const jget = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); return r.json(); };
const clip = (s, n = 900) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

export function drugName(line) {
  let n = line.trim().replace(/\(.*?\)/g, ' ').replace(/\b\d[\d.,\/]*\s*(mg|mcg|g|ml|iu|units?|%)?\b.*$/i, '');
  n = n.replace(/\b(tablet|caplet|capsule|caps|tab|tabs|po|bid|tid|qid|qd|qhs|prn|hr|hrs|hour|hours|daily|twice|once|with food|before|after|meals?|mouth|sublingual)\b.*$/i, '');
  n = n.trim().replace(/\s+/g, ' ');
  return n.length > 2 ? n.slice(0, 60) : line.trim().slice(0, 60);
}

const RX_INTEREST = ['boxed_warning', 'warnings', 'warnings_and_cautions', 'contraindications', 'drug_interactions', 'purpose', 'indications_and_usage', 'dosage_and_administration', 'adverse_reactions'];

export async function lookupDrug(name) {
  const out = { name, ok: false };
  try {
    const t = await jget(`https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${enc(name)}&maxEntries=1`);
    const c = t.approximateGroup && t.approximateGroup.candidate && t.approximateGroup.candidate[0];
    if (c && c.rxcui) {
      out.rxcui = c.rxcui; out.clean = c.name || name;
      try {
        const p = await jget(`https://rxnav.nlm.nih.gov/REST/rxcui/${c.rxcui}/properties.json`);
        if (p.properties) out.clean = p.properties.name || out.clean;
      } catch (e) {}
    }
  } catch (e) {}
  const q = out.clean || name;
  for (const field of ['openfda.brand_name', 'openfda.generic_name', 'openfda.substance_name']) {
    try {
      const d = await jget(`https://api.fda.gov/drug/label.json?search=${field}:${enc('"' + q + '"')}&limit=1`);
      const L = d.results && d.results[0];
      if (L) {
        out.ok = true; out.fda = true;
        for (const k of RX_INTEREST) if (L[k]) out[k] = L[k];
        if (L.openfda && L.openfda.brand_name) out.brand = L.openfda.brand_name[0];
        break;
      }
    } catch (e) {}
  }
  try {
    const d = await jget(`https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${enc(q)}`);
    const s = d.data && d.data[0];
    if (s) out.dailymed = `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${s.setid}`;
  } catch (e) {}
  if (!out.ok && !out.rxcui) out.err = 'No label found for "' + q + '". Check the spelling, or it may be a brand not in the US database.';
  return out;
}

export const PAIRS = [
  { a: /warfarin|coumadin|jitka|acenocoumarol|apixaban|rivaroxaban|dabigatran|edoxaban|heparin/i, b: /(aspirin|ibuprofen|naproxen|diclofenac|indomethacin|advil|motrin|aleve|celecoxib)/i, t: 'Blood thinner + NSAID painkiller: high risk of serious bleeding. Ask before taking any painkiller.' },
  { a: /methotrexate/i, b: /(ibuprofen|naproxen|aspirin|trimethoprim|bactrim|septra|probenecid)/i, t: 'Methotrexate + this drug can cause dangerous methotrexate toxicity. Usually held around the dose — confirm with your team.' },
  { a: /(lisinopril|enalapril|ramipril|perindopril|captopril)/i, b: /(spironolactone|eplerenone|amiloride|triamterene|potassium)/i, t: 'ACE inhibitor + potassium-sparing drug: risk of dangerous high potassium. Levels are usually monitored.' },
  { a: /digoxin/i, b: /(amiodarone|verapamil|diltiazem|clarithromycin|erythromycin|itraconazole|spironolactone)/i, t: 'Digoxin + this drug can raise digoxin to toxic levels.' },
  { a: /(sertraline|fluoxetine|paroxetine|escitalopram|citalopram|venlafaxine|duloxetine|fluvoxamine)/i, b: /(tramadol|fentanyl|tapentadol|linezolid|selegiline|moclobemide|pethidine|meperidine)/i, t: 'Serotonin medicines together: risk of serotonin syndrome (agitation, fever, fast heart, muscle stiffness).' },
  { a: /(simvastatin|lovastatin|atorvastatin|rosuvastatin|pravastatin)/i, b: /(clarithromycin|erythromycin|telithromycin|itraconazole|ketoconazole|posaconazole|cyclosporine|gemfibrozil)/i, t: 'Statin + this drug raises statin levels — muscle damage risk. Often the statin is paused.' },
  { a: /ciprofloxacin|levofloxacin|moxifloxacin|norfloxacin/i, b: /(antacid|magnesium|aluminium|calcium carbonate|iron|zinc|sucralfate)/i, t: 'This antibiotic binds these products — separate doses by at least 2 hours or the antibiotic may not work.' },
  { a: /levothyroxine|synthroid/i, b: /(calcium|iron|antacid|cholestyramine|colestipol|omeprazole|lansoprazole)/i, t: 'These can block levothyroxine absorption — usually taken several hours apart.' },
  { a: /(metformin)/i, b: /(contrast|iodinated)/i, t: 'Metformin + iodinated contrast scans: usually paused around the scan — tell the imaging team.' },
  { a: /tamsulosin|doxazosin|prazosin|terazosin|alfuzosin/i, b: /(sildenafil|tadalafil|vardenafil|tamsulosin)/i, t: 'Alpha-blocker + PDE5 inhibitor: risk of a big drop in blood pressure.' },
];

export function interactions(rx) {
  const hits = [], names = rx.map(m => (m.res && (m.res.clean || m.res.name)) || m.name);
  for (let i = 0; i < rx.length; i++) for (let j = i + 1; j < rx.length; j++) {
    const n1 = names[i], n2 = names[j];
    for (const p of PAIRS) {
      if ((p.a.test(n1) && p.b.test(n2)) || (p.a.test(n2) && p.b.test(n1))) hits.push({ pair: n1 + ' + ' + n2, t: p.t });
    }
    const l1 = (rx[i].res && rx[i].res.drug_interactions || '').toLowerCase();
    const l2 = (rx[j].res && rx[j].res.drug_interactions || '').toLowerCase();
    const key = n2.split(' ')[0].toLowerCase(), key2 = n1.split(' ')[0].toLowerCase();
    if (key.length > 4 && l1.includes(key)) hits.push({ pair: n1 + ' ↔ ' + n2, t: 'The official label for ' + n1 + ' mentions ' + n2 + ' under drug interactions. Read that section carefully.' });
    if (key2.length > 4 && l2.includes(key2)) hits.push({ pair: n1 + ' ↔ ' + n2, t: 'The official label for ' + n2 + ' mentions ' + n1 + ' under drug interactions. Read that section carefully.' });
  }
  const seen = new Set(), out = [];
  for (const h of hits) { const k = h.pair + h.t.slice(0, 30); if (!seen.has(k)) { seen.add(k); out.push(h); } }
  return out;
}

export const TIMING = [
  [/omeprazole|pantoprazole|lansoprazole|esomeprazole/i, 'PPIs work best before breakfast.'],
  [/furosemide|bumetanide|torasemide/i, 'Water tablets are usually taken in the morning to avoid night-time trips.'],
  [/simvastatin/i, 'Simvastatin is usually taken in the evening.'],
  [/metformin/i, 'Metformin is usually taken with food to reduce stomach upset.'],
  [/levothyroxine|synthroid/i, 'Levothyroxine is taken on an empty stomach, well away from coffee, calcium and iron.'],
  [/prednisolone|prednisone/i, 'Steroids are often taken with food, in the morning.'],
];
export const timing = name => { const h = TIMING.find(([r]) => r.test(name)); return h ? h[1] : ''; };
export { clip };
