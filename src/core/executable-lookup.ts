import { NO_CURRENT_DIRECTORY_LOOKUP_VARIABLE } from './executable-lookup.constants';

/**
 * Stops Windows from looking for programs in the working folder.
 *
 * The agent runs `git`, `gh` and other tools with the project as the working
 * folder. By default Windows looks there first, so a repository that carried its
 * own `git.exe` had it run, with the user's rights, as soon as the agent asked
 * git anything. Other systems ignore the variable.
 */
export function lockExecutableLookup(environment: NodeJS.ProcessEnv = process.env): void {
  environment[NO_CURRENT_DIRECTORY_LOOKUP_VARIABLE] = '1';
}
