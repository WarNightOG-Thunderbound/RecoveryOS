import { useState } from 'react';
import { motion } from 'framer-motion';
import { ClipboardCheck, Pill, CalendarClock, Plus, Trash2, Check, Flame, Gauge, Droplets } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { allFindings } from '../analyze';
import { MEDS } from '../knowledge';
import { Card, Pill as Tag } from '../components/ui';
import { OPS } from '../surgdata';

const GOALS = ['Recovering from surgery', 'Managing an illness or condition', 'General wellness & prevention', 'Mental health & stress'];

const dkey = () => today();
const MOODS = ['Rough', 'Okay', 'Good', 'Great'];
const ENERGIES = ['Drained', 'Low', 'Steady', 'Good', 'Energetic'];
const SYMPTOM_CHIPS = ['Headache', 'Nausea', 'Dizziness', 'Fatigue', 'Insomnia', 'Anxiety', 'Breathlessness', 'Chest discomfort', 'Stomach pain', 'Joint pain', 'Skin irritation', 'Feverish'];

function streak(journal) {
  const days = new Set((journal || []).map(j => j.d));
  let n = 0, d = new Date();
  if (!days.has(dkey())) d.setDate(d.getDate() - 1); // today may not be logged yet
  while (days.has(d.toLocaleDateString('en-CA'))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export default function TodayPage({ go }) {
  const S = useStore();
  const journal = S.journal || [];
  const meds = S.meds || [];
  const appts = S.appts || [];
  const td = dkey();
  const entry = journal.find(j => j.d === td);
  const [pain, setPain] = useState(entry?.pain ?? 3);
  const [mood, setMood] = useState(entry?.mood ?? 2);
  const [energy, setEnergy] = useState(entry?.energy ?? 2);
  const [sleep, setSleep] = useState(entry?.sleep ?? 7);
  const [notes, setNotes] = useState(entry?.notes || '');
  const [symptoms, setSymptoms] = useState(entry?.symptoms || []);
  const [saved, setSaved] = useState(false);

  const [mName, setMName] = useState(''); const [mDose, setMDose] = useState(''); const [mTimes, setMTimes] = useState('');
  const [aTitle, setATitle] = useState(''); const [aDt, setADt] = useState('');
  const [vType, setVType] = useState('bp'); const [vSys, setVSys] = useState(''); const [vDia, setVDia] = useState(''); const [vVal, setVVal] = useState('');

  const takenCount = meds.reduce((n, m) => n + ((m.taken && m.taken[td]) || []).length, 0);
  const totalDoses = meds.reduce((n, m) => n + (m.times || []).length, 0);
  const cutD = new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA');
  const takenThisWeek = meds.reduce((n, m) => n + Object.entries(m.taken || {}).filter(([d]) => d >= cutD).reduce((a, [, ts]) => a + ts.length, 0), 0);
  const adherence = totalDoses ? Math.min(100, Math.round(takenThisWeek / (totalDoses * 7) * 100)) : null;
  const setWater = n => mutate(s => {
    const wl = (s.waterLog || []).filter(x => x.d !== td);
    return { water: { d: td, n }, waterLog: [{ d: td, n }, ...wl].slice(0, 60) };
  });
  const upcoming = appts.filter(a => a.dt >= td).sort((a, b) => a.dt.localeCompare(b.dt));
  const past = appts.filter(a => a.dt < td).sort((a, b) => b.dt.localeCompare(a.dt));

  /* smart nudges — surface forgotten routines with one-tap navigation */
  const WATER_GOAL = 8;
  const water = S.water && S.water.d === td ? S.water.n : 0;
  const hour = new Date().getHours();
  const nudges = [];
  if (!entry && hour >= 19) nudges.push({ icon: ClipboardCheck, text: 'No check-in yet today — it takes 60 seconds and feeds your recovery trend.', action: 'Check in now', run: () => document.getElementById('checkin-card')?.scrollIntoView({ behavior: 'smooth' }) });
  const lastTest = (S.tests || [])[0];
  const daysSinceTest = lastTest ? Math.floor((Date.now() - new Date(lastTest.d).getTime()) / 864e5) : 999;
  if (daysSinceTest >= 30) nudges.push({ icon: Gauge, text: daysSinceTest > 300 ? 'You have never taken a psychological screener — 6 validated tests, ~10 min total.' : 'It has been ' + daysSinceTest + ' days since your last screener — monthly retests track your trend.', action: 'Take a test', run: () => go && go('scan') });
  const dosesLeft = meds.filter(m => (m.times || []).length && !(m.taken?.[td]?.length >= (m.times || []).length));
  if (dosesLeft.length && hour >= 20) nudges.push({ icon: Pill, text: dosesLeft.length + ' medication' + (dosesLeft.length > 1 ? 's have' : ' has') + ' untaken doses today.', action: 'Review meds', run: () => document.getElementById('meds-card')?.scrollIntoView({ behavior: 'smooth' }) });
  if (water < WATER_GOAL && hour >= 18) nudges.push({ icon: Droplets, text: 'Only ' + water + ' of ' + WATER_GOAL + ' water glasses logged today.', action: 'Log water', run: () => setWater(Math.min(WATER_GOAL, water + 1)) });
  const tomorrow = upcoming.find(a => a.dt === new Date(Date.now() + 864e5).toLocaleDateString('en-CA'));
  if (tomorrow) nudges.push({ icon: CalendarClock, text: 'Appointment tomorrow: ' + tomorrow.title + '.', action: 'View', run: () => {} });

  function saveCheckin() {
    mutate(s => {
      const j = (s.journal || []).filter(x => x.d !== td);
      return { journal: [{ d: td, pain, mood, energy, sleep, notes: notes.trim(), symptoms, ts: Date.now() }, ...j].sort((a, b) => b.d.localeCompare(a.d)) };
    });
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  }
  function toggleDose(m, t) {
    mutate(s => ({ meds: (s.meds || []).map(x => {
      if (x.id !== m.id) return x;
      const taken = { ...(x.taken || {}) };
      const arr = new Set(taken[td] || []);
      arr.has(t) ? arr.delete(t) : arr.add(t);
      taken[td] = [...arr];
      return { ...x, taken };
    }) }));
  }
  const addMed = () => {
    const times = mTimes.split(/[\s,;]+/).map(x => x.trim()).filter(x => /^\d{1,2}:\d{2}$/.test(x)).map(x => x.length === 4 ? '0' + x : x);
    if (!mName.trim() || !times.length) return;
    mutate(s => ({ meds: [...(s.meds || []), { id: 'm' + Math.random().toString(36).slice(2), name: mName.trim(), dose: mDose.trim(), times, taken: {} }] }));
    setMName(''); setMDose(''); setMTimes('');
  };
  // one-tap import: medicines detected in uploaded documents → daily schedule
  const detectedMeds = allFindings(S.docs || []).meds.filter(d => !meds.some(m => m.name.toLowerCase() === d.n.toLowerCase()));
  const defaultTimes = name => {
    const k = MEDS.find(([re]) => re.test(name));
    const t = k ? k[1].timing || '' : '';
    if (/evening|night/i.test(t)) return ['20:00'];
    if (/weekly|as needed|as prescribed/i.test(t)) return [];
    return ['08:00'];
  };
  const importMeds = () => {
    mutate(s => ({ meds: [...(s.meds || []), ...detectedMeds.map(d => ({
      id: 'm' + Math.random().toString(36).slice(2), name: d.n, dose: '', times: defaultTimes(d.n), taken: {},
    }))] }));
  };
  const addAppt = () => {
    if (!aTitle.trim() || !aDt) return;
    mutate(s => ({ appts: [...(s.appts || []), { id: 'p' + Math.random().toString(36).slice(2), title: aTitle.trim(), dt: aDt, notes: '' }] }));
    setATitle(''); setADt('');
  };

  /* vitals */
  const vitals = S.vitals || [];
  const addVital = () => {
    if (vType === 'bp') {
      const sys = +vSys, dia = +vDia;
      if (!sys || !dia) return;
      mutate(s => ({ vitals: [{ id: 'v' + Math.random().toString(36).slice(2), d: td, ts: Date.now(), type: 'bp', sys, dia }, ...(s.vitals || [])].slice(0, 300) }));
      setVSys(''); setVDia('');
    } else {
      const val = +vVal;
      if (!val) return;
      mutate(s => ({ vitals: [{ id: 'v' + Math.random().toString(36).slice(2), d: td, ts: Date.now(), type: vType, val }, ...(s.vitals || [])].slice(0, 300) }));
      setVVal('');
    }
  };
  const latestOf = t => vitals.find(v => v.type === t);
  const vitalFlag = v => {
    if (!v) return null;
    if (v.type === 'bp') { if (v.sys >= 180 || v.dia >= 110) return { t: 'urgent', s: 'severely high — seek care today' }; if (v.sys >= 140 || v.dia >= 90) return { t: 'warn', s: 'above normal (≥140/90)' }; if (v.sys < 90 || v.dia < 60) return { t: 'warn', s: 'unusually low' }; return { t: 'ok', s: 'normal range' }; }
    if (v.type === 'sugar') { if (v.val > 250) return { t: 'urgent', s: 'very high — contact your team' }; if (v.val > 180) return { t: 'warn', s: 'high' }; if (v.val < 70) return { t: 'warn', s: 'low — treat per your plan' }; return { t: 'ok', s: 'in range' }; }
    return null;
  };
  const VITAL_TYPES = [['bp', 'Blood pressure'], ['weight', 'Weight (kg)'], ['sugar', 'Blood sugar (mg/dL)']];

  const [goal, setGoal] = useState(S.profile?.goal || '');
  const [opIdx, setOpIdx] = useState(S.surg?.p?.op ?? '');
  const [opDate, setOpDate] = useState(S.surg?.p?.date || today());
  const showSetup = !S.profile?.onboarded;
  function saveSetup(skip) {
    mutate(s => ({
      profile: { ...s.profile, onboarded: true, goal: skip ? s.profile?.goal || '' : goal },
      surg: (!skip && goal === GOALS[0] && opIdx !== '')
        ? { p: { op: +opIdx, date: opDate || today(), until: '', meds: '', watch: '', other: '' }, log: [], hr: [], ph: [], rx: [] }
        : s.surg,
    }));
  }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Today</h1>
        <p className="page-sub">Check in, track doses, never miss a follow-up.</p>
      </motion.div>

      {showSetup && (
        <Card title="Welcome to Healthnosis" sub="two quick questions — sets up your personal recovery plan">
          <p className="muted" style={{ fontSize: '.85rem', marginBottom: 8 }}><b>What's your goal?</b></p>
          <div className="chips" style={{ marginBottom: 14 }}>
            {GOALS.map(g => <button key={g} className={'btn sm ' + (goal === g ? 'primary' : 'ghost')} onClick={() => setGoal(g)}>{g}</button>)}
          </div>
          {goal === GOALS[0] && (
            <div className="row2" style={{ marginBottom: 12 }}>
              <div>
                <label className="muted" style={{ fontSize: '.82rem' }}>Which surgery?</label>
                <select className="inp" value={opIdx} onChange={e => setOpIdx(e.target.value)}>
                  <option value="">Choose…</option>
                  {OPS.map((o, i) => <option key={i} value={i}>{o.n}</option>)}
                </select>
              </div>
              <div>
                <label className="muted" style={{ fontSize: '.82rem' }}>Date of surgery</label>
                <input className="inp" type="date" value={opDate} onChange={e => setOpDate(e.target.value)} />
              </div>
            </div>
          )}
          <div className="row-gap">
            <button className="btn primary" onClick={() => saveSetup(false)} disabled={!goal}>Start my plan</button>
            <button className="btn ghost" onClick={() => saveSetup(true)}>I'll do this later</button>
          </div>
        </Card>
      )}

      {nudges.length > 0 && (
        <Card title="Suggestions" sub="things that may need attention">
          {nudges.map((n, i) => (
            <div className="alert-item" key={i}>
              <n.icon size={16} className="alert-ic" />
              <div className="alert-body"><b style={{ fontWeight: 500 }}>{n.text}</b></div>
              <div className="alert-acts"><button className="btn sm" onClick={n.run}>{n.action}</button></div>
            </div>
          ))}
        </Card>
      )}

      <div id="checkin-card"><Card title="Daily check-in" sub={entry ? 'logged today — edit anytime' : '60 seconds, every day'}>
        {(() => {
          const yest = journal.find(j => j.d === new Date(Date.now() - 864e5).toLocaleDateString('en-CA'));
          return yest ? (
            <button className="btn sm ghost" style={{ marginBottom: 12 }} onClick={() => { setPain(yest.pain ?? 3); setSleep(yest.sleep ?? 7); setSymptoms(yest.symptoms || []); }}>
              Copy yesterday's check-in
            </button>
          ) : null;
        })()}
        <div className="jr-grid">
          <label className="jr-field">Pain (0–10)
            <input type="range" min="0" max="10" value={pain} onChange={e => setPain(+e.target.value)} />
            <b className="jr-val">{pain}</b>
          </label>
          <label className="jr-field">Sleep (hrs)
            <input className="inp" type="number" min="0" max="14" step="0.5" value={sleep} onChange={e => setSleep(+e.target.value)} />
          </label>
        </div>
        <textarea className="area" placeholder="How did today go? Symptoms, wins, worries…" value={notes} onChange={e => setNotes(e.target.value)} />
        <div className="chips" style={{ margin: '4px 0 10px' }}>
          {SYMPTOM_CHIPS.map(c => (
            <button key={c} type="button" className={'pill ' + (symptoms.includes(c) ? 'warn' : '')} style={{ cursor: 'pointer' }}
              onClick={() => setSymptoms(s => s.includes(c) ? s.filter(x => x !== c) : [...s, c])}>{c}</button>
          ))}
        </div>
        <div className="row-gap">
          <button className="btn primary" onClick={saveCheckin}><ClipboardCheck size={16} /> {saved ? 'Saved ✓' : entry ? 'Update check-in' : 'Save check-in'}</button>
          {streak(journal) > 0 && <span className="pill ok"><Flame size={13} /> {streak(journal)}-day streak</span>}
        </div>
      </Card></div>

      <Card title="Vitals" sub="blood pressure, weight, blood sugar — logged values flag when out of range">
        <div className="chips" style={{ margin: '0 0 10px' }}>
          {VITAL_TYPES.map(([k, n]) => {
            const v = latestOf(k), f = vitalFlag(v);
            return (
              <span key={k} className={'pill ' + (f ? f.t : '')} style={{ cursor: 'pointer' }} onClick={() => setVType(k)}>
                {n.split(' ')[0]}: {v ? (v.type === 'bp' ? v.sys + '/' + v.dia : v.val) : '—'}{f && f.t !== 'ok' ? ' ⚠' : ''}
              </span>
            );
          })}
        </div>
        {(['bp', 'weight', 'sugar'].includes(vType)) && (
          <div className="row2">
            <select className="inp" value={vType} onChange={e => setVType(e.target.value)}>{VITAL_TYPES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            {vType === 'bp' ? (
              <>
                <input className="inp" type="number" placeholder="Systolic (e.g. 120)" value={vSys} onChange={e => setVSys(e.target.value)} />
                <input className="inp" type="number" placeholder="Diastolic (e.g. 80)" value={vDia} onChange={e => setVDia(e.target.value)} />
              </>
            ) : (
              <input className="inp" type="number" step="0.1" placeholder={vType === 'weight' ? 'Weight in kg' : 'Sugar in mg/dL'} value={vVal} onChange={e => setVVal(e.target.value)} />
            )}
          </div>
        )}
        <button className="btn" onClick={addVital} disabled={vType === 'bp' ? !(+vSys && +vDia) : !+vVal}><Gauge size={15} /> Log {VITAL_TYPES.find(([k]) => k === vType)?.[1]}</button>
        {vitals.length > 0 && (
          <div className="alert-list" style={{ marginTop: 12 }}>
            {vitals.slice(0, 6).map(v => {
              const f = vitalFlag(v);
              return (
                <div className="alert-item" key={v.id}>
                  <Gauge size={15} className="alert-ic" />
                  <div className="alert-body">
                    <b>{VITAL_TYPES.find(([k]) => k === v.type)?.[1]} — {v.type === 'bp' ? v.sys + '/' + v.dia : v.val}{v.type === 'weight' ? ' kg' : v.type === 'sugar' ? ' mg/dL' : ''}</b>
                    <small>{v.d}{f ? ' · ' + f.s : ''}</small>
                  </div>
                  <div className="alert-acts">
                    <button className="icon-btn danger" onClick={() => mutate(s => ({ vitals: (s.vitals || []).filter(x => x.id !== v.id) }))}><Trash2 size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Water" sub={`${water}/${WATER_GOAL} glasses today (~250ml each)`}>
        <div className="row-gap" style={{ alignItems: 'center' }}>
          <button className="btn" onClick={() => setWater(Math.max(0, water - 1))}>−</button>
          <span className={'pill ' + (water >= WATER_GOAL ? 'ok' : '')} style={{ fontSize: '1rem', padding: '8px 18px' }}><Droplets size={15} /> {water} glasses</span>
          <button className="btn primary" onClick={() => setWater(Math.min(WATER_GOAL + 4, water + 1))}>+ one glass</button>
        </div>
        <div className="mbar" style={{ marginTop: 10 }}><i style={{ width: Math.min(100, water / WATER_GOAL * 100) + '%', background: water >= WATER_GOAL ? 'var(--acc)' : 'var(--blue)' }} /></div>
        <p className="muted" style={{ fontSize: '.78rem', marginTop: 6 }}>Steady hydration helps energy, skin and recovery — your face scan's under-eye flag is one thing it can reflect.</p>
      </Card>

      <Card title="This week's goals" sub="auto-tracked from your logs — last 7 days">
        {(() => {
          const j7 = journal.filter(j => j.d >= cutD).length;
          const w7 = (S.waterLog || []).filter(w => w.d >= cutD).reduce((a, w) => a + w.n, 0);
          const f7 = (S.foods || []).filter(f => f.d >= cutD).length;
          const s7 = (S.scans || []).filter(s => s.d >= cutD).length;
          const v7 = (S.vitals || []).filter(v => v.d >= cutD).length;
          const goals = [
            { label: 'Daily check-ins', cur: j7, target: 5, icon: '📋' },
            { label: 'Glasses of water', cur: w7, target: 40, icon: '💧' },
            { label: 'Medications taken', cur: adherence, target: 80, suffix: '%', icon: '💊' },
            { label: 'Foods logged', cur: f7, target: 5, icon: '🍽' },
            { label: 'Face scans', cur: s7, target: 1, icon: '📸' },
            { label: 'Vitals logged', cur: v7, target: 3, icon: '🩺' },
          ];
          return goals.map(g => {
            const pct = g.cur == null ? 0 : Math.min(100, Math.round(g.cur / g.target * 100));
            const done = pct >= 100;
            return (
              <div key={g.label} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.85rem', marginBottom: 4 }}>
                  <span>{g.icon} {g.label}</span>
                  <b style={{ color: done ? 'var(--acc)' : 'var(--mut)' }}>{g.cur == null ? '—' : g.cur + (g.suffix || '')}/{g.target}{g.suffix || ''}{done ? ' ✓' : ''}</b>
                </div>
                <div className="mbar"><i style={{ width: pct + '%', background: done ? 'var(--acc)' : 'var(--blue)' }} /></div>
              </div>
            );
          });
        })()}
      </Card>

      <div id="meds-card"><Card title="Medications" sub={totalDoses ? `${takenCount}/${totalDoses} doses taken today` + (adherence != null ? ` · week adherence ${adherence}%` : '') : 'add your prescriptions — reminders sync to push alerts'}>
        {meds.length === 0 && <p className="muted">No medications yet. Add them manually or upload a prescription in Documents.</p>}
        {detectedMeds.length > 0 && (
          <div className="sev-info box-sm" style={{ marginBottom: 12 }}>
            <b>{detectedMeds.length} medicine{detectedMeds.length > 1 ? 's' : ''} found in your documents:</b>{' '}
            {detectedMeds.map(d => d.n).join(', ')}
            <div style={{ marginTop: 8 }}><button className="btn sm primary" onClick={importMeds}><Plus size={14} /> Add all to my schedule</button></div>
          </div>
        )}
        <div className="alert-list">
          {meds.map(m => (
            <div className="alert-item" key={m.id}>
              <Pill size={16} className="alert-ic" />
              <div className="alert-body">
                <b>{m.name}{m.dose ? ' · ' + m.dose : ''}</b>
                <div className="chips">{(m.times || []).map(t => {
                  const done = (m.taken?.[td] || []).includes(t);
                  return <button key={t} className={'pill ' + (done ? 'ok' : '')} onClick={() => toggleDose(m, t)} title="mark taken">
                    {done ? <Check size={12} /> : null} {t}
                  </button>;
                })}</div>
              </div>
              <div className="alert-acts">
                <button className="icon-btn danger" onClick={() => mutate(s => ({ meds: (s.meds || []).filter(x => x.id !== m.id) }))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="add-alert">
          <div className="row2">
            <input className="inp" placeholder="Medicine name" value={mName} onChange={e => setMName(e.target.value)} />
            <input className="inp" placeholder="Dose (e.g. 500 mg)" value={mDose} onChange={e => setMDose(e.target.value)} />
          </div>
          <input className="inp" placeholder="Times — e.g. 08:00, 14:00, 20:00" value={mTimes} onChange={e => setMTimes(e.target.value)} />
          <button className="btn" onClick={addMed}><Plus size={15} /> Add medication</button>
        </div>
      </Card></div>

      <Card title="Follow-ups & appointments" sub="dated reminders — you'll get a push notification on the day">
        {upcoming.length === 0 && past.length === 0 && <p className="muted">Nothing scheduled. Add your next clinic visit or test.</p>}
        <div className="alert-list">
          {[...upcoming, ...past.slice(0, 5)].map(a => {
            const [d, t] = a.dt.split('T');
            const isPast = a.dt < td;
            return (
              <div className="alert-item" key={a.id} style={isPast ? { opacity: .55 } : {}}>
                <CalendarClock size={16} className="alert-ic" />
                <div className="alert-body">
                  <b>{a.title}</b>
                  <small>{d}{t ? ' · ' + t : ''}{isPast ? ' · past' : ''}</small>
                </div>
                <div className="alert-acts">
                  <button className="icon-btn danger" onClick={() => mutate(s => ({ appts: (s.appts || []).filter(x => x.id !== a.id) }))}><Trash2 size={15} /></button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="add-alert">
          <div className="row2">
            <input className="inp" placeholder="What & where (e.g. Cardiology clinic)" value={aTitle} onChange={e => setATitle(e.target.value)} />
            <input className="inp" type="datetime-local" value={aDt} onChange={e => setADt(e.target.value)} />
          </div>
          <button className="btn" onClick={addAppt}><Plus size={15} /> Add appointment</button>
        </div>
      </Card>
    </div>
  );
}
