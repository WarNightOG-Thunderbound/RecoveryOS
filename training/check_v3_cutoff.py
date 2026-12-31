# Finds the cut-off for the saved wound_v3 model and re-tests exactly that file.
# Colab:  !pip install -q onnxruntime huggingface_hub     then     !python check_v3_cutoff.py
# Needs wound_v3.onnx and wound_v3.onnx.data in the same folder.
import base64, glob, io, json, os, random
import numpy as np, onnxruntime as ort
from PIL import Image
from huggingface_hub import snapshot_download

root = snapshot_download("xuxuxuxuxu/SurgWound", repo_type="dataset")
LABELS = ["low", "medium", "high"]
def records(path):
    t = open(path, encoding="utf-8").read()
    try: d = json.loads(t)
    except json.JSONDecodeError: d = [json.loads(l) for l in t.splitlines() if l.strip()]
    return d if isinstance(d, list) else list(d.values())
def parse(r):
    vals = [str(v) for v in r.values()]
    if not any("infection risk" in v.lower() for v in vals): return None
    img = next((v for v in vals if v.startswith(("/9j/", "iVBOR"))), None)
    ans = str(r.get("answer", "")).strip().lower()
    return (img, int(LABELS.index(ans) > 0)) if img and ans in LABELS else None
S = {"train": [], "val": [], "test": []}
for f in glob.glob(root + "/**/*.json*", recursive=True):
    n = os.path.basename(f).lower()
    part = "test" if "test" in n else "val" if "val" in n else "train" if "train" in n else None
    if part: S[part] += [p for p in map(parse, records(f)) if p]
if not S["val"]:
    random.seed(0); random.shuffle(S["train"]); S["val"] = S["train"][:len(S["train"]) // 6]

sess = ort.InferenceSession("wound_v3.onnx")
MEAN = np.array([.485, .456, .406]); STD = np.array([.229, .224, .225])
def margin(b64):
    im = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB").resize((224, 224), Image.BILINEAR)
    x = ((np.asarray(im) / 255 - MEAN) / STD).transpose(2, 0, 1)[None].astype("float32")
    l = sess.run(None, {"image": x})[0][0]
    return float(l[1] - l[0])

val = [(margin(b), y) for b, y in S["val"]]
need = sum(y for _, y in val)
cut = max(c for c, _ in val if sum(m >= c for m, y in val if y) >= .85 * need)
test = [(margin(b), y) for b, y in S["test"]]
for name, c in (("validation cut-off", cut), ("app default (0)", 0.0)):
    caught = sum(m >= c for m, y in test if y); false = sum(m >= c for m, y in test if not y)
    print(f"{name}: cut = {c:.4f} | caught {caught}/{sum(y for _, y in test)} | wrongly flagged {false}/{sum(1 - y for _, y in test)}")
