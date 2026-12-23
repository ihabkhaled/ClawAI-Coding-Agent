/**
 * The files that say what an AI tool must not see. Every one of them uses
 * `.gitignore` syntax and counts from the folder it stands in. They are looked
 * for in every folder, also those whose own tool reads only the top one: a list
 * that is honoured twice hides too much at worst.
 *
 * Formats checked on 2026-12-23: `.aiexclude` (Android Studio), `.clineignore`
 * (Cline), `.geminiignore` (Gemini CLI), `.cursorignore` (Cursor),
 * `.codeiumignore` (Windsurf, the older name of its own ignore file).
 */
export const PRIVATE_LIST_FILES: readonly string[] = [
  '.clawai/ignore',
  '.cursorignore',
  '.aiexclude',
  '.codeiumignore',
  '.clineignore',
  '.geminiignore',
];

/** The name of the setting's list, as a tool answer gives it. */
export const PRIVATE_SETTING_NAME = 'the clawAI.exclude setting';

/**
 * Entries of the shipped `clawAI.exclude` that keep large folders out of the
 * context. They are about size, not privacy: an agent must be able to read a
 * build result. To make such a folder private, name it in an ignore file.
 */
export const SIZE_ONLY_EXCLUDES: ReadonlySet<string> = new Set([
  '**/.git/**',
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
]);

/**
 * Entries of the shipped `clawAI.exclude` that match on a name alone. As context
 * filters they are right: a file called `staged-secret-scan.ts` is not worth the
 * space. As a refusal for a file tool they were not: the agent could no longer read
 * or edit ordinary source. While the setting is the shipped one, the file tools
 * refuse the secret stores below instead; a list the person wrote is taken whole.
 */
export const SHIPPED_NAME_ONLY_EXCLUDES: ReadonlySet<string> = new Set([
  '**/.env*',
  '**/*secret*',
  '**/*credential*',
]);

const DATA_EXTENSIONS = ['json', 'yml', 'yaml', 'toml', 'ini', 'xml', 'properties'] as const;

/**
 * What a file tool refuses while `clawAI.exclude` is the shipped default: files that
 * STORE a secret, by the name they always have. `.gitignore` syntax, so one rule can
 * take back the three `.env` files that hold no value. A source or document file
 * whose name only contains `secret` or `credential` is not here.
 */
export const SHIPPED_SECRET_STORE_RULES: readonly string[] = [
  '.env',
  '.env.*',
  '!.env.example',
  '!.env.sample',
  '!.env.template',
  '.envrc',
  '*.pem',
  '*.key',
  '*.p8',
  '*.p12',
  '*.pfx',
  '*.jks',
  '*.keystore',
  '*.ppk',
  '*.crt',
  '*.cer',
  '*.der',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  '.npmrc',
  '.netrc',
  '.pypirc',
  '.htpasswd',
  '.dockercfg',
  '.git-credentials',
  '.aws/credentials',
  'service-account*.json',
  'client_secret*.json',
  ...['credentials', 'credential', 'secrets', 'secret'].flatMap((name) =>
    DATA_EXTENSIONS.map((extension) => `${name}.${extension}`),
  ),
];

/** Past any of these a list is refused, never cut: a cut list would open files. */
export const PRIVATE_LIST_MAX_BYTES = 262_144;
export const PRIVATE_LIST_MAX_RULES = 5_000;
export const PRIVATE_PATTERN_MAX_CHARS = 1_024;
export const PRIVATE_PATTERN_MAX_WILDCARDS = 64;
export const PRIVATE_PATTERN_MAX_ALTERNATIVES = 256;

/** How many private files one `git diff` can leave out before it is refused. */
export const PRIVATE_GIT_MAX_PATHS = 200;
export const PRIVATE_GIT_MAX_CHARS = 16_000;

/** How many entries of a folder are looked at before it may be moved. */
export const PRIVATE_FOLDER_MAX_ENTRIES = 20_000;
