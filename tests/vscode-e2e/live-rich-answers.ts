import { randomBytes } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import type { Frame } from 'playwright';

const NEWLINE = String.fromCharCode(10);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WIDTH = 1600;
const HEIGHT = 1200;

export interface RichAnswersInput {
  readonly chat: Frame;
  readonly out: string;
  readonly send: (prompt: string) => Promise<string>;
  readonly shot: (name: string) => Promise<void>;
  /** Every request the extension made so far, one line each. */
  readonly requests: () => string;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

/** Grey noise, which does not compress, with one green square: over 4 MiB, and a question with one answer. */
export function largePicture(): Buffer {
  const rows = randomBytes((WIDTH * 3 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const start = y * (WIDTH * 3 + 1);
    rows[start] = 0;
    for (let x = 0; x < WIDTH; x += 1) {
      const inside = x > 500 && x < 1100 && y > 300 && y < 900;
      if (!inside) continue;
      rows[start + 1 + x * 3] = 0;
      rows[start + 2 + x * 3] = 200;
      rows[start + 3 + x * 3] = 0;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The parts of an answer that need a real server: Model effort, the live preview, an attachment sent in
 * pieces, web sources, a made file and a chart. Plain Chat mode, five short questions. Returns the number
 * of checks that failed; `rich-answers-checks.txt` says which.
 */
export async function richAnswersScenario(input: RichAnswersInput): Promise<number> {
  const { chat, out, requests, send, shot } = input;
  let failed = 0;
  const check = (label: string, passed: boolean, detail = ''): void => {
    failed += passed ? 0 : 1;
    const line = `${passed ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `: ${detail}`}`;
    appendFileSync(path.join(out, 'rich-answers-checks.txt'), line + NEWLINE);
  };
  const last = chat.locator('.message-assistant').last();
  const answer = async (): Promise<string> =>
    (await last.innerText().catch(() => '')).replaceAll(NEWLINE, ' ').slice(0, 300);

  await chat.locator('#runMode').selectOption('chat');
  await chat.locator('#researchMode').selectOption('NONE', { force: true });
  await chat.locator('#modelEffort').selectOption('LOW');
  let previews = 0;
  const watch = setInterval(() => {
    void chat
      .locator('.answer-preview')
      .count()
      .then((count) => {
        previews += count;
      })
      .catch(() => undefined);
  }, 150);
  await send('Write exactly 15 numbered facts about the Moon, one short sentence each.');
  clearInterval(watch);
  await shot('rich-1-preview');
  check('the live preview was on screen while the model wrote', previews > 0, String(previews));
  check('the preview is gone afterwards', (await chat.locator('.answer-preview').count()) === 0);
  check('Model effort reached the backend', requests().includes('effort=LOW'));

  const picture = path.join(out, 'large-picture.png');
  writeFileSync(picture, largePicture());
  await chat.locator('#attachmentInput').setInputFiles(picture);
  await send('Which colour is the big square in the middle of the picture? One word.');
  await shot('rich-2-attachment');
  const pieces = requests().match(/chunks\/\d+ /gu)?.length ?? 0;
  check('the attachment was sent in pieces', pieces >= 2, String(pieces));
  check('the model saw the attachment', /green/iu.test(await answer()), await answer());

  await chat.locator('#researchMode').selectOption('SEARCH', { force: true });
  await send('What is the newest stable Node.js version? One sentence, with the source.');
  await chat.locator('#researchMode').selectOption('NONE', { force: true });
  const sources = last.locator('.answer-sources');
  await sources.waitFor({ timeout: 20_000 }).catch(() => undefined);
  await sources
    .locator('summary')
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await shot('rich-3-sources');
  check('the answer lists its sources', (await last.locator('.answer-source').count()) > 0);

  await send('Create a CSV file named fruits.csv with the columns name,price and three fruits.');
  await last
    .locator('.answer-file')
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => undefined);
  await shot('rich-4-file');
  check('a made file has a card', (await last.locator('.answer-file').count()) > 0, await answer());
  await last
    .locator('.answer-file button')
    .first()
    // The open "+" menu may lie over the card in this small window.
    .dispatchEvent('click', {}, { timeout: 5_000 })
    .catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 6_000));
  await shot('rich-5-file-opened');
  // Once for the offer at the end of the turn, once for the button.
  const downloads = requests().match(/file-generations\/\S+\/download -> 200/gu)?.length ?? 0;
  check('Open on the card fetches the file', downloads >= 2, String(downloads));

  // "Make a chart" is answered with a picture file; numbers to compare are drawn in the answer.
  await send(
    'Compare these build times visually inside your answer, without making a file: Before 42 s, Middle 30 s, After 17 s, Cached 9 s.',
  );
  await shot('rich-6-chart');
  check('the chart is drawn', (await last.locator('.rich-canvas svg').count()) > 0, await answer());
  return failed;
}
