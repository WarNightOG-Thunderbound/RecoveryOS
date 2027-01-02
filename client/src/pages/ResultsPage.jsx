import { useState } from 'react';
import { motion } from 'framer-motion';
import { Database, FileText, Flame, Download, ChevronDown, ShieldCheck, Smartphone, Cloud, Eye } from 'lucide-react';
import { useStore, today } from '../store';
import { Card, Pill as Tag } from '../components/ui';

const td = () => today();

function streak(journal) {
  const days = new Set((journal || []).map(j => j.d));
  let n = 0, d = new Date();
  if (!days.has(td())) d.setDate(d.getDate() - 1);
  while (days.has(d.toLocaleDateString('en-CA'))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export default function ResultsPage() {
  const S = useStore();
  const [openDoc, setOpenDoc] = useState(null);
  const journal = S.journal || [];
  const docs = S.docs || [];
  const meds = S.meds || [];
  const tdS = td();
  const cut = new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA');

  const takenWeek = meds.reduce((n, m) => n + Object.entries(m.taken || {}).filter(([d]) => d >= cut).reduce((a, [, ts]) => a + ts.length, 0), 0);
  const totalDoses = meds.reduce((n, m) => n + (m.times || []).length, 0);
  const adherence = totalDoses ? Math.min(100, Math.round(takenWeek / (totalDoses * 7) * 100)) : null;

  const inventory = [
    ['Daily check-ins', journal.length, 'journal — pain, sleep, symptoms, notes'],
    ['Medication schedule', meds.length, 'meds — names, doses, times, taken log'],
    ['Appointments', (S.appts || []).length, 'appts — follow-ups and tests'],
    ['Vitals', (S.vitals || []).length, 'vitals — BP, weight, blood sugar'],
    ['Face scans', (S.scans || []).length, 'scans — wellness scores + metrics'],
    ['Heart-rate readings', (S.hr || []).length, 'hr — face rPPG BPM estimates'],
    ['Psych screeners', (S.tests || []).length, 'tests — PHQ-9, GAD-7, ASRS, AQ-10…'],
    ['Food logs', (S.foods || []).length, 'foods — meals, nutrition, ratings'],
    ['Documents', docs.length, 'docs — uploaded files + extracted text'],
    ['Alerts', (S.alerts || []).length, 'alerts — auto + custom watch items'],
    ['Water logs', (S.waterLog || []).length, 'waterLog — daily glass counts'],
    ['Assistant chats', (S.assistant || []).length, 'assistant — conversation history'],
    ['AI memories', S.aiMemory ? 1 : 0, 'aiMemory — facts the assistant remembers'],
    ['Conditions', (S.conds || []).length, 'conds — manually/AI-added conditions'],
    ['Surgery tracker', S.surg && S.surg.op ? 1 : 0, 'surg — operation profile + daily logs'],
  ].filter(([, n]) => n > 0);

  function exportCsv() {
    const rows = [['type', 'date', 'detail', 'value']];
    for (const j of journal) rows.push(['checkin', j.d, `pain ${j.pain}/10, sleep ${j.sleep}h`, j.notes || '']);
    for (const m of meds) rows.push(['medication', '', m.name + (m.dose ? ' ' + m.dose : ''), (m.times || []).join(', ')]);
    for (const v of (S.vitals || [])) rows.push(['vital-' + v.type, v.d, v.type, v.type === 'bp' ? v.sys + '/' + v.dia : v.val]);
    for (const s of (S.scans || [])) rows.push(['face-scan', s.d, 'wellness', s.score + '/100']);
    for (const h of (S.hr || [])) rows.push(['heart-rate', h.d, 'face rPPG', h.bpm + ' bpm']);
    for (const t of (S.tests || [])) rows.push(['psych-test', t.d, t.name, t.score + ' — ' + t.band]);
    for (const f of (S.foods || [])) rows.push(['food', f.d, f.name, Math.round(f.kcal || 0) + ' kcal']);
    for (const a of (S.appts || [])) rows.push(['appointment', a.dt, a.title, '']);
    for (const doc of docs) rows.push(['document', doc.date, doc.name, '']);
    const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const b = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = 'recoveryos-results-' + tdS + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Results</h1>
        <p className="page-sub">Everything MaHaHealthHub has recorded for you — your streaks, your data, your files.</p>
      </motion.div>

      {/* streaks */}
      <div className="stat-grid" style={{ marginBottom: 4 }}>
        <Card><div className="stat-big"><Flame size={22} style={{ color: 'var(--amber)' }} /> {streak(journal)}<small>day check-in streak</small></div></Card>
        <Card><div className="stat-big">{journal.length}<small>total check-ins</small></div></Card>
        <Card><div className="stat-big">{adherence != null ? adherence + '%' : '—'}<small>medication adherence (7d)</small></div></Card>
        <Card><div className="stat-big">{docs.length}<small>documents processed</small></div></Card>
      </div>

      {/* data inventory */}
      <Card title="Your data, all of it" sub="every input the app has stored, with counts">
        {inventory.length === 0 ? (
          <p className="muted">Nothing stored yet — log a check-in, add a medication, or upload a document and it will appear here.</p>
        ) : (
          <div className="alert-list">
            {inventory.map(([label, n, where]) => (
              <div className="alert-item" key={label}>
                <Database size={16} className="alert-ic" />
                <div className="alert-body"><b>{label}</b><small>{where}</small></div>
                <Tag tone="info">{n}</Tag>
              </div>
            ))}
          </div>
        )}
        <button className="btn" style={{ marginTop: 12 }} onClick={exportCsv}><Download size={15} /> Export everything as CSV</button>
      </Card>

      {/* where data lives */}
      <Card title="Where your data lives" sub="the honest answer">
        <div className="alert-list">
          <div className="alert-item">
            <Smartphone size={16} className="alert-ic" />
            <div className="alert-body"><b>On this device — always</b><small>Every input is saved in your browser's local storage (key "on1"). Nothing is uploaded unless you log in.</small></div>
          </div>
          <div className="alert-item">
            <Cloud size={16} className="alert-ic" />
            <div className="alert-body"><b>Firebase — only if you log in</b><small>Signed-in data syncs to your private node at users/{'{uid}'}/orangnight in the MaHaHealthHub Firebase project. Other users cannot read it (security rules enforce this).</small></div>
          </div>
          <div className="alert-item">
            <Eye size={16} className="alert-ic" />
            <div className="alert-body"><b>What leaves the device</b><small>Document photos and face scans are analysed ON-DEVICE — the images never upload. AI features (assistant, reports) send only the relevant text/profile context to the AI provider pool (Groq, Gemini, etc.) through our gateway. BYOK keys you add stay on your device only.</small></div>
          </div>
          <div className="alert-item">
            <ShieldCheck size={16} className="alert-ic" />
            <div className="alert-body"><b>Nothing is "diagnosed" or sold</b><small>MaHaHealthHub stores your inputs and shows them back to you — it does not diagnose conditions, does not share data with third parties, and does not monetise your information.</small></div>
          </div>
        </div>
      </Card>

      {/* documents / files */}
      <Card title="Your files" sub={docs.length + ' document' + (docs.length === 1 ? '' : 's') + ' — extracted text stored with each'}>
        {docs.length === 0 && <p className="muted">No documents yet — upload prescriptions, discharge summaries or lab reports in the Documents tab.</p>}
        <div className="alert-list">
          {docs.map(d => (
            <div key={d.id}>
              <div className="alert-item" style={{ cursor: 'pointer' }} onClick={() => setOpenDoc(openDoc === d.id ? null : d.id)}>
                <FileText size={16} className="alert-ic" />
                <div className="alert-body">
                  <b>{d.name}</b>
                  <small>{d.date}{d.size ? ' · ' + Math.round(d.size / 1024) + ' KB' : ''}{d.text ? ' · ' + d.text.length + ' chars extracted' : ''}</small>
                </div>
                <ChevronDown size={15} style={{ transform: openDoc === d.id ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
              </div>
              {openDoc === d.id && d.text && (
                <pre className="muted" style={{ fontSize: '.75rem', whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto', margin: '0 0 8px 34px', padding: 10, background: 'var(--bg2, rgba(255,255,255,.04))', borderRadius: 8 }}>{d.text.slice(0, 8000)}{d.text.length > 8000 ? '\n… (truncated — full text stored)' : ''}</pre>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
