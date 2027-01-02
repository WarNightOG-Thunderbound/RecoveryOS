import { useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, ChevronDown } from 'lucide-react';
import { Card } from '../components/ui';

const SECTIONS = [
  {
    group: 'Everyday', items: [
      { t: 'Home', d: 'Your dashboard — today\u2019s checklist (check-in, meds, appointment, streak), weekly recovery report (pain/mood trends, scan scores), quick actions to every tool.' },
      { t: 'Today', d: 'The daily hub: 60-second check-in (pain, mood, energy, sleep, notes, symptom chips), medication schedule with tap-to-take doses, follow-up appointments with push reminders, vitals logging (BP/weight/blood sugar with range flags), water tracker, and auto-tracked weekly goals.' },
      { t: 'Fuel', d: 'Food scanner — point your camera at a barcode (Open Food Facts database) or search by name. Every product shows calories, sugar, salt, fat, protein, fibre and a Nutri-Score badge, then a 0–100 rating personalised to YOUR conditions (diabetes, blood pressure, cholesterol…). Log meals with portions; the diet planner generates Eat/Limit/Avoid guidance per condition.' },
    ],
  },
  {
    group: 'Check', items: [
      { t: 'Scan', d: 'Face wellness scan — live camera with quality checks (face centred, lighting, eyes visible) or photo upload; a 3-frame ensemble measures brightness, under-eye darkness, blemish zones, redness, shine and pallor, then names likely patterns (e.g. dehydration/fatigue) with confidence levels. Also hosts 6 validated psychological screeners (WHO-5, PHQ-9, GAD-7, PSS-4, ASRS, AQ-10) and a psychological profile that combines all your results, plus CSV export of every record.' },
      { t: 'Insights', d: 'Plain-words symptom checker, medicine interaction checker (dangerous combos like blood thinner + NSAID), medicine label scanner (photograph a strip/box → OCR → identifies the drug, checks your med list, adds it in one tap), smart suggestions from your data, prevention & warning-signs per condition, custom alerts with daily reminder times, and your alert centre.' },
    ],
  },
  {
    group: 'Records', items: [
      { t: 'Documents', d: 'Upload discharge summaries, prescriptions, lab reports (PDF, photo, or text). Text is extracted on-device, scanned for conditions/medications/warning signs, and auto-builds your alerts, diet plan and doctor summary. Original files are never stored.' },
      { t: 'Surgery', d: 'Full post-op tracker — pick from 30 operations, each with its own warning questions. Daily check-ins produce ok/call-team/emergency verdicts; heart surgeries get a camera pulse & rhythm measurement; wound photos are compared day-over-day for swelling/redness/change; a Medicines tab pulls official FDA labels (boxed warnings, interactions, dosing) and checks dangerous combinations; Progress shows day count, milestones and trend graphs.' },
    ],
  },
  {
    group: 'Account', items: [
      { t: 'Menu', d: 'Account & cloud sync, notification settings (check-in time, water reminders, alert times — push alerts work even with the app closed), My conditions (self-declared conditions that personalise everything), data inventory & backup/restore, doctor summary (text + print/PDF), app install help, and legal.' },
      { t: 'Push alerts', d: 'A small Cloudflare Worker checks your schedule every minute and sends real Web Push notifications — med times, appointment days, check-in and water reminders — even when the app is closed. Works on Android Chrome immediately; iPhone needs the PWA installed (iOS 16.4+).' },
    ],
  },
];

const FAQ = [
  ['Is my data private?', 'Yes — local-first. Everything stays on your device unless you sign in and sync. Face-scan photos are never stored at all, only measured numbers. Menu → Your data shows exactly what\u2019s kept and where.'],
  ['Does it diagnose diseases?', 'No. Screeners are validated questionnaires (screens, not diagnoses); the face scan is a wellness heuristic; food ratings and drug info are general guidance. It\u2019s a companion that helps you notice patterns and prepare for doctor visits — not a clinician.'],
  ['Do notifications work with the app closed?', 'Yes for signed-in users — the push worker sends real notifications. In-app reminders also run while the app is open. Custom alarm sounds aren\u2019t possible on the web — you get your system notification sound.'],
  ['What does it cost?', 'Nothing. Firebase Spark + Cloudflare Workers free tiers cover everything.'],
];

export default function GuidePage() {
  const [open, setOpen] = useState(0);
  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="page-title">Guide</h1>
        <p className="page-sub">Everything MaHaHealthHub can do, in plain words.</p>
      </motion.div>

      {SECTIONS.map((g, gi) => (
        <Card key={g.group} title={g.group}>
          {g.items.map((it, i) => {
            const idx = gi * 10 + i;
            const isOpen = open === idx;
            return (
              <div key={it.t} style={{ borderBottom: '1px solid var(--line)' }}>
                <button className="subtab" style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: 'none', background: 'none', padding: '12px 4px', color: 'var(--tx)', fontSize: '.95rem' }} onClick={() => setOpen(isOpen ? -1 : idx)}>
                  <b>{it.t}</b><ChevronDown size={16} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: '.2s', color: 'var(--mut)' }} />
                </button>
                {isOpen && <p className="muted" style={{ padding: '0 4px 14px', fontSize: '.88rem', lineHeight: 1.55 }}>{it.d}</p>}
              </div>
            );
          })}
        </Card>
      ))}

      <Card title="Common questions">
        {FAQ.map(([q, a]) => (
          <div key={q} style={{ marginBottom: 12 }}>
            <b style={{ fontSize: '.9rem' }}>{q}</b>
            <p className="muted" style={{ fontSize: '.85rem', margin: '3px 0 0', lineHeight: 1.5 }}>{a}</p>
          </div>
        ))}
      </Card>

      <p className="legal-note" style={{ textAlign: 'center' }}><BookOpen size={13} style={{ verticalAlign: -2 }} /> MaHaHealthHub — a personal recovery companion. Not a medical device.</p>
    </div>
  );
}
