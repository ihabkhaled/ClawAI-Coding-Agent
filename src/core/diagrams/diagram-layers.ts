import {
  LAYOUT_ITEM_GAP,
  LAYOUT_MAX_PER_ROW,
  LAYOUT_ORDER_SWEEPS,
  LAYOUT_ROW_GAP,
} from './diagram-layout.constants';

import type { DiagramPoint } from '../diagram.types';
import type { LayeredItems, LayerItem, LayerLink } from './diagram-layout.types';
import type { GraphDirection } from './diagram-model.types';

type Neighbours = ReadonlyMap<string, readonly string[]>;

function neighbours(
  items: readonly LayerItem[],
  links: readonly LayerLink[],
  side: 'from' | 'to',
): Neighbours {
  const other = side === 'from' ? 'to' : 'from';
  const found = new Map<string, string[]>(items.map((item) => [item.id, []]));
  for (const link of links) found.get(link[side])?.push(link[other]);
  return found;
}

/** The links without the ones that close a cycle, so the rest can be ranked. */
function acyclic(items: readonly LayerItem[], links: readonly LayerLink[]): readonly LayerLink[] {
  const following = neighbours(items, links, 'from');
  const state = new Map<string, 'done' | 'open'>();
  const closing = new Set<string>();
  const visit = (id: string): void => {
    state.set(id, 'open');
    for (const next of following.get(id) ?? []) {
      if (state.get(next) === 'open') closing.add(`${id} ${next}`);
      else if (!state.has(next)) visit(next);
    }
    state.set(id, 'done');
  };
  for (const { id } of items) if (!state.has(id)) visit(id);
  return links.filter((link) => !closing.has(`${link.from} ${link.to}`));
}

/** Each item's rank: one more than the furthest item that points at it. */
function ranks(items: readonly LayerItem[], links: readonly LayerLink[]): Map<string, number> {
  const before = neighbours(items, links, 'to');
  const found = new Map<string, number>();
  const rankOf = (id: string): number => {
    const seen = found.get(id);
    if (seen !== undefined) return seen;
    const rank = Math.max(-1, ...(before.get(id) ?? []).map(rankOf)) + 1;
    found.set(id, rank);
    return rank;
  };
  for (const { id } of items) rankOf(id);
  return found;
}

function rowsOf(items: readonly LayerItem[], links: readonly LayerLink[]): LayerItem[][] {
  const rank = ranks(items, acyclic(items, links));
  const rows: LayerItem[][] = [];
  for (const item of items) (rows[rank.get(item.id) ?? 0] ??= []).push(item);
  return rows;
}

/** Moves each item towards the middle of its neighbours in the row next to it, a few times. */
function ordered(rows: LayerItem[][], links: readonly LayerLink[]): LayerItem[][] {
  const items = rows.flat();
  const before = neighbours(items, links, 'to');
  const after = neighbours(items, links, 'from');
  let current = rows;
  for (let sweep = 0; sweep < LAYOUT_ORDER_SWEEPS; sweep += 1) {
    const place = new Map(
      current.flatMap((row) => row.map((item, index) => [item.id, index / row.length] as const)),
    );
    const near = sweep % 2 === 0 ? before : after;
    const target = (id: string): number => {
      const others = near.get(id) ?? [];
      if (others.length === 0) return place.get(id) ?? 0;
      return others.reduce((sum, other) => sum + (place.get(other) ?? 0), 0) / others.length;
    };
    current = current.map((row) => [...row].sort((a, b) => target(a.id) - target(b.id)));
  }
  return current;
}

function broken(row: readonly LayerItem[]): LayerItem[][] {
  const rows: LayerItem[][] = [];
  for (let start = 0; start < row.length; start += LAYOUT_MAX_PER_ROW) {
    rows.push(row.slice(start, start + LAYOUT_MAX_PER_ROW));
  }
  return rows;
}

/**
 * Places boxes in rows that follow the links: `down` stacks the rows, `right` sets them side by
 * side. Boxes never overlap. Links that jump a row may pass over a box; nothing is routed around.
 */
export function layerItems(
  items: readonly LayerItem[],
  allLinks: readonly LayerLink[],
  direction: GraphDirection,
): LayeredItems {
  const links = allLinks.filter((link) => link.from !== link.to);
  const rows = ordered(rowsOf(items, links), links).flatMap(broken);
  const down = direction === 'down';
  const along = (item: LayerItem): number => (down ? item.width : item.height);
  const deep = (item: LayerItem): number => (down ? item.height : item.width);
  const lengths = rows.map(
    (row) => row.reduce((sum, item) => sum + along(item), 0) + LAYOUT_ITEM_GAP * (row.length - 1),
  );
  const longest = Math.max(0, ...lengths);
  const corners = new Map<string, DiagramPoint>();
  let depth = 0;
  for (const [index, row] of rows.entries()) {
    const rowDepth = Math.max(0, ...row.map(deep));
    let position = (longest - (lengths[index] ?? 0)) / 2;
    for (const item of row) {
      const offset = depth + (rowDepth - deep(item)) / 2;
      corners.set(item.id, down ? { x: position, y: offset } : { x: offset, y: position });
      position += along(item) + LAYOUT_ITEM_GAP;
    }
    depth += rowDepth + LAYOUT_ROW_GAP;
  }
  const total = Math.max(0, depth - LAYOUT_ROW_GAP);
  return {
    corners,
    width: down ? longest : total,
    height: down ? total : longest,
  };
}
