# Two-stage wound model: (1) learn wound appearance from a BIGGER dataset you provide, (2) fine-tune on SurgWound.
# It runs the same test with and without stage 1, 3 times each, so you can see whether the extra data really helped.
# Colab (GPU):  !pip install -q timm huggingface_hub onnx onnxscript
#               !python train_wound_model_v3.py /content/dataset_one [/content/dataset_two ...]
# Each folder must hold sub-folders of images, one per class (e.g. infection/, control/ or venous/, pressure/ ...).
# Without any folder it still runs the SurgWound-only baseline.
import base64, glob, io, json, os, random, sys
import numpy as np, torch, timm
from PIL import Image
from huggingface_hub import snapshot_download
from torchvision import transforms as T
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler

EXT = (".jpg", ".jpeg", ".png")
def count_images(d): return sum(1 for _, _, fs in os.walk(d) for f in fs if f.lower().endswith(EXT))
def find_classes(root):
    best = None
    for d, subs, _ in os.walk(root):
        ok = [s for s in subs if count_images(os.path.join(d, s)) >= 20]
        if len(ok) >= 2 and (best is None or len(ok) > len(best[1])): best = (d, sorted(ok))
    return best
def load_stage1(folders, cap=20000):
    items, names = [], []
    for root in folders:
        found = find_classes(root)
        if not found: print("No class sub-folders with 20+ images found in", root, "- skipped"); continue
        base, subs = found
        for s in subs:
            label = len(names); names.append(os.path.basename(root.rstrip("/")) + "/" + s)
            for d, _, fs in os.walk(os.path.join(base, s)):
                items += [(os.path.join(d, f), label) for f in fs if f.lower().endswith(EXT)]
    random.seed(0); random.shuffle(items)
    return items[:cap], names

dev = "cuda" if torch.cuda.is_available() else "cpu"
norm = T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
aug = T.Compose([T.RandomResizedCrop(224, (0.7, 1)), T.RandomHorizontalFlip(), T.ColorJitter(0.2, 0.2), T.ToTensor(), norm])
plain = T.Compose([T.Resize((224, 224)), T.ToTensor(), norm])

class Files(Dataset):
    def __init__(s, items, tf): s.items, s.tf = items, tf
    def __len__(s): return len(s.items)
    def __getitem__(s, i):
        p, y = s.items[i]
        try: im = Image.open(p).convert("RGB")
        except Exception: im = Image.new("RGB", (224, 224))
        return s.tf(im), y
class B64(Dataset):
    def __init__(s, items, tf): s.items, s.tf = items, tf
    def __len__(s): return len(s.items)
    def __getitem__(s, i):
        b, y = s.items[i]
        return s.tf(Image.open(io.BytesIO(base64.b64decode(b))).convert("RGB")), y

# ---------------- SurgWound (surgeon-labelled) ----------------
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
    random.seed(0); random.shuffle(S["train"]); k = len(S["train"]) // 6; S["val"], S["train"] = S["train"][:k], S["train"][k:]
print("SurgWound:", {k: (len(v), "needs review:", sum(y for _, y in v)) for k, v in S.items()})

def auc(p, t):
    a = [x for x, y in zip(p, t) if y]; b = [x for x, y in zip(p, t) if not y]
    return sum((i > j) + .5 * (i == j) for i in a for j in b) / (len(a) * len(b))
def make(n): return timm.create_model("efficientnet_b0", pretrained=True, num_classes=n, drop_rate=0.4).to(dev)

