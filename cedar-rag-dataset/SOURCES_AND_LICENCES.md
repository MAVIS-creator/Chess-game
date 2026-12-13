# Sources and Licences

This document records the **actual** provenance and licensing information observed in `source_manifest.json`, `seed/source_manifest.json`, `seed/activation_manifest.json`, `seed/cedar_rules.jsonl`, and `knowledge.sqlite` (`metadata` table). No third-party permissions are invented or assumed.

---

## 1. Original Cedar Coaching Rules (`seed/cedar_rules.jsonl`)

- **Count:** `177` records (`runtime_enabled: true`, `review_status: "owner_approved"`)
- **Rights Status:** `original_note`
- **Approval Scope:** `"Original coaching records only; not a claim of third-party publication rights or independently verified book transcription."`
- **Notes:** Cross-references in `references[]` (e.g., `rules`, `geller`, `silman`) are topical cross-references only, not verbatim book passages. No raw third-party book passages are included (`raw_book_passages_included: 0`).

---

## 2. Lichess Tactical Puzzles (`lichess_db_puzzle.csv.zst`)

- **Source URL:** `https://database.lichess.org/lichess_db_puzzle.csv.zst`
- **License:** **CC0-1.0** (Public Domain Dedication — https://creativecommons.org/publicdomain/zero/1.0/)
- **File SHA-256:** `5ca83388981ff2f480ebc2e18f532bef820ec89312ec0583cd5c19a9d52ef12a`
- **Record Count:** `6,217,718` puzzles (`0` invalid)

---

## 3. Lichess Official Broadcast Games (`source/broadcast/*.pgn.zst`)

- **Source Manifest:** `https://database.lichess.org/broadcast/list.txt` (`2020-01` through `2026-11`, `83` monthly archives)
- **Checksums Verified Against:** `https://database.lichess.org/broadcast/sha256sums.txt`
- **License:** **CC-BY-SA-4.0** (Attribution-ShareAlike 4.0 International — https://creativecommons.org/licenses/by-sa/4.0/)
- **Attribution:** `"Lichess broadcasts"` (carried in `games.license` and `games.source` columns)
- **Requirements:** If you redistribute adapted game data from these broadcast archives, you must preserve attribution to Lichess broadcasts and distribute under CC-BY-SA-4.0.
- **Record Count:** `1,219,222` deduplicated standard games (combined with starter classics)

---

## 4. Historical Starter Games (`seed/classics.pgn`)

- **Games Included:**
  1. Paul Morphy vs. Duke Karl of Brunswick & Count Isouard (Opera Game, Paris, 1858)
  2. Adolf Anderssen vs. Lionel Kieseritzky (Immortal Game, London, 1851)
- **License / Attribution:** `"Historical game scores: Opera Game (1858), Immortal Game (1851)"` / `"Historical move records; no annotations"` (move-only records, no copyrighted commentary).

---

## 5. Excluded / Unverified Third-Party PDFs

As documented in `seed/source_manifest.json` and `docs/COACH_ARENA_THEORY_PIPELINE.md`, the following third-party PDFs have **`runtime_enabled: false`** and are **NOT** included in this dataset:
- `chess-rules-cheat-sheet-A4.pdf` (`personal_classroom_club_permission_only`)
- `The_Application_of_Chess_Theory.pdf` (`copyright_permission_unverified`)
- `Complete Book of Chess Strategy Grandmaster Techniques from A to Z.pdf` (`copyright_permission_unverified`)
