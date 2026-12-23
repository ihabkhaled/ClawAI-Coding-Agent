import eslint from '@eslint/js';
import importPlugin from 'eslint-plugin-import-x';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['coverage/**', 'dist/**', 'node_modules/**', '.vscode-test/**', '.clawai-lab/**'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.ts'],
  })),
  ...tseslint.configs.stylisticTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.ts'],
  })),
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      import: importPlugin,
      security,
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
        },
      ],
      'import/no-cycle': 'error',
      'import/order': [
        'error',
        {
          alphabetize: {
            order: 'asc',
          },
          'newlines-between': 'always',
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'type'],
        },
      ],
      'no-console': 'error',
      // Every security rule with nothing to report is on. Off, with the reason in the
      // secure-every-change skill: object injection and file names (almost all noise),
      // unsafe and built regular expressions and timing (guesses; timing is tested).
      'security/detect-bidi-characters': 'error',
      'security/detect-buffer-noassert': 'error',
      'security/detect-child-process': 'error',
      'security/detect-disable-mustache-escape': 'error',
      'security/detect-eval-with-expression': 'error',
      'security/detect-new-buffer': 'error',
      'security/detect-no-csrf-before-method-override': 'error',
      'security/detect-non-literal-require': 'error',
      'security/detect-pseudoRandomBytes': 'error',
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      complexity: ['error', 12],
      'max-lines': [
        'error',
        {
          max: 500,
          skipBlankLines: true,
          skipComments: true,
        },
      ],
    },
  },
  // Layers import downwards only: views and webview -> services -> infrastructure -> backend -> core.
  // `core`, `sdk` and `headless` also never see the editor. A type import is allowed: it costs the
  // layer below nothing at run time. Review finding M8 (R5): nothing stopped the next upward import.
  {
    files: [
      'src/core/**/*.ts',
      'src/sdk/**/*.ts',
      'src/headless/**/*.ts',
      'src/backend/**/*.ts',
      'src/infrastructure/**/*.ts',
      'src/services/**/*.ts',
    ],
    ignores: [
      // These create the views they register, so they are where a view is wired in. Moving
      // the creation to `extension.ts` is its own change; the list may only get shorter.
      'src/services/features/agents-overview-feature.ts',
      'src/services/features/specifications-feature.ts',
      'src/services/register-chat-participant.ts',
      'src/services/register-plugin-tree.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(?:^|/)(?:views|webview)(?:/|$)',
              allowTypeImports: true,
              message: 'A lower layer must not import views or webview; move what it needs down.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.ts', 'src/sdk/**/*.ts', 'src/headless/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'vscode', message: 'core, sdk and headless never import the editor.' }],
          patterns: [
            {
              regex: '(?:^|/)(?:views|webview)(?:/|$)',
              allowTypeImports: true,
              message: 'A lower layer must not import views or webview; move what it needs down.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/core/runtime/runtime-event-stream.types.ts',
      'src/services/runtime-event-stream-service.types.ts',
    ],
    rules: {
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);
