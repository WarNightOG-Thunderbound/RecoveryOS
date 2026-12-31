/* OrangeNight — health document analyst. Auth-gated dashboard:
   documents -> analysis -> alerts -> analytics. Firebase RTDB sync (Spark-safe).
   Not a medical device. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const enc = encodeURIComponent;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const today = () => new Date().toLocaleDateString('en-CA');
const jget = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); return r.json(); };
const loadJS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
const hasFB = () => window.FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.databaseURL && window.firebase;

/* ---------------- store ---------------- */
let S = { docs: [], alerts: [], profile: {}, settings: { notify: true }, log: [] };
try { S = Object.assign(S, JSON.parse(localStorage.on1 || '{}')); } catch (e) {}
const save = () => { try { localStorage.on1 = JSON.stringify(S); } catch (e) {} debSync(); };

/* ---------------- tiny toast ---------------- */
let toastT = null;
function toast(t){ const el = $('#toast'); if (!el) return; el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2800); }

/* ---------------- splash ---------------- */
addEventListener('load', () => setTimeout(() => { const s = $('#splash'); if (s) s.classList.add('gone'); }, 400));
setTimeout(() => { const s = $('#splash'); if (s) s.classList.add('gone'); }, 4000);

/* ---------------- knowledge bases ---------------- */
// conditions: regex -> guidance. red = seek care now-ish, avoid = things to avoid, take = helpful
const CONDS = [
 [/diabet/i, { n:'Diabetes', red:['very high or very low blood sugar symptoms','confusion','excessive thirst with vomiting'], avoid:['skipping insulin or tablets without advice','large sugary drinks when sugar is high'], take:['check blood sugar as advised','keep hydrated','foot checks daily'], wiki:'Diabetes mellitus' }],
 [/asthma/i, { n:'Asthma', red:['severe breathlessness','cannot speak full sentences','blue lips'], avoid:['stopping preventer inhaler','smoking'], take:['keep reliever inhaler handy','know your action plan'], wiki:'Asthma' }],
 [/hypertension|high blood pressure/i, { n:'High blood pressure', red:['severe headache with vision changes','chest pain','one-sided weakness'], avoid:['stopping blood-pressure tablets suddenly','very salty diet'], take:['take tablets same time daily','home readings if advised'], wiki:'Hypertension' }],
 [/hypotension|low blood pressure/i, { n:'Low blood pressure', red:['fainting','confusion'], avoid:['skipping fluids'], take:['rise slowly','salt only if doctor advised'], wiki:'Hypotension' }],
 [/cholesterol|statin|simvastatin|atorvastatin|rosuvastatin/i, { n:'Cholesterol / statin', red:['unexplained severe muscle pain with dark urine'], avoid:['grapefruit in large amounts with some statins','stopping statin without advice'], take:['evening dose if prescribed so','report muscle pain'], wiki:'Statin' }],
 [/ulcer|gerd|acid reflux|heartburn| Barrett/i, { n:'Ulcer / reflux', red:['vomiting blood','black tarry stools','severe worsening pain'], avoid:['NSAIDs like ibuprofen if advised','late heavy meals','lying flat after eating'], take:['small meals','upright after meals'], wiki:'Gastroesophageal reflux disease' }],
 [/anxiety|panic|depression|ssri|sertraline|escitalopram|fluoxetine/i, { n:'Mental health', red:['thoughts of self-harm','inability to function'], avoid:['stopping antidepressants suddenly','alcohol to cope'], take:['keep appointments','breathing exercises'], wiki:'Anxiety' }],
 [/thyroid|levothyroxine|synthroid|hyperthyroid|hypothyroid/i, { n:'Thyroid', red:['chest pain or racing heart'], avoid:['taking with calcium/iron/coffee','stopping levothyroxine'], take:['empty stomach, same time daily','separate from calcium/iron by 4h'], wiki:'Thyroid' }],
 [/asthma|copd/i, { n:'COPD', red:['rapid breathing at rest','confusion'], avoid:['smoking'], take:['pulmonary rehab if offered'], wiki:'Chronic obstructive pulmonary disease' }],
 [/epilep|seizure/i, { n:'Epilepsy / seizures', red:['seizure lasting >5 min','repeated seizures','injury during seizure'], avoid:['missing doses','sleep deprivation','alcohol excess'], take:['medication adherence','seizure diary'], wiki:'Epilepsy' }],
 [/ckd|chronic kidney|renal failure|dialysis/i, { n:'Kidney disease', red:['little or no urine','severe swelling','confusion'], avoid:['NSAIDs','high salt','dehydration'], take:['monitor blood pressure','fluid limits if advised'], wiki:'Chronic kidney disease' }],
 [/heart failure|cardiac|post-mi|stent|bypass/i, { n:'Heart condition', red:['worsening breathlessness','weight gain >2kg/day','chest pain'], avoid:['skipping diuretics','excess salt'], take:['daily weights','medication adherence'], wiki:'Heart failure' }],
 [/osteoporosis|bone density|calcium|vitamin d/i, { n:'Bone health', red:['back pain with height loss','fracture'], avoid:['smoking','excess alcohol'], take:['weight-bearing exercise','vitamin D if advised'], wiki:'Osteoporosis' }],
 [/arthritis|rheumatoid|osteoarthritis|joint/i, { n:'Arthritis', red:['hot swollen joint with fever','inability to bear weight'], avoid:['overuse of damaged joint'], take:['low-impact exercise','physio exercises'], wiki:'Arthritis' }],
 [/anemia|iron deficiency|b12/i, { n:'Anaemia', red:['chest pain','severe breathlessness','fainting'], avoid:['ignoring fatigue'], take:['iron-rich foods if advised'], wiki:'Anemia' }],
 [/ibs|crohn|colitis|ulcerative|bowel/i, { n:'Bowel condition', red:['blood in stool','severe abdominal pain','unintentional weight loss'], avoid:['trigger foods','NSAIDs'], take:['hydration','food diary'], wiki:'Irritable bowel syndrome' }],
 [/uti|urinary tract|cystitis/i, { n:'Urinary infection', red:['fever with back/flank pain','vomiting','confusion (elderly)'], avoid:['holding urine'], take:['finish antibiotic course','water intake'], wiki:'Urinary tract infection' }],
 [/eczema|psoriasis|dermatitis|skin/i, { n:'Skin condition', red:['spreading redness','fever','blisters'], avoid:['scratching','harsh soaps','known triggers'], take:['emollients','trigger diary'], wiki:'Eczema' }],
 [/migraine/i, { n:'Migraine', red:['thunderclap worst-ever headache','headache with fever/stiff neck','new weakness'], avoid:['skipping meals','known triggers','medication overuse'], take:['dark quiet room','hydration'], wiki:'Migraine' }],
 [/obesity|bmi|weight loss/i, { n:'Weight management', red:['chest pain','severe breathlessness'], avoid:['crash diets','skipping prescribed medication'], take:['gradual changes','protein + vegetables'], wiki:'Obesity' }],
 [/pregnan|antenatal|postpartum/i, { n:'Pregnancy / postpartum', red:['heavy bleeding','severe headache with vision changes','reduced fetal movement','fever'], avoid:['alcohol','unprescribed medicines'], take:['antenatal appointments','folic acid if advised'], wiki:'Pregnancy' }],
 [/allerg/i, { n:'Allergies', red:['swelling of lips/tongue/throat','wheezing','collapse'], avoid:['known allergens','delaying adrenaline if prescribed'], take:['carry adrenaline auto-injector if prescribed','read labels'], wiki:'Allergy' }],
 [/insomnia|sleep disorder/i, { n:'Sleep', red:['loud snoring with pauses','daytime sleepiness while driving'], avoid:['screens before bed','caffeine late'], take:['regular sleep times','dark cool room'], wiki:'Insomnia' }],
 [/anemia|iron|folate|b12 deficiency/i, { n:'Vitamin deficiency', red:['chest pain','severe fatigue'], avoid:['missing supplements'], take:['take supplements as advised'], wiki:'Vitamin B12 deficiency' }],
];
const MEDS = [
 [/warfarin|coumadin/i, { n:'Warfarin', take:['same time daily','INR monitoring'], avoid:['NSAIDs','large alcohol','stopping suddenly'], timing:'often evening' }],
 [/metformin/i, { n:'Metformin', take:['with food'], avoid:['alcohol excess','iodinated contrast without advice'], timing:'with meals' }],
 [/insulin/i, { n:'Insulin', take:['rotate sites','never skip without plan'], avoid:['skipping meals after dose','sharing pens'], timing:'as prescribed' }],
 [/levothyroxine|synthroid/i, { n:'Levothyroxine', take:['empty stomach','separate from calcium/iron/coffee 4h'], avoid:['taking with food'], timing:'morning, empty stomach' }],
 [/omeprazole|pantoprazole|lansoprazole|esomeprazole/i, { n:'PPI', take:['before breakfast'], avoid:['long-term without review'], timing:'before food' }],
 [/furosemide|bumetanide|torasemide/i, { n:'Water tablet', take:['morning dose'], avoid:['night doses (sleep disturbance)'], timing:'morning' }],
 [/amlodipine|nifedipine|felodipine/i, { n:'Calcium blocker', take:['same time daily'], avoid:['grapefruit large amounts'], timing:'daily' }],
 [/lisinopril|enalapril|ramipril|perindopril|captopril/i, { n:'ACE inhibitor', take:['same time daily'], avoid:['potassium supplements unless advised','NSAIDs excess'], timing:'daily' }],
 [/losartan|valsartan|irbesartan|candesartan/i, { n:'ARB', take:['same time daily'], avoid:['potassium excess','NSAIDs excess'], timing:'daily' }],
 [/metoprolol|bisoprolol|atenolol|carvedilol/i, { n:'Beta blocker', take:['same time daily'], avoid:['stopping suddenly','alcohol excess'], timing:'daily' }],
 [/simvastatin|atorvastatin|rosuvastatin|pravastatin/i, { n:'Statin', take:['evening (simvastatin)'], avoid:['grapefruit','unreported muscle pain'], timing:'evening' }],
 [/aspirin/i, { n:'Aspirin', take:['with food if stomach upset'], avoid:['stopping without advice if cardiac','combining with other blood thinners'], timing:'as prescribed' }],
 [/ibuprofen|naproxen|diclofenac|celecoxib/i, { n:'NSAID painkiller', take:['with food','lowest effective dose'], avoid:['with blood thinners','long-term without review','kidney disease'], timing:'with food' }],
 [/paracetamol|acetaminophen/i, { n:'Paracetamol', take:['max dose per label'], avoid:['exceeding daily max','alcohol excess'], timing:'as needed' }],
 [/amoxicillin|azithromycin|doxycycline|ciprofloxacin/i, { n:'Antibiotic', take:['finish the course','separate from antacids'], avoid:['stopping early','alcohol with some'], timing:'as prescribed' }],
 [/sertraline|escitalopram|fluoxetine|citalopram|paroxetine|venlafaxine|duloxetine/i, { n:'Antidepressant', take:['same time daily','allow 4-6 weeks'], avoid:['stopping suddenly','alcohol','tramadol combos'], timing:'daily' }],
 [/salbutamol|ventolin|albuterol/i, { n:'Reliever inhaler', take:['as needed','shake before use'], avoid:['using as preventer only'], timing:'as needed' }],
 [/fluticasone|beclometasone|budesonide/i, { n:'Preventer inhaler', take:['daily even when well'], avoid:['stopping when asymptomatic'], timing:'daily' }],
 [/prednisolone|prednisone|dexamethasone/i, { n:'Steroid', take:['with food','as directed'], avoid:['stopping suddenly','unprescribed use'], timing:'morning with food' }],
 [/apixaban|rivaroxaban|dabigatran|edoxaban/i, { n:'DOAC blood thinner', take:['exact times daily'], avoid:['NSAIDs','stopping without advice'], timing:'exact times' }],
 [/methotrexate/i, { n:'Methotrexate', take:['weekly as directed','folic acid if advised'], avoid:['NSAIDs around dose','pregnancy without advice'], timing:'weekly' }],
 [/pregabalin|gabapentin/i, { n:'Neuropathic pain med', take:['as prescribed','avoid driving if drowsy'], avoid:['alcohol','dose escalation alone'], timing:'as prescribed' }],
 [/tramadol|codeine|morphine|oxycodone|fentanyl/i, { n:'Opioid painkiller', take:['exact dose','bowel care'], avoid:['alcohol','driving','long-term without review'], timing:'as prescribed' }],
 [/amlodipine|hydrochlorothiazide|chlorthalidone/i, { n:'Diuretic/BP combo', take:['morning'], avoid:['night doses'], timing:'morning' }],
];
const SYMPTOMS = [
 [/chest pain|crushing|pressure.*chest/i, { sev:'urgent', t:'Chest pain can be cardiac. If severe, crushing, with breathlessness/sweating/nausea — call emergency services now.', s:'chest pain emergency' }],
 [/can.?t breathe|shortness of breath|gasping/i, { sev:'urgent', t:'Severe breathlessness needs urgent assessment. Sit upright, call emergency if it is severe or worsening.', s:'severe shortness of breath' }],
 [/faint|passed out|collapsed|unconscious/i, { sev:'urgent', t:'Fainting/collapse needs medical assessment — especially if it recurs, with chest pain, or in an older person.', s:'fainting collapse' }],
 [/stroke|face droop|slurred|one side.*weak|sudden numb/i, { sev:'urgent', t:'Possible stroke — every minute counts. Call emergency services immediately (FAST: Face, Arms, Speech, Time).', s:'stroke symptoms FAST' }],
 [/suicid|self.?harm|end my life|kill myself/i, { sev:'urgent', t:'Please reach out now: contact emergency services or a crisis line. You are not alone — talk to someone today.', s:'crisis support' }],
 [/blood in (stool|poo|urine)|vomiting blood|coughing blood/i, { sev:'urgent', t:'Bleeding needs prompt medical assessment. Note amount and colour; seek care today.', s:'bleeding symptoms' }],
 [/fever.*(104|40)|very high fever/i, { sev:'warn', t:'Very high fever — hydrate, monitor, and contact your doctor today, especially with rash, stiff neck, or confusion.', s:'high fever' }],
 [/confusion|disorient|not making sense/i, { sev:'warn', t:'New confusion needs medical review — especially in older people or with infection.', s:'confusion causes' }],
 [/severe headache|thunderclap|worst headache/i, { sev:'urgent', t:'A sudden severe "thunderclap" headache needs urgent assessment.', s:'thunderclap headache' }],
 [/severe abdominal|tummy pain.*severe|rigid belly/i, { sev:'urgent', t:'Severe abdominal pain — especially with fever, vomiting, or a hard belly — needs urgent care.', s:'severe abdominal pain' }],
 [/swelling.*(face|tongue|throat|lips)|anaphyl/i, { sev:'urgent', t:'Possible severe allergic reaction — use adrenaline auto-injector if prescribed and call emergency.', s:'anaphylaxis' }],
 [/leg.*(swollen|painful|warm)|calf pain/i, { sev:'warn', t:'A swollen, painful, warm calf can be a blood clot (DVT) — get it checked today, especially after surgery or immobility.', s:'DVT symptoms' }],
 [/rash.*(spreading|blister|purple)|mening/i, { sev:'urgent', t:'A spreading/blistering/purple rash with fever can be serious — seek care today.', s:'dangerous rash' }],
 [/persistent cough|cough.*(3 weeks|blood)/i, { sev:'warn', t:'A cough lasting over 3 weeks or with blood should be checked by a doctor.', s:'persistent cough' }],
 [/unintentional weight loss|lost.*kg.*month/i, { sev:'warn', t:'Unexplained weight loss deserves a check-up — mention it to your doctor.', s:'unexplained weight loss' }],
 [/insomnia|cant sleep|sleep.*poor/i, { sev:'info', t:'For sleep: regular times, cool dark room, no screens 1h before bed, limit caffeine. Persistent insomnia → see a doctor.', s:'insomnia tips' }],
 [/anxiety|panic attack|overwhelmed|stress/i, { sev:'info', t:'For anxiety: slow breathing (4-7-8), grounding, limit caffeine. If persistent or affecting life — talk to a doctor.', s:'anxiety coping' }],
 [/back pain/i, { sev:'info', t:'Back pain: stay gently active, avoid bed rest >2 days, heat may help. Red flags: leg weakness, bladder/bowel changes, fever → urgent.', s:'back pain self care' }],
 [/headache/i, { sev:'info', t:'For headaches: hydrate, regular meals, note triggers. Thunderclap/new/worst-ever or with neuro symptoms → urgent.', s:'headache relief' }],
 [/nausea|vomit|queasy/i, { sev:'warn', t:'Nausea: small sips, bland food, rest. With severe pain, blood, or inability to keep fluids → see a doctor.', s:'nausea relief' }],
 [/diarrhoea|diarrhea/i, { sev:'warn', t:'Diarrhoea: fluids + oral rehydration. See a doctor if >3 days, blood, fever, or severe dehydration signs.', s:'diarrhoea care' }],
 [/sore throat/i, { sev:'info', t:'Sore throat: warm salt gargles, fluids, rest. See a doctor if >1 week, drooling, or severe one-sided pain.', s:'sore throat' }],
 [/joint pain|stiff/i, { sev:'info', t:'Joint pain: gentle movement, heat/ice. Hot swollen joint with fever → see a doctor promptly.', s:'joint pain' }],
 [/fatigue|tired|exhausted|low energy/i, { sev:'warn', t:'Persistent fatigue has many causes (sleep, iron, thyroid, mood, meds). If over 2-3 weeks — get a check-up.', s:'fatigue causes' }],
 [/skin.*(itch|rash|dry)/i, { sev:'info', t:'Skin: fragrance-free moisturiser, avoid hot showers/harsh soaps. Spreading/rash with fever → doctor.', s:'skin care' }],
 [/wound|cut|scrape|surgery site/i, { sev:'warn', t:'Wound care: clean gently, watch for spreading redness, warmth, pus, fever — those need a doctor.', s:'wound infection signs' }],
];

