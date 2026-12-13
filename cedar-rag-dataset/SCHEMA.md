# Cedar Chess RAG Dataset — Schemas

All schemas below are derived directly from `runtime/knowledge.py`, `seed/cedar_rules.jsonl`, `source/source_manifest.json`, and the live `/var/lib/cedar-library/knowledge.sqlite` database.

---

## 1. SQLite Database Schema (`knowledge.sqlite`)

Database engine: SQLite 3 with FTS5 (`unicode61 remove_diacritics 2`) and WAL mode during build (read-only immutable mode in production).

### 1.1 `rules` (177 rows)
Stores owner-approved coaching rules.

| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Unique rule identifier (e.g., `cedar-rule-board-orientation`). |
| `title` | `TEXT` | Yes | Short human-readable rule title. |
| `topic` | `TEXT` | Yes | Category/topic (e.g., `rules`, `tactics`, `endgame`, `opening`). |
| `level` | `TEXT` | Yes | Skill tier (e.g., `beginner`, `intermediate`, `advanced`). |
| `text` | `TEXT` | Yes | Full coaching text including `Applies when:` and `Caution:` clauses. |
| `record` | `TEXT` | Yes | Complete original JSON object serialized as UTF-8 JSON. |

### 1.2 `rule_search` (FTS5 Virtual Table)
```sql
CREATE VIRTUAL TABLE rule_search USING fts5(
  id UNINDEXED, title, topic, text, tags,
  tokenize='unicode61 remove_diacritics 2'
);
```

### 1.3 `puzzles` (6,217,718 rows)
Stores validated Lichess tactical puzzles.

| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Lichess PuzzleId (`[A-Za-z0-9]{3,20}`, e.g., `00008`). |
| `fen` | `TEXT` | `NOT NULL` | 6-field FEN **before** the opponent's setup move (`moves[0]`). |
| `moves` | `TEXT` | `NOT NULL` | Space-separated UCI moves (`moves[0]` = setup move; `moves[1:]` = solution). |
| `rating` | `INTEGER` | `NOT NULL` | Puzzle Elo rating (`0..5000`). |
| `rd` | `INTEGER` | Yes | Glicko rating deviation. |
| `popularity` | `INTEGER` | Yes | Lichess popularity score (`-100..100`). |
| `plays` | `INTEGER` | Yes | Number of plays (`NbPlays`). |
| `themes` | `TEXT` | Yes | Space-separated tactical theme tags (e.g., `fork middlegame short`). |
| `game_url` | `TEXT` | Yes | Source Lichess game URL. |
| `openings` | `TEXT` | Yes | Space-separated opening tags (`OpeningTags`). |
| `daily_date` | `TEXT` | Yes | Optional daily puzzle date (`DailyDate`). |

Index: `CREATE INDEX puzzle_rating ON puzzles(rating, id);`

### 1.4 `puzzle_theme` (28,144,599 rows)
Covering `WITHOUT ROWID` index table for fast theme + rating range queries:
```sql
CREATE TABLE puzzle_theme(
  theme TEXT NOT NULL,
  rating INTEGER NOT NULL,
  id TEXT NOT NULL,
  PRIMARY KEY(theme, rating, id)
) WITHOUT ROWID;
```

### 1.5 `games` (1,219,222 rows)
Stores deduplicated, move-validated standard chess games from Lichess broadcasts and classic starter games.

| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | First 32 hex chars of SHA-256 of `[initial_fen, moves, white.casefold(), black.casefold(), date, result]`. |
| `white` | `TEXT` | Yes | White player name. |
| `black` | `TEXT` | Yes | Black player name. |
| `event` | `TEXT` | Yes | Tournament/event name. |
| `date` | `TEXT` | Yes | Game date (`YYYY.MM.DD` or `?`). |
| `result` | `TEXT` | Yes | `1-0`, `0-1`, `1/2-1/2`, or `*`. |
| `eco` | `TEXT` | Yes | ECO opening code (e.g., `C41`). |
| `opening` | `TEXT` | Yes | Opening name (e.g., `Philidor Defense`). |
| `white_elo` | `INTEGER` | Yes | White Elo rating (`0` if absent). |
| `black_elo` | `INTEGER` | Yes | Black Elo rating (`0` if absent). |
| `initial_fen` | `TEXT` | Yes | Starting FEN. |
| `moves` | `TEXT` | Yes | Space-separated legal UCI moves (capped at 400 plies during ingestion). |
| `pgn` | `TEXT` | Yes | Clean exported PGN (headers + mainline moves, no comments/variations). |
| `source` | `TEXT` | Yes | Source URL or historical attribution string. |
| `license` | `TEXT` | Yes | License identifier (e.g., `CC-BY-SA-4.0`). |
| `tags` | `TEXT` | Yes | Space-separated derived tags (`castling`, `checkmate`, `draw`, `master grandmaster`, `promotion`, `stalemate`). |

