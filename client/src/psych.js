// Psychological profile — synthesises questionnaire results + journal trends
// into one verdict across domains. Rule-based scoring (transparent, not a black box).
// Screening aid only — NOT a diagnosis.

const LATEST = (tests, id) => (tests || []).find(t => t.test === id);

function norm(testId, rec) {
  if (!rec) return null;
  switch (testId) {
    case 'who5': return Math.max(0, Math.min(1, (100 - rec.score) / 100));
    case 'phq9': return rec.score / 27;
    case 'gad7': return rec.score / 21;
    case 'pss4': return rec.score / 16;
    case 'asrs': return rec.score / 6;
    case 'aq10': return rec.score / 10;
    default: return null;
  }
}

export function psychProfile(S) {
  const tests = S.tests || [];
  const journal = (S.journal || []).slice(0, 14);

  // journal-derived mood/physical score (0 = fine, 1 = bad), needs >=3 entries
  let journalScore = null;
  if (journal.length >= 3) {
    const avgMood = journal.reduce((a, j) => a + (j.mood ?? 2), 0) / journal.length;   // 0-3, lower better
    const avgPain = journal.reduce((a, j) => a + (j.pain ?? 0), 0) / journal.length;   // 0-10
    journalScore = Math.max(0, Math.min(1, ((3 - avgMood) / 3) * 0.65 + (avgPain / 10) * 0.35));
  }

  const domains = [
    { id: 'mood', name: 'Mood & depression', sources: [['who5', 'WHO-5'], ['phq9', 'PHQ-9']], weight: 1 },
    { id: 'anxiety', name: 'Anxiety', sources: [['gad7', 'GAD-7']], weight: 1 },
    { id: 'stress', name: 'Stress', sources: [['pss4', 'PSS-4']], weight: 1 },
    { id: 'attention', name: 'Attention / ADHD', sources: [['asrs', 'ASRS']], weight: 0.9 },
    { id: 'social', name: 'Social communication', sources: [['aq10', 'AQ-10']], weight: 0.8 },
    { id: 'physical', name: 'Physical / sleep pattern', sources: [], weight: 0.9, journal: true },
  ];

  const out = domains.map(d => {
    const vals = [];
    for (const [tid] of d.sources) {
      const v = norm(tid, LATEST(tests, tid));
      if (v !== null) vals.push({ test: tid, v });
    }
    if (d.journal && journalScore !== null) vals.push({ test: 'journal', v: journalScore });
    if (!vals.length) return { ...d, sev: null, missing: d.sources.map(s => s[1]).concat(d.journal ? ['check-ins'] : []) };
    const sev = vals.reduce((a, x) => a + x.v, 0) / vals.length;
    const worst = vals.reduce((a, x) => x.v > a.v ? x : a, vals[0]);
    return { ...d, sev, worst: worst.test, n: vals.length };
  });

  const known = out.filter(d => d.sev !== null);
  const overall = known.length ? known.reduce((a, d) => a + d.sev * d.weight, 0) / known.reduce((a, d) => a + d.weight, 0) : null;

  let verdict, cls, headline;
  if (overall === null) {
    verdict = 'no-data'; cls = 'info'; headline = 'Not enough data yet';
  } else if (overall < 0.2) { verdict = 'healthy'; cls = 'ok'; headline = 'Healthy range'; }
  else if (overall < 0.4) { verdict = 'mild'; cls = 'info'; headline = 'Mild — keep monitoring'; }
  else if (overall < 0.6) { verdict = 'moderate'; cls = 'warn'; headline = 'Moderate — consider talking to someone'; }
  else { verdict = 'elevated'; cls = 'urgent'; headline = 'Elevated — professional check-in recommended'; }

  const top = [...known].sort((a, b) => b.sev - a.sev).slice(0, 2);
  const recs = [];
  if (verdict === 'healthy') recs.push('Scores look balanced. Keep up sleep, movement and your check-in habit.');
  else {
    if (top[0]?.id === 'mood' || top[0]?.id === 'physical') recs.push('Prioritise sleep and daylight; tell someone you trust how you have been feeling.');
    if (top[0]?.id === 'anxiety' || top[0]?.id === 'stress') recs.push('Try a daily wind-down routine; if it persists two weeks, talk to a professional.');
    if (top[0]?.id === 'attention') recs.push('An ASRS-positive screen is common and treatable — an assessment can clarify it.');
    if (top[0]?.id === 'social') recs.push('Screening tools cannot assess autism — only a specialist evaluation can.');
    recs.push('Retake tests monthly to track direction — improving or worsening both matter.');
  }

  return {
    verdict, cls, headline, overall,
    domains: out,
    topDomains: top,
    recs,
    basedOn: { tests: tests.length, checkins: journal.length },
  };
}
