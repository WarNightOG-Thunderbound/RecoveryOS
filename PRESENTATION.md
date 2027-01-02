# Healthnosis — Hackathon Presentation Script

*Theme: Disease Detection & Prevention · ~5 minute pitch + 2 minute demo*

---

## Opening (30s)

"Every year, millions of people recover from surgery or illness with almost no support between hospital discharge and their next appointment. They forget medications, miss warning signs, and show up to doctors with zero data. Healthnosis is a personal recovery companion that closes that gap — it reads your medical documents, watches for warning signs, reminds you what matters, and keeps a complete private health record. It's a prototype — but it's built to production patterns, and everything you see is live at orangnight.web.app."

## The problem (30s)

"Post-discharge patients get a pile of papers and a follow-up date weeks away. Problems — infections, blood clots, medication errors, mental-health dips — develop silently in between. Existing apps either do one thing (a pill reminder, a symptom diary) or require expensive infrastructure. We wanted one private place that does the whole loop: detect, prevent, track, act."

## Live demo script (2 min)

1. **Documents → intelligence** — "I upload my discharge summary. Watch — it extracts the text on-device, finds my conditions and medications, and automatically builds alerts." *(Upload demo doc or show pre-loaded findings: conditions, meds, red flags.)*
2. **Today** — "Daily check-in takes 60 seconds — pain, mood, energy, sleep, symptom chips. Medications have tap-to-take doses and push reminders that fire even with the app closed — that's a real Cloudflare Worker sending Web Push. Vitals flag dangerous readings instantly."
3. **Insights** — "Plain-words symptom checker routes me to self-care, call-a-doctor, or emergency. The medicine interaction checker flags dangerous combos — blood thinner plus ibuprofen is a bleeding risk. And I can photograph a pill strip — OCR identifies the drug and pulls its official FDA label."
4. **Scan** — "Face wellness scan with live quality checks — it measures under-eye darkness, blemishes, pallor and names likely patterns like dehydration or fatigue — honestly labelled as estimates. Plus six validated psychological screeners — PHQ-9, GAD-7, ADHD, autism screens — feeding one psychological profile."
5. **Fuel** — "Scan any food barcode — real nutrition data, rated 0–100 *for my conditions*. Diabetic? Sugar hits harder. The diet planner tells me what to eat, limit and avoid."
6. **Surgery** — "If you're post-op: pick your operation — 30 profiles with clinical warning questions. Daily check-ins produce ok / call-your-team / emergency verdicts. Heart surgeries get a camera pulse measurement. Wound photos are compared day-over-day for swelling and redness."
7. **Menu** — "Everything exports — CSV records, a printable doctor summary, full backup. My data stays on my device unless I choose cloud sync to my private Firebase node."

## How it's built (1 min)

"React + Vite frontend, Firebase for auth and per-user private sync, and a Cloudflare Worker with a cron trigger that sends real push notifications — all on free tiers, so it costs zero to run. Computer vision runs fully on-device: face-api.js landmarks, Tesseract OCR, html5-qrcode barcodes — no photos ever leave the phone. Drug labels come from real public APIs — RxNav, openFDA, DailyMed. The whole thing is a PWA — installs like a native app on Android, iOS and Windows."

## Why it matters / close (30s)

"Healthnosis is a prototype — and we're honest about that. It can't diagnose, and it says so everywhere. But it does something real apps don't: it closes the detection-to-prevention loop using only free infrastructure and on-device privacy. A patient uploads one document and gets alerts, a diet plan, medication safety checks, daily reminders, and a doctor-ready summary — automatically. That's disease detection and prevention you can actually use. Thank you."

## Likely judge Q&A

- **"Is it medically accurate?"** — Screeners are validated instruments; drug data is official FDA labels; the face scan and food ratings are clearly labelled heuristics, not diagnostics. The app repeatedly defers to doctors — by design.
- **"Privacy concerns?"** — Local-first: photos and documents never leave the device unless the user opts into sync; per-user Firebase security rules; the push worker verifies Firebase ID tokens; a full data inventory is in Menu.
- **"Why not just use an existing app?"** — Existing tools do one job. Healthnosis is the only one combining document AI, validated screeners, food scanning, surgical tracking, and real push reminders in one private place — at zero cost.
- **"Scalability?"** — Serverless throughout: Firebase Spark + Cloudflare free tiers handle thousands of users; heavy compute (CV, OCR) is on-device by design.
- **"What's next?"** — Wearable integrations (heart-rate, glucose), FHIR/EHR import, clinician dashboard, on-device ML model fine-tuning for wound photos.

## Timed 3:30 cut (record to this)

**0:00–0:20 — Hook**
"After a hospital discharge, patients get a pile of papers — and problems develop silently until the next appointment weeks away. Healthnosis is a free, private recovery companion that reads your documents, builds your plan automatically, and watches for warning signs every day."

**0:20–1:10 — The magic: one upload**
"Watch — I upload a discharge summary. On-device OCR extracts the text, finds my conditions and medications, and instantly builds my recovery plan: alerts for warning signs, a diet built for *my* conditions, drug-interaction checks, and a doctor-ready summary. Zero manual entry."

**1:10–2:10 — Daily use, AI everywhere**
"Every day: a 60-second check-in, tap-to-take meds with real push reminders — a Cloudflare Worker fires them even with the app closed. I can photograph my food — AI estimates nutrition and rates it 0–100 for *my* conditions — then tells me eat it or leave it. A central AI assistant runs the whole app from chat: 'add metformin twice daily' just works — it remembers my history across devices."

**2:10–2:50 — Deep tools**
"Face wellness scan — on-device computer vision, private. Six validated psychological screeners feed one profile. Post-surgery? Thirty operation profiles with daily verdicts — ok, call your team, or emergency — plus wound-photo tracking and camera pulse measurement for heart surgery."

**2:50–3:20 — Why it's special**
"Everything heavy runs on-device — face analysis, OCR, barcode, even food object detection in the browser — photos never leave the phone. The AI layer is a provider pool with bring-your-own-key support, so it costs nothing to run. PWA — installs everywhere."

**3:20–3:30 — Close**
"Healthnosis: one private place that detects, prevents, and tracks recovery — built entirely on free infrastructure. Thank you."
