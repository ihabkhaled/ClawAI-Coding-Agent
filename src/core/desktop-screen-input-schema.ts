import {
  DESKTOP_DISPLAY,
  DESKTOP_KEY_COMBOS,
  DESKTOP_MAX_EDGE,
  DESKTOP_MAX_TREE_DEPTH,
  DESKTOP_MAX_TREE_NODES,
  DESKTOP_MIN_EDGE,
  DESKTOP_TEXT_CHARACTERS,
} from './desktop-screen.constants';

import type { RuntimeJsonObject } from './runtime/runtime-tool-contracts';

const pixel = { type: 'integer', minimum: 0, maximum: DESKTOP_MAX_EDGE } as const;
const notches = { type: 'integer', minimum: -20, maximum: 20 } as const;
const name = { type: 'string', minLength: 2, maxLength: 20 } as const;

/** What the model is told. `parseDesktopOperation` is what enforces it, per operation. */
export const desktopScreenInputSchema: RuntimeJsonObject = {
  type: 'object',
  additionalProperties: false,
  required: [],
  properties: {
    frame: {
      ...name,
      description: 'The frame id of the latest screenshot, windows or tree result.',
    },
    x: pixel,
    y: pixel,
    fromX: pixel,
    fromY: pixel,
    toX: pixel,
    toY: pixel,
    dx: notches,
    dy: notches,
    windowId: name,
    button: { type: 'string', enum: ['left', 'right', 'middle'] },
    count: { type: 'integer', minimum: 1, maximum: 2 },
    text: { type: 'string', minLength: 1, maxLength: DESKTOP_TEXT_CHARACTERS },
    delayMs: { type: 'integer', minimum: 5, maximum: 100 },
    combo: { type: 'string', enum: [...DESKTOP_KEY_COMBOS] },
    repeat: { type: 'integer', minimum: 1, maximum: 10 },
    maxEdge: { type: 'integer', minimum: DESKTOP_MIN_EDGE, maximum: DESKTOP_MAX_EDGE },
    maxNodes: { type: 'integer', minimum: 1, maximum: DESKTOP_MAX_TREE_NODES },
    maxDepth: { type: 'integer', minimum: 1, maximum: DESKTOP_MAX_TREE_DEPTH },
    ms: { type: 'integer', minimum: 100, maximum: 10_000 },
    region: {
      type: 'object',
      additionalProperties: false,
      required: ['x', 'y', 'w', 'h'],
      properties: {
        x: { type: 'integer', minimum: 0, maximum: DESKTOP_DISPLAY.width },
        y: { type: 'integer', minimum: 0, maximum: DESKTOP_DISPLAY.height },
        w: { type: 'integer', minimum: 1, maximum: DESKTOP_DISPLAY.width },
        h: { type: 'integer', minimum: 1, maximum: DESKTOP_DISPLAY.height },
      },
    },
  },
};
