# Healthnosis (hackathon research prototype, NOT a medical device)

## Run the app
`app/index.html` is the whole app: code and wound model are inside it. No server or API key.
- Quick look: open it in a current browser.
- On phones (camera): host the `app` folder over HTTPS, e.g. drag it onto https://app.netlify.com/drop
- Local test: `cd app && python3 -m http.server 8000`, then open http://localhost:8000
- Data stays in that browser's local storage.

## App files
- `index.html` — core app (single file, embedded wound model) + new surgery pathways.
- `ui.css` — glassmorphism mobile-first theme.
- `features.js` — Medicines lookup, Account/Firebase, Settings, streaks, export/import, install prompt.
- `manifest.webmanifest`, `icon.svg`, `sw.js` — PWA: installable, standalone window, offline app shell.
- `firebase-config.js` — paste your Firebase web config here to enable accounts + cloud backup (optional).

## Medicines feature
Paste a prescription (one medicine per line). The app queries free public APIs —
RxNav (name normalisation), openFDA drug labels (warnings, interactions, dosage),
DailyMed (label links) — then runs a curated dangerous-combination check plus a
cross-mention scan of label interaction text. Needs internet; results are cached in local storage.
This is NOT a drug-interaction checker replacement — always confirm with a pharmacist/doctor.

## Firebase accounts (optional)
1. console.firebase.google.com → new project → add Web app → copy config into `firebase-config.js`.
2. Enable Authentication → Email/Password, and Cloud Firestore.
3. Firestore rules for a prototype (customise before real use):
   `match /users/{uid} { allow read, write: if request.auth != null && request.auth.uid == uid; }`
4. Account screen then offers sign-in/sign-up and "Save/Load cloud backup".
Without a config the app runs fully local; the Account screen explains setup.

## Other additions
- 5 new surgery pathways (pacemaker/ICD, varicose veins, hysteroscopy, endoscopy, dental).
- Heart-rhythm pulse scan now also offered for cardiac-sounding procedure names.
- Daily check-in streak + 14-day pain sparkline on the Today tab.
- Settings: accent colour, text size, daily reminder notification, JSON backup export/restore.
- PWA install button (when the browser offers it) + iOS/Android instructions.

## Training code (Google Colab)
- `train_wound_model_v3.py`: wound model. `pip install timm huggingface_hub onnx onnxscript`
  `python train_wound_model_v3.py [folder_with_one_subfolder_per_class]`
  The extra stage-1 dataset is NOT included, and which one was used is not recorded here.
- `check_v3_cutoff.py`: re-tests the saved model. `pip install onnxruntime huggingface_hub`; run beside the two model files.
- `train_bpm_model.py`: pulse model, not yet trained on real data and not used by the app. `pip install wfdb scikit-learn pandas`
- `audit_surgwound.py`: counts dataset contents. `pip install huggingface_hub`

## Model results (137 SurgWound test photos, app cut-off -9.6469)
19 of 20 concerning wounds flagged; 66 of 117 low-risk wounds wrongly flagged (51% overall correct).
Not validated on patients. The test set was looked at more than once.

## Known limits
- Warning rules and the 25 surgery pathways have not been reviewed by a clinician.
- Pulse reading is experimental and cannot reliably detect irregular rhythm. iPhone needs an uploaded video.
- The app has not been fully tested on phones.

## Credit
SurgWound dataset (Xu et al.), CC BY-SA 4.0. Network: EfficientNet-B0 (timm). Check licences of any extra data before sharing further.
