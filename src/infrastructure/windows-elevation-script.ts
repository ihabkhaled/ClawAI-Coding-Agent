// The PowerShell text that asks Windows for administrator consent and runs the helper.
// Every value is placed inside the script as a quoted literal and the whole script goes in
// -EncodedCommand, so no value is ever read as PowerShell code or split by the outer command line.

// PowerShell treats the typographic single quotes as quote marks too, so all of them are doubled.
const SINGLE_QUOTES = /['\u2018\u2019\u201A\u201B]/gu;

export function powershellLiteral(value: string): string {
  if (value.includes('\0')) throw new Error('Elevation arguments cannot contain a NUL character');
  return `'${value.replaceAll(SINGLE_QUOTES, (quote) => quote + quote)}'`;
}

// One command-line argument as the Windows runtime reads it back (backslashes before a quote are doubled).
export function quoteWindowsArgument(value: string): string {
  if (value.includes('\0')) throw new Error('Elevation arguments cannot contain a NUL character');
  let escaped = '';
  let backslashes = 0;
  for (const character of value) {
    if (character === '\\') {
      backslashes += 1;
      continue;
    }
    if (character === '"') escaped += `${'\\'.repeat(backslashes * 2 + 1)}"`;
    else escaped += `${'\\'.repeat(backslashes)}${character}`;
    backslashes = 0;
  }
  return `"${escaped}${'\\'.repeat(backslashes * 2)}"`;
}

export function buildWindowsElevationScript(
  executable: string,
  arguments_: readonly string[],
  options: { readonly elevate?: boolean } = {},
): string {
  const list = arguments_.map((value) => powershellLiteral(quoteWindowsArgument(value))).join(',');
  const verb = options.elevate === false ? '' : '-Verb RunAs ';
  return `$p=Start-Process ${verb}-Wait -PassThru -FilePath ${powershellLiteral(executable)} -ArgumentList @(${list}); exit $p.ExitCode`;
}

export function encodePowershellCommand(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}
