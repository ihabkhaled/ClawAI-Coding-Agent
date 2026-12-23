import { z } from 'zod';

import {
  DESKTOP_DEFAULT_EDGE,
  DESKTOP_DISPLAY,
  DESKTOP_KEY_COMBOS,
  DESKTOP_MAX_EDGE,
  DESKTOP_MAX_TREE_DEPTH,
  DESKTOP_MAX_TREE_NODES,
  DESKTOP_MAX_WINDOWS,
  DESKTOP_MIN_EDGE,
  DESKTOP_RULES,
  DESKTOP_TEXT_CHARACTERS,
} from './desktop-screen.constants';

const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'] as const;
/** The driver is not trusted either: what it says is bounded before anything reads it. */
const RAW_LABEL_CHARACTERS = 2_000;

const windowId = z.string().regex(/^w[0-9]{1,10}$/u);
const frame = z.string().regex(/^frame-[0-9]{1,6}$/u);
const pixel = z.number().int().min(0).max(DESKTOP_MAX_EDGE);
const notches = z.number().int().min(-20).max(20);
const region = z
  .object({
    x: z
      .number()
      .int()
      .min(0)
      .max(DESKTOP_DISPLAY.width - 1),
    y: z
      .number()
      .int()
      .min(0)
      .max(DESKTOP_DISPLAY.height - 1),
    w: z.number().int().min(1).max(DESKTOP_DISPLAY.width),
    h: z.number().int().min(1).max(DESKTOP_DISPLAY.height),
  })
  .strict()
  .refine(
    ({ x, y, w, h }) => x + w <= DESKTOP_DISPLAY.width && y + h <= DESKTOP_DISPLAY.height,
    'The region leaves the screen',
  );

export const desktopOperationSchema = z.discriminatedUnion('operation', [
  z
    .object({
      operation: z.literal('screenshot'),
      region: region.optional(),
      maxEdge: z
        .number()
        .int()
        .min(DESKTOP_MIN_EDGE)
        .max(DESKTOP_MAX_EDGE)
        .default(DESKTOP_DEFAULT_EDGE),
    })
    .strict(),
  z.object({ operation: z.literal('windows') }).strict(),
  z.object({ operation: z.literal('focus'), windowId }).strict(),
  z.object({ operation: z.literal('move'), frame, x: pixel, y: pixel }).strict(),
  z
    .object({
      operation: z.literal('click'),
      frame,
      x: pixel,
      y: pixel,
      button: z.enum(['left', 'right', 'middle']).default('left'),
      count: z.number().int().min(1).max(2).default(1),
    })
    .strict(),
  z
    .object({
      operation: z.literal('drag'),
      frame,
      fromX: pixel,
      fromY: pixel,
      toX: pixel,
      toY: pixel,
    })
    .strict(),
  z
    .object({
      operation: z.literal('type'),
      text: z.string().min(1).max(DESKTOP_TEXT_CHARACTERS),
      delayMs: z.number().int().min(5).max(100).default(12),
    })
    .strict(),
  z
    .object({
      operation: z.literal('key'),
      combo: z.string().refine((value) => DESKTOP_KEY_COMBOS.has(value), 'Key is not allowed'),
      repeat: z.number().int().min(1).max(10).default(1),
    })
    .strict(),
  z
    .object({
      operation: z.literal('scroll'),
      frame,
      x: pixel,
      y: pixel,
      dx: notches.default(0),
      dy: notches.default(0),
    })
    .strict(),
  z
    .object({
      operation: z.literal('tree'),
      windowId,
      maxNodes: z.number().int().min(1).max(DESKTOP_MAX_TREE_NODES).default(200),
      maxDepth: z.number().int().min(1).max(DESKTOP_MAX_TREE_DEPTH).default(6),
    })
    .strict(),
  z.object({ operation: z.literal('wait'), ms: z.number().int().min(100).max(10_000) }).strict(),
  z.object({ operation: z.literal('stop') }).strict(),
]);

export type DesktopOperation = z.infer<typeof desktopOperationSchema>;
export type DesktopOperationOf<Name extends DesktopOperation['operation']> = Extract<
  DesktopOperation,
  { operation: Name }
>;

/**
 * The model's call as a typed operation, or undefined. The operation name comes from
 * the invocation the policy judged, so a second one inside the arguments is refused.
 */
export function parseDesktopOperation(
  operation: string,
  candidate: Readonly<Record<string, unknown>>,
): DesktopOperation | undefined {
  const refused = [...PROTOTYPE_KEYS, 'operation'].some((key) => Object.hasOwn(candidate, key));
  if (refused) return undefined;
  const parsed = desktopOperationSchema.safeParse({ ...candidate, operation });
  return parsed.success ? parsed.data : undefined;
}

const label = z.string().max(RAW_LABEL_CHARACTERS);
const coordinate = z.number().int().min(-100_000).max(100_000);
const bounds = { x: coordinate, y: coordinate, w: coordinate, h: coordinate };

export const driverReplySchema = z.discriminatedUnion('ok', [
  z.object({ id: z.number().int(), ok: z.literal(true), result: z.unknown() }).strict(),
  z
    .object({
      id: z.number().int(),
      ok: z.literal(false),
      code: z.string().regex(/^[A-Z][A-Z_]{2,40}$/u),
    })
    .strict(),
]);

export const driverHelloSchema = z.object({ protocol: z.literal(DESKTOP_RULES.protocol) }).strict();

export const driverWindowsSchema = z
  .object({
    windows: z
      .array(
        z
          .object({ id: windowId, app: label, title: label, ...bounds, focused: z.boolean() })
          .strict(),
      )
      .max(DESKTOP_MAX_WINDOWS),
  })
  .strict();

export const driverTreeSchema = z
  .object({
    nodes: z
      .array(
        z
          .object({
            depth: z.number().int().min(0).max(DESKTOP_MAX_TREE_DEPTH),
            role: label,
            name: label,
            ...bounds,
            state: z.array(z.string().max(40)).max(12),
            secure: z.boolean(),
          })
          .strict(),
      )
      .max(DESKTOP_MAX_TREE_NODES),
    truncated: z.boolean(),
  })
  .strict();

export const driverTargetSchema = z
  .object({
    known: z.boolean(),
    windowId: z.union([windowId, z.literal('')]),
    app: label,
    title: label,
    role: label,
    name: label,
    secure: z.boolean(),
    editable: z.boolean(),
  })
  .strict();

export const driverScreenshotSchema = z
  .object({
    png: z
      .string()
      .min(1)
      .max(Math.ceil(DESKTOP_RULES.maximumImageBytes / 3) * 4),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    width: z.number().int().min(1).max(DESKTOP_MAX_EDGE),
    height: z.number().int().min(1).max(DESKTOP_MAX_EDGE),
    /** The driver always blanks; an answer that does not say so is refused. */
    redacted: z.literal(true),
    blankedRegions: z.number().int().min(0).max(100_000),
    blankedWindows: z.number().int().min(0).max(1_000),
  })
  .strict();

export type DriverScreenshot = z.infer<typeof driverScreenshotSchema>;
export type DriverTree = z.infer<typeof driverTreeSchema>;
export type DriverWindows = z.infer<typeof driverWindowsSchema>;
