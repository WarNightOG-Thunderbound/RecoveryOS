// Surgery tracker data — ported from the standalone tracker.
// Each op: name, questions (leading ! = emergency-level), photo shape.

export const OPS = [
  { n: 'Knee replacement', s: 'knee', q: ['Can you bend your knee less than yesterday?', 'Is your calf tight, warm or swollen?', 'Did your knee give way or can you not stand on it?'] },
  { n: 'Hip replacement', s: 'hip', q: ['!Is one leg suddenly shorter or turned, or did your hip pop?', 'Is your calf swollen or tender?', 'Can you bear less weight than yesterday?'] },
  { n: 'ACL reconstruction', s: 'knee', q: ['Is your knee hot and more swollen?', 'Can you no longer straighten it as far?', 'Is your calf tender?'] },
  { n: 'Knee arthroscopy', s: 'knee', q: ['Has swelling increased since yesterday?', 'Is your calf painful?', 'Is your knee locking?'] },
  { n: 'Rotator cuff repair', s: 'shoulder', q: ['Did you feel a pop or sudden weakness?', 'Are your fingers numb?', 'Has your sling slipped or been off early?'] },
  { n: 'Fracture fixation', s: 'limb', q: ['!Are fingers or toes pale, cold or numb?', '!Is pain severe and not helped by medicine?', 'Is the cast or dressing too tight or damaged?'] },
  { n: 'Spine surgery', s: 'back', q: ['!New weakness in a leg?', '!Loss of bladder or bowel control, or numb groin?', 'Is there clear fluid from the wound?'] },
  { n: 'Carpal tunnel release', s: 'hand', q: ['Is numbness worse than yesterday?', 'Can you not move a finger fully?', 'Are your fingers very swollen?'] },
  { n: 'Caesarean section', s: 'abdomen', q: ['!Soaking a pad in an hour or passing large clots?', 'Is discharge foul smelling?', 'Is one leg swollen or painful?'] },
  { n: 'Hysterectomy', s: 'abdomen', q: ['!Heavy vaginal bleeding?', 'Burning or trouble passing urine?', 'Is one leg swollen?'] },
  { n: 'Appendix removal', s: 'abdomen', q: ['Is tummy pain getting worse?', 'Are you vomiting?', 'Have you not passed wind or stool for 2 days?'] },
  { n: 'Gallbladder removal', s: 'abdomen', q: ['Are your eyes or skin yellow?', 'Are you vomiting?', 'Is urine dark or stool pale?'] },
  { n: 'Hernia repair', s: 'abdomen', q: ['!Is there a hard painful bulge?', 'Are you vomiting?', 'Can you not pass urine?'] },
  { n: 'Bowel resection', s: 'abdomen', q: ['!Is tummy pain severe or your belly hard?', 'Are you vomiting repeatedly?', 'Has bowel or stoma output stopped or surged?'] },
  { n: 'Weight-loss surgery', s: 'abdomen', q: ['!Severe tummy or shoulder pain, or racing heart?', 'Can you not keep fluids down?', 'Are you passing very little urine?'] },
  { n: 'Haemorrhoid surgery', s: 'none', q: ['!Heavy bleeding or clots?', 'Can you not pass urine?', 'Have you not had a bowel movement for 3 days?'] },
  { n: 'Heart bypass', s: 'chest', q: ['!Racing, fluttering or irregular heartbeat?', 'Weight up quickly or ankles swelling?', 'Does your breastbone click or move?'] },
  { n: 'Heart valve surgery', s: 'chest', q: ['!Fainting or new breathlessness lying flat?', 'Weight up quickly or ankles swelling?', 'New unusual bruising or bleeding?'] },
  { n: 'Stent or angioplasty', s: 'limb', q: ['!Bleeding or growing lump where the tube went in?', '!Is that arm or leg cold, pale or numb?', 'Missed any blood-thinner dose?'] },
  { n: 'Lung surgery', s: 'chest', q: ['!Sudden worse breathlessness?', '!Coughing up blood?', 'Is your cough producing green or yellow mucus?'] },
  { n: 'Thyroid surgery', s: 'neck', q: ['!Is your neck swelling or breathing harder?', 'Tingling around mouth or in hands?', 'Is your voice weaker?'] },
  { n: 'Tonsil removal', s: 'mouth', q: ['!Any fresh blood from mouth?', 'Are you unable to drink?', 'Passing less urine?'] },
  { n: 'Cataract surgery', s: 'eye', q: ['!Has vision dropped suddenly?', 'New flashes or floaters?', 'Is the eye redder or more painful?'] },
  { n: 'Prostate surgery', s: 'none', q: ['!Can you not pass urine or is the catheter blocked?', 'Are there clots in urine?', 'Is one leg swollen?'] },
  { n: 'Breast surgery', s: 'none', q: ['Sudden swelling on one side?', 'Is redness spreading?', 'Is your arm swollen or tight?'] },
  { n: 'Pacemaker or defibrillator implant', s: 'chest', q: ['!Is the device pocket hot, very swollen or leaking?', 'Any dizziness, fainting or new palpitations?'] },
  { n: 'Varicose vein surgery', s: 'limb', q: ['Is one leg more swollen or painful than the other?', 'Is there bleeding through the dressing?', 'Fever or spreading redness?'] },
  { n: 'Hysteroscopy', s: 'none', q: ['Heavy bleeding or clots?', 'Fever or foul discharge?', 'Severe pelvic pain?'] },
  { n: 'Colonoscopy or endoscopy', s: 'abdomen', q: ['!Severe tummy pain or a hard rigid belly?', 'Heavy rectal bleeding?', 'Fever or chills?'] },
  { n: 'Dental implant or extraction', s: 'mouth', q: ['!Swelling spreading to eye or floor of mouth, or trouble breathing?', 'Uncontrolled bleeding?', 'Fever?'] },
];