/* ---------------- navigation ---------------- */
let tab = 'home', fbUser = null, fbApp = null, fbAuth = null, fbDb = null, fbReady = false;
const NAV_IN = [['home','Home'],['docs','Documents'],['insights','Insights'],['surgery','Surgery'],['menu','Menu']];
const NAV_OUT = [['home','Home'],['legal','Legal']];
function navHtml(){ return (fbUser ? NAV_IN : NAV_OUT).map(([k,n]) => `<button class="${tab==k?'on':''}" onclick="go('${k}')">${n}</button>`).join(''); }
function go(t){ if (!fbUser && !['home','legal'].includes(t)) t = 'home'; tab = t; render(); scrollTo(0,0); }
function render(){
  if (!fbReady) { $('#app').innerHTML = ''; $('#nav').innerHTML = ''; return; }
  $('#nav').innerHTML = navHtml();
  ({home: vHome, docs: vDocs, insights: vInsights, surgery: vSurgery, menu: vMenu, legal: vLegal, auth: vAuth})[tab]();
}
function card(t, c = ''){ return `<div class="c ${c}">${t}</div>`; }

/* ---------------- firebase ---------------- */
function fbInit(){
  if (!hasFB() || fbApp) return !!fbApp;
  try {
    fbApp = firebase.initializeApp(FIREBASE_CONFIG);
    fbAuth = firebase.auth(); fbDb = firebase.database();
    fbAuth.onAuthStateChanged(u => {
      const was = fbUser; fbUser = u; fbReady = true;
      if (u) {
        localStorage.removeItem('onLocal');
        if (!was) { cloudPull(); pullProfile(); }
      } else if (localStorage.getItem('onLocal')) {
        fbUser = { email: 'local@device', uid: 'local', isLocal: true };
      } else if (hasFB()) {
        location.replace('login.html'); return;
      }
      render();
    });
    return true;
  } catch (e) { return false; }
}
async function pullProfile(){
  try { const s = await fbDb.ref('users/' + fbUser.uid + '/profile').once('value'); S.user = s.val() || {}; save(); } catch (e) {}
}
let syncT = null;
function debSync(){
  if (!fbUser || !fbDb) return;
  clearTimeout(syncT);
  syncT = setTimeout(() => {
    fbDb.ref('users/' + fbUser.uid + '/orangnight').set({ data: S, ts: Date.now() }).catch(() => {});
  }, 4000);
}
async function cloudPull(){
  try {
    const s = await fbDb.ref('users/' + fbUser.uid + '/orangnight').once('value');
    const v = s.val();
    if (v && v.data && (!v.data.ts || (v.ts||0) >= (S._cts||0))) {
      const localDocs = S.docs.length, localAlerts = S.alerts.length;
      S = Object.assign(S, v.data); S.docs = S.docs||[]; S.alerts = S.alerts||[]; S._cts = v.ts||0;
      save();
      if (!localDocs && !localAlerts) toast('Cloud data restored');
      else toast('Synced with cloud');
    }
  } catch (e) {}
}

