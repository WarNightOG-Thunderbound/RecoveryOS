/* MaHaHealthHub extra features: medicines lookup, account/backup, settings,
   streaks, export/import, PWA install. Loads after index.html's script.
   Uses globals defined there: D, tab, msg, save, esc, card, check, op, lines,
   today, day, stop, render, go, OPS. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const enc = encodeURIComponent;
const jget = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); return r.json(); };
const hasFB = () => window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && window.FIREBASE_CONFIG.databaseURL && window.firebase;
D.rx = D.rx || [];            // [{line, name, res:{...}}]
D.acct = D.acct || {};

/* splash screen */
addEventListener('load', () => setTimeout(() => { const s = $('#splash'); if (s) s.classList.add('gone'); }, 400));
setTimeout(() => { const s = $('#splash'); if (s) s.classList.add('gone'); }, 4000);

/* toast */
let toastT = null;
function toast(t){ const el = $('#toast'); if (!el) return; el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }

/* scroll-reveal observer */
let rvObs = null;
function observeRv(){
  if (!rvObs) rvObs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rvObs.unobserve(e.target); } }), { threshold: .08 });
  document.querySelectorAll('.rv:not(.in)').forEach(el => rvObs.observe(el));
}

/* ---------------- navigation ---------------- */
const EXTRA = [['drugs','Medicines'],['account','Account'],['settings','Settings']];
const BASE = () => D.p ? [['today','Today'],['scan','Scan'],['progress','Progress'],['profile','My surgery']] : [['profile','My surgery']];
function navHtml(){
  return [...BASE(), ...EXTRA].map(([k,n])=>`<button class="${tab==k?'on':''}" onclick="go('${k}')">${n}</button>`).join('');
}
const VIEWS = { drugs: vDrugs, account: vAccount, settings: vSettings };
const _render = render;
render = function(){
  const y = scrollY;
  const app = $('#app'); app.classList.remove('swap'); void app.offsetWidth; app.classList.add('swap');
  if (VIEWS[tab]) { $('#nav').innerHTML = navHtml(); VIEWS[tab](); }
  else { _render(); $('#nav').innerHTML = navHtml(); afterRender(); }
  requestAnimationFrame(() => scrollTo(0, y));
  observeRv();
};
const _go = go;
go = function(t){
  if (!t) t = D.p ? 'today' : 'profile';
  if (!D.p && !['profile','account','settings','drugs'].includes(t)) t = 'profile';
  stop(); tab = t; msg = ''; render(); scrollTo(0,0);
};
function afterRender(){
  if (tab === 'today' && D.p) $('#app').insertAdjacentHTML('beforeend', streakCard());
}

/* ---------------- streaks + sparkline ---------------- */
function streak(){
  const days = new Set(D.log.map(e => e.d)); let s = 0, d = new Date();
  if (!days.has(d.toLocaleDateString('en-CA'))) d.setDate(d.getDate() - 1); // today not due yet
  while (days.has(d.toLocaleDateString('en-CA'))) { s++; d.setDate(d.getDate() - 1); }
  return s;
}
function streakCard(){
  const s = streak();
  const pain = D.log.filter(e => e.pain != null).slice(0, 14).reverse();
  let spark = '';
  if (pain.length > 1) {
    const vs = pain.map(e => e.pain), lo = Math.min(...vs), hi = Math.max(...vs) || 1;
    const pts = vs.map((v,i)=>`${(i*100/(vs.length-1)).toFixed(1)},${(58-(v-lo)/(hi-lo||1)*50).toFixed(1)}`).join(' ');
    spark = `<svg viewBox="0 0 100 64" width="100%" preserveAspectRatio="none" style="height:64px"><polyline points="${pts}" fill="none" stroke="#4fd1a5" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg><small>Pain, last ${vs.length} check-ins (0 = none)</small>`;
  }
  return card(`<h2>Your rhythm</h2><p class="streak">${s} day${s==1?'':'s'} check-in streak</p>${spark}`);
}

