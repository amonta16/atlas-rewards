"""Joins several phone-screen sequences (frames.py, made with --fade 0) into one loop, each
clip dissolving into the next and the last back into the first.

    python join.py <outDir> <fadeSeconds> <screenDir> <screenDir> ...
"""
import json, os, sys
from PIL import Image

out, fade, dirs = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
F = round(fade * 30)
clips = [sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith(".jpg")) for d in dirs]
os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith(".jpg"): os.remove(os.path.join(out, f))
k = 0
for c, clip in enumerate(clips):
    nxt = clips[(c + 1) % len(clips)]
    for i in range(F, len(clip)):
        j = i - (len(clip) - F)
        im = Image.open(clip[i]).convert("RGB")
        if j >= 0:
            im = Image.blend(im, Image.open(nxt[j]).convert("RGB"), j / F)
        im.save(os.path.join(out, f"s{k:04d}.jpg"), quality=94)
        k += 1
meta = json.load(open(os.path.join(dirs[0], "screen.json")))
meta["frames"] = k
json.dump(meta, open(os.path.join(out, "screen.json"), "w"))
print(f"{out}: {k} frames ({k / 30:.1f}s)")
