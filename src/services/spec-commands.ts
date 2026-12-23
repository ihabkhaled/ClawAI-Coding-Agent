import * as vscode from 'vscode';
import { z } from 'zod';

import { nextSpecStep } from '../core/spec-document';
import { SPEC_REQUEST_MAX_CHARACTERS, SPEC_STEPS } from '../core/spec-document.constants';

import { chooseSpecIssue } from './spec-issue-source';
import { specOutcomeMessage, specStepLabel } from './spec-messages';

import type { SpecStep } from '../core/spec-document.types';
import type { SpecFiles } from './spec-files';
import type { SpecService } from './spec-service';
import type { SpecKey, SpecOutcome, SpecOverview } from './spec-service.types';

/** What a row of the Specs view hands a command: which spec, and which file or task. */
interface SpecTarget {
  readonly key: SpecKey;
  readonly target: { readonly step?: SpecStep | undefined; readonly task?: number | undefined };
}

const targetSchema = z.object({
  key: z.object({ folderKey: z.string(), name: z.string() }),
  target: z.object({ step: z.enum(SPEC_STEPS).optional(), task: z.number().int().optional() }),
});

function asTarget(argument: unknown): SpecTarget | undefined {
  const parsed = targetSchema.safeParse(argument);
  return parsed.success ? parsed.data : undefined;
}

/** One word of the title is enough: the folder name is made from the first words. */
const TITLE_CHARACTERS = 80;

function firstLine(text: string): string {
  return (text.split('\n')[0] ?? '').trim().slice(0, TITLE_CHARACTERS);
}

/** What the user chooses in the Specs view and the palette, in order. Each method is one command. */
export class SpecCommands {
  constructor(
    private readonly service: SpecService,
    private readonly files: SpecFiles,
  ) {}

  async newSpec(): Promise<void> {
    const idea = await vscode.window.showInputBox({
      title: vscode.l10n.t('New spec'),
      prompt: vscode.l10n.t(
        'What do you want? A few words are enough. ClawAI marks what it assumes.',
      ),
      ignoreFocusOut: true,
      validateInput: (value) =>
        value.length > SPEC_REQUEST_MAX_CHARACTERS
          ? vscode.l10n.t('That is too long. Keep the idea short and add detail later.')
          : undefined,
    });
    const text = idea?.trim() ?? '';
    if (text === '') return;
    await this.run(vscode.l10n.t('Writing the requirements…'), (signal) =>
      this.service.create(firstLine(text), { kind: 'idea', text }, signal),
    );
  }

