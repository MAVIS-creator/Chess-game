# Chess theory PDF preparation — developer only

Students never upload PDFs in Coach Arena. Student imports are PGN, FEN, and public completed Chess.com/Lichess games.

Before importing any PDF, verify copyright, attribution, redistribution and AI-use permissions. Do not publish proprietary chess books.

Place approved PDFs locally under knowledge_sources (do not commit originals) and create a JSON manifest in that folder. The manifest is a JSON array. For each PDF, supply title, author, source URL, a licence or permission record, and the pages you want Cedar to index. Use the relative local file path and category. Set `rights_checked` after reviewing the rights. Mark exact page approvals only after reviewing the contents.

Example manifest object:
~~~json
{"path":"approved-notes.pdf","title":"Licensed opening notes","author":"Author","license":"Rights cleared for public redistribution","category":"Openings","source_url":"https://example.org/notes","rights_checked":true,"reviewed_sha256":"REPLACE_WITH_THE_EXACT_PDF_SHA256","approved_pages":[1,2]}
~~~

Compute the file hash with `sha256sum knowledge_sources/approved-notes.pdf`. Then run locally:
~~~bash
python -m pip install pypdf==6.1.3
python scripts/prepare-coach-theory.py knowledge_sources/manifest.json
~~~

The script extracts selectable PDF text, breaks it into source-labelled passages, and generates server/cedar/coachKnowledge.generated.js. It does not OCR scanned PDFs or validate move notation or diagrams. Review every passage, chess move and citation before committing; no unreviewed book content should enter the public repository.

At runtime, server/cedar/coachTheory.js combines the reviewed generated material with Cedar's original theory lessons. The server retrieves a few relevant passages without external embedding costs. Stockfish/Syzygy and chess.js verify concrete moves; RAG does not change the language model's neural weights.

Do not enable a PDF upload UI for students. Do not add runtime PDF parsing dependencies, vector infrastructure, or paid embedding calls without cost review.
## New publication guard

A rights declaration alone no longer publishes PDF passages. Each manifest source
must also include `reviewed_sha256` matching the exact PDF and `approved_pages`
(an array of independently reviewed page numbers). Changed PDFs invalidate approval.
Low-text/scanned and unreviewed pages enter `server/cedar/coachKnowledge.generated.review.json`.
Review diagrams and legal SAN/PGN with chess.js/Stockfish before adding a page.
Runtime retrieval excludes generated rows missing rights, review, source hash,
page, license or source URL. Original Cedar notes remain the fallback. No external
PDF corpus was acquired in this development cycle.
