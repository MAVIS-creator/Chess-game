#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const getArg = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : fallback;
};

const manifestPath = path.resolve(
  getArg("--manifest", path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "DATA_MANIFEST.json"))
);
const rootDir = getArg("--root", null);
const skipMissing = args.includes("--skip-missing");
const baseDir = path.dirname(manifestPath);

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
console.log(`Manifest: ${manifest.dataset_name} v${manifest.version} (${manifest.total_files} files)`);

const rulesPath = path.join(baseDir, "seed", "cedar_rules.jsonl");
if (fs.existsSync(rulesPath)) {
  const lines = fs.readFileSync(rulesPath, "utf8").trim().split("\n");
  for (let i = 0; i < lines.length; i++) {
    const row = JSON.parse(lines[i]);
    if (!row.id) throw new Error(`Missing id at line ${i + 1}`);
  }
  console.log(`[OK] JSONL: cedar_rules.jsonl (${lines.length} records)`);
}

if (rootDir) {
  let checked = 0;
  for (const entry of manifest.files) {
    const target = path.join(rootDir, entry.relative_path);
    if (!fs.existsSync(target)) {
      if (skipMissing) continue;
      throw new Error(`Missing dataset file: ${target}`);
    }
    const stat = fs.statSync(target);
    if (stat.size !== entry.size_bytes) {
      throw new Error(`Size mismatch for ${entry.relative_path}`);
    }
    const hash = crypto.createHash("sha256");
    const fd = fs.openSync(target, "r");
    const buf = Buffer.alloc(1048576);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
    fs.closeSync(fd);
    const digest = hash.digest("hex");
    if (digest !== entry.sha256) {
      throw new Error(`SHA-256 mismatch for ${entry.relative_path}`);
    }
    checked++;
  }
  console.log(`[OK] Verified ${checked} file(s) under ${rootDir}`);
}

console.log("Validation completed successfully.");
