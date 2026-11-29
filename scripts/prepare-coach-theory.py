#!/usr/bin/env python3
"""Developer-only chess PDF extraction into source-labelled RAG passages.

Usage:
  pip install pypdf
  python scripts/prepare-coach-theory.py knowledge_sources/manifest.json
"""
import hashlib
import json
import re
import sys
from pathlib import Path

def main():
    if len(sys.argv) != 2:
        print("Usage: python scripts/prepare-coach-theory.py /path/to/manifest.json")
        return 2
    try:
        from pypdf import PdfReader
    except ImportError:
        print("Install developer-only dependency: python -m pip install pypdf")
        return 2
    manifest = Path(sys.argv[1]).resolve()
    if not manifest.is_file():
        print("Missing manifest:", manifest)
        return 2
    documents = json.loads(manifest.read_text("utf-8"))
    if not isinstance(documents, list) or len(documents) > 60:
        print("Manifest must be a list with <=60 sources.")
        return 2
    entries = []
    for doc in documents:
        if not isinstance(doc, dict) or doc.get("rights_checked") is not True:
            print("Skipping unapproved source:", doc)
            continue
        path = (manifest.parent / str(doc.get("path", ""))).resolve()
        title = str(doc.get("title", "")).strip()[:100]
        license_name = str(doc.get("license", "")).strip()[:100]
        author = str(doc.get("author", "Author unknown")).strip()[:100]
        category = str(doc.get("category", "Chess theory")).strip()[:60]
        url = str(doc.get("source_url", "")).strip()[:300]
        if not path.is_relative_to(manifest.parent) or not path.is_file() or path.suffix.lower() != ".pdf" or not title or not license_name:
            print("Invalid source information or PDF path:", path)
            continue
        reader = PdfReader(str(path))
        if len(reader.pages) > 450:
            print("Skipping oversized PDF:", path)
            continue
        for page_number, page in enumerate(reader.pages, 1):
            content = re.sub(r"\s+", " ", page.extract_text() or "").strip()
            words = content.split()
            if len(words) < 25:
                continue
            for start in range(0, len(words), 120):
                text = " ".join(words[start:start + 145])[:1300]
                if len(text) < 100:
                    continue
                fingerprint = hashlib.sha256(f"{title}|{page_number}|{start}|{text[:50]}".encode()).hexdigest()[:15]
                entries.append({
                    "id": "pdf-" + fingerprint,
                    "section": category,
                    "title": f"{title} (p. {page_number})",
                    "tags": re.findall(r"[a-z]{3,}", (title + " " + category).lower())[:15],
                    "text": text,
                    "attribution": f"{author}; {license_name}; p. {page_number}; {url}"
                })
                if len(entries) > 1500:
                    print("Too many passages. Split the corpus and review.")
                    return 2
    output = Path(__file__).resolve().parent.parent / "api" / "coachKnowledge.generated.js"
    output.write_text("// Offline, rights-cleared PDF passages. Review before publishing.\n" +
                      "export const BOOK_CHUNKS = " + json.dumps(entries, ensure_ascii=False, indent=2) + ";\n", "utf-8")
    print(f"Prepared {len(entries)} source-labelled passages at {output}")
    print("Check copyright permissions, accuracy, diagrams and move notation before committing.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
