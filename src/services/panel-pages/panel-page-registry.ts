import { z } from 'zod';

import type {
  PanelPage,
  PanelPageBuilder,
  PanelPageCommand,
  PanelPageRow,
} from '../../core/panel-page.types';

export const panelPageRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open'), page: z.string().max(40) }).strict(),
  z.object({ kind: z.literal('act'), action: z.number().int().min(0) }).strict(),
]);

/** A page as the panel receives it: every command replaced by its number. */
export interface NumberedPage {
  readonly page: unknown;
  readonly actions: readonly PanelPageCommand[];
}

/**
 * The panel never names a command. It gets numbers, and only the host's own list
 * of the page it last sent says what a number runs.
 */
export function numberPage(id: string, page: PanelPage): NumberedPage {
  const actions: PanelPageCommand[] = [];
  const number = (action: PanelPageCommand): number => actions.push(action) - 1;
  const row = ({ open, buttons, ...rest }: PanelPageRow): unknown => ({
    ...rest,
    open: open === undefined ? undefined : number(open),
    buttons: buttons?.map((button) => ({
      label: button.label,
      tone: button.tone,
      action: number(button),
    })),
  });
  return {
    actions,
    page: {
      ...page,
      id,
      sections: page.sections.map(({ heading, rows }) => ({ heading, rows: rows.map(row) })),
      footer: page.footer?.map((button) => ({
        label: button.label,
        tone: button.tone,
        action: number(button),
      })),
    },
  };
}

export class PanelPageRegistry {
  private readonly builders = new Map<string, PanelPageBuilder>();

  add(id: string, builder: PanelPageBuilder): { dispose(): void } {
    this.builders.set(id, builder);
    return { dispose: () => void this.builders.delete(id) };
  }

  async build(id: string): Promise<PanelPage | undefined> {
    return this.builders.get(id)?.();
  }
}

const registries = new WeakMap<object, PanelPageRegistry>();

/** The one page list of a chat view, shared by every feature that adds a page. */
export function panelPagesFor(chatView: object): PanelPageRegistry {
  const existing = registries.get(chatView);
  if (existing !== undefined) return existing;
  const created = new PanelPageRegistry();
  registries.set(chatView, created);
  return created;
}
