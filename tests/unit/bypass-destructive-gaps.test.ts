import { describe, expect, it } from 'vitest';

import { isDestructiveScript } from '../../src/core/destructive-command';
import { isDestructiveCall, isDestructiveMcpCall } from '../../src/core/destructive-command-call';
import { mcpPolicySubject } from '../../src/core/mcp/mcp-policy-classification';

describe('commands Bypass must still ask about', () => {
  it.each([
    'powershell -ExecutionPolicy Bypass -Command "Remove-Item -Recurse x"',
    'powershell -WindowStyle Hidden -c "del x"',
    'echo hi\rrm -rf x\r',
    'npm exec rimraf dist',
    'pnpm dlx rimraf dist',
    'yarn rimraf dist',
    'uv run rm x',
    'pnpm prisma migrate reset',
    'npx del-cli dist',
    'git --git-dir .git reset --hard',
    'git switch -C main',
    'git checkout -B main',
    'git branch -f main HEAD~1',
    'git reflog expire --all',
    'git gc --prune=now',
    'git remote remove origin',
    'git submodule foreach "rm -rf x"',
    'git rebase --exec "rm x" main',
    'docker rmi app',
    'helm uninstall app',
    'tofu destroy',
    'aws --profile p s3 rm s3://b/k',
    'gcloud compute instances delete vm',
    'gh release delete v1',
    'curl -X DELETE https://example.test/x',
    'apt-get purge nginx',
    'crontab -r',
    'psql -c "DROP INDEX i"',
    '[IO.File]::Delete("x")',
    'saps cmd -Verb:RunAs',
    'powershell /enc ZQA=',
    'cmd //c del x',
    'rd x -re -fo',
    'find . -exec sh -c "rm {}" ;',
    'systemctl poweroff',
    'bcdedit /set x',
    'wevtutil cl System',
    'Unregister-ScheduledTask x',
    'visudo',
    'python -c "import os; os.system(\'rm -rf x\')"',
    "node -e \"require('child_process').execSync('rm -rf x')\"",
  ])('asks: %s', (script) => {
    expect(isDestructiveScript(script)).toBe(true);
  });

  it.each([
    'git clean -nfd',
    'git clean --dry-run -f',
    'git branch -m old new',
    'git checkout -b topic',
    'git switch -c topic',
    'Remove-Variable x',
    'npm run build',
    'yarn test',
    'powershell -ExecutionPolicy Bypass -Command "Get-ChildItem"',
  ])('does not ask: %s', (script) => {
    expect(isDestructiveScript(script)).toBe(false);
  });

  it('asks about tool calls that delete', () => {
    expect(isDestructiveCall('workspace.git', 'remove-worktree', {})).toBe(true);
    expect(
      isDestructiveCall('workspace.container', 'run', {
        image: 'alpine',
        arguments: ['rm', '-rf', '/d'],
      }),
    ).toBe(true);
    expect(isDestructiveCall('workspace.container', 'exec', { stdin: 'rm -rf /d' })).toBe(true);
  });

  it('asks about MCP calls that delete, and no others', () => {
    expect(isDestructiveMcpCall('delete_file', {})).toBe(true);
    expect(isDestructiveMcpCall('dropTable', {})).toBe(true);
    expect(isDestructiveMcpCall('shell', { command: { script: 'rm -rf /' } })).toBe(true);
    expect(isDestructiveMcpCall('list_files', {})).toBe(false);
    expect(isDestructiveMcpCall('confirm_order', {})).toBe(false);
    expect(
      mcpPolicySubject('call', 'runtime.mcp', { server: 's', tool: 'delete_file' })
        .destructiveCommand,
    ).toBe(true);
  });
});