/* ---------------- landing / auth ---------------- */
function vHome(){ // logged-out landing OR dashboard home (same view handles both)
  if (!fbUser) return vLanding();
  const urgent = activeAlerts().filter(a => a.sev === 'urgent');
  const warns = activeAlerts().filter(a => a.sev === 'warn');
  const findings = allFindings();
  $('#app').innerHTML =
    `<h1>OrangeNight</h1>` +
    (urgent.length ? card(`<b>Needs attention now</b><br>${urgent.map(a => esc(a.text)).join('<br>')}`, 'dangerbox red') : '') +
    card(`<p>Good to see you. Here's your health picture at a glance.</p>
      <div class="mgrid">
        <div class="c" style="text-align:center"><div class="big">${S.docs.length}</div><small>documents analysed</small></div>
        <div class="c" style="text-align:center"><div class="big">${activeAlerts().length}</div><small>active alerts</small></div>
        <div class="c" style="text-align:center"><div class="big">${findings.conds.length}</div><small>conditions found</small></div>
        <div class="c" style="text-align:center"><div class="big">${findings.meds.length}</div><small>medicines found</small></div>
      </div>`) +
    (findings.conds.length ? card(`<h2>What OrangeNight understands</h2>${findings.conds.map(c => `<span class="pill">${esc(c.n)}</span>`).join('')}<p><small>From your uploaded documents. Not a diagnosis.</small></p>`) : card(`<h2>Get started</h2><p>Upload a discharge summary, prescription, or any medical document. OrangeNight reads it, finds conditions and medicines, and builds your alerts automatically.</p><button onclick="go('docs')">Upload your first document</button>`)) +
    (warns.length ? card(`<b>Heads up</b><br>${warns.slice(0,3).map(a => esc(a.text)).join('<br>')}`, 'warnbox amb') : '') +
    card(`<h2>Quick actions</h2><div class="mgrid">
      <button onclick="go('insights')">How am I feeling?</button>
      <button onclick="go('docs')">Add document</button>
      <button onclick="go('surgery')">Surgery tracker</button>
      <button onclick="go('menu')">Settings &amp; alerts</button></div>`) +
    card(`<h2>Policies &amp; documents</h2><p><a href="legal.html">Terms of use · Privacy · Medical disclaimer ↗</a></p><small>OrangeNight is a document organiser and reminder tool — not a medical device. In an emergency call your local emergency number.</small>`);
}
function vLanding(){
  $('#app').innerHTML =
    `<div class="c" style="text-align:center;padding:34px 18px">
      <svg viewBox="0 0 512 512" style="width:110px"><rect width="512" height="512" rx="110" fill="#1d1d20"/><path d="M96 256h60l30-90 50 180 40-130 24 40h116" fill="none" stroke="#4fd1a5" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/><circle cx="380" cy="140" r="34" fill="#ff9f43"/></svg>
      <h1 style="margin-top:10px">OrangeNight</h1>
      <p style="opacity:.85">Your health documents, understood.</p></div>` +
    card(`<div class="mgrid">
      <button onclick="location.href='login.html'">Sign in</button>
      <button onclick="location.href='register.html'" style="background:#fff;color:#191919">Create account</button>
      <button id="local" style="background:none;color:var(--m);border:1px solid rgba(255,255,255,.2)">Local-only mode</button>
    </div><p><small>Local mode keeps everything on this device — no account, no cloud sync.</small></p>`) +
    card(`<p><a href="legal.html">Terms · Privacy · Disclaimer ↗</a></p>`);
  $('#local').onclick = () => { localStorage.setItem('onLocal', '1'); fbUser = { email: 'local@device', uid: 'local', isLocal: true }; render(); toast('Local mode — data stays on this device'); };
}
function vAuth(){ vLanding(); }
function vLegal(){ $('#app').innerHTML = card(`<p>See <a href="legal.html">legal.html</a> for full terms, privacy and medical disclaimer.</p><button onclick="go('home')">Back</button>`); }

