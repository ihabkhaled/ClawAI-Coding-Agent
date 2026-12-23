import type { DiagramGraph } from './diagram-model.types';

export type DiagramFormatId =
  'd2' | 'drawio' | 'excalidraw' | 'graphviz' | 'mermaid' | 'plantuml' | 'structurizr' | 'svg';

export interface DiagramFormat {
  readonly id: DiagramFormatId;
  /** The product's own name; not translated. */
  readonly name: string;
  /** The first one is what a new file gets. */
  readonly extensions: readonly [string, ...string[]];
  readonly write: (graph: DiagramGraph) => string;
}
