/** What a button or a row of a panel page runs. Kept on the host; the panel only sees a number. */
export interface PanelPageCommand {
  readonly command: string;
  readonly args?: readonly unknown[];
  /** True when the command takes the user somewhere else, so the page closes. */
  readonly leaves?: boolean;
}

export interface PanelPageButton extends PanelPageCommand {
  readonly label: string;
  readonly tone?: 'primary' | 'danger';
}

export interface PanelPageRow {
  readonly title: string;
  readonly detail?: string | undefined;
  readonly value?: string | undefined;
  /** A coloured dot: ok, warn, bad, info or off. */
  readonly mark?: 'ok' | 'warn' | 'bad' | 'info' | 'off' | undefined;
  readonly indent?: number | undefined;
  readonly open?: PanelPageCommand | undefined;
  readonly buttons?: readonly PanelPageButton[] | undefined;
}

export interface PanelPageSection {
  readonly heading?: string | undefined;
  readonly rows: readonly PanelPageRow[];
}

export interface PanelPage {
  readonly title: string;
  readonly sub?: string | undefined;
  /** The placeholder of a box that filters the rows; absent for a page without one. */
  readonly search?: string | undefined;
  readonly sections: readonly PanelPageSection[];
  readonly note?: string | undefined;
  readonly footer?: readonly PanelPageButton[] | undefined;
}

export type PanelPageBuilder = () => PanelPage | Promise<PanelPage>;
