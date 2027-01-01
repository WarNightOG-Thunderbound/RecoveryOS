import { useRef, useState, useEffect } from 'react';
import { Bot, Send, CheckCircle2, ChevronRight, Sparkles } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { allFindings } from '../analyze';
import { askAI, aiCheckClaim } from '../ai';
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
    navigate: {
      desc: 'Open a section of the app for the user. Params: page — one of: home, today, fuel, scan, insights, learn, docs, surgery, menu, guide.',
      run: p => {
        if (go && TABS.includes(p.page)) { go(p.page); return { ok: true, msg: 'Opened ' + p.page + '.', silent: true }; }
        return { ok: false, msg: 'Unknown page.' };
      },
    },
  };
}
const TABS = ['home', 'today', 'fuel', 'scan', 'insights', 'learn', 'docs', 'surgery', 'menu', 'guide'];

function parseAction(text) {
  // try fenced block first, then first-{ to last-} slice (params contain nested braces)
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = [];
  if (fence) candidates.push(fence[1]);
  const i = text.indexOf('{'), j = text.lastIndexOf('}');
  if (i >= 0 && j > i) candidates.push(text.slice(i, j + 1));
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      if (parsed && parsed.action) return parsed;
    } catch (e) {}
  }
  return null;
}

export default function AssistantPage({ go }) {
  const S = useStore();
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef();

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const found = allFindings(S.docs || []);
  const conds = [...found.conds.map(c => c.n), ...(S.conds || [])];

  function contextBlock() {
    const td = dkey();
    const meds = (S.meds || []).map(m => m.name + (m.dose ? ' ' + m.dose : '') + ' @ ' + (m.times || []).join('/')).join('; ') || 'none';
    const appts = (S.appts || []).filter(a => a.dt >= td).slice(0, 3).map(a => a.title + ' ' + a.dt).join('; ') || 'none';
    const j = (S.journal || []).find(x => x.d === td);
    return [
      'USER PROFILE:',
      '- Conditions: ' + (conds.join(', ') || 'none recorded'),
      '- Medications: ' + meds,
      '- Upcoming appointments: ' + appts,
      '- Today check-in: ' + (j ? 'logged (pain ' + j.pain + ', mood ' + j.mood + ')' : 'not yet'),
      '- Water today: ' + (S.water && S.water.d === td ? S.water.n : 0) + ' glasses',
      '- Documents uploaded: ' + (S.docs || []).length,
    ].join('\n');
  }

  const ACTION_DOCS = Object.entries(buildActions(S, go)).map(([name, a]) => `- ${name}: ${a.desc}`).join('\n');

  async function send(text) {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput('');
    const history = [...msgs, { role: 'user', content: msg }];
    setMsgs(history);
    setBusy(true);

    const system = `You are RecoveryOS Assistant — an AI that can BOTH answer health questions AND operate the app for the user.

${contextBlock()}

AVAILABLE ACTIONS (use when the user asks you to DO something):
${ACTION_DOCS}

RULES:
- To perform an action, reply with ONLY a JSON object like {"action":"add_medication","params":{"name":"Metformin","dose":"500mg","times":["08:00","20:00"]}} — nothing else.
- If the user is just asking a question or chatting, reply in plain helpful text (max 120 words). For health questions give practical general info and remind them it's not medical advice.
- For symptoms that sound serious (chest pain, severe breathlessness, stroke signs, heavy bleeding, self-harm thoughts), tell them to seek emergency care immediately.
- Today's date is ${new Date().toISOString().slice(0, 10)}.`;

    const aiMsgs = history.slice(-8).map(m => ({ role: m.role === 'ai' ? 'assistant' : m.role, content: m.content }));
    const out = await askAI(aiMsgs.map(m => m.content).join('\n\n---\n\n'), { system, maxTokens: 500 });

    if (!out) {
      setMsgs(h => [...h, { role: 'ai', content: 'The AI is unavailable right now — check your connection or AI settings in Menu. You can still do everything manually in the other tabs.' }]);
      setBusy(false); return;
    }

    const act = parseAction(out);
    if (act && buildActions(S, go)[act.action]) {
      const res = await buildActions(S, go)[act.action].run(act.params || {});
      if (res.ok) {
        setMsgs(h => [...h, { role: 'ai', content: res.msg, action: true }]);
        // let the AI add a natural follow-up line
        const follow = await askAI('The action succeeded: ' + res.msg + '. Reply in one short friendly sentence confirming what was done for the user.', { system: 'You are a brief helpful assistant. One sentence only.', maxTokens: 60 });
        if (follow) setMsgs(h => [...h, { role: 'ai', content: follow }]);
      } else {
        setMsgs(h => [...h, { role: 'ai', content: res.msg }]);
      }
    } else {
      setMsgs(h => [...h, { role: 'ai', content: out }]);
    }
    setBusy(false);
  }

  const SUGGESTIONS = [
    'Add Metformin 500mg twice daily at 8am and 8pm',
    'Log my check-in: pain 4, mood good, slept 7 hours',
    'I have a headache and feel dizzy — should I worry?',
    'Is it true that vaccines cause autism?',
    'Add diabetes to my conditions and plan my meals',
    'Remind me to check in at 8:30am and drink water at 10,12,15,18',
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
        <form className="row-gap" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); send(); }}>
          <input className="inp" style={{ flex: 1 }} placeholder="Ask anything or tell me what to do…" value={input} onChange={e => setInput(e.target.value)} disabled={busy} />
          <button className="btn primary" type="submit" disabled={busy || !input.trim()}><Send size={15} /></button>
        </form>
        <p className="muted" style={{ fontSize: '.76rem', marginTop: 10 }}><ChevronRight size={11} style={{ verticalAlign: -1 }} /> Actions actually change your data — meds, check-ins, reminders, conditions, appointments. Review what it does; everything is editable in the other tabs. AI answers are general info, not medical advice.</p>
      </Card>
    </div>
  );
}
