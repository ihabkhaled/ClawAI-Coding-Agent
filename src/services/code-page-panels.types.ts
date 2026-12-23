import type { CodePage } from '../core/code-page.types';
import type * as vscode from 'vscode';

export interface CodePageTarget {
  readonly uri: vscode.Uri;
  /** 1-based. */
  readonly line: number;
}

export interface CodePageAction {
  readonly label: string;
  readonly run: () => Promise<void>;
}

export interface CodePageContent {
  readonly page: Omit<CodePage, 'actions'>;
  /** What a link's `index` stands for. Built by us from checked places. */
  readonly targets: readonly CodePageTarget[];
  readonly actions: readonly CodePageAction[];
}
