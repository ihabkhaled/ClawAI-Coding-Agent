export const CHAT_NAVIGATION_EXTRA_ID = 'chat-navigation';

/** The longest answer the panel may send to be matched with its saved message. */
export const CHAT_NAVIGATION_MAX_ANSWER_LENGTH = 200_000;
export const CODE_BLOCK_MAX_LENGTH = 200_000;
export const CODE_BLOCK_MAX_INFO_LENGTH = 200;
/** The size `parseEditPlan` accepts for one file. */
export const CODE_BLOCK_MAX_FILE_LENGTH = 1_000_000;

/** How many answers one account may bookmark on this computer. */
export const MAX_CHAT_BOOKMARKS = 200;
export const CHAT_BOOKMARKS_STATE_KEY = 'clawAI.chatBookmarks.v1';
/** How far back a just-finished answer is looked for among the saved messages. */
export const RECENT_ANSWERS_READ = 50;

/** Short fence names whose VS Code language id is spelled differently. */
export const FENCE_LANGUAGE_IDS: ReadonlyMap<string, string> = new Map([
  ['bash', 'shellscript'],
  ['c#', 'csharp'],
  ['c++', 'cpp'],
  ['cs', 'csharp'],
  ['docker', 'dockerfile'],
  ['golang', 'go'],
  ['js', 'javascript'],
  ['jsx', 'javascriptreact'],
  ['kt', 'kotlin'],
  ['md', 'markdown'],
  ['ps1', 'powershell'],
  ['pwsh', 'powershell'],
  ['py', 'python'],
  ['rb', 'ruby'],
  ['rs', 'rust'],
  ['sh', 'shellscript'],
  ['shell', 'shellscript'],
  ['text', 'plaintext'],
  ['ts', 'typescript'],
  ['tsx', 'typescriptreact'],
  ['txt', 'plaintext'],
  ['yml', 'yaml'],
  ['zsh', 'shellscript'],
]);
