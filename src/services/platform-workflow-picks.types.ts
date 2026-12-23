import type { WorkflowRecipe } from '../core/platforms/workflows/platform-workflow.types';
import type * as vscode from 'vscode';

export interface RecipeItem extends vscode.QuickPickItem {
  readonly recipe: WorkflowRecipe;
}

export type SlotAction =
  | { readonly kind: 'use'; readonly server: string }
  | { readonly kind: 'connect'; readonly id: string; readonly name: string }
  | { readonly kind: 'refused'; readonly name: string }
  | { readonly kind: 'skip' };

export interface SlotItem extends vscode.QuickPickItem {
  readonly action: SlotAction;
}
