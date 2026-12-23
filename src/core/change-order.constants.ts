import type { ChangeCategory } from './change-order.types';

export const CHANGE_CATEGORY_ORDER: readonly ChangeCategory[] = [
  'source',
  'test',
  'config',
  'docs',
  'generated',
  'lock',
];

export const LOCK_FILES: ReadonlySet<string> = new Set([
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'composer.lock',
  'flake.lock',
  'gemfile.lock',
  'go.sum',
  'gradle.lockfile',
  'mix.lock',
  'npm-shrinkwrap.json',
  'package-lock.json',
  'package.resolved',
  'packages.lock.json',
  'pdm.lock',
  'pipfile.lock',
  'pnpm-lock.yaml',
  'podfile.lock',
  'poetry.lock',
  'pubspec.lock',
  'uv.lock',
  'yarn.lock',
]);

export const GENERATED_FOLDERS: ReadonlySet<string> = new Set([
  '__generated__',
  '__snapshots__',
  'coverage',
  'dist',
  'generated',
  'node_modules',
  'vendor',
]);

export const GENERATED_FILE_PATTERN =
  /(?:\.min\.(?:js|css)|\.map|\.snap|\.g\.dart|\.pb\.go|_pb2\.py|\.designer\.cs|\.(?:generated|gen)\.[a-z]+)$/u;

export const TEST_FOLDERS: ReadonlySet<string> = new Set([
  '__mocks__',
  '__tests__',
  'e2e',
  'spec',
  'specs',
  'test',
  'tests',
]);

/** Matched against the lower-case name. */
export const TEST_FILE_PATTERN = /[._-](?:test|tests|spec|e2e)\.[a-z]+$|^test_.*\.py$/u;

/** Matched against the name as written: `UserTest.java`, but not `latest.java`. */
export const TEST_CLASS_PATTERN =
  /[a-z\d](?:Test|Tests|Spec)\.(?:cs|groovy|java|kt|php|scala|swift)$/u;

export const CONFIG_NAMES: ReadonlySet<string> = new Set([
  'cmakelists.txt',
  'dockerfile',
  'gemfile',
  'go.mod',
  'jenkinsfile',
  'makefile',
  'pipfile',
  'procfile',
  'requirements.txt',
]);

/** A leading dot is a tool's own file: `.eslintrc`, `.gitignore`. */
export const CONFIG_FILE_PATTERN =
  /^\.|\.config\.[a-z]+$|\.(?:cfg|conf|csproj|editorconfig|env|gradle|ini|json|jsonc|json5|plist|properties|toml|xml|yaml|yml)$/u;

export const DOCS_FILE_PATTERN =
  /\.(?:adoc|markdown|md|mdx|rst|txt)$|^(?:authors|changelog|copying|license|notice|readme)$/u;

/** A side larger than this is named, not opened. */
export const MAX_OPENED_BYTES = 1_048_576;

/** A file larger than this is not kept, so its change cannot be taken back from the review. */
export const MAX_KEPT_FILE_BYTES = 8 * 1_048_576;

/** All kept contents together: they live in memory until the next run that changes files. */
export const MAX_KEPT_TOTAL_BYTES = 64 * 1_048_576;

/** More diffs than this in one tab is more than anybody scrolls through. */
export const MAX_OPENED_FILES = 300;
