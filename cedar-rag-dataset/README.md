# Cedar Chess Production RAG Dataset (`cedar-rag-v1.0.0`)

This directory contains the complete documentation, schemas, manifests, SHA-256 checksums, seed records, runtime scripts, and validators for the **Cedar Chess Production RAG Dataset**.

## Where the Full Dataset Lives

To avoid GitHub's 100 MiB / 2 GiB file-size limits and avoid routing multi-gigabyte transfers through personal internet connections, the complete `5.71 GiB` (`6,126,280,911` bytes, `101` files) dataset was transferred **cloud-to-cloud** from GCP (`joint-inspection-510310` / `cedar-library-index` in `us-central1-a`) to Google Drive:

- **Google Drive Folder:** `Cedar-Chess-RAG-Dataset` (`akintunde.dolapo1@gmail.com`)
- **GitHub Repository (Docs, Manifests, Seed & Runtime Code):** [`MAVIS-creator/Chess-game`](https://github.com/MAVIS-creator/Chess-game) (`cedar-rag-dataset/`)

Alternatively, you can rebuild the exact same SQLite index from official Lichess sources using `runtime/fetch_sources.py` and `runtime/build_index.py` (see Setup below).

---

## Dataset Components & Measured Sizes

| Component | Location (Google Drive / GCP) | Files | Size (Bytes) | Records |
|---|---|---:|---:|---|
| **SQLite Knowledge Index** (`knowledge.sqlite`) | `Cedar-Chess-RAG-Dataset/knowledge.sqlite` | 1 | `5,025,357,824` (`4.68 GiB`) | `177` rules, `6,217,718` puzzles (`28,144,599` theme rows), `1,219,222` games |
| **Lichess Puzzle Dump** (`lichess_db_puzzle.csv.zst`) | `Cedar-Chess-RAG-Dataset/source/lichess_db_puzzle.csv.zst` | 1 | `311,006,374` (`296.60 MiB`) | `6,217,718` tactical puzzles (`CC0-1.0`) |
| **Lichess Broadcast Archives** (`2020-01` .. `2026-11`) | `Cedar-Chess-RAG-Dataset/source/broadcast/*.pgn.zst` | 83 | `789,812,091` (`753.22 MiB`) | `1,219,222` deduplicated standard games (`CC-BY-SA-4.0`) |
| **Source Manifest & Readiness Marker** | `Cedar-Chess-RAG-Dataset/source/source_manifest.json`, `INDEX_READY` | 2 | `26,291` | `84` source entries |
| **Runtime & Seed Package** | `Cedar-Chess-RAG-Dataset/opt-cedar-library/` & `cedar-rag-dataset/seed/`, `runtime/` | 14 (VM) + seed | `78,331` (VM) | `177` owner-approved coaching rules (`cedar_rules.jsonl`), `2` classic games (`classics.pgn`), ingestion & retrieval server |
| **Total** | | **101** | **`6,126,280,911`** (`5.7055 GiB`) | **0 duplicates** |

---

## Purpose & Architecture

Cedar Chess uses **structured retrieval + SQLite FTS5 + legal move verification** rather than paid vector embeddings:

1. **Coaching Rules (`rules` + `rule_search` FTS5):** 177 owner-approved original chess coaching records (`seed/cedar_rules.jsonl`).
2. **Tactical Puzzles (`puzzles` + `puzzle_theme` composite index):** 6,217,718 Lichess puzzles indexed by `(theme, rating, id)` and `(rating, id)`, with legal-move and SAN verification at retrieval time.
3. **Master & Broadcast Games (`games` + `game_search` FTS5):** 1,219,222 deduplicated games with full legal UCI moves, clean PGNs, ECO codes, Elo ratings, and tactical tags (`castling`, `promotion`, `checkmate`, `stalemate`, `draw`, `master grandmaster`).

---

## Setup & Usage

### Option A: Use the Prebuilt SQLite Database from Google Drive
1. Download `knowledge.sqlite` (and optionally `source/` and `CHECKSUMS.sha256`) from the `Cedar-Chess-RAG-Dataset` Google Drive folder.
2. Verify integrity:
   ```bash
   sha256sum -c CHECKSUMS.sha256 --ignore-missing
   ```
   Or run the Python validator:
   ```bash
   python scripts/validate_dataset.py --manifest DATA_MANIFEST.json --root /path/to/Cedar-Chess-RAG-Dataset
   ```
3. Run the retrieval API server:
   ```bash
   python3 -m venv .venv
   .venv/bin/pip install -r runtime/requirements.txt
   export CEDAR_KNOWLEDGE_TOKEN="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
   .venv/bin/python runtime/server.py --db /path/to/knowledge.sqlite --host 127.0.0.1 --port 8081
   ```

### Option B: Rebuild from Official Lichess Sources
```bash
python3 -m venv .venv
.venv/bin/pip install -r runtime/requirements.txt
.venv/bin/python runtime/fetch_sources.py --data ./source
.venv/bin/python runtime/build_index.py --data ./source --db ./knowledge.sqlite
```

---

## Documentation Index

- [SCHEMA.md](./SCHEMA.md) — Exact SQLite tables, FTS5 virtual tables, JSONL, CSV, PGN, and manifest schemas.
- [API_USAGE.md](./API_USAGE.md) — Actual deployed `cedar-library` endpoints (`/health`, `/v1/retrieve`) vs. example application-level API designs.
- [PYTHON_USAGE.md](./PYTHON_USAGE.md) — Working Python examples for loading, validating, and querying the dataset.
- [JAVASCRIPT_USAGE.md](./JAVASCRIPT_USAGE.md) — Working Node.js / JavaScript examples for calling the retrieval API and querying records.
- [SOURCES_AND_LICENCES.md](./SOURCES_AND_LICENCES.md) — Provenance, attribution, and licensing terms.
- [DATA_MANIFEST.json](./DATA_MANIFEST.json) — Machine-readable inventory of all 101 files with sizes, formats, and SHA-256 hashes.
- [CHECKSUMS.sha256](./CHECKSUMS.sha256) — Standard SHA-256 checksums for all 101 files.