/* ---------------- medicines ---------------- */
// Strip dose/frequency words to get a searchable drug name.
function drugName(line){
  let n = line.trim().replace(/\(.*?\)/g,' ').replace(/\b\d[\d.,\/]*\s*(mg|mcg|g|ml|iu|units?|%)?\b.*$/i,'');
  n = n.replace(/\b(tablet|caplet|capsule|caps|tab|tabs|po|bid|tid|qid|qd|qhs|prn|hr|hrs|hour|hours|daily|twice|once|with food|before|after|meals?|mouth|sublingual)\b.*$/i,'');
  n = n.trim().replace(/\s+/g,' ');
  return n.length > 2 ? n.slice(0, 60) : line.trim().slice(0, 60);
}
const RX_INTEREST = ['boxed_warning','warnings','warnings_and_cautions','contraindications','drug_interactions','purpose','indications_and_usage','dosage_and_administration','adverse_reactions'];
const clip = (s,n=900) => { s = String(s||'').replace(/\s+/g,' ').trim(); return s.length > n ? s.slice(0,n)+'…' : s; };

async function lookupDrug(name){
  const out = { name, ok:false };
  // 1) RxNav: normalise to a proper generic name + rxcui
  try {
    const t = await jget(`https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${enc(name)}&maxEntries=1`);
    const c = t.approximateGroup && t.approximateGroup.candidate && t.approximateGroup.candidate[0];
    if (c && c.rxcui) {
      out.rxcui = c.rxcui; out.clean = c.name || name;
      try { const p = await jget(`https://rxnav.nlm.nih.gov/REST/rxcui/${c.rxcui}/properties.json`);
        if (p.properties) out.clean = p.properties.name || out.clean; } catch(e){}
    }
  } catch(e){}
  const q = out.clean || name;
  // 2) openFDA label (brand, then generic)
  for (const field of ['openfda.brand_name','openfda.generic_name','openfda.substance_name']) {
    try {
      const d = await jget(`https://api.fda.gov/drug/label.json?search=${field}:${enc('"'+q+'"')}&limit=1`);
      const L = d.results && d.results[0];
      if (L) {
        out.ok = true; out.fda = true;
        for (const k of RX_INTEREST) if (L[k]) out[k] = L[k];
        if (L.openfda && L.openfda.brand_name) out.brand = L.openfda.brand_name[0];
        break;
      }
    } catch(e){}
  }
  // 3) DailyMed fallback: find the SPL set id for a deep link
  try {
    const d = await jget(`https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${enc(q)}`);
    const s = d.data && d.data[0];
    if (s) out.dailymed = `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${s.setid}`;
  } catch(e){}
  if (!out.ok && !out.rxcui) out.err = 'No label found for "' + q + '". Check the spelling, or it may be a brand not in the US database.';
  return out;
}

