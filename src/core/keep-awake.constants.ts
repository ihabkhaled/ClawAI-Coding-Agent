/** The longest one stretch of work may hold the computer awake. */
export const KEEP_AWAKE_MAX_MS = 4 * 60 * 60 * 1000;

/** No computer sleeps this soon, so a short run starts no helper at all. */
export const KEEP_AWAKE_START_DELAY_MS = 20_000;

/** Carries this process's own id to the Windows helper, so its script stays fixed text. */
export const KEEP_AWAKE_OWNER_VARIABLE = 'CLAWAI_KEEP_AWAKE_OWNER';

/**
 * 2147483649 is ES_CONTINUOUS with ES_SYSTEM_REQUIRED: the system stays up and
 * the screen may still turn off. Windows drops the request when the process
 * ends, which is when its owner ends or the time is up, whatever comes first.
 */
export const KEEP_AWAKE_WINDOWS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  `$owner = Get-Process -Id ([int]$env:${KEEP_AWAKE_OWNER_VARIABLE})`,
  '$power = Add-Type -Name Power -Namespace ClawAI -PassThru -MemberDefinition \'[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);\'',
  'if ($power::SetThreadExecutionState([uint32]2147483649) -eq 0) { exit 1 }',
  `$null = $owner.WaitForExit(${String(KEEP_AWAKE_MAX_MS)})`,
].join('; ');
