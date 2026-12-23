// Getting Started walkthrough step bodies (media/walkthrough/*.md). VS Code's
// generic %key% manifest substitution (the same mechanism used for every other
// package.nls string) also resolves a `media.markdown` path, so package.json
// points each step at `%walkthrough.<id>.markdown%` instead of a literal path
// and this table gives each locale its own relative path. The files themselves
// live under media/walkthrough/<locale>/ and are real translations, not copies.
const STEP_FILES = [
  'connect.md',
  'ask.md',
  'agent.md',
  'attach.md',
  'review.md',
  'pull-request.md',
  'extras.md',
  'connect-tools.md',
  'check-changes.md',
];

const LOCALES = ['ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'ja', 'pt', 'ru', 'th', 'zh'];

export const walkthroughMarkdownTranslations = Object.fromEntries(
  LOCALES.map((locale) => [
    locale,
    Object.fromEntries(
      STEP_FILES.map((file) => [
        `media/walkthrough/${file}`,
        `media/walkthrough/${locale}/${file}`,
      ]),
    ),
  ]),
);
