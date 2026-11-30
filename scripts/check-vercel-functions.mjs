import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const built = process.argv[2] === '--built';
const directory = built ? '.vercel/output/functions' : 'api';
const entries = readdirSync(directory, { recursive: true, withFileTypes: true });
const functions = entries.filter(entry => {
  const relativePath = join(entry.parentPath, entry.name).slice(directory.length + 1);
  if (built) {
    return entry.isDirectory() && entry.name.endsWith('.func') &&
      !entry.parentPath.split('/').some(part => part.endsWith('.func'));
  }
  return entry.isFile() && !relativePath.split('/').some(part => part.startsWith('.')) &&
    /\.(?:[cm]?js|[cm]?ts|jsx|tsx|py|go|rb|rs|php|java|wasm)$/.test(entry.name) &&
    !entry.name.endsWith('.d.ts');
});

console.log(`Vercel ${built ? 'generated functions' : 'entry-point candidates'}: ${functions.length} (target 10, Hobby limit 12)`);
for (const entry of functions) console.log(join(entry.parentPath, entry.name));
if (functions.length === 0 || functions.length > 10) process.exitCode = 1;
