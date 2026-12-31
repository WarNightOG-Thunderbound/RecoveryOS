# Counts what is actually in SurgWound, so we know which surgery groups have enough photos.
# Colab:  !pip install -q huggingface_hub     then     !python audit_surgwound.py
import glob, json, collections
from huggingface_hub import snapshot_download
root = snapshot_download("xuxuxuxuxu/SurgWound", repo_type="dataset")
def records(path):
    t = open(path, encoding="utf-8").read()
    try: d = json.loads(t)
    except json.JSONDecodeError: d = [json.loads(l) for l in t.splitlines() if l.strip()]
    return d if isinstance(d, list) else list(d.values())
files = sorted(glob.glob(root + "/**/*.json*", recursive=True)); print("files:", [f.split("/")[-1] for f in files])
recs = [r for f in files for r in records(f) if isinstance(r, dict)]
print("records:", len(recs))
print("fields in one record:", {k: (str(v)[:70] + "...") if len(str(v)) > 70 else v for k, v in recs[0].items()})
groups = collections.defaultdict(collections.Counter)
for r in recs:
    q = next((str(v) for k, v in r.items() if str(k).lower() in ("question", "query", "prompt", "instruction")), None)
    if q is None: q = next((str(v) for v in r.values() if "?" in str(v) and len(str(v)) < 400), "unknown question")
    groups[q.strip()[:110]][str(r.get("answer", "?")).strip().lower()[:40]] += 1
for q, c in sorted(groups.items(), key=lambda x: -sum(x[1].values()))[:12]:
    print(f"\n{q}  ({sum(c.values())} answers)")
    for a, n in c.most_common(10): print(f"   {n:4d}  {a}")
