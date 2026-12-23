export type ChatLocalCommand = 'help' | 'exit' | 'new' | 'thread' | 'history';

const LOCAL_COMMANDS: Readonly<Record<string, ChatLocalCommand>> = {
  help: 'help',
  exit: 'exit',
  quit: 'exit',
  new: 'new',
  thread: 'thread',
  history: 'history',
};

/**
 * The chat's own command a message names, when it is exactly one: `/exit` ends the
 * chat, `/exit now` is a message for the model. Every other `/word` goes on to the
 * built-in commands of the agent, so the chat never has a second meaning for them.
 */
export function chatLocalCommand(message: string): ChatLocalCommand | undefined {
  const match = /^\/([a-z]+)$/u.exec(message.trim());
  const name = match?.[1];
  return name === undefined || !Object.hasOwn(LOCAL_COMMANDS, name)
    ? undefined
    : LOCAL_COMMANDS[name];
}
