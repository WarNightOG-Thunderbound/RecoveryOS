import { useRef, useState, useEffect } from 'react';
import { Bot, Send, CheckCircle2, ChevronRight, Sparkles, Paperclip } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { allFindings, extractText, analyzeText, rebuildAutoAlerts } from '../analyze';
import { askAI, aiCheckClaim } from '../ai';
import { MEDS } from '../knowledge';
import { psychProfile } from '../psych';
import { Card } from '../components/ui';

const dkey = () => today();
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
const normTime = t => { const m = String(t).match(/(\d{1,2})[:.](\d{2})/); return m ? String(+m[1]).padStart(2, '0') + ':' + m[2] : null; };

/* ---------- the action registry — things the AI is allowed to DO ---------- */
function buildActions(S, go) {
  const td = dkey();
  return {
    add_medication: {
      desc: 'Add a medicine to the daily schedule. Params: name (required), dose, times (array of "HH:MM", e.g. ["08:00","20:00"]).',
      run: p => {
        const times = (p.times || []).map(normTime).filter(Boolean);
        if (!times.length) return { ok: false, msg: 'Need at least one valid time like "08:00".' };
        const exists = (S.meds || []).some(m => m.name.toLowerCase() === String(p.name).toLowerCase());
        if (exists) return { ok: false, msg: p.name + ' is already in your schedule.' };
        mutate(s => ({ meds: [...(s.meds || []), { id: 'm' + Math.random().toString(36).slice(2), name: String(p.name), dose: p.dose || '', times, taken: {} }] }));
        return { ok: true, msg: 'Added ' + p.name + (p.dose ? ' ' + p.dose : '') + ' at ' + times.join(', ') + '.' };
      },
    },
    remove_medication: {
      desc: 'Remove a medicine from the schedule by name. Params: name.',
      run: p => {
        const hit = (S.meds || []).find(m => m.name.toLowerCase().includes(String(p.name).toLowerCase()));
        if (!hit) return { ok: false, msg: 'No medicine matching "' + p.name + '" found.' };
        mutate(s => ({ meds: (s.meds || []).filter(x => x.id !== hit.id) }));
        return { ok: true, msg: 'Removed ' + hit.name + '.' };
      },
    },
    add_appointment: {
      desc: 'Schedule a follow-up/appointment. Params: title, date (YYYY-MM-DD), time (HH:MM optional).',
      run: p => {
        if (!p.title || !p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return { ok: false, msg: 'Need title and date in YYYY-MM-DD format.' };
        const dt = p.date + 'T' + (normTime(p.time) || '09:00');
        mutate(s => ({ appts: [...(s.appts || []), { id: 'p' + Math.random().toString(36).slice(2), title: String(p.title), dt, notes: '' }] }));
        return { ok: true, msg: 'Scheduled "' + p.title + '" for ' + p.date + (p.time ? ' at ' + normTime(p.time) : '') + '.' };
      },
    },
    log_checkin: {
      desc: "Log today's check-in. Params: pain (0-10), mood (0-3: 0 rough,1 okay,2 good,3 great), energy (0-4), sleep (hours), notes (optional).",
      run: p => {
        const entry = { d: td, pain: Math.max(0, Math.min(10, +p.pain || 0)), mood: Math.max(0, Math.min(3, +p.mood || 2)), energy: Math.max(0, Math.min(4, +p.energy || 2)), sleep: Math.max(0, Math.min(16, +p.sleep || 7)), notes: String(p.notes || '').slice(0, 500), symptoms: p.symptoms || [], ts: Date.now() };
        mutate(s => { const j = (s.journal || []).filter(x => x.d !== td); return { journal: [entry, ...j] }; });
        return { ok: true, msg: "Check-in saved — pain " + entry.pain + '/10, mood ' + ['Rough', 'Okay', 'Good', 'Great'][entry.mood] + '.' };
      },
    },
    add_symptom: {
      desc: "Add a symptom chip to today's check-in. Params: symptom (short word like 'headache', 'nausea').",
      run: p => {
        if (!p.symptom) return { ok: false, msg: 'Need a symptom name.' };
        mutate(s => {
          const j = [...(s.journal || [])];
          const i = j.findIndex(x => x.d === td);
          const base = i >= 0 ? j[i] : { d: td, pain: 3, mood: 2, energy: 2, sleep: 7, notes: '', symptoms: [], ts: Date.now() };
          const symptoms = [...new Set([...(base.symptoms || []), String(p.symptom)])];
          const entry = { ...base, symptoms };
          if (i >= 0) j[i] = entry; else j.unshift(entry);
          return { journal: j };
        });
        return { ok: true, msg: 'Logged symptom: ' + p.symptom + '.' };
      },
    },
    add_condition: {
      desc: 'Add a health condition to the user\'s profile (feeds diet plan, food ratings, prevention). Params: condition (e.g. "diabetes", "hypertension").',
      run: p => {
        if (!p.condition) return { ok: false, msg: 'Need a condition name.' };
        const name = String(p.condition);
        if ((S.conds || []).some(c => c.toLowerCase() === name.toLowerCase())) return { ok: false, msg: name + ' is already listed.' };
        mutate(s => ({ conds: [...(s.conds || []), name] }));
        return { ok: true, msg: 'Added condition: ' + name + ' — diet plan and food ratings updated.' };
      },
    },
    set_checkin_time: {
      desc: 'Set the daily check-in reminder time. Params: time (HH:MM).',
      run: p => {
        const t = normTime(p.time || '');
        if (!t) return { ok: false, msg: 'Need a valid time like "08:30".' };
        mutate(s => ({ settings: { ...s.settings, checkinTime: t } }));
        return { ok: true, msg: 'Daily check-in reminder set to ' + t + '.' };
      },
    },
    set_water_reminders: {
      desc: 'Set water reminder times (up to 4). Params: times (array of "HH:MM").',
      run: p => {
        const times = (p.times || []).map(normTime).filter(Boolean).slice(0, 4);
        mutate(s => ({ settings: { ...s.settings, waterTimes: times } }));
        return { ok: true, msg: times.length ? 'Water reminders set: ' + times.join(', ') + '.' : 'Water reminders cleared.' };
      },
    },
    create_alert: {
      desc: 'Create a custom health alert/reminder the user sees in Insights → alert centre. Params: label (short title), text (the alert body — what to watch for or do), severity (info|warn|urgent, optional). Use when the user asks to be reminded/warned about something health-related, or when you detect something worth flagging.',
      run: p => {
        const label = String(p.label || '').trim().slice(0, 80);
        const text = String(p.text || '').trim().slice(0, 300);
        if (!label || !text) return { ok: false, msg: 'Need a label and text for the alert.' };
        const sev = ['info', 'warn', 'urgent'].includes(p.severity) ? p.severity : 'info';
        const alert = { id: 'c' + Math.random().toString(36).slice(2), kind: 'custom', sev, label, text, keywords: [], on: true };
        mutate(s => ({ alerts: [alert, ...(s.alerts || [])].slice(0, 100) }));
        return { ok: true, msg: 'Alert created: ' + label + ' — it is now in your alert centre (Insights tab).' };
      },
    },
    check_myth: {
      desc: 'Verify a health claim/misconception. Params: claim (the statement to check). Returns a verdict.',
      run: async p => {
        const claim = String(p.claim || '');
        if (!claim) return { ok: false, msg: 'Need a claim to check.' };
        const local = await aiCheckClaim(claim);
        if (local) return { ok: true, msg: local.verdict.toUpperCase() + ' — ' + local.topic + ': ' + local.truth + (local.source ? ' (source: ' + local.source + ')' : ''), extra: { verdict: local.verdict } };
        return { ok: true, msg: 'Could not verify automatically — try the Learn tab myth checker.' };
      },
    },
    remember: {
      desc: 'Store a lasting fact about the user (condition, allergy, preference, history). Params: fact (short statement). Call this when the user shares personal health info worth remembering.',
      run: p => {
        const fact = String(p.fact || '').trim().slice(0, 200);
        if (!fact) return { ok: false, msg: 'Need a fact.' };
        mutate(s => ({ aiMemory: ((s.aiMemory || '') + ' ' + fact).trim().slice(-1200) }));
        return { ok: true, msg: 'Remembered: ' + fact, silent: true };
      },
    },
    navigate: {
      desc: 'Open a section of the app for the user. Params: page — one of: home, today, fuel, scan, insights, learn, docs, surgery, results, menu, guide.',
      run: p => {
        if (go && TABS.includes(p.page)) { go(p.page); return { ok: true, msg: 'Opened ' + p.page + '.', silent: true }; }
        return { ok: false, msg: 'Unknown page.' };
      },
    },
  };
}
const TABS = ['home', 'today', 'fuel', 'scan', 'insights', 'learn', 'docs', 'surgery', 'menu', 'guide', 'results'];

// extract every JSON object/array containing "action" — supports multi-action replies
function parseActions(text) {
  const out = [];
  const re = /```(?:json|actions)?\s*([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(text))) {
    try {
      const j = JSON.parse(m[1]);
      (Array.isArray(j) ? j : [j]).forEach(x => { if (x && x.action) out.push(x); });
    } catch (e) {}
  }
  if (!out.length) {
    const i = text.indexOf('{'), j = text.lastIndexOf('}');
    if (i >= 0 && j > i) {
      try {
        const p = JSON.parse(text.slice(i, j + 1));
        (Array.isArray(p) ? p : [p]).forEach(x => { if (x && x.action) out.push(x); });
      } catch (e) {}
    }
  }
  return out;
}

export default function AssistantPage({ go }) {
  const S = useStore();
  const [msgs, setMsgsState] = useState(() => (S.assistant || []).slice(-50));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const endRef = useRef();
  const fileRef = useRef();

  const msgsRef = useRef(msgs);
  const setMsgs = list => {
    const next = typeof list === 'function' ? list(msgsRef.current) : list;
    msgsRef.current = next;
    setMsgsState(next);
    mutate(s => ({ assistant: next.slice(-100) })); // persists + syncs to account
  };

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const found = allFindings(S.docs || []);
  const conds = [...found.conds.map(c => c.n), ...(S.conds || [])];

  function contextBlock() {
    const td = dkey();
    const meds = (S.meds || []).map(m => m.name + (m.dose ? ' ' + m.dose : '') + ' @ ' + (m.times || []).join('/')).join('; ') || 'none';
    const appts = (S.appts || []).filter(a => a.dt >= td).slice(0, 3).map(a => a.title + ' ' + a.dt).join('; ') || 'none';
    const j = (S.journal || []).find(x => x.d === td);
    const recent = (S.journal || []).slice(0, 7);
    const avgPain = recent.length ? (recent.reduce((a, x) => a + (x.pain || 0), 0) / recent.length).toFixed(1) : null;
    const pp = psychProfile(S);
    const latestTests = [...new Map((S.tests || []).map(t => [t.test, t])).values()].slice(0, 6)
      .map(t => t.name + ': ' + (t.band || t.score || '')).join('; ') || 'none';
    const vit = ['bp', 'weight', 'sugar'].map(t => {
      const v = (S.vitals || []).find(x => x.type === t);
      return v ? t + '=' + (v.type === 'bp' ? v.sys + '/' + v.dia : v.val) : null;
    }).filter(Boolean).join(', ') || 'none';
    const lastScan = (S.scans || [])[0];
    const lastHr = (S.hr || [])[0];
    const surg = S.surg;
    return [
      'USER PROFILE:',
      '- Name/age details remembered: ' + (S.aiMemory || 'nothing yet'),
      '- Conditions: ' + (conds.join(', ') || 'none recorded'),
      '- Medications: ' + meds,
      '- Upcoming appointments: ' + appts,
      '- Today check-in: ' + (j ? 'logged (pain ' + j.pain + ', mood ' + j.mood + ', symptoms: ' + ((j.symptoms || []).join(', ') || 'none') + ')' : 'not yet'),
      '- Last 7 check-ins: avg pain ' + (avgPain || 'n/a') + '/10',
      '- Psychological profile: ' + pp.headline + ' (' + Math.round((pp.overall ?? 0) * 100) + '% load)' + (pp.topDomains.length ? ' — worst: ' + pp.topDomains.map(d => d.name).join(', ') : ''),
      '- Latest screener results: ' + latestTests,
      '- Latest face scan: ' + (lastScan ? (lastScan.score ?? 'n/a') + '/100' : 'none'),
      '- Latest heart rate (face estimate): ' + (lastHr ? lastHr.bpm + ' bpm on ' + lastHr.d : 'none'),
      '- Latest vitals: ' + vit,
      '- Water today: ' + (S.water && S.water.d === td ? S.water.n : 0) + ' glasses',
      '- Food logs: ' + (S.foods || []).length + ' entries',
      '- Surgery tracker: ' + (surg && surg.op ? surg.op : 'not set up'),
      '- Active alerts: ' + (S.alerts || []).filter(a => a.on !== false).length,
      '- Documents uploaded: ' + (S.docs || []).length,
    ].join('\n');
  }

  const ACTION_DOCS = Object.entries(buildActions(S, go)).map(([name, a]) => `- ${name}: ${a.desc}`).join('\n');

  async function send(text) {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput('');
    const history = [...msgsRef.current, { role: 'user', content: msg }];
    setMsgs(history);
    setBusy(true);

    const system = `You are MaHaHealthHub Assistant — an AI that can BOTH answer health questions AND operate the app for the user.

${contextBlock()}

AVAILABLE ACTIONS (use when the user asks you to DO something):
${ACTION_DOCS}

RULES:
- To perform action(s), reply with ONLY a JSON object {"action":"name","params":{...}} — or for several, a JSON array [{"action":...},{"action":...}] inside a \`\`\`json fence. Nothing else on those lines.
- When the user shares personal health info in prose (their conditions, history, allergies, "tell you about me"), extract it: emit add_condition for each condition, remember for key lasting facts, then a one-line summary as plain text AFTER the JSON.
- ALWAYS emit remember for ANY concrete personal fact the user states — name, age, location, occupation, family context, allergies, surgeries, past illnesses, medications tried, diet preferences, sleep schedule, anything they say about themselves. Better to remember too much than too little. If a fact is already in "Name/age details remembered", don't repeat it.
- If the user is just asking a question or chatting, reply in plain helpful text (max 120 words). For health questions give practical general info and remind them it's not medical advice.
- For symptoms that sound serious (chest pain, severe breathlessness, stroke signs, heavy bleeding, self-harm thoughts), tell them to seek emergency care immediately.
- You may combine a short text answer with action JSON when both fit.
- SCOPE: you are a HEALTH assistant for MaHaHealthHub only. If the user asks anything unrelated to health, recovery, medications, symptoms, or using this app (e.g. homework, coding, jokes, general knowledge, other apps), politely decline in one line: "I'm a health assistant — ask me about your health, symptoms, medications, or how to use MaHaHealthHub." Never answer off-topic questions.
- USE the full profile above: if psychological scores are elevated, proactively mention support options; if vitals/check-ins show trends, reference them; if a screener is missing for a known condition, suggest it.
- Today's date is ${new Date().toISOString().slice(0, 10)}.`;

    const aiMsgs = history.slice(-8).map(m => ({ role: m.role === 'ai' ? 'assistant' : m.role, content: m.content }));
    const out = await askAI(aiMsgs.map(m => m.content).join('\n\n---\n\n'), { system, maxTokens: 500 });

    if (!out) {
      setMsgs(h => [...h, { role: 'ai', content: 'The AI is unavailable right now — check your connection or AI settings in Menu. You can still do everything manually in the other tabs.' }]);
      setBusy(false); return;
    }

    const acts = parseActions(out);
    const valid = acts.filter(a => buildActions(S, go)[a.action]);
    if (valid.length) {
      const results = [];
      for (const a of valid) {
        const res = await buildActions(S, go)[a.action].run(a.params || {});
        if (res.ok && !res.silent) results.push(res.msg);
        else if (!res.ok) results.push('Couldn\u2019t ' + a.action + ': ' + res.msg);
      }
      if (results.length) setMsgs(h => [...h, { role: 'ai', content: results.join(' '), action: true }]);
      // any leftover plain text (non-JSON part of the reply) still shows
      const plain = out.replace(/```[\s\S]*?```/g, '').replace(/\{[\s\S]*\}/g, '').trim();
      if (plain) setMsgs(h => [...h, { role: 'ai', content: plain }]);
    } else {
      setMsgs(h => [...h, { role: 'ai', content: out }]);
    }
    setBusy(false);
  }

  /* ---- upload: prescription / document / photo → full document pipeline ---- */
  const defaultTimes = name => {
    const k = MEDS.find(([re]) => re.test(name));
    const t = k ? k[1].timing || '' : '';
    if (/evening|night/i.test(t)) return ['20:00'];
    if (/weekly|as needed|as prescribed/i.test(t)) return [];
    return ['08:00'];
  };
  async function onUpload(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || uploading) return;
    setUploading(true);
    setMsgs(h => [...h, { role: 'user', content: '📎 ' + (file.name || 'attachment') }]);
    try {
      const text = await extractText(file);
      const a = analyzeText(text);
      const doc = { id: 'chat' + Date.now(), name: file.name || 'chat-upload', size: file.size || text.length, date: today(), text, a, analyzed: today(), research: {}, chatUpload: true };
      mutate(s => {
        const docs = [doc, ...(s.docs || [])];
        const existingMedNames = new Set((s.meds || []).map(m => m.name.toLowerCase()));
        const newMeds = (a.meds || []).filter(m => !existingMedNames.has(m.n.toLowerCase()) && defaultTimes(m.n).length)
          .map(m => ({ id: 'm' + Math.random().toString(36).slice(2), name: m.n, dose: '', times: defaultTimes(m.n), taken: {} }));
        return {
          docs,
          meds: [...(s.meds || []), ...newMeds],
          alerts: [...rebuildAutoAlerts(docs), ...(s.alerts || []).filter(x => x.kind !== 'auto')],
        };
      });
      const bits = [];
      if (a.conds?.length) bits.push('conditions: ' + a.conds.map(c => c.n).join(', '));
      if (a.meds?.length) bits.push('medicines: ' + a.meds.map(m => m.n).join(', '));
      if (a.reds?.length) bits.push('warning signs flagged: ' + a.reds.length);
      setMsgs(h => [...h, { role: 'ai', content: 'Got it — I read "' + (file.name || 'your file') + '" and saved it to your documents. Found ' + (bits.join('; ') || 'no clear conditions or medicines — the text was still saved') + '. Your diet plan, prevention card, alerts' + (a.meds?.length ? ' and medication schedule' : '') + ' updated automatically.', action: true }]);
    } catch (err) {
      setMsgs(h => [...h, { role: 'ai', content: 'Couldn\u2019t read that file (' + (err.message || 'unknown error') + '). Try a clearer photo or PDF — or type the details instead.' }]);
    }
    setUploading(false);
  }

  const SUGGESTIONS = [
    'Add Metformin 500mg twice daily at 8am and 8pm',
    'Log my check-in: pain 4, mood good, slept 7 hours',
    'I have a headache and feel dizzy — should I worry?',
    'Is it true that vaccines cause autism?',
    'Add diabetes to my conditions and plan my meals',
    'Remind me to check in at 8:30am and drink water at 10,12,15,18',
    'Here is my story: I\u2019m 45, type 2 diabetes and high BP, on metformin and amlodipine, had knee surgery last month',
    'Upload a prescription or lab report for me',
  ];

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Assistant</h1>
        <p className="page-sub">Tell it what you need — it can answer questions AND do things for you. Manual controls still live in every other tab.</p>
      </div>

      <Card>
        <div className="chat-box">
          {msgs.length === 0 && (
            <div className="chat-empty">
              <Bot size={30} />
              <p>Hi! I can manage your recovery for you. Try:</p>
              <div className="chips">
                {SUGGESTIONS.map(s => <button key={s} className="pill info" style={{ cursor: 'pointer' }} onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={'chat-msg ' + m.role}>
              {m.action && <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 2 }} />}
              <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>
            </div>
          ))}
          {busy && <div className="chat-msg ai"><Sparkles size={14} /> Thinking…</div>}
          <div ref={endRef} />
        </div>
        <input ref={fileRef} type="file" accept="image/*,.pdf,.txt,.doc,.docx" hidden onChange={onUpload} />
        <form className="row-gap" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); send(); }}>
          <button type="button" className="btn ghost" onClick={() => fileRef.current.click()} disabled={uploading || busy} title="Upload prescription, document or photo"><Paperclip size={16} /></button>
          <input className="inp" style={{ flex: 1 }} placeholder={uploading ? 'Reading your file…' : 'Ask anything, tell me about you, or drop a prescription…'} value={input} onChange={e => setInput(e.target.value)} disabled={busy || uploading} />
          <button className="btn primary" type="submit" disabled={busy || uploading || !input.trim()}><Send size={15} /></button>
        </form>
        <p className="muted" style={{ fontSize: '.76rem', marginTop: 10 }}><ChevronRight size={11} style={{ verticalAlign: -1 }} /> Actions actually change your data — meds, check-ins, reminders, conditions, appointments. Review what it does; everything is editable in the other tabs. AI answers are general info, not medical advice.</p>
      </Card>
    </div>
  );
}
