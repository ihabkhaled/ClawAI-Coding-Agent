import type { CreatedMedia, MediaCreationRequest, MediaModel } from './media-creation.types';

const bare = (model: string): string => model.replace(/^models\//u, '');

/** The answer of the free `models` operation. */
export function mediaModelsResult(models: readonly MediaModel[]): Record<string, unknown> {
  return {
    models: models.map(({ id, kind, audioStyle }) => ({
      id,
      kind,
      ...(audioStyle === undefined ? {} : { makes: audioStyle }),
    })),
  };
}

/** What a tool call reports after the file is saved. It says nothing about what was charged. */
export function mediaToolResult(
  request: MediaCreationRequest,
  made: CreatedMedia,
  savedPath: string,
  requestedPath: string,
): Record<string, unknown> {
  const { row, type, bytes } = made;
  // The server falls back to another model when one is down; the card named only the asked-for one.
  const other = row.model !== undefined && bare(row.model) !== bare(request.model.model);
  return {
    saved: savedPath,
    kind: type.kind,
    mimeType: type.mimeType,
    sizeBytes: bytes.byteLength,
    model: row.model ?? request.model.model,
    ...(other ? { note: `The server used this model instead of ${request.model.model}.` } : {}),
    ...(savedPath === requestedPath ? {} : { requestedPath }),
    ...(row.width === undefined ? {} : { width: row.width }),
    ...(row.height === undefined ? {} : { height: row.height }),
    ...(row.seconds === undefined ? {} : { seconds: row.seconds }),
    ...(row.aspectRatio === undefined ? {} : { aspectRatio: row.aspectRatio }),
  };
}