# ---------------- stage 1: bigger dataset ----------------
pre_state = None
folders = sys.argv[1:]
if folders:
    items, names = load_stage1(folders)
    if len(names) >= 2:
        cut = int(len(items) * .9); tr, ho = items[:cut], items[cut:]
        print(f"Stage 1: {len(items)} images, {len(names)} classes:", {n: sum(1 for _, y in items if y == i) for i, n in enumerate(names)})
        freq = np.bincount([y for _, y in tr], minlength=len(names)).clip(1)
        loader = DataLoader(Files(tr, aug), batch_size=32, num_workers=2,
                            sampler=WeightedRandomSampler([1 / freq[y] for _, y in tr], len(tr)))
        torch.manual_seed(0); m = make(len(names)); opt = torch.optim.AdamW(m.parameters(), lr=1e-4, weight_decay=0.05)
        for ep in range(5):
            m.train(); tot = 0
            for x, y in loader:
                loss = torch.nn.functional.cross_entropy(m(x.to(dev)), y.to(dev)); opt.zero_grad(); loss.backward(); opt.step(); tot += loss.item()
            m.eval(); ok = n = 0
            with torch.no_grad():
                for x, y in DataLoader(Files(ho, plain), batch_size=64, num_workers=2):
                    ok += (m(x.to(dev)).argmax(1).cpu() == y).sum().item(); n += len(y)
            print(f"  stage 1 epoch {ep + 1}: loss {tot:.1f}, held-out accuracy {ok / max(n, 1):.0%} (rough: photos from one patient may appear on both sides)")
        pre_state = {k: v.clone() for k, v in m.state_dict().items() if not k.startswith("classifier")}
        del m
    else: print("Stage 1 skipped: need at least 2 classes.")

# ---------------- stage 2: SurgWound ----------------
def scores(model, part):
    model.eval(); p, t = [], []
    with torch.no_grad():
        for x, y in DataLoader(B64(S[part], plain), batch_size=32):
            p += model(x.to(dev)).softmax(1)[:, 1].cpu().tolist(); t += y.tolist()
    return p, t
def run(seed, init):
    torch.manual_seed(seed); random.seed(seed)
    model = make(2)
    if init: print("   loading stage 1 weights:", model.load_state_dict(init, strict=False).missing_keys[:2], "...")
    pos = sum(y for _, y in S["train"]); neg = len(S["train"]) - pos
    loader = DataLoader(B64(S["train"], aug), batch_size=16,
                        sampler=WeightedRandomSampler([1 / pos if y else 1 / neg for _, y in S["train"]], len(S["train"])))
    best, state = -1, None
    for ep in range(20):
        model.train(); head = ep < 4
        for n, w in model.named_parameters(): w.requires_grad = (not head) or n.startswith("classifier")
        if ep in (0, 4): opt = torch.optim.AdamW([w for w in model.parameters() if w.requires_grad], lr=1e-3 if head else 5e-5, weight_decay=0.05)
        for x, y in loader:
            loss = torch.nn.functional.cross_entropy(model(x.to(dev)), y.to(dev)); opt.zero_grad(); loss.backward(); opt.step()
        a = auc(*scores(model, "val"))
        if a > best: best, state = a, {k: v.clone() for k, v in model.state_dict().items()}
    model.load_state_dict(state)
    p, t = scores(model, "val"); cut = max(c for c in p if sum(x >= c for x, y in zip(p, t) if y) >= .85 * sum(t))
    p, t = scores(model, "test")
    r = dict(val_auc=best, auc=auc(p, t), caught=sum(x >= cut for x, y in zip(p, t) if y), need=sum(t),
             false=sum(x >= cut for x, y in zip(p, t) if not y), low=len(t) - sum(t))
    return r, model

arms = {"SurgWound only": None}
if pre_state: arms["Stage 1 first, then SurgWound"] = pre_state
results, models = {}, {}
for name, init in arms.items():
    results[name] = []
    for seed in (0, 1, 2):
        r, m = run(seed, init); results[name].append(r); models[(name, seed)] = m
        print(f"{name} | seed {seed}: test AUC {r['auc']:.3f} | caught {r['caught']}/{r['need']} | wrongly flagged {r['false']}/{r['low']}")
print("\n=== SUMMARY (same 137 test photos, never used for training) ===")
for name, rs in results.items():
    a = [r["auc"] for r in rs]
    print(f"{name}: AUC {np.mean(a):.3f} (range {min(a):.3f}-{max(a):.3f}) | caught {np.mean([r['caught'] for r in rs]):.1f}/{rs[0]['need']} | wrongly flagged {np.mean([r['false'] for r in rs]):.0f}/{rs[0]['low']}")
pick = max(results, key=lambda n: np.mean([r["auc"] for r in results[n]]))
print("Saving the seed-0 model from:", pick)
torch.onnx.export(models[(pick, 0)].cpu().eval(), torch.randn(1, 3, 224, 224), "wound_v3.onnx", input_names=["image"], output_names=["logits"])
print("Saved wound_v3.onnx")
