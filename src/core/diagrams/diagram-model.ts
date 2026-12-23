import { z } from 'zod';

import {
  GRAPH_ARROWS,
  GRAPH_DEFAULT_TITLE,
  GRAPH_DIRECTIONS,
  GRAPH_LINES,
  GRAPH_MAX_EDGES,
  GRAPH_MAX_GROUPS,
  GRAPH_MAX_ID_CHARACTERS,
  GRAPH_MAX_LABEL_CHARACTERS,
  GRAPH_MAX_LABEL_LINES,
  GRAPH_MAX_NODES,
  GRAPH_SHAPES,
} from './diagram-model.constants';

import type { DiagramGraph, GraphNode } from './diagram-model.types';

const idSchema = z.string().min(1).max(GRAPH_MAX_ID_CHARACTERS);
const labelSchema = z.string().max(GRAPH_MAX_LABEL_CHARACTERS);

const graphInputSchema = z
  .object({
    title: labelSchema.optional(),
    direction: z.enum(GRAPH_DIRECTIONS).default('down'),
    nodes: z
      .array(
        z
          .object({
            id: idSchema,
            label: labelSchema.optional(),
            shape: z.enum(GRAPH_SHAPES).default('rectangle'),
            group: idSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(GRAPH_MAX_NODES),
    edges: z
      .array(
        z
          .object({
            from: idSchema,
            to: idSchema,
            label: labelSchema.optional(),
            line: z.enum(GRAPH_LINES).default('solid'),
            arrow: z.enum(GRAPH_ARROWS).default('end'),
          })
          .strict(),
      )
      .max(GRAPH_MAX_EDGES)
      .default([]),
    groups: z
      .array(z.object({ id: idSchema, label: labelSchema.optional() }).strict())
      .max(GRAPH_MAX_GROUPS)
      .default([]),
  })
  .strict();

/**
 * Text a person can see: controls, bidirectional overrides, lone surrogates and XML's forbidden
 * characters are gone (the two joiners Persian, Hindi and emoji need stay), and each line is trimmed.
 * Not escaped; the writers do that.
 */
export function cleanLabel(value: string): string {
  return value
    .replace(/\r\n?/gu, '\n')
    .replace(/[^\P{C}\n\u200C\u200D]/gu, ' ')
    .split('\n')
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter((line) => line !== '')
    .slice(0, GRAPH_MAX_LABEL_LINES)
    .join('\n');
}

/** The label as one line, for a place that cannot hold a line break. */
export function singleLine(value: string): string {
  return value.replaceAll('\n', ' ');
}

/** Our id for each caller id, in the order given. Throws on a repeated one. */
function numbered(
  items: readonly { readonly id: string }[],
  prefix: string,
  kind: string,
): ReadonlyMap<string, string> {
  const ids = new Map<string, string>();
  for (const { id } of items) {
    if (ids.has(id)) throw new Error(`Invalid diagram: two ${kind}s have the id "${id}".`);
    ids.set(id, `${prefix}${String(ids.size + 1)}`);
  }
  return ids;
}

function known(ids: ReadonlyMap<string, string>, id: string, kind: string): string {
  const found = ids.get(id);
  if (found === undefined) throw new Error(`Invalid diagram: there is no ${kind} "${id}".`);
  return found;
}

/** The first problem in words, with where it is. */
function schemaProblem(error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue?.path.map(String).join('.') ?? '';
  return `Invalid diagram: ${where === '' ? '' : `${where}: `}${issue?.message ?? 'wrong shape'}`;
}

/**
 * Validates untrusted input (a model's answer, a tool call) into the one graph the writers take.
 * Every id is replaced by ours, so nothing the caller wrote can reach a file unescaped.
 */
export function parseGraph(input: unknown): DiagramGraph {
  const parsed = graphInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(schemaProblem(parsed.error));
  const { data } = parsed;
  const nodeIds = numbered(data.nodes, 'n', 'node');
  const groupIds = numbered(data.groups, 'g', 'group');
  const nodes = data.nodes.map((node): GraphNode => ({
    id: known(nodeIds, node.id, 'node'),
    label: cleanLabel(node.label ?? '') || cleanLabel(node.id) || '?',
    shape: node.shape,
    ...(node.group === undefined ? {} : { group: known(groupIds, node.group, 'group') }),
  }));
  const used = new Set(nodes.map((node) => node.group));
  return {
    title: singleLine(cleanLabel(data.title ?? '')) || GRAPH_DEFAULT_TITLE,
    direction: data.direction,
    nodes,
    edges: data.edges.map((edge) => ({
      from: known(nodeIds, edge.from, 'node'),
      to: known(nodeIds, edge.to, 'node'),
      label: cleanLabel(edge.label ?? ''),
      line: edge.line,
      arrow: edge.arrow,
    })),
    groups: data.groups
      .map((group) => ({
        id: known(groupIds, group.id, 'group'),
        label: cleanLabel(group.label ?? '') || cleanLabel(group.id) || '?',
      }))
      .filter((group) => used.has(group.id)),
  };
}
