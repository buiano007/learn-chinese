#!/usr/bin/env python3
"""Builds data/course.json from the pipe-separated files in content/.
The same files are what gets pasted into the Google Sheet, so the bundled
copy and the sheet always start out identical."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
tabs = ["Lessons", "Tones", "Pinyin", "Characters", "Vocabulary", "Phrases", "Grammar", "Dialogues"]
out = {}
for tab in tabs:
    lines = [l for l in (root / "content" / f"{tab}.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    head = lines[0].split("|")
    rows = []
    for l in lines[1:]:
        cells = l.split("|")
        assert len(cells) == len(head), (tab, l)
        row = {}
        for k, v in zip(head, cells):
            row[k] = int(v) if k in ("unit", "order", "tone", "strokes", "turn") else v
        rows.append(row)
    out[tab] = rows
(root / "data" / "course.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print({k: len(v) for k, v in out.items()})
