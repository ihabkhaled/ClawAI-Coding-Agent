/** The word after `clawai` that starts the chat. */
export const CHAT_COMMAND = 'chat';

/** What the chat gives the arguments parser in place of a first message. */
export const CHAT_PLACEHOLDER_PROMPT = 'interactive chat';

export const CHAT_PROMPT = '> ';
export const CHAT_CONTINUATION_PROMPT = '. ';

/** A line that opens and closes a block of several lines. */
export const CHAT_BLOCK_MARK = '"""';

/** The most one message may hold; the runtime refuses a prompt over 32,768 bytes. */
export const CHAT_MESSAGE_MAX_BYTES = 28_000;

export const CHAT_HISTORY_FILE = 'chat-history.txt';
export const CHAT_HISTORY_MAX_ENTRIES = 500;
export const CHAT_HISTORY_MAX_LINE_CHARS = 2_000;
/** A history file larger than this is not read: it was not written by this program. */
export const CHAT_HISTORY_MAX_FILE_BYTES = 1_000_000;

export const CHAT_USAGE = [
  'Usage: clawai chat [options]',
  '',
  'Keeps one conversation going in the terminal. Takes the same options as clawai -p, except -p (an',
  'optional first message), --output-format, --output-schema, --answer-file, --quiet, --stdin and',
  '--max-spend, which belong to scripts. Without --permission-mode the mode is ask: every write, command',
  'and other sensitive call is shown in full and waits for you to type y.',
  '',
  'In the chat:',
  '  end a line with \\          continue the message on the next line',
  '  """                         start a block of lines; """ on its own line ends it',
  '  /help  /exit  /new  /thread  /history   commands of the chat',
  '  /verify and the other built-in commands work as in the editor',
  '  Ctrl+C                      stop the run; Ctrl+C again exits',
  '  Ctrl+D                      leave when there is no run',
  '  --resume <id> or --continue picks up an earlier conversation.',
  '',
  'There is no colour and no cursor movement, so it reads the same with NO_COLOR and in any terminal.',
  '',
].join('\n');

export const CHAT_GREETING =
  'ClawAI chat. Type /help for the commands, /exit to leave. Ctrl+C stops a run; twice leaves.\n';

export const CHAT_HELP = [
  'Commands:',
  '  /help      this list',
  '  /exit      leave (also /quit)',
  '  /new       start a new conversation',
  '  /thread    show the conversation id, for --resume',
  '  /history   show the last messages you typed',
  'A line that ends with \\ continues on the next line. A line with only """ starts a block of',
  'lines that ends at the next """. Anything else starting with / is a built-in command such as /verify.',
  '',
].join('\n');

/** How many earlier messages `/history` shows. */
export const CHAT_HISTORY_SHOWN = 20;
