import type { RuntimeJsonObject } from '../runtime/runtime-tool-contracts';

/** One tool, the same in the editor, the CLI and the SDK. */
export const DIAGRAM_TOOL_NAME = 'workspace.diagram';

/** `render` hands the text back to the model; a longer file has to be created instead. */
export const DIAGRAM_RENDER_MAX_CHARACTERS = 60_000;
/** The reviewed edit path takes files up to 1,000,000 characters. */
export const DIAGRAM_FILE_MAX_CHARACTERS = 1_000_000;

export const DIAGRAM_TOOL_DESCRIPTION =
  'Make a diagram file locally for draw.io, Excalidraw, Mermaid, PlantUML, Graphviz, D2, SVG or ' +
  'Structurizr. formats {}: ids and file extensions. render {format, diagram|mermaid}: returns the text. ' +
  'create {path, diagram|mermaid}: writes a new file, format from its extension; never overwrites. ' +
  'diagram: {title?, direction?: down|right, nodes: [{id, label?, shape?: ' +
  'rectangle|rounded|ellipse|diamond|cylinder|hexagon, group?}], edges?: [{from, to, label?, ' +
  'line?: solid|dashed|thick, arrow?: end|both|none}], groups?: [{id, label?}]}. ' +
  'mermaid: a flowchart to convert instead. Positions are worked out for you.';

export const DIAGRAM_TOOL_INPUT_SCHEMA: RuntimeJsonObject = {
  type: 'object',
  additionalProperties: false,
  properties: {
    format: { type: 'string', maxLength: 20 },
    path: { type: 'string', maxLength: 1_000 },
    diagram: { type: 'object', additionalProperties: true },
    mermaid: { type: 'string', maxLength: 8_000 },
    rootKey: { type: 'string', maxLength: 100 },
  },
};