// Curated high-risk combinations — checked against entered names AND label text.
const PAIRS = [
  {a:/warfarin|coumadin|jitka|acenocoumarol|apixaban|rivaroxaban|dabigatran|edoxaban|heparin/i, b:/(aspirin|ibuprofen|naproxen|diclofenac|indomethacin|advil|motrin|aleve|celecoxib)/i, t:'Blood thinner + NSAID painkiller: high risk of serious bleeding. Ask before taking any painkiller.'},
  {a:/methotrexate/i, b:/(ibuprofen|naproxen|aspirin|trimethoprim|bactrim|septra|probenecid)/i, t:'Methotrexate + this drug can cause dangerous methotrexate toxicity. Usually held around the dose — confirm with your team.'},
  {a:/(lisinopril|enalapril|ramipril|perindopril|captopril)/i, b:/(spironolactone|eplerenone|amiloride|triamterene|potassium)/i, t:'ACE inhibitor + potassium-sparing drug: risk of dangerous high potassium. Levels are usually monitored.'},
  {a:/digoxin/i, b:/(amiodarone|verapamil|diltiazem|clarithromycin|erythromycin|itraconazole|spironolactone)/i, t:'Digoxin + this drug can raise digoxin to toxic levels.'},
  {a:/(sertraline|fluoxetine|paroxetine|escitalopram|citalopram|venlafaxine|duloxetine|fluvoxamine)/i, b:/(tramadol|fentanyl|tapentadol|linezolid|selegiline|moclobemide|pethidine|meperidine)/i, t:'Serotonin medicines together: risk of serotonin syndrome (agitation, fever, fast heart, muscle stiffness).'},
  {a:/(simvastatin|lovastatin|atorvastatin|rosuvastatin|pravastatin)/i, b:/(clarithromycin|erythromycin|telithromycin|itraconazole|ketoconazole|posaconazole|cyclosporine|gemfibrozil)/i, t:'Statin + this drug raises statin levels — muscle damage risk. Often the statin is paused.'},
  {a:/ciprofloxacin|levofloxacin|moxifloxacin|norfloxacin/i, b:/(antacid|magnesium|aluminium|calcium carbonate|iron|zinc|sucralfate)/i, t:'This antibiotic binds these products — separate doses by at least 2 hours or the antibiotic may not work.'},
  {a:/levothyroxine|synthroid/i, b:/(calcium|iron|antacid|cholestyramine|colestipol|omeprazole|lansoprazole)/i, t:'These can block levothyroxine absorption — usually taken several hours apart.'},
  {a:/(metformin)/i, b:/(contrast|iodinated)/i, t:'Metformin + iodinated contrast scans: usually paused around the scan — tell the imaging team.'},
  {a:/tamsulosin|doxazosin|prazosin|terazosin|alfuzosin/i, b:/(sildenafil|tadalafil|vardenafil|tamsulosin)/i, t:'Alpha-blocker + PDE5 inhibitor: risk of a big drop in blood pressure.'},
];
function interactions(rx){
  const hits = [], names = rx.map(m => (m.res && (m.res.clean || m.res.name)) || m.name);
  for (let i = 0; i < rx.length; i++) for (let j = i + 1; j < rx.length; j++) {
    const n1 = names[i], n2 = names[j];
    for (const p of PAIRS) {
      if ((p.a.test(n1) && p.b.test(n2)) || (p.a.test(n2) && p.b.test(n1))) hits.push({pair: n1+' + '+n2, t: p.t});
    }
    // cross-check label text for the other drug's name
    const l1 = (rx[i].res && rx[i].res.drug_interactions || '').toLowerCase();
    const l2 = (rx[j].res && rx[j].res.drug_interactions || '').toLowerCase();
    const key = n2.split(' ')[0].toLowerCase(), key2 = n1.split(' ')[0].toLowerCase();
    if (key.length > 4 && l1.includes(key)) hits.push({pair: n1+' ↔ '+n2, t:'The official label for '+n1+' mentions '+n2+' under drug interactions. Read that section carefully.'});
    if (key2.length > 4 && l2.includes(key2)) hits.push({pair: n1+' ↔ '+n2, t:'The official label for '+n2+' mentions '+n1+' under drug interactions. Read that section carefully.'});
  }
  // dedupe
  const seen = new Set(), out = [];
  for (const h of hits) { const k = h.pair + h.t.slice(0,30); if (!seen.has(k)) { seen.add(k); out.push(h); } }
  return out;
}
const TIMING = [
  [/omeprazole|pantoprazole|lansoprazole|esomeprazole/i,'PPIs work best before breakfast.'],
  [/furosemide|bumetanide|torasemide/i,'Water tablets are usually taken in the morning to avoid night-time trips.'],
  [/simvastatin/i,'Simvastatin is usually taken in the evening.'],
  [/metformin/i,'Metformin is usually taken with food to reduce stomach upset.'],
  [/levothyroxine|synthroid/i,'Levothyroxine is taken on an empty stomach, well away from coffee, calcium and iron.'],
  [/prednisolone|prednisone/i,'Steroids are often taken with food, in the morning.'],
];
function timing(name){ const h = TIMING.find(([r]) => r.test(name)); return h ? h[1] : ''; }

