import { describe, expect, it } from 'vitest';

import { isDestructiveProgram, isDestructiveScript } from '../../src/core/destructive-command';
import { isDestructiveCall } from '../../src/core/destructive-command-call';
import { decidePermission } from '../../src/core/permission-policy';

describe('package and data removals Bypass must ask about', () => {
  it.each([
    'npm uninstall react',
    'npm remove react',
    'npm rm react',
    'npm un react',
    'npm r react',
    'npm unlink react',
    'npm -g uninstall typescript',
    'npm --prefix web uninstall react',
    'npm --workspace=web uninstall react',
    'npm prune',
    'pnpm remove lodash',
    'pnpm rm lodash',
    'pnpm --filter web remove lodash',
    'pnpm store prune',
    'yarn remove lodash',
    'yarn global remove lodash',
    'yarn workspace web remove lodash',
    'bun remove lodash',
    'bun rm lodash',
    'deno remove x',
    'pip uninstall -y requests',
    'pip3.12 uninstall requests',
    'python -m pip uninstall requests',
    'py -3 -m pip uninstall requests',
    'uv remove requests',
    'uv pip uninstall requests',
    'uv tool uninstall ruff',
    'pipx uninstall ruff',
    'poetry remove requests',
    'conda remove numpy',
    'conda env remove -n x',
    'cargo remove serde',
    'cargo uninstall ripgrep',
    'gem uninstall rails',
    'bundle remove rails',
    'composer remove vendor/pkg',
    'composer global remove vendor/pkg',
    'dotnet remove package Newtonsoft.Json',
    'dotnet tool uninstall -g x',
    'pacman -R nginx',
    'pacman -Rns nginx',
    'zypper remove nginx',
    'snap remove x',
    'flatpak uninstall x',
    'scoop uninstall x',
    'flutter pub remove http',
    'code --uninstall-extension a.b',
    'vercel remove my-app',
    'netlify sites:delete',
    'firebase firestore:delete /users',
    'supabase db reset',
    'rails db:drop',
    'bundle exec rake db:reset',
    'python manage.py flush',
    './manage.py flush',
    'bash -c "npm uninstall react"',
    'echo ok && npm uninstall react',
  ])('asks: %s', (script) => {
    expect(isDestructiveScript(script)).toBe(true);
  });

  it.each([
    'npm install react',
    'npm run build',
    'npm test',
    'npm view rm',
    'pnpm add lodash',
    'yarn run build',
    'pip install requests',
    'python -m pip list',
    'cargo build',
    'pacman -S nginx',
    'code --install-extension a.b',
    'supabase db diff',
    'rails db:migrate',
    'python manage.py migrate',
    'vercel deploy',
  ])('does not ask: %s', (script) => {
    expect(isDestructiveScript(script)).toBe(false);
  });

  it('asks through the runtime tool path and the Bypass decision', () => {
    expect(isDestructiveProgram('npm.cmd', ['uninstall', 'react'])).toBe(true);
    expect(
      isDestructiveCall('workspace.command', 'run', {
        executable: 'npm',
        arguments: ['uninstall', 'react'],
      }),
    ).toBe(true);
    expect(
      decidePermission({
        agentMode: 'AUTO',
        operation: 'commandExecution',
        permissionMode: 'BYPASS_PERMISSIONS',
        sensitive: false,
        trusted: true,
        commands: ['remove react: npm uninstall react'],
      }).outcome,
    ).toBe('ask');
  });
});
