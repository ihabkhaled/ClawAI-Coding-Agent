import { BUILDING_WORKFLOWS } from './platform-workflow-recipes-build';
import { PLANNING_WORKFLOWS } from './platform-workflow-recipes-plan';

import type { WorkflowRecipe } from './platform-workflow.types';

/** Every ready-made job, in the order the picker shows them. */
export const PLATFORM_WORKFLOWS: readonly WorkflowRecipe[] = [
  ...PLANNING_WORKFLOWS,
  ...BUILDING_WORKFLOWS,
];
