import { deflateSync, inflateSync } from 'node:zlib';

import JSZip from 'jszip';

/** Real, very small files of each kind, and a parser check for each. No model is involved. */

const TEXT = 'Hello from the local lab';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'http://schemas.openxmlformats.org/';

export function tinyPdf(): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${String(`BT /F1 12 Tf 10 50 Td (${TEXT}) Tj ET`.length)} >>\nstream\nBT /F1 12 Tf 10 50 Td (${TEXT}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const at = out.length;
    out += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const at of offsets) out += `${String(at).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function office(parts: Record<string, string>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(parts)) zip.file(name, text);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const ROOT_RELS = (type: string, target: string): string =>
  `${XML_HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`;
const TYPES = (partName: string, contentType: string): string =>
  `${XML_HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="${partName}" ContentType="${contentType}"/></Types>`;
const MAIN = 'application/vnd.openxmlformats-officedocument';

export const tinyDocx = (): Promise<Buffer> =>
  office({
    '[Content_Types].xml': TYPES(
      '/word/document.xml',
      `${MAIN}.wordprocessingml.document.main+xml`,
    ),
    '_rels/.rels': ROOT_RELS('officeDocument', 'word/document.xml'),
    'word/document.xml': `${XML_HEAD}<w:document xmlns:w="${NS}wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${TEXT}</w:t></w:r></w:p></w:body></w:document>`,
  });

export const tinyXlsx = (): Promise<Buffer> =>
  office({
    '[Content_Types].xml': TYPES('/xl/workbook.xml', `${MAIN}.spreadsheetml.sheet.main+xml`),
    '_rels/.rels': ROOT_RELS('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': `${XML_HEAD}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': ROOT_RELS('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': `${XML_HEAD}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${TEXT}</t></is></c></row></sheetData></worksheet>`,
  });

export const tinyPptx = (): Promise<Buffer> =>
  office({
    '[Content_Types].xml': TYPES(
      '/ppt/presentation.xml',
      `${MAIN}.presentationml.presentation.main+xml`,
    ),
    '_rels/.rels': ROOT_RELS('officeDocument', 'ppt/presentation.xml'),
    'ppt/presentation.xml': `${XML_HEAD}<p:presentation xmlns:p="${NS}presentationml/2006/main" xmlns:a="${NS}drawingml/2006/main"><p:sldSz cx="9144000" cy="6858000"/><a:t>${TEXT}</a:t></p:presentation>`,
  });

/** What the server's Markdown to HTML step answers for `# Title` and one paragraph. */
export const tinyHtml = (): Buffer =>
  Buffer.from(
    `<!doctype html>\n<html><head><meta charset="utf-8"/><title>T</title></head><body><h1>Title</h1><p>${TEXT}</p></body></html>\n`,
  );

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** A 2 by 2 RGB picture. */
export function tinyPng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(6, 0x7f)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat([row, row]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 0.1 second of 8 kHz mono 8-bit silence. */
export function tinyWav(): Buffer {
  const data = Buffer.alloc(800, 0x80);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

function box(type: string, payload: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + payload.length);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, payload]);
}

/** An MP4 container: `ftyp`, `moov` with a movie header, and `mdat`. The box layout is real; no picture is encoded. */
export function tinyMp4(): Buffer {
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(1000, 16);
  mvhd.writeUInt32BE(0x00010000, 20);
  return Buffer.concat([
    box('ftyp', Buffer.concat([Buffer.from('isom'), Buffer.alloc(4), Buffer.from('isommp41')])),
    box('moov', box('mvhd', mvhd)),
    box('mdat', Buffer.alloc(16)),
  ]);
}

/** A problem text, or '' when the PDF parses: header, every xref entry on its object, the trailer. */
export function pdfProblem(file: Uint8Array): string {
  const text = Buffer.from(file).toString('latin1');
  if (!text.startsWith('%PDF-') || !text.trimEnd().endsWith('%%EOF')) return 'no header or %%EOF';
  const start = /startxref\s+(\d+)\s+%%EOF/u.exec(text)?.[1];
  if (start === undefined || !text.startsWith('xref', Number(start))) return 'startxref misses';
  const entries = [...text.slice(Number(start)).matchAll(/^(\d{10}) \d{5} n $/gmu)];
  if (entries.length === 0) return 'no xref entry';
  for (const [index, entry] of entries.entries()) {
    if (!text.startsWith(`${String(index + 1)} 0 obj`, Number(entry[1])))
      return `xref entry ${String(index + 1)} misses`;
  }
  return text.includes('/Root 1 0 R') ? '' : 'no root';
}

/** The text of one OOXML part, from a real zip read; throws when the zip is not valid. */
export async function zipParts(file: Uint8Array): Promise<Map<string, string>> {
  const zip = await JSZip.loadAsync(file, { checkCRC32: true });
  const parts = new Map<string, string>();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) parts.set(name, await entry.async('string'));
  }
  return parts;
}

/** A problem text, or '' when every chunk CRC matches, the header is 2 by 2 and the pixels inflate. */
export function pngProblem(file: Uint8Array): string {
  const bytes = Buffer.from(file);
  let at = 8;
  const idat: Buffer[] = [];
  let width = 0;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (bytes.readUInt32BE(at + 8 + length) !== crc32(bytes.subarray(at + 4, at + 8 + length))) {
      return `bad CRC in ${type}`;
    }
    if (type === 'IHDR') width = data.readUInt32BE(0);
    if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  if (width !== 2) return 'bad header';
  return inflateSync(Buffer.concat(idat)).length === 14 ? '' : 'pixels do not inflate';
}

export function wavProblem(file: Uint8Array): string {
  const bytes = Buffer.from(file);
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE')
    return 'no RIFF/WAVE';
  if (bytes.readUInt32LE(4) !== bytes.length - 8) return 'RIFF size wrong';
  return bytes.readUInt32LE(40) === bytes.length - 44 ? '' : 'data size wrong';
}

/** The box types of an MP4, or a problem when the sizes do not add up to the file. */
export function mp4Boxes(file: Uint8Array): readonly string[] | string {
  const bytes = Buffer.from(file);
  const types: string[] = [];
  for (let at = 0; at < bytes.length;) {
    const size = bytes.readUInt32BE(at);
    if (size < 8 || at + size > bytes.length) return 'a box runs past the file';
    types.push(bytes.toString('latin1', at + 4, at + 8));
    at += size;
  }
  return types;
}
