# Cedar Chess RAG — API & Developer Integration Guide

This guide explains how to download the dataset, load it into an application, query coaching rules/games/puzzles, and integrate it into a RAG pipeline.

---

## 1. Obtaining the Dataset

1. **Download from Google Drive:** Retrieve `knowledge.sqlite` (and optionally `source/`) from `Cedar-Chess-RAG-Dataset`.
2. **Verify Checksums:** Run `python scripts/validate_dataset.py --manifest DATA_MANIFEST.json --root /path/to/Cedar-Chess-RAG-Dataset`.
3. **Or Rebuild Locally:** Run `runtime/fetch_sources.py` + `runtime/build_index.py` (requires `python3`, `zstd`, `curl`, `chess` Python package).

---

## 2. Actual Deployed Endpoints (`runtime/server.py`)

The private Cedar knowledge service (`runtime/server.py`, running on `cedar-library-index:8081` behind Cloud Run service `cedar-library`) implements **two actual HTTP endpoints**. Both require `Authorization: Bearer <CEDAR_KNOWLEDGE_TOKEN>` (minimum 32-character secret):

### `GET /health`
Checks that `rules`, `games`, and `puzzles` tables exist and contain at least one row.

**Request:**
```bash
curl -fsS http://127.0.0.1:8081/health \
  -H "Authorization: Bearer $CEDAR_KNOWLEDGE_TOKEN"
```

**Actual Response (`200 OK`):**
```json
{
  "ready": {
    "rules": true,
    "games": true,
    "puzzles": true
  }
}
```

### `POST /v1/retrieve`
Performs FTS5 search over `rule_search` and `game_search`, and indexed rating/theme lookup over `puzzle_theme` / `puzzles`, validating puzzle moves with `python-chess` before returning.

**Request Constraints:**
- `Content-Length`: `1..8192` bytes
- `query`: required string, `1..500` characters
- `rating`: optional integer (clamped to `400..3500`, default `1500`)
- `theme`: optional string matching `[a-zA-Z][a-zA-Z0-9]{0,39}` (auto-detected from `query` via `THEME_ALIASES` if omitted)
- `limit`: optional integer (clamped to `1..5`, default `3`)

**Request:**
```bash
curl -fsS http://127.0.0.1:8081/v1/retrieve \
  -H "Authorization: Bearer $CEDAR_KNOWLEDGE_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"query":"teach me a knight fork","rating":1200,"limit":2}'
```

**Actual Response Shape (`200 OK`):**
```json
{
  "rules": [
    {
      "id": "cedar-rule-...",
      "title": "...",
      "topic": "...",
      "level": "...",
      "text": "..."
    }
  ],
  "games": [
    {
      "id": "32-char-sha256-prefix",
      "white": "...",
      "black": "...",
      "event": "...",
      "date": "2024.08.15",
      "result": "1-0",
      "eco": "...",
      "opening": "...",
      "white_elo": 2700,
      "black_elo": 2680,
      "initial_fen": "...",
      "moves": "e2e4 c7c5 ...",
      "pgn": "...",
      "source": "https://database.lichess.org/broadcast/...",
      "license": "CC-BY-SA-4.0",
      "tags": "castling master grandmaster"
    }
  ],
  "puzzles": [
    {
      "id": "00sHx",
      "source": "Lichess",
      "license": "CC0-1.0",
      "url": "https://lichess.org/training/00sHx",
      "game_url": "https://lichess.org/...",
      "rating": 1205,
      "themes": ["fork", "middlegame", "short"],
      "fen": "<FEN after opponent setup move>",
      "setup_move": "Qh5",
      "solution_uci": ["g6h5", "..."],
      "solution_san": ["Qxh5", "..."],
      "checkmate": false,
      "opening_tags": []
    }
  ],
  "theme": "fork"
}
```

**Security Note:** `solution_uci` and `solution_san` are backend-only evidence. As implemented in `runtime/cedarKnowledge.mjs`, strip `solution_san` when the user asks for an interactive puzzle/exercise, and validate user moves server-side with `chess.js` / Stockfish.

---

## 3. Suggested Application-Level API Designs (Example / Not Deployed in `server.py`)

If you are building a public-facing backend on top of `knowledge.sqlite` or `server.py`, the following **example** endpoints are recommended (these are **not** deployed in `runtime/server.py`):

- **`POST /api/coach/ask` (Example):** Accepts `{ question, userRating, fen }`, calls `retrieveCedarKnowledge()` (`runtime/cedarKnowledge.mjs`), injects `context` (truncated to fit prompt budget) into your LLM system prompt, and returns `{ answer, learningExamples }` as separate structured UI cards.
- **`GET /api/puzzles/next?rating=1400&theme=pin` (Example):** Queries `puzzle_theme` / `puzzles`, strips `solution_uci` / `solution_san` before sending to the browser, and stores the puzzle ID in a signed session for move verification.
- **`POST /api/puzzles/:id/verify` (Example):** Validates a user's candidate move against `solution_uci` (and `chess.js` mate-in-1 equivalence) on the server.

---

## 4. RAG Pipeline Integration Considerations

1. **No Vector Embeddings Needed:** FTS5 (`bm25`) + `(theme, rating, id)` composite indexes handle millions of records in milliseconds on CPU with 0 embedding API cost.
2. **Read-Only Immutable SQLite:** Open `knowledge.sqlite` with `?mode=ro&immutable=1` in production so readers never attempt to create WAL sidecar files on read-only mounts.
3. **Never Trust LLM-Generated Moves:** Always look up `game:<id>` or `puzzle:<id>` from the retrieved records rather than letting an LLM invent FENs or PGNs.
