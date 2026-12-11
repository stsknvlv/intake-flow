// Runs the REAL compose() used by the n8n Code node over the sample AI outputs -> site/data.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { compose } = createRequire(import.meta.url)('../workflow/compose.js');
const samples = JSON.parse(readFileSync(join(root, 'samples/samples.json'), 'utf8'));
const out = samples.map((s) => ({ ...s, result: compose({ ...s, brief: s.brief }) }));
writeFileSync(join(root, 'site/data.json'), JSON.stringify(out, null, 2) + '\n');
console.log('samples:', out.length, 'urgent alerts:', out.filter((o) => o.result.telegram).length);
