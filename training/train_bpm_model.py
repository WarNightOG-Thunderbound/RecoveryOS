# Trains a heart-rate model on the BUT PPG smartphone fingertip database (PhysioNet, 3,888 ten-second recordings).
# Colab:  !pip install -q wfdb scikit-learn pandas      then      !python train_bpm_model.py
# Optional: !python train_bpm_model.py some_folder   (use a folder you already unzipped)
import glob, json, os, sys, random
import numpy as np, pandas as pd, wfdb
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

ROOT = sys.argv[1] if len(sys.argv) > 1 else "butppg"
FS, N = 30, 300                       # 30 frames/second, 10-second windows
LO, HI, STEP = 40, 180, 2             # heart rates the model can answer, in 2-bpm steps
FREQ = np.arange(0.6, 3.51, 0.05)     # 36-210 bpm, as Hz
LAGS = np.arange(9, 46)
rng = np.random.default_rng(0); random.seed(0)

def have(): return glob.glob(ROOT + "/**/*_PPG.hea", recursive=True)
if not have():
    for name in ("butppg/2.0.0", "butppg"):
        try: wfdb.dl_database(name, ROOT)
        except Exception as e: print("download failed for", name, "->", str(e)[:120])
        if have(): break
if not have():
    raise SystemExit("Could not download. Open https://physionet.org/content/butppg/2.0.0/ , download the ZIP, upload and unzip it in Colab, then run:  python train_bpm_model.py <unzipped folder>")

def ma(x, k):
    c = np.cumsum(np.insert(x, 0, 0)); h = k // 2
    lo = np.clip(np.arange(len(x)) - h, 0, len(x)); hi = np.clip(np.arange(len(x)) + h + 1, 0, len(x))
    return (c[hi] - c[lo]) / np.maximum(hi - lo, 1)

def clean(x):
    x = ma(x, 3) - ma(x, 61)
    return x / (x.std() + 1e-9)

_n = np.arange(N)
_E = np.exp(-2j * np.pi * FREQ[:, None] * _n[None, :] / FS)
def feats(x):
    x = clean(x)
    sp = np.abs(_E @ (x * np.hanning(N)))
    sp = sp / (sp.sum() + 1e-9) * 100
    ac = np.correlate(x, x, "full")[N - 1:]
    ac = ac / (ac[0] + 1e-9)
    return np.concatenate([sp, ac[LAGS]])

def fft_baseline(x):
    return FREQ[np.argmax(feats(x)[:len(FREQ)])] * 60

def stretch(x, s):                    # s > 1 = faster heart, label becomes hr * s
    m = int(round(N / s)); y = np.interp(np.linspace(0, N - 1, m), _n, x)
    return y[:N] if m >= N else np.pad(y, (0, N - m), mode="reflect")

# ---------- load ----------
csv = [f for f in glob.glob(ROOT + "/**/*.csv", recursive=True) if "quality-hr-ann" in f.lower()]
if not csv: raise SystemExit("quality-hr-ann.csv not found")
ann = pd.read_csv(csv[0], header=None)
ann = ann[pd.to_numeric(ann[2], errors="coerce").notna()]
ref = {str(int(float(r[0]))): (int(float(r[1])), float(r[2])) for r in ann.itertuples(index=False)}
rows = []
for h in have():
    rid = os.path.basename(h).split("_")[0]
    if rid not in ref: continue
    try:
        rec = wfdb.rdrecord(h[:-4]); x = np.asarray(rec.p_signal[:, 0], float)
    except Exception: continue
    if rec.fs != FS: x = np.interp(np.arange(0, len(x) / rec.fs, 1 / FS), np.arange(len(x)) / rec.fs, x)
    if len(x) < N or not np.isfinite(x).all(): continue
    rows.append((rid[:3], x[:N], *ref[rid]))
if rows: print("signal channels in a record:", rec.sig_name)
print("records:", len(rows), "| subjects (first 3 digits of ID):", len({r[0] for r in rows}),
      "| good quality:", sum(r[2] for r in rows))
if len(rows) < 200: raise SystemExit("Too few records loaded; send me the first lines above.")

subs = sorted({r[0] for r in rows}); random.shuffle(subs)
a, b = int(len(subs) * .6), int(len(subs) * .8)
part = {s: ("train" if i < a else "val" if i < b else "test") for i, s in enumerate(subs)}
D = {k: [r for r in rows if part[r[0]] == k] for k in ("train", "val", "test")}
print({k: (len(v), "subjects", len({r[0] for r in v})) for k, v in D.items()})

