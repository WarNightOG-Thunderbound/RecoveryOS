import { motion } from 'framer-motion';
import { FileText, BellRing, HeartPulse, Pill, ArrowRight, ShieldAlert, Sparkles, ClipboardCheck, Flame, CalendarClock, ScanFace } from 'lucide-react';
import { useStore, today } from '../store';
import { Card, Stat, Pill as Tag, sevIcon, sevCls } from '../components/ui';
import { allFindings } from '../analyze';

export default function HomePage({ go }) {
  const S = useStore();
  const docs = S.docs || [];
  const alerts = (S.alerts || []).filter(a => a.on !== false);
  const urgent = alerts.filter(a => a.sev === 'urgent');
  const warns = alerts.filter(a => a.sev === 'warn');
  const f = allFindings(docs);
  const conds = [...f.conds, ...(S.conds || []).filter(n => !f.conds.some(c => c.n.toLowerCase() === n.toLowerCase())).map(n => ({ n }))];
  const name = S.user?.name || S.user?.username || 'there';

  // today checklist
  const td = today();
  const journal = S.journal || [];
  const meds = S.meds || [];
  const appts = S.appts || [];
  const checkedIn = journal.some(j => j.d === td);
  const totalDoses = meds.reduce((n, m) => n + (m.times || []).length, 0);
  const takenDoses = meds.reduce((n, m) => n + ((m.taken && m.taken[td]) || []).length, 0);
  const nextAppt = appts.filter(a => a.dt >= td).sort((a, b) => a.dt.localeCompare(b.dt))[0];

  // this-week report
  const week = journal.filter(j => j.d >= new Date(Date.now() - 7 * 864e5).toLocaleDateString('en-CA'));
  const prevWeek = journal.filter(j => { const d = j.d; return d < new Date(Date.now() - 7 * 864e5).toLocaleDateString('en-CA') && d >= new Date(Date.now() - 14 * 864e5).toLocaleDateString('en-CA'); });
  const avg = arr => arr.length ? arr.reduce((a, j) => a + j.pain, 0) / arr.length : null;
  const avgMood = arr => arr.length ? arr.reduce((a, j) => a + (j.mood ?? 2), 0) / arr.length : null;
  const painW = avg(week), painP = avg(prevWeek);
  const moodW = avgMood(week), moodP = avgMood(prevWeek);
  const scored = (S.scans || []).filter(s => s.d >= new Date(Date.now() - 7 * 864e5).toLocaleDateString('en-CA') && typeof s.score === 'number' && !isNaN(s.score));
  const scanTrend = scored.length >= 2 ? scored[scored.length - 1].score - scored[0].score : null;
  const days = new Set(journal.map(j => j.d));
  let st = 0; { const d = new Date(); if (!days.has(td)) d.setDate(d.getDate() - 1); while (days.has(d.toLocaleDateString('en-CA'))) { st++; d.setDate(d.getDate() - 1); } }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Welcome back, {name}</h1>
        <p className="page-sub">Your recovery at a glance — symptoms, medications and warning signs.</p>
      </motion.div>

      {urgent.length > 0 && (
        <Card className="sev-urgent alert-banner">
          <b>{sevIcon.urgent} Needs attention now</b>
          {urgent.map(a => <p key={a.id}>{a.text}</p>)}
        </Card>
      )}

      <Card title="Today" sub={st > 0 ? `${st}-day check-in streak` : undefined}>
        <div className="quick">
          <button className={'qbtn' + (checkedIn ? ' done' : '')} onClick={() => go('today')}>
            <ClipboardCheck size={18} /> {checkedIn ? 'Checked in ✓' : 'Daily check-in'}
          </button>
          <button className={'qbtn' + (totalDoses && takenDoses >= totalDoses ? ' done' : '')} onClick={() => go('today')}>
            <Pill size={18} /> Meds {totalDoses ? `${takenDoses}/${totalDoses}` : '—'}
          </button>
          <button className="qbtn" onClick={() => go('today')}>
            <CalendarClock size={18} /> {nextAppt ? nextAppt.title.slice(0, 18) : 'Follow-ups'}
          </button>
          <button className="qbtn" onClick={() => go('insights')}>
            <Sparkles size={18} /> Feeling check
          </button>
        </div>
      </Card>

      {(week.length > 0 || scanTrend !== null) && (
        <Card title="This week" sub="your recovery trend">
          <div className="stat-grid">
            {painW !== null && <Stat icon={<HeartPulse size={20} />} value={painW.toFixed(1)} label={painP !== null ? `avg pain · was ${painP.toFixed(1)}` : 'avg pain /10'} />}
            {moodW !== null && <Stat icon={<Sparkles size={20} />} value={['Rough','Okay','Good','Great'][Math.round(moodW)] || '—'} label={moodP !== null ? `mood · was ${['Rough','Okay','Good','Great'][Math.round(moodP)]}` : 'avg mood'} />}
            <Stat icon={<ClipboardCheck size={20} />} value={week.length + '/7'} label="check-ins" />
            {scanTrend !== null && <Stat icon={<ScanFace size={20} />} value={(scanTrend > 0 ? '+' : '') + scanTrend} label="scan score trend" />}
          </div>
        </Card>
      )}

      <div className="stat-grid">
        <Stat icon={<FileText size={20} />} value={docs.length} label="documents" />
        <Stat icon={<BellRing size={20} />} value={alerts.length} label="active alerts" />
        <Stat icon={<HeartPulse size={20} />} value={conds.length} label="conditions" />
        <Stat icon={<Pill size={20} />} value={f.meds.length} label="medicines" />
      </div>

      {conds.length > 0 ? (
        <Card title="What MaHaHealthHub understands" sub="from your documents & profile — not a diagnosis">
          <div className="chips">{conds.map(c => <Tag key={c.n} tone="ok">{c.n}</Tag>)}{f.meds.map(m => <Tag key={m.n} tone="info">{m.n}</Tag>)}</div>
        </Card>
      ) : (
        <Card>
          <div className="cta-box">
            <Sparkles className="cta-ic" />
            <div><b>Get started</b><p>Upload a discharge summary, prescription or record from any illness, injury or surgery. MaHaHealthHub reads it and builds your recovery plan automatically.</p></div>
            <button className="btn" onClick={() => go('docs')}>Upload <ArrowRight size={16} /></button>
          </div>
        </Card>
      )}

      {warns.length > 0 && (
        <Card className="sev-warn">
          <b>{sevIcon.warn} Heads up</b>
          {warns.slice(0, 3).map(a => <p key={a.id} className="muted">{a.text}</p>)}
        </Card>
      )}

      <Card title="Quick actions">
        <div className="quick">
          <button className="qbtn" onClick={() => go('insights')}><Sparkles size={18} /> How am I feeling?</button>
          <button className="qbtn" onClick={() => go('docs')}><FileText size={18} /> Add document</button>
          <button className="qbtn" onClick={() => go('surgery')}><HeartPulse size={18} /> Surgery tracker</button>
          <button className="qbtn" onClick={() => go('menu')}><ShieldAlert size={18} /> Settings</button>
        </div>
      </Card>

      <p className="legal-note">MaHaHealthHub is a document organiser and reminder tool — not a medical device. In an emergency call your local emergency number. <a href="/legal.html">Terms &amp; Privacy</a></p>
    </div>
  );
}
