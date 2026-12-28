/**
 * The longest a foreground command may hold a run, whatever `timeoutMs` says.
 *
 * The schema lets a model ask for up to two hours, and a foreground command
 * that does not yield blocks the whole turn for exactly that long — a run that
 * shows "Running" and nothing else. Ten minutes is the same ceiling the yield
 * rule already puts on a foreground wait, so a command past it has to be
 * backgrounded (or given `yieldAfterMs`) to be allowed more time.
 */
export const FOREGROUND_COMMAND_MAX_TIMEOUT_MS = 600_000;
