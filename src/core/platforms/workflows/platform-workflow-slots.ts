import { WORKFLOW_GROUPS } from './platform-workflow.constants';

import type { PlatformEntry } from '../platform-catalog.types';
import type { WorkflowSlot } from './platform-workflow.types';

/** The catalogue rows that can fill a slot: the named ones first, then the rest of the categories. */
export function platformsForSlot(
  slot: WorkflowSlot,
  catalog: readonly PlatformEntry[],
): readonly PlatformEntry[] {
  const { ids, categories } = WORKFLOW_GROUPS[slot.group];
  const named = ids.flatMap((id) => catalog.filter((entry) => entry.id === id));
  const others = catalog.filter(
    ({ id, category }) => categories.includes(category) && !ids.includes(id),
  );
  return [...named, ...others];
}
