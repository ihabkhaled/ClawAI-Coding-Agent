/**
 * Flags that make a launch reproducible rather than personal.
 *
 * Workspace Trust is disabled because the lane opens a throwaway folder and a
 * modal trust prompt would block every test. Other extensions are disabled so a
 * failure is attributable to this one. Telemetry, updates and the welcome page
 * are off because none of them are under test and all of them add noise.
 */
export const VSCODE_LAUNCH_ARGUMENTS: readonly string[] = [
  '--disable-workspace-trust',
  '--disable-extensions-except=clawai.clawai-coding-agent',
  '--disable-telemetry',
  '--disable-updates',
  '--skip-welcome',
  '--skip-release-notes',
];

/**
 * A container has no user namespaces, so the editor's sandbox cannot start there
 * (`@vscode/test-electron` drops it for the same reason). Only the container
 * runner sets the variable.
 */
export function launchArguments(
  environment: Readonly<Record<string, string | undefined>>,
): string[] {
  return environment.CLAW_EDITOR_NO_SANDBOX === '1'
    ? // No keyring or D-Bus either: without a plain-file password store the extension cannot save its
      // signed-in session and the panel stays on "Opening authorization...".
      [
        ...VSCODE_LAUNCH_ARGUMENTS,
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--password-store=basic',
      ]
    : [...VSCODE_LAUNCH_ARGUMENTS];
}
