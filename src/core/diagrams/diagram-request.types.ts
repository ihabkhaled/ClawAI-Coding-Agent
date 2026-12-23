import type { DiagramFormat } from './diagram-export.types';

/** A finished file body and what is in it. */
export interface RenderedFile {
  readonly format: DiagramFormat;
  readonly content: string;
  readonly nodes: number;
  readonly edges: number;
  readonly groups: number;
}

export interface DiagramFormatRow {
  readonly format: string;
  readonly name: string;
  readonly extensions: readonly string[];
}
