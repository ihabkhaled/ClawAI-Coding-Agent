// Runs the page tests in Firefox or WebKit: node scripts/playwright-browser.mjs <firefox|webkit> [playwright arguments]
import { argv, env, execPath, exit } from 'node:process';
import { spawnSync } from 'node:child_process';

const [browser, ...rest] = argv.slice(2);
const result = spawnSync(execPath, ['node_modules/@playwright/test/cli.js', 'test', ...rest], {
  stdio: 'inherit',
  env: { ...env, CLAW_PLAYWRIGHT_BROWSER: browser },
});
exit(result.status ?? 1);
