import { z } from 'zod';

import { DIAGRAM_FORMATS, diagramFormatOfPath } from './diagram-export';
import { readMermaid } from './diagram-mermaid-reader';
import { parseGraph } from './diagram-model';
import {
  DIAGRAM_FILE_MAX_CHARACTERS,
  DIAGRAM_RENDER_MAX_CHARACTERS,
} from './diagram-tool.constants';

import type { DiagramFormat } from './diagram-export.types';
import type { DiagramGraph } from './diagram-model.types';
import type { DiagramFormatRow, RenderedFile } from './diagram-request.types';

const requestSchema = z.object({
  format: z.string().optional(),
  path: z.string().min(1).max(1_000).optional(),
  diagram: z.unknown().optional(),
  mermaid: z.string().optional(),
});

const EXTENSIONS = DIAGRAM_FORMATS.map((format) => format.extensions[0]).join(', ');
const IDS = DIAGRAM_FORMATS.map((format) => format.id).join(', ');

export function diagramFormatRows(): readonly DiagramFormatRow[] {
  return DIAGRAM_FORMATS.map(({ id, name, extensions }) => ({ format: id, name, extensions }));
}

/** The graph's text in one format, or a refusal when it is larger than a file may be. */
export function renderGraph(graph: DiagramGraph, format: DiagramFormat): RenderedFile {
  const content = format.write(graph);
  if (content.length > DIAGRAM_FILE_MAX_CHARACTERS) {
    throw new Error('The diagram file would be too large. Use fewer nodes or shorter labels.');
  }
  return {
    format,
    content,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    groups: graph.groups.length,
  };
}

function requestedGraph(input: z.infer<typeof requestSchema>): DiagramGraph {
  if ((input.diagram === undefined) === (input.mermaid === undefined)) {
    throw new Error('workspace.diagram needs either "diagram" or "mermaid", not both.');
  }
  return input.mermaid === undefined ? parseGraph(input.diagram) : readMermaid(input.mermaid);
}

function namedFormat(name: string): DiagramFormat {
  const found = DIAGRAM_FORMATS.find((format) => format.id === name);
  if (found === undefined) throw new Error(`Unknown diagram format. Use one of: ${IDS}.`);
  return found;
}

/** `render`: the text of a diagram, small enough to hand back to the model. */
export function renderRequest(args: unknown): RenderedFile {
  const input = requestSchema.parse(args);
  if (input.format === undefined) {
    throw new Error(`workspace.diagram render needs a "format": ${IDS}.`);
  }
  const rendered = renderGraph(requestedGraph(input), namedFormat(input.format));
  if (rendered.content.length > DIAGRAM_RENDER_MAX_CHARACTERS) {
    throw new Error(
      'This diagram is too long to return as text. Use create to write it to a file.',
    );
  }
  return rendered;
}

/** `create`: the file's body and path. The extension decides the format, so the two always match. */
export function createRequest(args: unknown): RenderedFile & { readonly path: string } {
  const input = requestSchema.parse(args);
  if (input.path === undefined) throw new Error('workspace.diagram create needs a "path".');
  const format = diagramFormatOfPath(input.path);
  if (format === undefined) {
    throw new Error(`A diagram file name must end in one of: ${EXTENSIONS}.`);
  }
  if (input.format !== undefined && namedFormat(input.format) !== format) {
    throw new Error(`"${input.path}" is a ${format.name} file name, not ${input.format}.`);
  }
  return { ...renderGraph(requestedGraph(input), format), path: input.path };
}
