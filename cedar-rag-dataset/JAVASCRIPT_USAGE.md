# JavaScript / Node.js Usage Guide

Working Node.js (18+/20+/22+) examples for calling the Cedar retrieval service, reading JSONL/JSON manifests, and validating dataset integrity.

---

## 1. Calling the Cedar Knowledge Service (`runtime/cedarKnowledge.mjs`)

`runtime/cedarKnowledge.mjs` is a server-side adapter (do **not** import it in browser bundles, as it requires `CEDAR_KNOWLEDGE_TOKEN`).

```js
import { retrieveCedarKnowledge } from "./runtime/cedarKnowledge.mjs";

const result = await retrieveCedarKnowledge("show me a knight fork puzzle", {
  rating: 1350,
  limit: 2,
  env: {
    CEDAR_KNOWLEDGE_URL: "http://127.0.0.1:8081",
    CEDAR_KNOWLEDGE_TOKEN: process.env.CEDAR_KNOWLEDGE_TOKEN,
  },
});

if (result) {
  console.log("Prompt context:", JSON.stringify(result.context, null, 2));
  console.log("UI learningExamples:", result.examples);
}
```

Notice how `retrieveCedarKnowledge` automatically omits `solution_san` when the question asks for practice/puzzle/quiz/exercise, keeping the solution server-side.

---

## 2. Loading `seed/cedar_rules.jsonl` and `DATA_MANIFEST.json`

```js
import fs from "node:fs";

const rules = fs
  .readFileSync("./seed/cedar_rules.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));

console.log(`Loaded ${rules.length} coaching rules`);
console.log("Sample rule:", rules[0].id, "-", rules[0].title);

const manifest = JSON.parse(fs.readFileSync("./DATA_MANIFEST.json", "utf8"));
console.log(`Manifest tracks ${manifest.total_files} files (${manifest.total_bytes} bytes)`);
```

---

## 3. Running the JavaScript Validator

```bash
node scripts/validate_dataset.mjs --manifest DATA_MANIFEST.json --root /path/to/Cedar-Chess-RAG-Dataset
```
