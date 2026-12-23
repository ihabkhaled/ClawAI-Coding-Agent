import * as vscode from 'vscode';

export interface FeatureEntry {
  /** A command contributed by this extension. */
  readonly command: string;
  /** The command's own title, so the list and the palette name a thing the same way. */
  readonly label: string;
}

export interface FeatureGroup {
  readonly heading: string;
  readonly entries: readonly FeatureEntry[];
}

function entry(command: string, label: string): FeatureEntry {
  return { command, label };
}

/**
 * The front door: the commands people look for, grouped by what they want to do.
 * Every label is the exact title of its command in `package.nls.json`, which a
 * test checks, so a rename in one place cannot leave the other behind.
 */
export function featureGroups(): readonly FeatureGroup[] {
  return [
    {
      heading: vscode.l10n.t('Ask'),
      entries: [
        entry('clawAI.openChat', vscode.l10n.t('New Chat')),
        entry('clawAI.askSelection', vscode.l10n.t('Ask About Selection')),
        entry('clawAI.askFile', vscode.l10n.t('Ask About File')),
        entry('clawAI.askWorkspace', vscode.l10n.t('Ask About Workspace')),
        entry('clawAI.askSideQuestion', vscode.l10n.t('Ask a Side Question')),
        entry('clawAI.compareModels', vscode.l10n.t('Compare Models')),
      ],
    },
    {
      heading: vscode.l10n.t('Change'),
      entries: [
        entry('clawAI.generateCode', vscode.l10n.t('Generate Code')),
        entry('clawAI.fixCode', vscode.l10n.t('Fix Selected Code')),
        entry('clawAI.generateTests', vscode.l10n.t('Generate Tests')),
        entry('clawAI.startGoalMode', vscode.l10n.t('Work Until My Checks Pass (Goal Mode)')),
        entry('clawAI.startDebugMode', vscode.l10n.t('Start Debug Mode')),
        entry('clawAI.newSpec', vscode.l10n.t('New Spec')),
        entry('clawAI.resolveMergeConflicts', vscode.l10n.t('Resolve Merge Conflicts')),
        entry('clawAI.writeCommitMessage', vscode.l10n.t('Write Commit Message')),
      ],
    },
    {
      heading: vscode.l10n.t('Review'),
      entries: [
        entry('clawAI.reviewCode', vscode.l10n.t('Review Selected Code')),
        entry('clawAI.reviewMyChanges', vscode.l10n.t('Find Problems in My Git Changes')),
        entry('clawAI.reviewAllChanges', vscode.l10n.t('Show What ClawAI Changed')),
        entry(
          'clawAI.modelTeam.reviewNow',
          vscode.l10n.t('Ask Other Models to Check My Git Changes'),
        ),
        entry('clawAI.reviewPullRequests', vscode.l10n.t('Check Pull Requests Waiting for Me')),
        entry('clawAI.ciWatch.start', vscode.l10n.t('Watch CI and Fix Failures')),
      ],
    },
    {
      heading: vscode.l10n.t('Undo'),
      entries: [
        entry('clawAI.undoLastEdit', vscode.l10n.t("Undo ClawAI's Last Edit (One Step)")),
        entry('clawAI.undoReviewedChanges', vscode.l10n.t("Undo Files from ClawAI's Last Run…")),
        entry('clawAI.restoreCheckpoint', vscode.l10n.t('Restore a Saved Checkpoint…')),
        entry('clawAI.rewindConversation', vscode.l10n.t('Go Back to an Earlier Message…')),
      ],
    },
    {
      heading: vscode.l10n.t('Connect'),
      entries: [
        entry('clawAI.connectPlatform', vscode.l10n.t('Connect a Platform')),
        entry('clawAI.listPlatforms', vscode.l10n.t('Show Connected Platforms')),
        entry('clawAI.startPlatformWorkflow', vscode.l10n.t('Start a Platform Workflow')),
        entry('clawAI.managePlugins', vscode.l10n.t('Manage Plugins')),
        entry('clawAI.importFromOtherAgents', vscode.l10n.t('Import From Other Coding Agents')),
      ],
    },
    {
      heading: vscode.l10n.t('Create'),
      entries: [
        entry(
          'clawAI.createFileFromAnswer',
          vscode.l10n.t('Save Answer or Selection as PDF, Word, Excel…'),
        ),
        entry('clawAI.drawDiagram', vscode.l10n.t('Draw a Diagram of This Folder or File')),
        entry('clawAI.codeMap', vscode.l10n.t('Draw a Code Map')),
        entry('clawAI.createImage', vscode.l10n.t('Create an image with ClawAI')),
        entry('clawAI.createAudio', vscode.l10n.t('Create an audio clip with ClawAI')),
        entry('clawAI.createVideo', vscode.l10n.t('Create a video with ClawAI')),
      ],
    },
    {
      heading: vscode.l10n.t('Automate'),
      entries: [
        entry('clawAI.manageScheduledTasks', vscode.l10n.t('Manage Scheduled Tasks')),
        entry('clawAI.modelTeam.setUp', vscode.l10n.t('Set Up Second-Opinion Models')),
        entry(
          'clawAI.reviewedAutoMode.turnOn',
          vscode.l10n.t('Let Another Model Approve Routine Actions'),
        ),
      ],
    },
    {
      heading: vscode.l10n.t('Settings'),
      entries: [
        entry('clawAI.selectModel', vscode.l10n.t('Select Model')),
        entry('clawAI.initializeWorkspace', vscode.l10n.t('Set Up Project Rules (.clawai)')),
        entry('clawAI.openGlobalRules', vscode.l10n.t('Open Global Rules')),
        entry('clawAI.showUsage', vscode.l10n.t('Show Usage')),
        entry('clawAI.sendFeedback', vscode.l10n.t('Send Feedback')),
      ],
    },
  ];
}