function medCard(m, i){
  const r = m.res;
  let inner = `<p><b>${esc(m.line)}</b></p>`;
  if (m.busy) inner += `<div class="skel"></div><div class="skel" style="width:72%"></div><div class="skel" style="width:88%"></div><p><small>Fetching official label…</small></p>`;
  else if (!r) inner += `<div class="mgrid"><button data-a="look" data-i="${i}">Look up label</button><button data-a="web" data-i="${i}">Sources &amp; timing</button></div>`;
  else {
    inner += `<p>${r.ok ? '<span class="pill">US FDA label</span>' : ''}${r.clean && r.clean!=m.name ? '<span class="pill">'+esc(r.clean)+'</span>' : ''}${r.dailymed ? '<span class="pill">DailyMed</span>' : ''}${!r.ok ? '<span class="pill">not found</span>' : ''}</p>`;
    if (r.err) inner += card(esc(r.err),'amb');
    if (r.boxed_warning && r.boxed_warning[0]) inner += card('<b>⚠ BOXED WARNING (FDA)</b><br>'+esc(clip(r.boxed_warning[0],500)),'dangerbox red');
    if (r.warnings) inner += card('<b>Warnings</b><br>'+esc(clip(r.warnings[0],700)),'warnbox amb');
    if (r.drug_interactions) inner += card('<b>Drug interactions (label)</b><br>'+esc(clip(r.drug_interactions[0],700)),'warnbox amb');
    if (r.dosage_and_administration) inner += card('<b>Dosage &amp; administration</b><br>'+esc(clip(r.dosage_and_administration[0],500)),'okbox ok');
    const t = timing(r.clean || m.name);
    inner += `<div class="mgrid"><button data-a="look" data-i="${i}">Refresh</button><button data-a="web" data-i="${i}">Web sources</button></div>`;
    if (t) inner += `<p><b>Timing tip:</b> ${esc(t)} Always follow your prescription and pharmacist.</p>`;
    if (r.dailymed) inner += `<p><a href="${r.dailymed}" target="_blank" rel="noopener">Official label on DailyMed ↗</a></p>`;
  }
  inner += `<div class="mgrid"><button class="sharp" data-a="del" data-i="${i}">Remove</button></div>`;
  return card(inner);
}
async function doLookup(i){
  const m = D.rx[i], st = $('#rxst'+i); if (!m || m.busy) return;
  m.busy = true; st.textContent = 'Looking up official sources…'; save(); render();
  try { m.res = await lookupDrug(m.name); }
  catch(e){ m.res = { name:m.name, ok:false, err:'Lookup failed (offline?). Try again when connected.' }; }
  m.busy = false; save(); render();
}
function vDrugs(){
  $('#app').innerHTML = `<h1>Medicines</h1>` +
  card(`<p>Paste your prescription or discharge summary below — one medicine per line. MaHaHealthHub fetches the official US label (openFDA / DailyMed / RxNav, free public APIs) and checks for dangerous combinations it knows about.</p>
  <p><b>It is not a pharmacist or doctor.</b> It cannot check every interaction, and labels are US data. Always confirm with your surgical team or pharmacist, especially before starting anything new.</p>
  <label>Prescription text or medicine names<textarea id="rxin" rows="5" placeholder="Apixaban 5 mg twice daily&#10;Metformin 500 mg with breakfast&#10;Paracetamol 1 g as needed"></textarea></label>
  <button id="rxadd">Add medicines</button><div id="rxst"></div>`) +
  (D.rx.length ? D.rx.map((m,i)=>`<div id="rxm${i}">${medCard(m,i)}</div>`).join('') : card('<p>No medicines saved yet.</p>')) +
  card(`<h2>Check interactions</h2><button id="rxint">Run interaction check</button><div id="rxout"></div>`);
  $('#rxadd').onclick = () => {
    const linesIn = $('#rxin').value.split('\n').map(l => l.trim()).filter(Boolean);
    if (!linesIn.length) return;
    let added = 0;
    for (const l of linesIn) {
      const name = drugName(l);
      if (!D.rx.some(m => m.name.toLowerCase() === name.toLowerCase())) { D.rx.push({ line:l.slice(0,120), name }); added++; }
    }
    $('#rxin').value = ''; save(); render();
    if (added) setTimeout(() => D.rx.forEach((m,i)=>{ if(!m.res && !m.busy) doLookup(i); }), 300);
  };
  $('#app').querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    const i = +b.dataset.i, m = D.rx[i]; if (!m) return;
    if (b.dataset.a === 'del') { D.rx.splice(i,1); save(); render(); }
    else if (b.dataset.a === 'look') doLookup(i);
    else if (b.dataset.a === 'web') {
      const q = m.res && m.res.clean ? m.res.clean : m.name;
      $('#rxout').innerHTML = card(`<p>Search the web for "${esc(q)}" interactions and side effects:</p>
      <p><a href="https://www.google.com/search?q=${enc(q+' drug interactions side effects')}">Google search ↗</a><br>
      <a href="https://dailymed.nlm.nih.gov/dailymed/search.cfm?query=${enc(q)}">DailyMed (US labels) ↗</a><br>
      <a href="https://medlineplus.gov/druginformation.html">MedlinePlus drug info ↗</a></p>
      <p><b>Drugs.com interaction checker</b> (manual entry): <a href="https://www.drugs.com/drug_interactions.html">drugs.com/drug_interactions.html ↗</a></p>`);
      scrollTo(0, document.body.scrollHeight);
    }
  });
  $('#rxint').onclick = () => {
    const hits = interactions(D.rx);
    $('#rxout').innerHTML = card(hits.length
      ? `<h2>⚠ Possible interactions (${hits.length})</h2>` + hits.map(h => `<p class="dangerbox" style="padding:8px 10px;border-radius:8px;margin:6px 0"><b>${esc(h.pair)}</b><br>${esc(h.t)}</p>`).join('') + `<p><b>Tell your surgical team or pharmacist about all of these before your next dose.</b></p>`
      : `<h2>No known dangerous combinations detected</h2><p>This only covers the pairs MaHaHealthHub knows about plus label text mentions. It is not a complete check — your pharmacist can run a full screen.</p>`, hits.length ? 'dangerbox red' : 'okbox ok');
    scrollTo(0, document.body.scrollHeight);
  };
}

