#!/usr/bin/env python3
"""Pull the live Google Sheet (through the Apps Script web app) into
data/course.json and content/*.txt, so the bundled copy matches the sheet."""
import json, pathlib, re, urllib.request
root = pathlib.Path(__file__).resolve().parent.parent
url = re.search(r"API_URL:\s*'([^']+)'", (root / "js" / "config.js").read_text()).group(1)
with urllib.request.urlopen(url + "?action=course", timeout=60) as r:
    data = json.load(r)["data"]
(root / "data" / "course.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
for tab, rows in data.items():
    if not rows: continue
    head = list(rows[0].keys())
    lines = ["|".join(head)] + ["|".join(str(r.get(h, "")) for h in head) for r in rows]
    (root / "content" / f"{tab}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
print({k: len(v) for k, v in data.items()})
