import { useState } from 'react';
import { motion } from 'framer-motion';
import { HeartPulse, Plus, Trash2, Pause, Play, Bell, Search, AlertOctagon, Pill, ShieldAlert, Camera, CheckCircle2, XCircle, Lightbulb, ShieldCheck } from 'lucide-react';
import { useStore, mutate, today } from '../store';
import { Card, sevIcon, sevCls, Pill as Tag } from '../components/ui';
import { SYMPTOMS, MEDS, MED_PAIRS } from '../knowledge';
import { extractText, analyzeText, allFindings } from '../analyze';
import { askAI } from '../ai';

export default function InsightsPage() {
  const S = useStore();
  const [feel, setFeel] = useState('');
  const [result, setResult] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [a1, setA1] = useState(''); const [a2, setA2] = useState(''); const [a3, setA3] = useState('');
  const [medText, setMedText] = useState(''); const [medResult, setMedResult] = useState(null);
  const [medScan, setMedScan] = useState(null);
  const myMeds = S.meds || [];
  const alerts = (S.alerts || []).filter(a => a.kind !== undefined);
  const log = S.log || [];
  const foundConds = allFindings(S.docs || []).conds;
  const conds = [...foundConds, ...(S.conds || []).filter(n => !foundConds.some(c => c.n.toLowerCase() === n.toLowerCase())).map(n => ({ n }))];

  /* smart suggestions — simple rules over the user's own logged data */
  const suggestions = (() => {
    const out = [];
    const j = S.journal || [];
    if (j.length >= 4) {
      const last7 = j.slice(0, 7), prev7 = j.slice(7, 14);
      const avg = a => a.length ? a.reduce((x, e) => x + (e.pain || 0), 0) / a.length : null;
      const la = avg(last7), pa = avg(prev7);
      if (la != null && pa != null && la - pa >= 1.5) out.push('Your pain average rose ' + (la - pa).toFixed(1) + ' points this week — worth mentioning at your next appointment or check-in with your care team.');
      if (la != null && la >= 7) out.push('Average pain is high (7+/10). If it stays at this level, contact your doctor rather than waiting it out.');
    }
    const lastJ = j[0];
    if (lastJ && (Date.now() - new Date(lastJ.d + 'T12:00').getTime()) / 864e5 > 3) out.push('You have not logged a check-in for a few days — a 30-second mood/pain log helps spot problems early.');
    const foods = (S.foods || []).slice(0, 10);
    if (foods.length >= 5 && conds.some(c => /diabet/i.test(c.n))) {
      const avgSugar = foods.reduce((a, f) => a + (f.sugar || 0), 0) / foods.length;
      if (avgSugar > 8) out.push('Your recent food logs average ' + avgSugar.toFixed(1) + 'g sugar per entry — high for diabetes. The Fuel tab rates foods against your conditions before you log them.');
    }
    const scans = (S.scans || []);
    if (scans.length >= 2 && scans[0].score != null && scans[1].score != null && scans[1].score - scans[0].score >= 15) out.push('Your wellness score dropped ' + (scans[1].score - scans[0].score) + ' points since your last scan — retake it in better light, and if the drop persists mention it to your doctor.');
    const tests = S.tests || [];
    for (const tid of ['gad7', 'phq9']) {
      const last = tests.find(t => t.test === tid);
      if (last && /moderate|severe|high/i.test(last.band || '')) out.push('Your last ' + last.name + ' result was in the ' + (last.band || '').toLowerCase() + ' range — a professional can help you interpret it properly.');
    }
    const soon = (S.appts || []).filter(a => { const t = new Date(a.dt); return t > new Date() && t < new Date(Date.now() + 48 * 3600e3); });
    if (soon.length) out.push('Appointment soon: ' + soon[0].title + ' (' + soon[0].dt + ') — jot down questions in the Today tab so you don\u2019t forget them.');
    if (!out.length && conds.length) out.push('You are tracking ' + conds.length + ' condition' + (conds.length > 1 ? 's' : '') + ' — the Prevention card below lists warning signs and daily habits for each.');
    return out.slice(0, 5);
  })();

  async function check() {
    const t = feel.trim(); if (!t) return;
    const hits = SYMPTOMS.filter(([re]) => re.test(t)).map(([, s]) => s);
    const uniq = [...new Map(hits.map(h => [h.t.slice(0, 30), h])).values()];
    setResult({ t, uniq, ai: null, aiBusy: true });
    mutate(s => ({ log: [{ d: today(), t: t.slice(0, 200) }, ...(s.log || [])].slice(0, 50) }));
    const condTxt = conds.length ? ' The person has these known conditions: ' + conds.map(c => c.n).join(', ') + '.' : '';
    const ai = await askAI(
      `Someone describes their symptoms like this: "${t}".${condTxt}\nGive a short plain-language assessment: what it might be, how serious it sounds (self-care / see a doctor soon / urgent), and 2-3 practical next steps. Max 120 words.`,
      { system: 'You are a careful triage assistant. Be honest about uncertainty. Never diagnose definitively. If symptoms sound serious (chest pain, severe breathlessness, confusion, signs of stroke, heavy bleeding, thoughts of self-harm), say to seek emergency care immediately. End with a one-line reminder that this is not a diagnosis.', maxTokens: 300 }
    );
    setResult(r => r && r.t === t ? { ...r, ai, aiBusy: false } : r);
  }

  function checkMeds() {
    const lines = medText.split('\n').map(x => x.trim()).filter(Boolean);
    if (!lines.length) return;
    const found = [], unknown = [];
    for (const line of lines) {
      let hit = null;
      for (const [re, m] of MEDS) if (re.test(line)) { hit = m; break; }
      if (hit) found.push({ line, m: hit }); else unknown.push(line);
    }
    // pair conflicts
    const conflicts = [];
    for (const p of MED_PAIRS) {
      const A = found.find(f => p.a.test(f.line));
      const B = found.find(f => p.b.test(f.line) && f.line !== A?.line);
      if (A && B) conflicts.push({ sev: p.sev, w: p.w, pair: A.m.n + ' + ' + B.m.n });
    }
    setMedResult({ found, unknown, conflicts });
  }

  async function scanMedLabel(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setMedScan({ busy: true });
    try {
      const text = await extractText(file);
      const a = analyzeText(text);
      const inMyList = a.meds.filter(m => myMeds.some(mm => mm.name && (mm.name.toLowerCase().includes(m.n.split(' ')[0].toLowerCase()) || m.n.toLowerCase().includes(mm.name.toLowerCase()))));
      setMedScan({ busy: false, found: a.meds, conds: a.conds, matched: inMyList, raw: text.slice(0, 400), ai: null, aiBusy: true });
      // AI narrative report on the label text
      const myList = myMeds.map(m => m.name + (m.dose ? ' ' + m.dose : '')).join(', ') || 'none recorded';
      const ai = await askAI(
        'This text was OCR-read from a medicine label/packaging:\n"""\n' + text.slice(0, 3000) + '\n"""\nThe user\'s current medicines: ' + myList + '. Write a short practical report (max 150 words): medicine name(s) and what they\'re for, key cautions (food, alcohol, other drugs), whether it matches their list, and one safety tip. Plain language.',
        { system: 'You are a pharmacist assistant. Be accurate, mention uncertainty when the OCR text is unclear, never invent drug names not present in the text.', maxTokens: 350 }
      );
      setMedScan(s => s && s.busy === false ? { ...s, ai, aiBusy: false } : s);
    } catch (err) { setMedScan({ busy: false, err: err.message }); }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Insights</h1>
        <p className="page-sub">Plain-words symptom check + your personal alert centre.</p>
      </div>

      {suggestions.length > 0 && (
        <Card title="Suggestions for you" sub="simple rules over your own logged data — not medical advice">
          {suggestions.map((s, i) => <div key={i} className="flag-item" style={{ marginBottom: 6 }}><Lightbulb size={14} /> {s}</div>)}
        </Card>
      )}

      <Card title="How are you feeling?" sub="describe symptoms — instant match + AI assessment">
        <textarea className="area" rows={3} value={feel} onChange={e => setFeel(e.target.value)} placeholder="e.g. bad headache since yesterday and feel dizzy…" />
        <button className="btn" onClick={check} disabled={!feel.trim()}><HeartPulse size={16} /> Check</button>

        {result && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="feel-out">
            {result.uniq.length === 0 && <div className="sev-info box-sm">No clear matches. If symptoms are unusual or worrying, contact your doctor. <a href={'https://www.google.com/search?q=' + encodeURIComponent(result.t.slice(0, 80))}>Search this ↗</a></div>}
            {result.uniq.map((h, i) => (
              <div key={i} className={'sev-' + h.sev + ' box-sm'}>
                <b>{h.sev === 'urgent' ? 'Act now' : h.sev === 'warn' ? 'Take care' : 'Self-care'}</b><br />{h.t}
                <br /><a href={'https://www.google.com/search?q=' + encodeURIComponent(h.s)} target="_blank" rel="noopener"><Search size={11} /> {h.s}</a>
              </div>
            ))}
            {result.uniq.some(h => h.sev === 'urgent') && <p className="err-text">If this is an emergency, call your local emergency number now.</p>}
            {result.aiBusy && <p className="muted" style={{ fontSize: '.82rem' }}>AI is reading your description…</p>}
            {result.ai && (
              <div className="sev-info box-sm" style={{ marginTop: 8 }}>
                <b>AI assessment</b>
                <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{result.ai}</p>
              </div>
            )}
          </motion.div>
        )}
      </Card>

      <Card title="Medicine interaction check" sub="paste your medicines — one per line">
        <textarea className="area" rows={3} value={medText} onChange={e => setMedText(e.target.value)}
          placeholder={'warfarin\nibuprofen\nsertraline\n…'} />
        <button className="btn" onClick={checkMeds} disabled={!medText.trim()}><Pill size={16} /> Check interactions</button>
        {medResult && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="feel-out">
            {medResult.conflicts.length > 0 && medResult.conflicts.map((c, i) => (
              <div key={i} className={'sev-' + c.sev + ' box-sm'}><b>{c.sev === 'urgent' ? 'Dangerous combo' : 'Caution'} — {c.pair}</b><br />{c.w}</div>
            ))}
            {medResult.found.map((f, i) => (
              <div key={i} className="sev-info box-sm"><b>{f.m.n}</b> — take: {f.m.take.join('; ')}. Avoid: {f.m.avoid.join('; ')}.{f.m.timing ? ' Best time: ' + f.m.timing + '.' : ''}</div>
            ))}
            {medResult.unknown.length > 0 && <p className="muted">Not recognised (check spelling or ask a pharmacist): {medResult.unknown.join(', ')}</p>}
            {medResult.conflicts.length === 0 && medResult.found.length > 0 && <div className="sev-info box-sm">No known dangerous combinations among these — still confirm with your pharmacist, especially with supplements and herbal products.</div>}
          </motion.div>
        )}
        <p className="legal-note" style={{ textAlign: 'left' }}>Screening against a built-in interaction list — not exhaustive. Always verify with a pharmacist before combining medicines.</p>
      </Card>

      <Card title="Medicine label scan" sub="photograph a medicine strip or box — reads the text and identifies it">
        <p className="muted" style={{ fontSize: '.85rem' }}>Point your camera at the label in good light. It reads the text on-device and matches it against the medicine database — it <b>identifies</b> the medicine; it cannot verify authenticity, so always check the name, dose and packaging yourself.</p>
        <label className="btn" style={{ display: 'inline-flex', cursor: 'pointer', marginTop: 8 }}>
          <Camera size={16} /> {medScan?.busy ? 'Reading label…' : 'Photograph medicine label'}
          <input type="file" accept="image/*" capture="environment" onChange={scanMedLabel} style={{ display: 'none' }} />
        </label>
        {medScan && !medScan.busy && (medScan.err ? <p className="err-text">{medScan.err}</p> : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="feel-out">
            {medScan.found.length === 0 && <div className="sev-warn box-sm"><b>Nothing recognised</b><br />Couldn\u2019t read a medicine name from that photo. Try a closer, clearer shot of the label — front of the box or strip, not the back fine print.</div>}
            {medScan.found.map((m, i) => {
              const mine = myMeds.some(mm => mm.name && (mm.name.toLowerCase().includes(m.n.split(' ')[0].toLowerCase()) || m.n.toLowerCase().includes(mm.name.toLowerCase())));
              return (
                <div key={i} className="sev-info box-sm">
                  <b>{mine ? <CheckCircle2 size={14} style={{ verticalAlign: -2, color: 'var(--acc)' }} /> : <XCircle size={14} style={{ verticalAlign: -2, color: 'var(--amber)' }} />} {m.n}</b>
                  {mine ? ' — matches a medicine in your list' : ' — not in your medicine list'}
                  <br />Take: {m.take.join('; ')}. Avoid: {m.avoid.join('; ')}.{m.timing ? ' Best time: ' + m.timing + '.' : ''}
                  {!mine && <button className="btn ghost" style={{ marginTop: 6, padding: '5px 10px', fontSize: '.78rem' }} onClick={() => mutate(s => ({ meds: (s.meds || []).some(x => x.name === m.n) ? s.meds : [...(s.meds || []), { id: 'm' + Math.random().toString(36).slice(2), name: m.n, dose: '', times: [] }] }))}><Plus size={12} /> Add to my medicines</button>}
                </div>
              );
            })}
            {medScan.aiBusy && <p className="muted" style={{ fontSize: '.82rem' }}>AI is reading the label…</p>}
            {medScan.ai && (
              <div className="sev-info box-sm">
                <b>AI report</b>
                <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{medScan.ai}</p>
              </div>
            )}
            {medScan.conds.length > 0 && <div className="sev-warn box-sm"><b>Conditions mentioned on label:</b> {medScan.conds.map(c => c.n).join(', ')}</div>}
            {medScan.found.length > 0 && <p className="muted" style={{ fontSize: '.78rem' }}>Tip: add recognised medicines to Today → Medicines so reminders and interaction checks cover them.</p>}
          </motion.div>
        ))}
      </Card>

      {conds.length > 0 && (
        <Card title="Prevention & warning signs" sub="for your detected conditions — red flags mean contact a doctor, not wait">
          {conds.slice(0, 6).map((c, i) => (
            <div key={i} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <b style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ShieldCheck size={15} style={{ color: 'var(--acc)' }} /> {c.n}</b>
              {c.red?.length > 0 && <div style={{ marginTop: 6 }}><span className="muted" style={{ fontSize: '.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em' }}>Call a doctor if:</span>
                {c.red.map((r, j) => <div key={j} className="flag-item bad" style={{ marginTop: 4 }}><AlertTriangle size={13} /> {r}</div>)}</div>}
              <div className="chips" style={{ marginTop: 8 }}>
                {(c.take || []).map((t, j) => <Tag key={j} tone="ok">Do: {t}</Tag>)}
                {(c.avoid || []).slice(0, 3).map((a, j) => <Tag key={j} tone="warn">Avoid: {a}</Tag>)}
              </div>
            </div>
          ))}
          <p className="legal-note" style={{ textAlign: 'left' }}>General guidance per condition — your doctor’s specific advice always comes first. In an emergency, call emergency services.</p>
        </Card>
      )}

      <Card title="Alerts" sub="auto-built from your documents + your own">
        <div className="alert-list">
          {alerts.length === 0 && <p className="muted">No alerts yet — upload a document and MaHaHealthHub builds them automatically.</p>}
          {alerts.map(a => (
            <div key={a.id} className={'alert-item ' + sevCls[a.sev || 'info']}>
              <div className="alert-ic">{sevIcon[a.sev || 'info']}</div>
              <div className="alert-body">
                <b>{a.label || a.text.slice(0, 50)}</b>
                <small>{a.text.slice(0, 200)}{a.kind === 'auto' ? ' · auto' : ''}</small>
              </div>
              <div className="alert-acts">
                <button className="icon-btn" title={a.on === false ? 'Enable' : 'Pause'} onClick={() => mutate(s => ({ alerts: s.alerts.map(x => x.id === a.id ? { ...x, on: x.on === false } : x) }))}>{a.on === false ? <Play size={15} /> : <Pause size={15} />}</button>
                {a.kind === 'custom' && <button className="icon-btn danger" title="Delete" onClick={() => mutate(s => ({ alerts: s.alerts.filter(x => x.id !== a.id) }))}><Trash2 size={15} /></button>}
              </div>
            </div>
          ))}
        </div>
        {!showAdd ? (
          <button className="btn ghost" onClick={() => setShowAdd(true)}><Plus size={16} /> Add custom alert</button>
        ) : (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="add-alert">
            <input className="inp" placeholder="What to watch for (e.g. blood pressure above 140)" value={a1} onChange={e => setA1(e.target.value)} />
            <div className="row2">
              <input className="inp" type="time" value={a2} onChange={e => setA2(e.target.value)} title="Daily reminder time (optional)" />
              <input className="inp" placeholder="Urgent keywords, comma separated" value={a3} onChange={e => setA3(e.target.value)} />
            </div>
            <div className="row-gap">
              <button className="btn ghost" onClick={() => setShowAdd(false)}>Cancel</button>
              <button className="btn" onClick={() => {
                if (!a1.trim()) return;
                const kws = a3.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
                mutate(s => ({ alerts: [...(s.alerts || []), { id: 'c' + Math.random().toString(36).slice(2), kind: 'custom', sev: 'warn', label: a1.trim(), text: a1.trim() + (a2 ? ' — daily at ' + a2 : ''), keywords: kws, time: a2 || null, on: true }] }));
                setA1(''); setA2(''); setA3(''); setShowAdd(false);
              }}><Bell size={15} /> Add alert</button>
            </div>
          </motion.div>
        )}
      </Card>

      <Card title="Recent checks" sub="your symptom log">
        {log.length === 0 ? <p className="muted">Nothing yet — run a check above.</p> :
          log.slice(0, 10).map((l, i) => <p key={i} className="log-line"><small>{l.d}</small> {l.t}</p>)}
      </Card>
    </div>
  );
}
