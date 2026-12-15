"""Download the icons listed in data/icons.json from a running swgoh-ae2 extractor and save them as WebP.

Usage: python scripts/fetch_icons.py <asset version> [extractor url]
"""
import io, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
version = sys.argv[1]
base = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8123"
out = root / "img"
out.mkdir(exist_ok=True)


def fetch(name):
    target = out / f"{name}.webp"
    if target.exists():
        return None
    try:
        url = f"{base}/Asset/single?version={version}&assetName={name}"
        data = urllib.request.urlopen(url, timeout=180).read()
        image = Image.open(io.BytesIO(data)).convert("RGBA")
        image.thumbnail((128, 128))
        image.save(target, "WEBP", quality=86)
        return None
    except Exception as error:  # keep going; missing icons get a text placeholder
        return f"{name}: {error}"


names = json.loads((root / "data" / "icons.json").read_text())
# Asking the extractor for a name it does not have costs a slow error, so check its list first.
listing = json.load(urllib.request.urlopen(f"{base}/Asset/list?version={version}", timeout=300))
known = {n.lower() for n in (listing if isinstance(listing, list) else listing["assets"])}
for stale in out.glob("*.webp"):  # drop icons the data no longer references
    if stale.stem not in names:
        stale.unlink()
absent = [f"{n}: not in the asset list" for n in names if n not in known and not (out / f"{n}.webp").exists()]
# Unpacking the datacron art hangs the extractor (swgoh-ae2 1.7.0), so leave those out.
HANGS = ("datacron_",)
absent += [f"{n}: skipped, hangs the extractor" for n in names if n in known and n.startswith(HANGS)]
todo = [n for n in names if n in known and not n.startswith(HANGS)]
failed = list(absent)
with ThreadPoolExecutor(2) as pool:
    for count, result in enumerate(pool.map(fetch, todo), 1):
        if result:
            failed.append(result)
        if count % 50 == 0:
            print(f"{count}/{len(todo)}", flush=True)
(root / "data" / "missing-icons.json").write_text(json.dumps([f.split(":")[0] for f in failed]))
print(f"{len(names) - len(failed)} of {len(names)} icons saved; {len(failed)} missing")
print("\n".join(failed[:25]))