  async newSpecFromIssue(): Promise<void> {
    const folderKey = this.files.folderKey();
    if (folderKey === undefined) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('Open a workspace before running ClawAI.'),
      );
      return;
    }
    const issue = await chooseSpecIssue(this.files.rootPath(folderKey));
    if (issue === undefined) return;
    await this.run(vscode.l10n.t('Writing the requirements…'), (signal) =>
      this.service.create(
        `issue ${String(issue.number)} ${issue.title}`,
        { kind: 'issue', text: issue.text },
        signal,
      ),
    );
  }

  /** Goes on from where the spec stands: write the missing file, ask for approval, or run a task. */
  async nextStep(argument: unknown): Promise<void> {
    const key = await this.choose(argument);
    if (key === undefined) return;
    const overview = await this.service.look(key);
    const step = nextSpecStep(overview.states);
    if (step === undefined) {
      await this.runTask(argument);
      return;
    }
    const state = overview.states[step];
    if (state === 'draft') {
      await this.review(key, step);
      return;
    }
    if (state === 'outdated' && !(await this.confirmRewrite(step))) return;
    await this.run(vscode.l10n.t('Writing {0}…', specStepLabel(step)), (signal) =>
      this.service.draft(key, step, {}, signal),
    );
  }

  async reviseStep(argument: unknown): Promise<void> {
    const key = await this.choose(argument);
    const step = asTarget(argument)?.target.step;
    if (key === undefined || step === undefined) return;
    await this.revise(key, step);
  }

  async approveStep(argument: unknown): Promise<void> {
    const key = await this.choose(argument);
    const step = asTarget(argument)?.target.step;
    if (key === undefined || step === undefined) return;
    await this.review(key, step);
  }

  async runTask(argument: unknown): Promise<void> {
    const key = await this.choose(argument);
    if (key === undefined) return;
    const number = asTarget(argument)?.target.task;
    await this.run(vscode.l10n.t('Running the next task…'), (signal) =>
      this.service.runTask(key, number, signal),
    );
  }

  async runAll(argument: unknown): Promise<void> {
    const key = await this.choose(argument);
    if (key === undefined) return;
    await this.run(vscode.l10n.t('Running the open tasks…'), (signal) =>
      this.service.runAll(key, signal),
    );
  }

  async confirmTask(argument: unknown): Promise<void> {
    const number = asTarget(argument)?.target.task;
    const key = asTarget(argument)?.key;
    if (key === undefined || number === undefined) return;
    const done = vscode.l10n.t('Mark as done');
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t('Mark this task as done without a passing check? The file will say so.'),
      { modal: true },
      done,
    );
    if (choice !== done) return;
    await this.run(vscode.l10n.t('Marking the task…'), (signal) =>
      this.service.confirmTask(key, number, signal),
    );
  }

  async openFile(argument: unknown, line: unknown): Promise<void> {
    const row = asTarget(argument);
    if (row?.target.step === undefined) return;
    await this.files.show(row.key, row.target.step, typeof line === 'number' ? line : undefined);
  }

  /** Shows the file, then approves exactly the text that is on disk when the user says yes. */
  private async review(key: SpecKey, step: SpecStep): Promise<void> {
    await this.files.show(key, step);
    const approve = vscode.l10n.t('Approve');
    const change = vscode.l10n.t('Ask for changes');
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t('Read {0}, edit it if you like, then approve it.', specStepLabel(step)),
      { modal: true },
      approve,
      change,
    );
    if (choice === change) {
      await this.revise(key, step);
      return;
    }
    if (choice !== approve) return;
    await this.files.save(key);
    const revision = await this.service.revision(key, step);
    if (revision === undefined) return;
    await this.report(await this.service.approve(key, step, revision));
  }

  private async revise(key: SpecKey, step: SpecStep): Promise<void> {
    const change = await vscode.window.showInputBox({
      title: vscode.l10n.t('Ask for changes to {0}', specStepLabel(step)),
      prompt: vscode.l10n.t('What should be different?'),
      ignoreFocusOut: true,
    });
    const text = change?.trim() ?? '';
    if (text === '') return;
    await this.run(vscode.l10n.t('Writing {0}…', specStepLabel(step)), (signal) =>
      this.service.draft(key, step, { change: text }, signal),
    );
  }

  private async confirmRewrite(step: SpecStep): Promise<boolean> {
    const write = vscode.l10n.t('Write it again');
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t(
        'An earlier file changed, so {0} is out of date. Write it again?',
        specStepLabel(step),
      ),
      { modal: true },
      write,
    );
    return choice === write;
  }

  private async choose(argument: unknown): Promise<SpecKey | undefined> {
    const known = asTarget(argument)?.key;
    if (known !== undefined) return known;
    const rows = (await this.service.overview()).filter(
      (row): row is SpecOverview => !('unreadable' in row),
    );
    if (rows.length <= 1) {
      if (rows[0] === undefined) {
        await vscode.window.showInformationMessage(
          vscode.l10n.t('There is no spec yet. Start one with "New spec".'),
        );
      }
      return rows[0]?.key;
    }
    const picked = await vscode.window.showQuickPick(
      rows.map((row) => ({ label: row.key.name, key: row.key })),
      { placeHolder: vscode.l10n.t('Choose a spec') },
    );
    return picked?.key;
  }

  /** A run the user can stop. Its outcome is told once, and the next step is offered when there is one. */
  private async run(
    title: string,
    work: (signal: AbortSignal) => Promise<SpecOutcome>,
  ): Promise<void> {
    const outcome = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title, cancellable: true },
      (_progress, token) => {
        const controller = new AbortController();
        const subscription = token.onCancellationRequested(() => {
          controller.abort();
        });
        return work(controller.signal).finally(() => {
          subscription.dispose();
        });
      },
    );
    await this.report(outcome);
  }

  private async report(outcome: SpecOutcome): Promise<void> {
    const message = specOutcomeMessage(outcome);
    if (message === undefined) return;
    if (message.severity === 'warning') {
      await vscode.window.showWarningMessage(message.text);
      return;
    }
    const nextLabel = vscode.l10n.t('Next step');
    const next = message.next === true && outcome.key !== undefined ? nextLabel : undefined;
    const choice = await (next === undefined
      ? vscode.window.showInformationMessage(message.text)
      : vscode.window.showInformationMessage(message.text, next));
    if (choice === nextLabel && outcome.key !== undefined) {
      await this.nextStep({ key: outcome.key, target: {} });
    }
  }
}
