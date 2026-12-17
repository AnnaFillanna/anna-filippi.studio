"""Copy staging assets, excluding only retired gallery and design resources."""
import json
from pathlib import Path
import shutil
from urllib.parse import unquote

root = Path("dist")
target = Path("release/public")
manifest = json.loads(Path("src/data/image-variants.json").read_text())
retired = {"/images/" + name for name in (
    "about-anna.jpg", "flower.jpg", "gallery-calla.jpg", "gallery-fillianna.jpg",
    "gallery-heart-necklace.png", "hero-atelier.png", "hero-fabric-extension.png",
    "hero-reference.png", "hero-sunlight.png", "laptop.jpg",
)}
retired.update("/" + p.relative_to(root).as_posix()
               for p in (root / "images/portfolio").glob("*") if p.is_file())
# The client bundle includes the entire historical image manifest. Check actual
# consumers separately so unused variants aren't mistaken for live references.
sources = [p for p in Path("src").rglob("*") if p.suffix in {".ts", ".tsx", ".scss", ".css", ".js"}]
sources += [p for p in root.rglob("*") if p.suffix in {".html", ".css", ".xml", ".svg", ".json"}]
references = unquote("\n".join(p.read_text() for p in sources))
if "/images/portfolio/" in references:
    raise ValueError("Gallery in use again; review staging exclusions")
retired = {src for src in retired if src not in references}
keep = {v["src"] for src, entry in manifest.items() if src not in retired for v in entry["variants"]}
omit = retired | {v["src"] for src, entry in manifest.items() if src in retired
                  for v in entry["variants"] if v["src"] not in references}
omit -= keep
if not (root / "index.html").is_file() or any(src in references for src in omit):
    raise ValueError("Missing build or referenced image excluded")
saved = 0
for path in root.rglob("*"):
    if not path.is_file():
        continue
    rel = path.relative_to(root)
    if "/" + rel.as_posix() in omit:
        saved += path.stat().st_size
        continue
    dest = target / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, dest)
print(f"Staging: {saved} unused bytes excluded")
