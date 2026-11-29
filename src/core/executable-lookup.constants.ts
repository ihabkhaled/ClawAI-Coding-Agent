/**
 * When this variable exists, Windows does not look for a program in the working
 * folder (`NeedCurrentDirectoryForExePath`, which Node's process launcher and
 * the command interpreter both ask). Any value counts.
 */
export const NO_CURRENT_DIRECTORY_LOOKUP_VARIABLE = 'NoDefaultCurrentDirectoryInExePath';
