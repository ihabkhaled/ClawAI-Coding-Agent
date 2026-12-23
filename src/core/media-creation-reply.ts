import { z } from 'zod';

import { MEDIA_ERROR_TEXT_CHARS } from './media-creation.constants';

import type {
  MediaKind,
  MediaProblemCode,
  MediaReply,
  MediaRow,
  MediaRowState,
} from './media-creation.types';

const idSchema = z.string().regex(/^[\w-]{1,100}$/u);
const DOWNLOAD_URL = /^\/api\/v1\/files\/download\/([\w-]{1,100})$/u;

const metadataSchema = z
  .object({
    type: z.string().optional().catch(undefined),
    generationId: idSchema.optional().catch(undefined),
    error: z.boolean().optional().catch(undefined),
    errorCode: z.string().max(200).optional().catch(undefined),
    mediaGenerations: z
      .array(z.object({ kind: z.string(), id: idSchema }).loose())
      .optional()
      .catch(undefined),
  })
  .loose()
  .catch({});

const text = z.string().nullish().catch(undefined);
const size = z.number().nullish().catch(undefined);
const assetSchema = z.object({ downloadUrl: text, width: size, height: size }).loose();
const rowFieldsSchema = z
  .object({
    status: z.string(),
    provider: text,
    model: text,
    errorCode: text,
    errorMessage: text,
    asset: assetSchema.nullish().catch(undefined),
    assets: z.array(assetSchema).nullish().catch(undefined),
    durationSeconds: size,
    durationSec: size,
    aspectRatio: text,
  })
  .loose();
const rowSchema = rowFieldsSchema.extend({ latest: rowFieldsSchema.nullish().catch(undefined) });

const ENDED: Readonly<Record<string, MediaRowState>> = {
  COMPLETED: 'completed',
  FAILED: 'failed',
  TIMED_OUT: 'timed-out',
  CANCELLED: 'cancelled',
};

function bounded(value: string | null | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? undefined : trimmed.slice(0, MEDIA_ERROR_TEXT_CHARS);
}

/** What kind of no a server code is. Unknown codes are a plain failure. */
export function mediaProblemOf(serverCode: string | undefined): MediaProblemCode {
  if (serverCode === undefined) return 'FAILED';
  if (/CONTENT_REJECTED|SAFETY|MODERATION/u.test(serverCode)) return 'REFUSED';
  return /PLAN|QUOTA|CREDIT|LIMIT_REACHED|ENTITLEMENT/u.test(serverCode) ? 'PLAN' : 'FAILED';
}

/** Reads the assistant message the server stored in answer to the request. */
export function readMediaReply(
  kind: MediaKind,
  message: { readonly content: string; readonly metadata?: unknown },
): MediaReply {
  const metadata = metadataSchema.parse(message.metadata ?? {});
  const direct = metadata.type === `${kind}_generation` ? metadata.generationId : undefined;
  const generationId =
    direct ?? metadata.mediaGenerations?.find((entry) => entry.kind === kind)?.id;
  if (generationId !== undefined) return { started: true, generationId };
  const answer = bounded(message.content) ?? '';
  if (metadata.type === 'plan_feature_disabled') {
    return { started: false, code: 'PLAN', text: answer };
  }
  if (metadata.error !== true) return { started: false, code: 'NOT_MADE', text: answer };
  const serverCode = metadata.errorCode;
  return {
    started: false,
    code: mediaProblemOf(serverCode),
    text: answer,
    ...(serverCode === undefined ? {} : { serverCode }),
  };
}

/** Only the server's own file route is followed: an address in a row is never fetched. */
function readMediaAsset(
  asset: z.infer<typeof assetSchema> | undefined,
): Pick<MediaRow, 'fileId' | 'width' | 'height'> {
  return {
    fileId: DOWNLOAD_URL.exec(asset?.downloadUrl ?? '')?.[1],
    width: asset?.width ?? undefined,
    height: asset?.height ?? undefined,
  };
}

/** One row of `GET /images|videos|audio/:id`. A replaced row is read through its newest successor. */
export function readMediaRow(payload: unknown): MediaRow {
  const parsed = rowSchema.parse(payload);
  const row = parsed.latest ?? parsed;
  return {
    state: ENDED[row.status] ?? 'working',
    model: bounded(row.model),
    provider: bounded(row.provider),
    errorCode: bounded(row.errorCode),
    errorMessage: bounded(row.errorMessage),
    seconds: row.durationSeconds ?? row.durationSec ?? undefined,
    aspectRatio: bounded(row.aspectRatio),
    ...readMediaAsset(row.asset ?? row.assets?.[0]),
  };
}
