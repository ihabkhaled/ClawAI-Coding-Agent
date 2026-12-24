// node scripts/local-cli-proof/run.mjs [scenario ...]
import process from 'node:process';
// Runs the real built command line (dist/headless.mjs) against a scripted fake
// ClawAI server on this machine. No request leaves the PC. Exit 1 on any failure.
import { writeFile } from 'node:fs/promises';

import { say } from './lib.mjs';
import { scenarios } from './scenarios.mjs';

const wanted = process.argv.slice(2);
const chosen = scenarios.filter(
  (scenario) => wanted.length === 0 || wanted.includes(scenario.name),
);
const rows = [];
let failed = 0;
for (const scenario of chosen) {
  const started = Date.now();
  let verdict = 'PASS';
  let reason = '';
  try {
    reason = (await scenario.run({ say })) ?? '';
  } catch (error) {
    verdict = 'FAIL';
    reason = error instanceof Error ? error.message : String(error);
    failed += 1;
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  say(`${verdict} ${scenario.name} (${seconds}s)${verdict === 'FAIL' ? `: ${reason}` : ''}`);
  rows.push(
    `| ${scenario.name} | ${verdict} | ${seconds} | ${reason.replaceAll('|', '/').replaceAll('\n', ' ')} |`,
  );
}
if (process.env.LOCAL_PROOF_OUT !== undefined) {
  await writeFile(
    process.env.LOCAL_PROOF_OUT,
    ['| scenario | result | seconds | proof |', '| --- | --- | --- | --- |', ...rows, ''].join(
      '\n',
    ),
  );
}
// node-pty can keep a handle open after the last terminal run, so end the process here.
process.exit(failed === 0 ? 0 : 1);
