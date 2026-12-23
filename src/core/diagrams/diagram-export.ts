import { writeDrawio } from './diagram-write-drawio';
import { writeExcalidraw } from './diagram-write-excalidraw';
import { writeSvg } from './diagram-write-svg';
import {
  writeD2,
  writeGraphviz,
  writeMermaid,
  writePlantUml,
  writeStructurizr,
} from './diagram-write-text';

import type { DiagramFormat } from './diagram-export.types';

export const DIAGRAM_FORMATS: readonly DiagramFormat[] = [
  { id: 'drawio', name: 'draw.io (diagrams.net)', extensions: ['.drawio'], write: writeDrawio },
  { id: 'excalidraw', name: 'Excalidraw', extensions: ['.excalidraw'], write: writeExcalidraw },
  { id: 'mermaid', name: 'Mermaid', extensions: ['.mmd', '.mermaid'], write: writeMermaid },
  {
    id: 'plantuml',
    name: 'PlantUML',
    extensions: ['.puml', '.plantuml'],
    write: writePlantUml,
  },
  { id: 'graphviz', name: 'Graphviz', extensions: ['.dot', '.gv'], write: writeGraphviz },
  { id: 'd2', name: 'D2', extensions: ['.d2'], write: writeD2 },
  { id: 'svg', name: 'SVG', extensions: ['.svg'], write: writeSvg },
  { id: 'structurizr', name: 'Structurizr DSL', extensions: ['.dsl'], write: writeStructurizr },
];

/** The format a file name stands for, or undefined when no format uses that extension. */
export function diagramFormatOfPath(path: string): DiagramFormat | undefined {
  const lower = path.toLowerCase();
  return DIAGRAM_FORMATS.find((format) =>
    format.extensions.some((extension) => lower.endsWith(extension)),
  );
}
