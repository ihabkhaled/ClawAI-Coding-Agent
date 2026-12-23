import * as vscode from 'vscode';

import { InlineCompletionController } from '../inline-completion-controller';
import { INLINE_SELECT_MODEL_COMMAND, INLINE_TOGGLE_COMMAND } from '../inline-completion.constants';

import type { RegisterFeature } from '../feature-host.types';

/** Experimental inline Tab completion; off until the user turns it on in user settings. */
export const registerInlineCompletion: RegisterFeature = (host) => {
  const controller = new InlineCompletionController(host);
  return [
    controller,
    vscode.commands.registerCommand(INLINE_SELECT_MODEL_COMMAND, () => controller.selectModel()),
    vscode.commands.registerCommand(INLINE_TOGGLE_COMMAND, () => controller.togglePause()),
  ];
};