Index: `CREATE INDEX game_elo ON games(white_elo, black_elo);`

### 1.6 `game_search` (FTS5 Virtual Table)
```sql
CREATE VIRTUAL TABLE game_search USING fts5(
  id UNINDEXED, white, black, event, opening, tags,
  tokenize='unicode61 remove_diacritics 2'
);
```

### 1.7 `metadata` (85 rows)
| Column | Type | Description |
|---|---|---|
| `key` | `TEXT PRIMARY KEY` | `puzzle_import` or `source:<relative_path>`. |
| `value` | `TEXT NOT NULL` | JSON string with SHA-256 hash, source URL, license, and ingestion counts (`scanned`, `inserted`, `invalid`). |

---

## 2. JSONL Schema (`seed/cedar_rules.jsonl`)

Each line is a self-contained JSON object representing one coaching rule (`177` lines total):

| Field | Type | Required | Example |
|---|---|---|---|
| `id` | `string` | Yes | `"cedar-rule-board-orientation"` |
| `source_id` | `string` | Yes | `"cedar_original"` |
| `title` | `string` | Yes | `"Board orientation"` |
| `topic` | `string` | Yes | `"rules"` |
| `level` | `string` | Yes | `"beginner"` |
| `rule` | `string` | Yes | `"Set the board with a light square at each player's right-hand corner..."` |
| `applies_when` | `string` | Yes | `"Standard chess setup"` |
| `exceptions` | `string` | Yes | `"Check the initial position before play."` |
| `text` | `string` | Yes | Combined rule + applies_when + caution text |
| `text_sha256` | `string` | Yes | 64-char hex SHA-256 of `text` |
| `tags` | `string[]` | Yes | `["rules", "board", "orientation"]` |
| `references` | `object[]` | Yes | `[{"source_id": "rules", "pdf_page_start": 1, "pdf_page_end": 1, "relationship": "topic_reference_not_verbatim", "source_sha256": "..."}]` |
| `source_note` | `string` | Yes | Attribution/provenance note |
| `rights_status` | `string` | Yes | `"original_note"` |
| `review_status` | `string` | Yes | `"owner_approved"` (required for ingestion) |
| `runtime_enabled` | `boolean` | Yes | `true` (required for ingestion) |
| `scope` | `string` | Yes | `"original_seed"` |
| `notation_verified` | `boolean` | Yes | `false` |
| `requires_position_validation` | `boolean` | Yes | `true` |
| `approval_basis` | `string` | Yes | `"Owner authorized immediate use of original coaching records..."` |

---

## 3. Source CSV Schema (`lichess_db_puzzle.csv.zst`)

Decompressed via `zstd -dc`. Header columns required by `knowledge.py`:
`PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags` (plus optional `DailyDate`).

---

## 4. Source PGN Schema (`source/broadcast/*.pgn.zst` & `seed/classics.pgn`)

Standard PGN files (monthly broadcast archives compressed with `zstd`). Standard headers parsed: `Event`, `Site`, `Date`, `Round`, `White`, `Black`, `Result`, `ECO`, `Opening`, `WhiteElo`, `BlackElo`. Chess960 variants are excluded during ingestion (`board.chess960` check).

---

## 5. Manifest Schemas

- **`source/source_manifest.json`:** JSON array of `{ "file", "url", "license", "sha256", "attribution"? }` (84 entries).
- **`DATA_MANIFEST.json`:** Top-level inventory object with `total_files`, `total_bytes`, `sqlite_counts`, and `files[]` (`relative_path`, `gcp_source_path`, `google_drive_path`, `size_bytes`, `format`, `sha256`).
