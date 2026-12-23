import type { GraphArrow, GraphDirection, GraphLine, GraphShape } from './diagram-model.types';

export const GRAPH_MAX_NODES = 150;
export const GRAPH_MAX_EDGES = 300;
export const GRAPH_MAX_GROUPS = 30;
export const GRAPH_MAX_ID_CHARACTERS = 200;
export const GRAPH_MAX_LABEL_CHARACTERS = 300;
export const GRAPH_MAX_LABEL_LINES = 12;
export const GRAPH_DEFAULT_TITLE = 'Diagram';

export const GRAPH_SHAPES = [
  'rectangle',
  'rounded',
  'ellipse',
  'diamond',
  'cylinder',
  'hexagon',
] as const satisfies readonly GraphShape[];
export const GRAPH_LINES = ['solid', 'dashed', 'thick'] as const satisfies readonly GraphLine[];
export const GRAPH_ARROWS = ['end', 'both', 'none'] as const satisfies readonly GraphArrow[];
export const GRAPH_DIRECTIONS = ['down', 'right'] as const satisfies readonly GraphDirection[];