def cls(hr): return int(np.clip(round((hr - LO) / STEP), 0, (HI - LO) // STEP))
def bpm_of(c): return LO + c * STEP

# ---------- training sets ----------
Xh, yh, Xq, yq = [], [], [], []
for _, x, q, hr in D["train"]:
    Xq.append(feats(x)); yq.append(q)
    if q == 1:
        Xq += [feats(x)] * 2; yq += [1] * 2                 # good recordings are rare: repeat them
        for _ in range(8):
            s = rng.uniform(0.8, 1.3); h2 = hr * s
            if LO <= h2 <= HI:
                y = stretch(x, s) * rng.uniform(.7, 1.3) + rng.normal(0, .05 * x.std(), N)
                Xh.append(feats(y)); yh.append(cls(h2))
        if LO <= hr <= HI: Xh.append(feats(x)); yh.append(cls(hr))
print("heart-rate training windows:", len(Xh))
hs = StandardScaler().fit(Xh); qs = StandardScaler().fit(Xq)
hr_net = MLPClassifier((128, 64), alpha=1e-3, max_iter=300, early_stopping=True, random_state=0).fit(hs.transform(Xh), yh)
q_net = MLPClassifier((64,), alpha=1e-3, max_iter=300, early_stopping=True, random_state=0).fit(qs.transform(Xq), yq)

def predict(x):
    f = feats(x)
    p = hr_net.predict_proba(hs.transform([f]))[0]; cl = hr_net.classes_
    c = int(np.argmax(p)); near = np.abs(cl - cl[c]) <= 2
    bpm = float(np.sum(p[near] * [bpm_of(k) for k in cl[near]]) / p[near].sum())
    return bpm, float(p[near].sum()), float(q_net.predict_proba(qs.transform([f]))[0][1])

def evaluate(items, qc, cc):
    out = [(predict(x), hr, q) for _, x, q, hr in items]
    acc = [(abs(p[0] - hr), hr) for p, hr, q in out if p[2] >= qc and p[1] >= cc]
    return out, acc

# ---------- choose the accept/reject cut-offs on validation subjects only ----------
best = None
vout = [(predict(x), hr) for _, x, q, hr in D["val"]]
for qc in (.3, .4, .5, .6, .7, .8, .9):
    for cc in (.3, .4, .5, .6, .7, .8, .9):
        acc = [abs(p[0] - hr) for p, hr in vout if p[2] >= qc and p[1] >= cc]
        if len(acc) < max(5, .03 * len(vout)): continue
        prec = np.mean([e <= 5 for e in acc]); cov = len(acc) / len(vout)
        key = (prec >= .95, cov if prec >= .95 else prec)
        if best is None or key > best[0]: best = (key, qc, cc, prec, cov)
if best is None: best = (None, .5, .5, 0, 0)
_, QC, CC, vp, vc = best
print(f"cut-offs chosen on validation: quality>={QC} confidence>={CC} (validation: {vp:.0%} within 5 bpm, {vc:.0%} of recordings accepted)")

# ---------- final test: subjects the model never saw ----------
out = [(predict(x), hr, q, fft_baseline(x)) for _, x, q, hr in D["test"]]
good = [o for o in out if o[2] == 1]; med = np.median([r[3] for r in D["train"] if r[2] == 1])
def line(name, errs, refs):
    e = np.array(errs); r = np.array(refs)
    print(f"  {name:<34} MAE {e.mean():5.1f} bpm | within 5 bpm {np.mean(e <= 5):4.0%} | within 10% {np.mean(e <= .1 * r):4.0%}")
print(f"\nTEST on {len(D['test'])} recordings from {len({r[0] for r in D['test']})} unseen subjects; {len(good)} are good quality")
if good:
    print("Good-quality recordings only (no rejection):")
    ge = lambda f: [abs(f(o) - o[1]) for o in good]; refs = [o[1] for o in good]
    line("our trained model", ge(lambda o: o[0][0]), refs)
    line("plain spectrum peak (old method)", ge(lambda o: o[3]), refs)
    line("always guess the average", ge(lambda o: med), refs)
acc = [(abs(o[0][0] - o[1]), o[1]) for o in out if o[0][2] >= QC and o[0][1] >= CC]
print("All recordings, model accepts only the confident ones:")
print(f"  accepted {len(acc)} of {len(out)} ({len(acc) / max(len(out), 1):.0%}); poor-quality recordings accepted: {sum(1 for o in out if o[2] == 0 and o[0][2] >= QC and o[0][1] >= CC)} of {sum(1 for o in out if o[2] == 0)}")
if acc:
    e = np.array([a[0] for a in acc]); h = np.array([a[1] for a in acc])
    print(f"  MAE {e.mean():.1f} bpm | within 5 bpm {np.mean(e <= 5):.0%} | within 10% {np.mean(e <= .1 * h):.0%} | worst error {e.max():.0f} bpm")

# ---------- export for the web app (no extra software needed in the browser) ----------
def net(m, sc): return {"mean": sc.mean_.round(6).tolist(), "scale": sc.scale_.round(6).tolist(),
                        "layers": [{"W": w.round(5).tolist(), "b": b.round(5).tolist()} for w, b in zip(m.coefs_, m.intercepts_)]}
json.dump({"fs": FS, "n": N, "freq": FREQ.round(4).tolist(), "lags": LAGS.tolist(), "lo": LO, "step": STEP,
           "classes": [int(c) for c in hr_net.classes_], "hr": net(hr_net, hs), "q": net(q_net, qs), "qc": QC, "cc": CC},
          open("bpm_model.json", "w"))
print("\nSaved bpm_model.json")