/* ---------------- account / cloud backup ---------------- */
let fbApp = null, fbAuth = null, fbDb = null, fbUser = null;
function fbInit(){
  if (!hasFB() || fbApp) return !!fbApp;
  try {
    fbApp = firebase.initializeApp(window.FIREBASE_CONFIG);
    fbAuth = firebase.auth(); fbDb = firebase.database();
    fbAuth.onAuthStateChanged(u => { fbUser = u; if (['account'].includes(tab)) render(); });
    return true;
  } catch(e){ return false; }
}
function vAccount(){
  const cfg = hasFB();
  $('#app').innerHTML = `<h1>Account</h1>` +
  (cfg ? card(`<p>Signed in as <b>${esc(fbUser ? fbUser.email : '…')}</b></p>
    <div class="mgrid"><button id="fbup">Save to cloud</button><button id="fbdown" style="background:#fff;color:#191919">Load cloud data</button></div>
    <button id="fbout">Sign out</button>
    <p><small>Cloud sync stores your check-ins, medicines and settings in Firebase Realtime Database under your account (free Spark tier). Photos stay on this device. Sync runs on demand — tap Save after big changes.</small></p>
    <div id="fbst"></div>`)
  : card(`<h2>Cloud account (optional)</h2>
    <p>MaHaHealthHub works fully without an account — everything stays on this device. To sync across devices, create a free Firebase project and paste its config into <code>firebase-config.js</code>, then reload. Steps are in that file's comments.</p>
    <p><small>Your data never leaves this phone unless you set up Firebase and tap "Save backup to cloud".</small></p>`)) +
  card(`<h2>Data on this device</h2>
    <p>${D.log.length} check-ins · ${D.ph.length} photos · ${D.rx.length} medicines</p>
    <button id="ex">Download backup (JSON)</button>
    <label>Restore backup<input type="file" id="im" accept="application/json,.json"></label>
    <div id="imst"></div>`) +
  card(`<h2>Install app</h2><div id="inst"></div><p><small>Installing lets MaHaHealthHub open full-screen like a native app and enables reminders.</small></p>`);
  if (cfg && fbInit()) {
    $('#fbout').onclick = () => fbAuth.signOut();
    if (fbUser) {
      const ref = () => fbDb.ref('users/' + fbUser.uid + '/appdata');
      $('#fbup').onclick = async () => { try { await ref().set({ data: D, ts: Date.now() }); D._synced = Date.now(); save(); toast('Backup saved to cloud'); $('#fbst').innerHTML = ''; } catch(e){ $('#fbst').innerHTML = card('Sync failed: '+esc(e.message),'dangerbox red'); } };
      $('#fbdown').onclick = async () => { try { const s = await ref().once('value'); const v = s.val(); if (v && v.data) { Object.assign(D, v.data); D.rx = D.rx||[]; save(); render(); toast('Cloud data loaded'); } else $('#fbst').innerHTML = card('No cloud data found yet — tap Save to cloud first.','amb'); } catch(e){ $('#fbst').innerHTML = card('Load failed: '+esc(e.message),'dangerbox red'); } };
      if (D._synced) $('#fbst').innerHTML = `<p><small>Last synced: ${new Date(D._synced).toLocaleString()}</small></p>`;
    } else {
      $('#app .c').insertAdjacentHTML('beforeend', `<label>Email<input type="email" id="fbe" autocomplete="email"></label><label>Password<input type="password" id="fbp" autocomplete="current-password"></label><button id="fbin">Sign in</button><button id="fbreg" style="background:#fff;color:#191919">Create account</button><div id="fbmsg"></div>`);
      const go2 = async reg => { const e = $('#fbe').value.trim(), p = $('#fbp').value; if (!e || p.length < 6) return $('#fbmsg').innerHTML = card('Enter an email and a password of 6+ characters.','amb'); try { if (reg) await fbAuth.createUserWithEmailAndPassword(e,p); else await fbAuth.signInWithEmailAndPassword(e,p); } catch(err){ $('#fbmsg').innerHTML = card(esc(err.message),'dangerbox red'); } };
      $('#fbin').onclick = () => go2(false); $('#fbreg').onclick = () => go2(true);
    }
  }
  $('#ex').onclick = () => {
    const blob = new Blob([JSON.stringify(D)], {type:'application/json'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'recoveryos-backup-' + today() + '.json'; a.click(); URL.revokeObjectURL(a.href);
  };
  $('#im').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { const d = JSON.parse(rd.result); if (!d || typeof d !== 'object' || !Array.isArray(d.log)) throw 0;
      if (confirm('Replace all data on this device with the backup?')) { Object.assign(D, d); D.rx = D.rx||[]; save(); go('profile'); }
    } catch(x){ $('#imst').innerHTML = card('That file is not a MaHaHealthHub backup.','dangerbox red'); } };
    rd.readAsText(f);
  };
  // install
  const inst = $('#inst');
  if (window.deferredPrompt) inst.innerHTML = `<button id="doInst">Install MaHaHealthHub</button>`;
  else inst.innerHTML = `<p>On Android/Chrome: browser menu → "Install app" or "Add to Home screen".<br>On iPhone/iPad: Share button → "Add to Home Screen".</p>`;
  const di = $('#doInst'); if (di) di.onclick = async () => { window.deferredPrompt.prompt(); const r = await window.deferredPrompt.userChoice; window.deferredPrompt = null; render(); };
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.deferredPrompt = e; if (tab === 'settings' || tab === 'account') render(); });