/* ---------------- documents ---------------- */
async function extractText(file){
  const name = file.name.toLowerCase();
  if (/\.(txt|md|csv|json)$/.test(name)) return await file.text();
  if (/\.pdf$/.test(name)) {
    await loadJS('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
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
    const r = await Tesseract.recognize(file, 'eng');
    return r.data.text || '';
  }
  throw Error('Unsupported file type — use PDF, TXT, MD, or a photo (JPG/PNG).');
}
function analyzeText(text){
  const t = text.slice(0, 200000);
  const conds = [], meds = [], avoids = new Set(), takes = new Set(), reds = [];
  for (const [re, c] of CONDS) if (re.test(t)) { conds.push(c); c.red.forEach(x => reds.push(x)); c.avoid.forEach(x => avoids.add(x)); c.take.forEach(x => takes.add(x)); }
  for (const [re, m] of MEDS) if (re.test(t)) { meds.push(m); m.avoid.forEach(x => avoids.add(x)); m.take.forEach(x => takes.add(x)); if (m.timing) takes.add('Timing: ' + m.n + ' — ' + m.timing); }
  // dedupe-ish
  return { conds, meds, avoids: [...avoids].slice(0, 12), takes: [...takes].slice(0, 14), reds: [...new Set(reds)].slice(0, 8) };
}
async function research(term){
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
async function analyzeDoc(i){
  const d = S.docs[i]; if (!d || d.busy) return;
  d.busy = true; save(); render();
  try {
    if (!d.text) d.text = await extractText(d.file || new Blob());
    d.a = analyzeText(d.text);
    // web research on top findings (max 3, cached)
    d.research = d.research || {};
    const terms = [...d.a.conds.map(c => c.wiki || c.n), ...d.a.meds.map(m => m.n)].slice(0, 3);
    for (const term of terms) {
      const key = term.toLowerCase();
      if (!d.research[key]) d.research[key] = await research(term);
    }
    d.analyzed = today();
    rebuildAutoAlerts();
  } catch (e) { d.err = e.message || 'Analysis failed'; }
  d.busy = false; save(); render();
}
function rebuildAutoAlerts(){
  // remove old auto alerts, regenerate from all docs
  S.alerts = S.alerts.filter(a => a.kind !== 'auto');
  const all = { conds: [], meds: [], avoids: new Set(), takes: new Set(), reds: new Set() };
  for (const d of S.docs) if (d.a) {
    all.conds.push(...d.a.conds); all.meds.push(...d.a.meds);
    d.a.avoids.forEach(x => all.avoids.add(x)); d.a.takes.forEach(x => all.takes.add(x));
    d.a.reds.forEach(x => all.reds.add(x));
  }
  const seen = new Set();
  for (const c of all.conds) {
    if (seen.has(c.n)) continue; seen.add(c.n);
    S.alerts.push({ id: 'a' + Math.random().toString(36).slice(2), kind: 'auto', sev: 'info',
      label: c.n + ' — watch for', text: 'Warning signs for ' + c.n + ': ' + c.red.slice(0, 3).join('; ') + '. If any appear, seek care promptly.', keywords: [c.n], on: true, src: 'auto' });
    if (c.take.length) S.alerts.push({ id: 'a' + Math.random().toString(36).slice(2), kind: 'auto', sev: 'info',
      label: c.n + ' — daily habits', text: 'For ' + c.n + ': ' + c.take.slice(0, 3).join('; ') + '.', keywords: [c.n], on: true });
  }
  for (const m of all.meds) {
    if (seen.has('m' + m.n)) continue; seen.add('m' + m.n);
    S.alerts.push({ id: 'a' + Math.random().toString(36).slice(2), kind: 'auto', sev: 'info',
      label: m.n + ' — how to take', text: m.n + ': ' + m.take.join('; ') + (m.timing ? ' Best time: ' + m.timing + '.' : '') + ' Avoid: ' + m.avoid.join('; ') + '.', keywords: [m.n], on: true });
  }
  [...all.avoids].slice(0, 6).forEach((x, i) => S.alerts.push({ id: 'a' + Math.random().toString(36).slice(2), kind: 'auto', sev: 'warn', label: 'Avoid: ' + x.slice(0, 40), text: 'Your documents suggest avoiding: ' + x + '.', keywords: [], on: true }));
  save();
}
function allFindings(){ const c = {}, m = {}; S.docs.forEach(d => { if (d.a) { d.a.conds.forEach(x => c[x.n] = x); d.a.meds.forEach(x => m[x.n] = x); } }); return { conds: Object.values(c), meds: Object.values(m) }; }
function activeAlerts(){ return S.alerts.filter(a => a.on !== false); }

function vDocs(){
  $('#app').innerHTML = `<h1>Documents</h1>` +
  card(`<p>Upload discharge summaries, prescriptions, lab reports, or any medical paperwork. OrangeNight extracts the text <b>on your device</b>, finds conditions and medicines, researches them, and updates your alerts.</p>
  <div class="mgrid"><button id="up">Choose files</button><button id="cam" style="background:#fff;color:#191919">Take photo</button></div>
  <input type="file" id="fin" accept=".pdf,.txt,.md,.csv,.json,.jpg,.jpeg,.png,.webp,.bmp" multiple hidden>
  <input type="file" id="fcam" accept="image/*" capture="environment" hidden><div id="docst"></div>`) +
  (S.docs.length ? S.docs.map((d, i) => docCard(d, i)).join('') : card('<p>No documents yet.</p>'));
  $('#up').onclick = () => $('#fin').click();
  $('#cam').onclick = () => $('#fcam').click();
  const handle = async files => { for (const f of files) { const doc = { id: 'd' + Date.now() + Math.random().toString(36).slice(2, 6), name: f.name, size: f.size, date: today(), file: f, text: null, a: null }; S.docs.unshift(doc); save(); render(); await analyzeDoc(0); } };
  $('#fin').onchange = e => { handle([...e.target.files]); e.target.value = ''; };
  $('#fcam').onchange = e => { handle([...e.target.files]); e.target.value = ''; };
  $('#app').querySelectorAll('[data-doc]').forEach(b => b.onclick = () => {
    const i = +b.dataset.doc, d = S.docs[i]; if (!d) return;
    const a = b.dataset.a;
    if (a === 'del') { if (confirm('Delete "' + d.name + '" and re-run analysis?')) { S.docs.splice(i, 1); rebuildAutoAlerts(); save(); render(); } }
    else if (a === 'an') analyzeDoc(i);
    else if (a === 'res') { const k = b.dataset.k; if (d.research && d.research[k]) window.open(d.research[k].url, '_blank'); }
  });
}
function docCard(d, i){
  let inner = `<p><b>${esc(d.name)}</b> <small>${Math.round((d.size||0)/1024)} KB · ${d.date}</small></p>`;
  if (d.busy) inner += `<div class="skel"></div><div class="skel" style="width:70%"></div><p><small>Reading document…</small></p>`;
  else if (d.err) inner += card('Could not read: ' + esc(d.err), 'dangerbox red');
  else if (!d.a) inner += `<button data-doc="${i}" data-a="an">Analyse document</button>`;
  else {
    inner += `<p>${d.a.conds.map(c => `<span class="pill">${esc(c.n)}</span>`).join('')}${d.a.meds.map(m => `<span class="pill">💊 ${esc(m.n)}</span>`).join('')}</p>`;
    if (d.a.avoids.length) inner += `<p><b>Avoid:</b> ${d.a.avoids.map(esc).join(' · ')}</p>`;
    if (d.a.takes.length) inner += `<p><b>Good habits:</b> ${d.a.takes.map(esc).join(' · ')}</p>`;
    if (d.a.reds.length) inner += `<p class="dangerbox" style="padding:8px;border-radius:8px"><b>Warning signs:</b> ${d.a.reds.map(esc).join(' · ')}</p>`;
    if (d.research) inner += `<details><summary><small>What OrangeNight found on the web (${Object.keys(d.research).length})</small></summary>` +
      Object.entries(d.research).map(([k, r]) => `<p style="margin:8px 0"><b>${esc(k)}</b><br><small>${esc(r.text)}</small><br><a href="${r.url}" target="_blank" rel="noopener">Read more ↗</a> <button data-doc="${i}" data-a="res" data-k="${esc(k)}" style="width:auto;padding:6px 12px;font-size:.8rem">Open</button></p>`).join('') + `</details>`;
    inner += `<div class="mgrid"><button data-doc="${i}" data-a="an">Re-analyse</button><button class="sharp" data-doc="${i}" data-a="del">Delete</button></div>`;
  }
  return `<div class="rv">${card(inner)}</div>`;
}

/* ---------------- insights (analytics + alerts) ---------------- */
function vInsights(){
  $('#app').innerHTML = `<h1>Insights</h1>` +
  card(`<h2>How are you feeling?</h2>
    <p>Describe your symptoms or current problems in plain words — e.g. "bad headache since yesterday and feel dizzy". OrangeNight matches them to guidance.</p>
    <textarea id="feel" rows="3" placeholder="e.g. chest feels tight, sweating, anxious…"></textarea>
    <button id="chk">Check</button><div id="feelout"></div>`) +
  card(`<h2>Alerts</h2><p>Your documents generated these automatically. Add your own below.</p>
    <div id="alist">${activeAlerts().map(a => alertRow(a)).join('') || '<p>No alerts yet — upload a document.</p>'}</div>
    <details><summary><b>+ Add custom alert</b></summary>
      <label>What to watch for<input id="al1" placeholder="e.g. blood pressure above 140"></label>
      <label>Remind me (optional time, e.g. 08:30)<input id="al2" type="time"></label>
      <label>Keywords that make it urgent (comma separated, optional)<input id="al3" placeholder="chest pain, faint"></label>
      <button id="aladd" style="background:#fff;color:#191919">Add alert</button></details>`) +
  card(`<h2>Alert log</h2>${S.log.slice(0,10).map(l => `<p><small>${l.d}</small> — ${esc(l.t)}</p>`).join('') || '<p>Nothing logged yet.</p>'}`);
  $('#chk').onclick = () => {
    const t = $('#feel').value.trim(); if (!t) return;
    const hits = SYMPTOMS.filter(([re]) => re.test(t)).map(([, s]) => s);
    const uniq = [...new Map(hits.map(h => [h.t.slice(0,30), h])).values()];
    $('#feelout').innerHTML = card(uniq.length
      ? uniq.map(h => `<p class="${h.sev==='urgent'?'dangerbox red':h.sev==='warn'?'warnbox amb':'okbox ok'}" style="padding:10px;border-radius:10px;margin:8px 0"><b>${h.sev==='urgent'?'Act now':h.sev==='warn'?'Take care':'Self-care'}</b><br>${esc(h.t)}<br><small><a href="https://www.google.com/search?q=${enc(h.s)}">Search: ${esc(h.s)} ↗</a></small></p>`).join('') + `<p><small>General guidance only — if worried, contact a doctor. For emergencies call your local emergency number.</small></p>`
      : `<p>No clear matches. If symptoms are unusual, worsening, or worrying you, contact your doctor. You can also <a href="https://www.google.com/search?q=${enc(t.slice(0,80))}">search this</a>.</p>`, uniq.some(h=>h.sev==='urgent') ? 'dangerbox red' : 'okbox ok');
    S.log.unshift({ d: today(), t: t.slice(0, 200) }); S.log = S.log.slice(0, 50); save();
  };
  $('#app').querySelectorAll('[data-al]').forEach(b => b.onclick = () => {
    const id = b.dataset.al, a = S.alerts.find(x => x.id === id); if (!a) return;
    if (b.dataset.x === 'del') { S.alerts = S.alerts.filter(x => x.id !== id); }
    else if (b.dataset.x === 'tog') a.on = a.on === false;
    else if (b.dataset.x === 'test') toast('Alert: ' + a.text.slice(0, 120));
    save(); render();
  });
  $('#aladd').onclick = () => {
    const label = $('#al1').value.trim(); if (!label) return;
    const time = $('#al2').value || null;
    const kws = $('#al3').value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    S.alerts.push({ id: 'c' + Math.random().toString(36).slice(2), kind: 'custom', sev: 'warn', label, text: label + (time ? ' — daily at ' + time : ''), keywords: kws, time, on: true });
    save(); render(); toast('Alert added');
  };
}
function alertRow(a){
  const sevCls = a.sev === 'urgent' ? 'dangerbox red' : a.sev === 'warn' ? 'warnbox amb' : 'okbox ok';
  return `<div class="${sevCls}" style="padding:10px;border-radius:10px;margin:8px 0">
    <b>${esc(a.label || a.text.slice(0, 50))}</b> <small>[${a.kind}]</small><br>
    <small>${esc(a.text.slice(0, 220))}</small><br>
    <button data-al="${a.id}" data-x="tog" style="width:auto;padding:6px 12px;font-size:.8rem;background:#fff;color:#191919">${a.on === false ? 'Enable' : 'Pause'}</button>
    <button data-al="${a.id}" data-x="test" style="width:auto;padding:6px 12px;font-size:.8rem">Test</button>
    ${a.kind === 'custom' ? `<button data-al="${a.id}" data-x="del" class="sharp" style="width:auto;padding:6px 12px;font-size:.8rem">Delete</button>` : ''}
  </div>`;
}

/* ---------------- surgery (embedded tracker) ---------------- */
function vSurgery(){
  $('#app').innerHTML = `<h1>Surgery recovery</h1>` +
  card(`<p>The full post-surgery tracker — daily check-ins, wound photos, pulse scan, medicine log — lives here.</p>`) +
  `<div class="c" style="padding:0;overflow:hidden"><iframe src="surgery.html" style="width:100%;height:78vh;border:0;display:block;background:#191919" title="Surgery recovery tracker"></iframe></div>` +
  card(`<small>Your surgery data stays inside the tracker (its own local storage). Use its Menu tab for its own account/backup options.</small>`);
}

/* ---------------- menu / settings ---------------- */
function vMenu(){
  const cfg = hasFB();
  $('#app').innerHTML = `<h1>Menu</h1>` +
  card(`<h2>Account</h2>
    <p>${fbUser ? (S.user && S.user.username ? '<b>@' + esc(S.user.username) + '</b> · ' : '') + esc(fbUser.email) + (fbUser.isLocal ? ' (local mode — no cloud)' : '') : 'Not signed in'}</p>
    <div class="mgrid">
      ${fbUser && !fbUser.isLocal ? '<button id="sync">Sync now</button><button id="signout">Sign out</button>' : ''}
      ${fbUser && fbUser.isLocal ? '<button id="exitlocal">Exit local mode</button>' : ''}
      ${!fbUser ? '<button onclick="location.href=\'login.html\'">Sign in</button>' : ''}
    </div>
    <div id="syncst"></div>`) +
  card(`<h2>Notifications</h2>
    <label class="switch"><input type="checkbox" id="ntf" ${S.settings.notify !== false ? 'checked' : ''}><i></i></label><span>Enable notifications &amp; reminders</span>
    <p><small>Daily check-in reminder and time-based alerts. Requires permission — granted via your browser/OS.</small></p>`) +
  card(`<h2>Data</h2>
    <button id="ex">Download all data (JSON)</button>
    <label>Restore data<input type="file" id="im" accept=".json"></label><div id="imst"></div>
    <p><small>Documents store extracted text, not the original files. Photos in the surgery tracker stay on-device.</small></p>`) +
  card(`<h2>Legal</h2><p><a href="legal.html">Terms of use · Privacy · Medical disclaimer ↗</a></p>`) +
  card(`<h2>Danger zone</h2><button class="sharp" id="wipe">Erase ALL OrangeNight data</button>`);
  const s = $('#sync'); if (s) s.onclick = async () => { $('#syncst').innerHTML = card('Syncing…'); try { await fbDb.ref('users/' + fbUser.uid + '/orangnight').set({ data: S, ts: Date.now() }); S._cts = Date.now(); save(); $('#syncst').innerHTML = card('Synced to cloud.', 'okbox ok'); } catch (e) { $('#syncst').innerHTML = card('Sync failed: ' + esc(e.message), 'dangerbox red'); } };
  const so = $('#signout'); if (so) so.onclick = () => { localStorage.removeItem('onLocal'); fbAuth.signOut(); };
  const ex = $('#exitlocal'); if (ex) ex.onclick = () => { localStorage.removeItem('onLocal'); location.reload(); };
  $('#ntf').onchange = e => { S.settings.notify = e.target.checked; save(); if (e.target.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); render(); };
  $('#ex').onclick = () => { const b = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'orangnight-backup-' + today() + '.json'; a.click(); URL.revokeObjectURL(a.href); };
  $('#im').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (!d || !Array.isArray(d.docs)) throw 0; if (confirm('Replace all OrangeNight data?')) { S = d; S.docs = S.docs||[]; S.alerts = S.alerts||[]; save(); render(); toast('Data restored'); } } catch (x) { $('#imst').innerHTML = card('Not a valid backup.', 'dangerbox red'); } }; r.readAsText(f); };
  $('#wipe').onclick = e => { const b = e.target; if (!b.dataset.s) { b.dataset.s = 1; b.textContent = 'Tap again to erase EVERYTHING'; return; } localStorage.removeItem('on1'); if (fbUser && fbDb && !fbUser.isLocal) fbDb.ref('users/' + fbUser.uid + '/orangnight').remove().catch(() => {}); location.reload(); };
}

