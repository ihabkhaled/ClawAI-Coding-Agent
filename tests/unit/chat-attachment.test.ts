import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  chatAttachmentSchema,
  chatAttachmentsSchema,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  totalAttachmentBytes,
  type ChatAttachment,
} from '../../src/core/chat-attachment';

function attachment(overrides: Partial<ChatAttachment> = {}) {
  const content = Buffer.from('claw').toString('base64');
  return {
    clientId: '1e27591c-45a6-4146-9d73-c74cd1685cc1',
    content,
    filename: 'claw.png',
    mimeType: 'image/png',
    sizeBytes: 4,
    ...overrides,
  };
}

describe('chatAttachmentsSchema', () => {
  it('accepts screenshots, source files, and videos with exact base64 sizes', () => {
    expect(
      chatAttachmentsSchema.parse([
        attachment(),
        attachment({
          clientId: 'b15edcc1-d952-4bc5-bd9d-aa65a94aa64c',
          filename: 'loop.ts',
          mimeType: 'application/typescript',
        }),
        attachment({
          clientId: 'd1fb2f88-382e-4d4c-a819-045ac376d57b',
          filename: 'repro.mp4',
          mimeType: 'video/mp4',
        }),
      ]),
    ).toHaveLength(3);
    expect(totalAttachmentBytes([attachment(), attachment()])).toBe(8);
    expect(totalAttachmentBytes(undefined)).toBe(0);
  });

  it('rejects malformed payloads, path-bearing names, and size claims that do not match', () => {
    expect(() => chatAttachmentsSchema.parse([attachment({ content: 'not-base64' })])).toThrow();
    expect(() =>
      chatAttachmentsSchema.parse([attachment({ filename: '../secret.txt' })]),
    ).toThrow();
    expect(() =>
      chatAttachmentsSchema.parse([attachment({ filename: 'unsafe\u0001name.txt' })]),
    ).toThrow();
    expect(() => chatAttachmentsSchema.parse([attachment({ sizeBytes: 5 })])).toThrow();
  });

  it('rejects oversized files and more than ten attachments', () => {
    const oversized = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 1);
    expect(() =>
      chatAttachmentsSchema.parse([
        attachment({
          content: oversized.toString('base64'),
          sizeBytes: oversized.byteLength,
        }),
      ]),
    ).toThrow();
    expect(() =>
      chatAttachmentsSchema.parse(
        Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, index) =>
          attachment({ clientId: `attachment-${String(index)}` }),
        ),
      ),
    ).toThrow();
  });

  it('rejects an aggregate payload above the request byte limit', () => {
    const content = Buffer.alloc(20_000_000, 1).toString('base64');
    const result = chatAttachmentsSchema.safeParse(
      Array.from({ length: 6 }, (_, index) =>
        attachment({
          clientId: `large-${String(index)}`,
          content,
          sizeBytes: 20_000_000,
        }),
      ),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ message: 'Attachments exceed the total request limit.' }),
    );
  }, 60_000);

  it('matches the backend video allowlist and rejects unsupported legacy document types', () => {
    expect(
      chatAttachmentsSchema.parse([
        attachment({ filename: 'capture.avi', mimeType: 'video/x-msvideo' }),
        attachment({ clientId: 'video-2', filename: 'capture.mov', mimeType: 'video/mov' }),
        attachment({ clientId: 'video-3', filename: 'capture.avi', mimeType: 'video/avi' }),
      ]),
    ).toHaveLength(3);
    expect(() =>
      chatAttachmentsSchema.parse([attachment({ filename: 'capture.ogv', mimeType: 'video/ogg' })]),
    ).toThrow();
    expect(() =>
      chatAttachmentsSchema.parse([
        attachment({ filename: 'legacy.doc', mimeType: 'application/msword' }),
      ]),
    ).toThrow();
  });
});

describe('attachment secret screening', () => {
  const denied = [
    '.env',
    '.env.local',
    '.env.production',
    '.npmrc',
    '.netrc',
    '.pypirc',
    'id_rsa',
    'id_ed25519',
    'service-account-credentials.json',
    'stripe-secret.txt',
    'aws_access_token.json',
    'my-api-key.txt',
    'private_key.pem',
    'passwords.csv',
    'token.txt',
  ];

  it.each(denied)('refuses %s, which every other path into the product denies', (filename) => {
    const result = chatAttachmentsSchema.safeParse([attachment({ filename })]);
    expect(result.success).toBe(false);
  });

  const allowed = [
    'claw.png',
    'loop.ts',
    'repro.mp4',
    'password-reset.controller.ts',
    'password-reset-flow.md',
    'environment.ts',
    'token-telemetry.ts',
  ];

  it.each(allowed)(
    'still accepts %s, which merely implements or describes a secret',
    (filename) => {
      const result = chatAttachmentsSchema.safeParse([attachment({ filename })]);
      expect(result.success).toBe(true);
    },
  );

  // `sensitiveNamePattern` matches `api-key` as a bare substring, with none of
  // the code/document exemptions the password and token rules carry. So prose
  // about key rotation is refused. That is over-broad, and it is deliberately
  // left alone here: the same predicate denies the same file to every tool and
  // to context collection, and attachments earn nothing by being the one path
  // that disagrees. Widening it is a change to `workspace-path-policy.ts` that
  // must be argued on its own, against all of its callers.
  it('inherits the over-broad api-key rule rather than disagreeing with the tools', () => {
    expect(
      chatAttachmentsSchema.safeParse([attachment({ filename: 'api-key-rotation.md' })]).success,
    ).toBe(false);
  });
});

const SERVER_MEDIA_TYPES = [
  'audio/mpeg',
  'audio/opus',
  'video/x-matroska',
  'video/3gpp',
  'video/x-m4v',
  'video/hevc',
  'image/heic',
  'image/avif',
  'image/tiff',
  'image/bmp',
];

describe('attachment types shared by the host and the panel', () => {
  const listIn = (path: string): readonly string[] => {
    const source = readFileSync(path, 'utf8');
    const list = /ALLOWED_ATTACHMENT_MIME_TYPES = new Set\(\[([^\]]*)\]/u.exec(source)?.[1] ?? '';
    return [...list.matchAll(/'([^']+)'/gu)].map((match) => match[1] ?? '').sort();
  };

  it('holds the same list in both places', () => {
    expect(listIn('media/chat.js')).toEqual(listIn('src/core/chat-attachment.ts'));
  });

  it.each(SERVER_MEDIA_TYPES)('accepts %s, which the server accepts', (mimeType) => {
    const attachment = { clientId: 'a', content: 'aGk=', filename: 'file', mimeType, sizeBytes: 2 };

    expect(chatAttachmentSchema.safeParse(attachment).success).toBe(true);
    expect(listIn('media/chat.js')).toContain(mimeType);
  });
});
