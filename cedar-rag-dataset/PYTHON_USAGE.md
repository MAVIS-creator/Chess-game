# Python Usage Guide

Working Python 3 examples for loading, inspecting, validating, and querying the Cedar Chess RAG dataset.

## Prerequisites

```bash
python3 -m venv .venv
.venv/bin/pip install -r runtime/requirements.txt
```
*(Requires Python 3.10+ with `sqlite3` FTS5 support and `chess` from `requirements.txt`.)*

---

## 1. Inspecting `knowledge.sqlite` Counts & Metadata

```python
import json
import sqlite3

db_path = "/path/to/Cedar-Chess-RAG-Dataset/knowledge.sqlite"
conn = sqlite3.connect(f"file:{db_path}?mode=ro&immutable=1", uri=True)
conn.row_factory = sqlite3.Row

for table in ("rules", "puzzles", "puzzle_theme", "games", "metadata"):
    count = conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    print(f"{table}: {count:,}")

puzzle_meta = conn.execute(
    "SELECT value FROM metadata WHERE key = 'puzzle_import'"
).fetchone()
if puzzle_meta:
    print("Puzzle import:", json.loads(puzzle_meta["value"]))

conn.close()
```

---

## 2. Querying Rules, Games, and Puzzles Using `runtime/knowledge.py`

```python
import sys
from pathlib import Path

sys.path.insert(0, str(Path("runtime").resolve()))
from knowledge import connect, retrieve

with connect("/path/to/Cedar-Chess-RAG-Dataset/knowledge.sqlite", readonly=True) as conn:
    result = retrieve(
        conn,
        query="teach me a knight fork",
        rating=1400,
        theme=None,   # auto-detects 'fork'
        limit=2,
    )

print("Detected theme:", result["theme"])
print("Rules matched:", [r["title"] for r in result["rules"]])
print("Games matched:", [f"{g['white']} vs {g['black']}" for g in result["games"]])
for p in result["puzzles"]:
    print("Puzzle:", p["id"], "Rating:", p["rating"], "FEN:", p["fen"], "SAN:", p["solution_san"])
```

---

## 3. Reading `seed/cedar_rules.jsonl` Directly

```python
import json
from pathlib import Path

rules = [
    json.loads(line)
    for line in Path("seed/cedar_rules.jsonl").read_text(encoding="utf-8").splitlines()
    if line.strip()
]
approved = [r for r in rules if r.get("runtime_enabled") and r.get("review_status") == "owner_approved"]
print(f"Loaded {len(rules)} total rules ({len(approved)} owner-approved)")
```

---

## 4. Validating Dataset Integrity

Run the included validator script:

```bash
python scripts/validate_dataset.py \
  --manifest DATA_MANIFEST.json \
  --root /path/to/Cedar-Chess-RAG-Dataset
```