/* ---------------- reminders ---------------- */
setInterval(() => {
  if (S.settings.notify === false || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date(), key = now.toLocaleDateString('en-CA') + now.getHours() + ':' + now.getMinutes();
  // daily check-in reminder at 09:00 if nothing logged today
  if (now.getHours() === 9 && now.getMinutes() === 0 && !S._reminded && S.docs.length) {
    S._reminded = key; save();
    try { new Notification('OrangeNight', { body: 'How are you feeling today? Open Insights for a quick check.', icon: 'icon.svg' }); } catch (e) {}
  }
  // time-based custom alerts
  for (const a of S.alerts) if (a.on !== false && a.time) {
    const [h, m] = a.time.split(':').map(Number);
    if (now.getHours() === h && now.getMinutes() === m && a._last !== key) { a._last = key; try { new Notification('OrangeNight alert: ' + a.label, { body: a.text.slice(0, 140), icon: 'icon.svg' }); } catch (e) {} }
  }
}, 30000);

/* ---------------- scroll reveal ---------------- */
let rvObs = null;
function observeRv(){
  if (!rvObs) rvObs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rvObs.unobserve(e.target); } }), { threshold: .06 });
  document.querySelectorAll('.rv:not(.in)').forEach(el => rvObs.observe(el));
}
const _render = render;
render = function(){ _render(); observeRv(); const app = $('#app'); app.classList.remove('swap'); void app.offsetWidth; app.classList.add('swap'); };

/* ---------------- boot ---------------- */
window.go = go; window.renderApp = render;
if (!fbInit()) fbReady = true;
render();
})();
