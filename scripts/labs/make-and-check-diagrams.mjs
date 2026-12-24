// Makes one diagram of each kind with the product's own writers, re-opens each file and checks it.
// Usage: node scripts/labs/make-and-check-diagrams.mjs <output-folder>
import { Buffer } from 'node:buffer';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { build } from 'esbuild';

import { checkDiagramText } from './diagram-file-checks.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const outDir = process.argv[2];
if (outDir === undefined) {
  process.stderr.write('Usage: node scripts/labs/make-and-check-diagrams.mjs <output-folder>\n');
  process.exit(2);
}

/** The product's request code, bundled once into a temp file so no writer is copied. */
async function loadProduct() {
  const temp = mkdtempSync(join(tmpdir(), 'diagram-lab-'));
  const file = join(temp, 'product.mjs');
  await build({
    entryPoints: [join(root, 'src/core/diagrams/diagram-request.ts')],
    outfile: file,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });
  const product = await import(pathToFileURL(file).href);
  rmSync(temp, { recursive: true, force: true });
  return product;
}

const diagram = {
  title: 'Order flow',
  nodes: [
    { id: 'web', label: 'Web app', shape: 'rounded', group: 'front' },
    { id: 'api', label: 'API', group: 'front' },
    { id: 'db', label: 'Orders', shape: 'cylinder' },
  ],
  edges: [
    { from: 'web', to: 'api', label: 'calls' },
    { from: 'api', to: 'db' },
  ],
  groups: [{ id: 'front', label: 'Front' }],
};

const { diagramFormatRows, createRequest } = await loadProduct();
mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const row of diagramFormatRows()) {
  const path = `lab-${row.format}${row.extensions[0]}`;
  let line;
  try {
    const made = createRequest({ path, format: row.format, diagram });
    const file = join(outDir, path);
    writeFileSync(file, made.content);
    const text = readFileSync(file, 'utf8');
    const result = checkDiagramText(row.format, text);
    if (!result.ok) failed += 1;
    line = `${result.ok ? 'ok  ' : 'FAIL'} ${row.format.padEnd(11)} ${Buffer.byteLength(text)} bytes${result.ok ? '' : ` - ${result.problem}`}`;
  } catch (error) {
    failed += 1;
    line = `FAIL ${row.format.padEnd(11)} 0 bytes - ${error.message}`;
  }
  process.stdout.write(`${line}\n`);
}
process.exit(failed > 0 ? 1 : 0);
