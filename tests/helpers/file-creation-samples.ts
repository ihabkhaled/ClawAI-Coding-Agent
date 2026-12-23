import type { FileCreationFormat } from '../../src/core/file-creation.types';

const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function zip(first: string): Buffer {
  return Buffer.concat([ZIP, Buffer.alloc(26), Buffer.from(first, 'latin1')]);
}

/** The smallest bytes that carry the signature of each format; not real documents. */
export const SAMPLE_FILES: Readonly<Record<FileCreationFormat, Buffer>> = {
  pdf: Buffer.from('%PDF-1.7\n'),
  docx: zip('word/document.xml'),
  xlsx: zip('xl/workbook.xml'),
  pptx: zip('ppt/presentation.xml'),
  odt: zip('mimetypeapplication/vnd.oasis.opendocument.text'),
  rtf: Buffer.from('{\\rtf1 hello}'),
  epub: zip('mimetypeapplication/epub+zip'),
  csv: Buffer.from('\uFEFFa,b\n1,2\n'),
  json: Buffer.from('{"a":1}'),
  html: Buffer.from('<!doctype html><p>x</p>'),
  md: Buffer.from('# x\n'),
  txt: Buffer.from('x\n'),
  zip: zip('README.md'),
};
