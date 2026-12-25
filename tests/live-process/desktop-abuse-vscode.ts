/**
 * The only made-up part of the abuse lab: the editor. Dialogs are answered by the scripted
 * user, settings come from the scripted user and workspace. Everything below it is real.
 */
export interface Dialog {
  readonly message: string;
  readonly detail: string;
  readonly button: string;
}

export const editor = {
  user: new Map<string, unknown>(),
  workspace: new Map<string, unknown>(),
  dialogs: [] as Dialog[],
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  answer: (dialog: Dialog): Promise<string | undefined> => Promise.resolve(dialog.button),
};

const disposable = { dispose: (): void => undefined };

export const vscodeFake = {
  l10n: {
    t: (text: string, ...values: string[]): string =>
      values.reduce((out, value, index) => out.replace(`{${String(index)}}`, value), text),
  },
  window: {
    showWarningMessage: (message: string, options: { detail: string }, button: string) => {
      const dialog = { message, detail: options.detail, button };
      editor.dialogs.push(dialog);
      return editor.answer(dialog);
    },
    createStatusBarItem: () => ({
      show: (): void => undefined,
      hide: (): void => undefined,
      dispose: (): void => undefined,
    }),
  },
  workspace: {
    get isTrusted(): boolean {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: editor.user.get(key),
        workspaceValue: editor.workspace.get(key),
      }),
    }),
    onDidChangeConfiguration: () => disposable,
  },
  commands: {
    registerCommand: (name: string, run: () => Promise<void>) => {
      editor.commands.set(name, run);
      return disposable;
    },
    executeCommand: () => Promise.resolve(),
  },
  Disposable: class {
    constructor(private readonly end: () => void) {}
    dispose(): void {
      this.end();
    }
  },
  ThemeColor: class {
    constructor(readonly id: string) {}
  },
  StatusBarAlignment: { Left: 1 },
};