// photo angles per body shape
export const ANGLES = {
  knee: ['Front', 'Inner side', 'Outer side'],
  hip: ['Front', 'Side'],
  limb: ['Front', 'Side'],
  shoulder: ['Front', 'Side'],
  hand: ['Palm', 'Back'],
  back: ['Upper', 'Lower'],
  abdomen: ['Front', 'Left side', 'Right side'],
  chest: ['Front', 'Side'],
  neck: ['Front', 'Side'],
  mouth: ['Mouth open'],
  eye: ['Eye'],
  none: [],
};

// sourced recovery milestones: opIndex -> [source, label, [[day, text]]]
export const MILESTONES = {
  0: ['https://www.nhs.uk/conditions/knee-replacement/recovery/', 'NHS', [[0, 'Use crutches or sticks at first and raise the leg to reduce swelling.'], [42, 'Many people can try walking without an aid. Ask before driving (at least 6 weeks for a total knee).'], [84, 'Most are back at work by 6–12 weeks. Full recovery can take months.']]],
  1: ['https://www.nhs.uk/tests-and-treatments/hip-replacement/recovering-from-a-hip-replacement/', 'NHS', [[0, 'Use walking aids as directed and take care not to fall.'], [42, 'Work is often possible around 6 weeks, depending on the job.']]],
  8: ['https://www.cuh.nhs.uk/patient-information/your-recovery-at-home-following-caesarean-birth-information-about-looking-after-yourself-after-discharge/', 'Cambridge University Hospitals', [[0, 'For the first 6 weeks: no work, driving, swimming or strenuous exercise.'], [42, 'Check with your team and insurer before driving again.']]],
  11: ['https://www.nhsfife.org/services/all-services/patient-advice/laparoscopic-cholecystectomy-patient-information', 'NHS Fife', [[0, 'This guidance is for keyhole surgery. Build up activity gently.'], [14, 'Many people return to work about now.']]],
  12: ['https://guysandstthomas.nhs.uk/health-information/hernia-repair/recovery-after-hernia-repair-surgery', 'Guy’s and St Thomas’', [[0, 'Avoid heavy lifting: about 2 weeks after keyhole, 4 weeks after open repair.'], [28, 'Ask your team before returning to heavy lifting.']]],
};

export const isHeart = opIdx => [16, 17, 18].includes(opIdx) || /bypass|valve|stent|angioplast|pacemaker|defibrillat|heart/i.test(OPS[opIdx]?.n || '');
export const opOf = sx => OPS[sx?.p?.op] || null;
export const dayNum = sx => {
  if (!sx?.p?.date) return 0;
  return Math.max(0, Math.floor((new Date(todayStr()) - new Date(sx.p.date)) / 864e5));
};
export const todayStr = () => new Date().toLocaleDateString('en-CA');
export const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

export const RED_WORDS = /chest (pain|tight)|can.?t breathe|short(ness)? of breath|breathless|faint|passed out|heavy bleeding|bleeding a lot|coughing (up )?blood|sudden(ly)? (vision|weak)|can.?t (pee|urinate)/i;
export const AMB_WORDS = /sharp|stabbing|severe|worse|fever|chills|pus|leak|smell|red|swollen|swelling|numb|calf|vomit|bleed/i;
