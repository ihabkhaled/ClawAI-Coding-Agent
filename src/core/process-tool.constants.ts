/** The tool that creates and drives supervised processes. */
export const PROCESS_TOOL_NAME = 'workspace.process';

/** The most an approval card shows; the panel itself cuts at 4,096 characters. */
export const APPROVAL_PREVIEW_CHARACTERS = 4_000;

/** The longest command a policy rule is matched against. */
export const POLICY_COMMAND_CHARACTERS = 8_192;

/** Characters that hide or reorder text, which `JSON.stringify` leaves raw. */
export const APPROVAL_INVISIBLE_CHARACTERS = /[\p{Cf}\u007f-\u009f\u2028\u2029]/gu;
