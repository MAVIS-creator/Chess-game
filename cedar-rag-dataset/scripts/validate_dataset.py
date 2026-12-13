#!/usr/bin/env python3
"""Validate Cedar Chess RAG JSON, JSONL, CSV, SQLite, and manifest integrity."""
import argparse
import csv
import hashlib
import json
import sqlite3
import sys
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1048576), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_json(path: Path) -> None:
    json.loads(path.read_text(encoding="utf-8"))


def validate_jsonl(path: Path, expected_count: int | None = None) -> int:
    count = 0
    with path.open("r", encoding="utf-8") as f:
        for idx, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            if not isinstance(obj, dict) or "id" not in obj:
                raise ValueError(f"{path}:{idx}: missing 'id' field")
            count += 1
    if expected_count is not None and count != expected_count:
        raise ValueError(f"{path}: expected {expected_count} records, found {count}")
    return count


def validate_csv(path: Path, required_columns: set[str]) -> int:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        fields = set(reader.fieldnames or [])
        if not required_columns.issubset(fields):
            raise ValueError(f"{path}: missing columns {required_columns - fields}")
        return sum(1 for _ in reader)


def validate_sqlite(db_path: Path) -> dict[str, int]:
    conn = sqlite3.connect(f"file:{db_path.resolve()}?mode=ro&immutable=1", uri=True)
    try:
        counts = {}
        for table in ("rules", "puzzles", "puzzle_theme", "games", "metadata"):
            counts[table] = conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        return counts
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Cedar Chess RAG dataset and manifest.")
    parser.add_argument("--manifest", type=Path, default=Path(__file__).resolve().parents[1] / "DATA_MANIFEST.json")
    parser.add_argument("--root", type=Path, default=None, help="Root folder containing downloaded Google Drive dataset files.")
    parser.add_argument("--skip-missing", action="store_true", help="Skip manifest files not present under --root.")
    args = parser.parse_args()

    base = args.manifest.resolve().parent
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    print(f"Manifest: {manifest['dataset_name']} v{manifest['version']} ({manifest['total_files']} files)")

    # Validate local repo JSON/JSONL files
    for json_file in [
        args.manifest,
        base / "seed" / "activation_manifest.json",
        base / "seed" / "source_manifest.json",
        base / "runtime" / "PACKAGE_MANIFEST.json",
    ]:
        if json_file.exists():
            validate_json(json_file)
            print(f"[OK] JSON: {json_file.name}")

    jsonl_file = base / "seed" / "cedar_rules.jsonl"
    if jsonl_file.exists():
        n = validate_jsonl(jsonl_file, expected_count=177)
        print(f"[OK] JSONL: {jsonl_file.name} ({n} records)")

    # Validate dataset files under --root if provided
    if args.root is not None:
        checked = 0
        for entry in manifest["files"]:
            rel = entry["relative_path"]
            target = args.root / rel
            if not target.exists():
                if args.skip_missing:
                    continue
                raise FileNotFoundError(f"Missing dataset file: {target}")
            actual_size = target.stat().st_size
            if actual_size != entry["size_bytes"]:
                raise ValueError(f"Size mismatch for {rel}: expected {entry['size_bytes']}, got {actual_size}")
            actual_sha = sha256_file(target)
            if actual_sha != entry["sha256"]:
                raise ValueError(f"SHA-256 mismatch for {rel}: expected {entry['sha256']}, got {actual_sha}")
            checked += 1
        print(f"[OK] Verified {checked} file(s) under {args.root}")

        db_path = args.root / "knowledge.sqlite"
        if db_path.exists():
            counts = validate_sqlite(db_path)
            print(f"[OK] SQLite counts: {counts}")

    print("Validation completed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