/* ---------------- settings ---------------- */
function vSettings(){
  const s = D.set || (D.set = {});
  $('#app').innerHTML = `<h1>Settings</h1>` +
  card(`<h2>Appearance</h2>
    <label>Accent colour<input type="color" id="ac" value="${s.accent || '#4fd1a5'}"></label>
    <label>Text size<select id="fs"><option value="1" ${s.fs==1||!s.fs?'selected':''}>Normal</option><option value="1.15" ${s.fs==1.15?'selected':''}>Large</option><option value="1.3" ${s.fs==1.3?'selected':''}>Extra large</option></select></label>`) +
  card(`<h2>Daily reminder</h2>
    <p>Get a notification to do your check-in. Works best when the app is installed.</p>
    <label class="switch"><input type="checkbox" id="remOn" ${s.remind && s.remind.on ? 'checked' : ''}><i></i></label><span>Remind me every day</span>
    <label>Time<input type="time" id="remT" value="${s.remind ? s.remind.t : '09:00'}"></label>
    <button id="remSave">Save reminder</button><div id="remst"></div>`) +
  card(`<h2>Privacy</h2>
    <p>All data lives in this browser's local storage on this device. Nothing is sent anywhere unless you set up Firebase and use cloud backup. Clearing browser data erases everything — use Account → Download backup first.</p>`);
  $('#ac').oninput = e => { s.accent = e.target.value; document.documentElement.style.setProperty('--g', s.accent); save(); };
  if (s.accent) document.documentElement.style.setProperty('--g', s.accent);
  $('#fs').onchange = e => { s.fs = +e.target.value; document.documentElement.style.setProperty('--fs', s.fs); document.body.style.fontSize = 'calc(16px * ' + s.fs + ')'; save(); };
  if (s.fs && s.fs !== 1) document.body.style.fontSize = 'calc(16px * ' + s.fs + ')';
  $('#remSave').onclick = async () => {
    const on = $('#remOn').checked, t = $('#remT').value || '09:00';
    if (on && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch(e){} }
    s.remind = { on, t }; save(); render();
  };
}
// reminder ticker
setInterval(() => {
  const s = D.set && D.set.remind;
  if (!s || !s.on || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date(), key = now.toLocaleDateString('en-CA');
  const [h, m] = s.t.split(':').map(Number);
  if (now.getHours() === h && now.getMinutes() === m && D._reminded !== key) {
    D._reminded = key; save();
    try { new Notification('MaHaHealthHub', { body: 'Time for your daily check-in.', icon: 'icon.svg' }); } catch(e){}
  }
}, 30000);

/* boot: make sure nav shows extra tabs on first paint */
render();
})();
