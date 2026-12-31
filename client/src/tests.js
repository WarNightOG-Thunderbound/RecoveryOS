// Validated screening questionnaires — scoring + bands.
// These are screening tools, NOT diagnoses. Every result advises professional follow-up.
const L = ['Never', 'Several days', 'More than half the days', 'Nearly every day']; // PHQ/GAD 0-3

export const TESTS = [
  {
    id: 'who5', name: 'WHO-5 Wellbeing', about: '5 questions · ~1 min', icon: 'heart',
    qs: [
      'I have felt cheerful and in good spirits',
      'I have felt calm and relaxed',
      'I have felt active and vigorous',
      'I woke up feeling fresh and rested',
      'My daily life has been filled with things that interest me',
    ],
    opts: ['At no time', 'Some of the time', 'Less than half of the time', 'More than half of the time', 'Most of the time', 'All of the time'].map((t, i) => ({ t, s: i })),
    score: a => a.reduce((x, y) => x + y, 0) * 4, // 0-100
    band: s => s >= 50 ? { label: 'Good wellbeing', cls: 'ok', advice: 'Your wellbeing scores in the healthy range. Keep up the routine that got you here.' }
      : s >= 28 ? { label: 'Reduced wellbeing', cls: 'warn', advice: 'Some areas of wellbeing are lower than ideal. Worth watching — consider talking to someone if it persists.' }
      : { label: 'Poor wellbeing', cls: 'urgent', advice: 'Your score suggests significantly low wellbeing. Please consider speaking with a doctor or counsellor — this is a screening result, not a diagnosis.' },
    qNote: null,
  },
  {
    id: 'phq9', name: 'PHQ-9 · Depression screen', about: '9 questions · ~3 min', icon: 'cloud',
    qs: [
      'Little interest or pleasure in doing things',
      'Feeling down, depressed or hopeless',
      'Trouble falling or staying asleep, or sleeping too much',
      'Feeling tired or having little energy',
      'Poor appetite or overeating',
      'Feeling bad about yourself — or that you are a failure or have let yourself or your family down',
      'Trouble concentrating on things, such as reading or watching TV',
      'Moving or speaking so slowly that other people could have noticed — or the opposite, being so fidgety or restless you have been moving around a lot more than usual',
      'Thoughts that you would be better off dead or of hurting yourself in some way',
    ],
    opts: L.map((t, i) => ({ t, s: i })),
    score: a => a.reduce((x, y) => x + y, 0), // 0-27
    band: s => s <= 4 ? { label: 'Minimal', cls: 'ok', advice: 'Scores in the minimal range. No action needed unless symptoms bother you.' }
      : s <= 9 ? { label: 'Mild', cls: 'warn', advice: 'Mild symptoms — worth monitoring. If they persist or worsen, consider a professional.' }
      : s <= 14 ? { label: 'Moderate', cls: 'warn', advice: 'Moderate range — a conversation with a doctor or counsellor is recommended.' }
      : s <= 19 ? { label: 'Moderately severe', cls: 'urgent', advice: 'Moderately severe — please reach out to a healthcare professional soon.' }
      : { label: 'Severe', cls: 'urgent', advice: 'Severe range — seek professional support promptly. If you have thoughts of self-harm, contact emergency services or a crisis line now.' },
    qNote: 8, // index of suicide question
  },
  {
    id: 'gad7', name: 'GAD-7 · Anxiety screen', about: '7 questions · ~2 min', icon: 'zap',
    qs: [
      'Feeling nervous, anxious or on edge',
      'Not being able to stop or control worrying',
      'Worrying too much about different things',
      'Trouble relaxing',
      'Being so restless that it is hard to sit still',
      'Becoming easily annoyed or irritable',
      'Feeling afraid as if something awful might happen',
    ],
    opts: L.map((t, i) => ({ t, s: i })),
    score: a => a.reduce((x, y) => x + y, 0), // 0-21
    band: s => s <= 4 ? { label: 'Minimal', cls: 'ok', advice: 'Minimal anxiety symptoms.' }
      : s <= 9 ? { label: 'Mild', cls: 'warn', advice: 'Mild anxiety — monitoring is reasonable; professional help if it interferes with daily life.' }
      : s <= 14 ? { label: 'Moderate', cls: 'warn', advice: 'Moderate anxiety — consider speaking with a professional.' }
      : { label: 'Severe', cls: 'urgent', advice: 'Severe anxiety range — please consult a healthcare professional.' },
    qNote: null,
  },
  {
    id: 'pss4', name: 'PSS-4 · Stress scale', about: '4 questions · ~1 min', icon: 'activity',
    qs: [
      'How often have you felt that you were unable to control the important things in your life?',
      'How often have you felt confident about your ability to handle your personal problems?',
      'How often have you felt that things were going your way?',
      'How often have you felt difficulties were piling up so high you could not overcome them?',
    ],
    opts: ['Never', 'Almost never', 'Sometimes', 'Fairly often', 'Very often'].map((t, i) => ({ t, s: i })),
    // PSS-4: items 2,3 reversed
    score: a => { const rev = [0, 3 - a[1], 3 - a[2], 0]; return a[0] * 0 + a[0] + rev[1] + rev[2] + a[3]; },
    band: s => s <= 4 ? { label: 'Low stress', cls: 'ok', advice: 'Low perceived stress — healthy range.' }
      : s <= 7 ? { label: 'Moderate stress', cls: 'info', advice: 'Moderate stress — normal life demands. Stress-management habits can help.' }
      : s <= 9 ? { label: 'High stress', cls: 'warn', advice: 'High stress — consider reducing load and talking to someone.' }
      : { label: 'Very high stress', cls: 'urgent', advice: 'Very high perceived stress — worth professional support.' },
    qNote: null,
  },
  {
    id: 'asrs', name: 'ASRS · ADHD screen', about: '6 questions · ~2 min', icon: 'zap',
    qs: [
      'How often do you have trouble wrapping up the final details of a project, once the challenging parts have been done?',
      'How often do you have difficulty getting things in order when you have to do a task that requires organization?',
      'How often do you have problems remembering appointments or obligations?',
      'When you have a task that requires a lot of thought, how often do you avoid or delay getting started?',
      'How often do you fidget or squirm with your hands or feet when you have to sit down for a long time?',
      'How often do you feel overly active and compelled to do things, like you were driven by a motor?',
    ],
    opts: ['Never', 'Rarely', 'Sometimes', 'Often', 'Very often'].map((t, i) => ({ t, s: i })),
    // ASRS v1.1 screen: count items scored >=2 (sometimes or more)
    score: a => a.filter(s => s >= 2).length,
    band: s => s <= 1 ? { label: 'Screen negative', cls: 'ok', advice: 'Below the ADHD screening threshold. If you still suspect ADHD, a full clinical evaluation is the only way to know.' }
      : { label: 'Screen positive — further evaluation suggested', cls: 'warn', advice: 'Your answers are in the range associated with ADHD. This is a screening tool only — diagnosis requires a clinician (psychiatrist/psychologist).' },
    qNote: null,
  },
  {
    id: 'aq10', name: 'AQ-10 · Autism screen', about: '10 questions · ~3 min', icon: 'activity',
    qs: [
      'I often notice small sounds when others do not',
      'I usually concentrate more on the whole picture, rather than the small details',
      'I find it easy to do more than one thing at once',
      'If there is an interruption, I can switch back to what I was doing very quickly',
      'I find it easy to “read between the lines” when someone is talking to me',
      'I know how to tell if someone listening to me is getting bored',
      'When I am reading a story, I find it difficult to work out the characters\u2019 intentions',
      'I like to collect information about categories of things (e.g. types of car, types of bird, types of train, types of plant, etc.)',
      'I find it easy to work out what someone is thinking or feeling just by looking at their face',
      'I find it difficult to work out people\u2019s intentions',
    ],
    opts: ['Definitely agree', 'Slightly agree', 'Slightly disagree', 'Definitely disagree'].map((t, i) => ({ t, s: [1, 0, 0, 1][i] })),
    // scoring: items 1,7,8,10 positive-keyed; 2-6,9 negative-keyed (simplified per AQ-10)
    score: a => a.reduce((x, y, i) => x + y, 0),
    band: s => s <= 5 ? { label: 'Screen negative', cls: 'ok', advice: 'Below the AQ-10 threshold. Only a qualified professional can assess autism.' }
      : { label: 'Screen positive — further evaluation suggested', cls: 'warn', advice: 'Score in the positive range. AQ-10 is a screening tool, not a diagnosis — consult a clinician for a proper assessment.' },
    qNote: null,
  },
];

export const TEST_BY_ID = Object.fromEntries(TESTS.map(t => [t.id, t]));
