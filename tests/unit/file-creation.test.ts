import { describe, expect, it } from 'vitest';

import {
  FileCreationError,
  fileCreationFormat,
  fileCreationFormats,
  isFileOfFormat,
  numberedPath,
  planFileCreation,
  prepareFileSource,
  prepareFileTitle,
} from '../../src/core/file-creation';
import {
  FILE_CREATION_FORMATS,
  FILE_CREATION_MAX_SOURCE_CHARS,
} from '../../src/core/file-creation.constants';
import { SAMPLE_FILES } from '../helpers/file-creation-samples';

function problem(run: () => unknown): string {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof FileCreationError) return error.problem;
    throw error;
  }
  return 'none';
}

describe('the formats', () => {
  it('are exactly the ones the export route accepts', () => {
    const names = fileCreationFormats().map((format) => FILE_CREATION_FORMATS[format].server);
    expect([...names].sort()).toEqual(
      'CSV DOCX EPUB HTML JSON MD ODT PDF PPTX RTF TXT XLSX ZIP'.split(' '),
    );
  });

  it.each([
    ['PDF', 'pdf'],
    ['.docx', 'docx'],
    ['Markdown', 'md'],
    ['excel', 'xlsx'],
    ['png', undefined],
    ['__proto__', undefined],
  ])('reads %s as %s', (name, format) => {
    expect(fileCreationFormat(name)).toBe(format);
  });
});

describe('planFileCreation', () => {
  it('takes the format from the name, and adds the extension when there is none', () => {
    expect(planFileCreation({ path: 'docs/report.pdf' })).toMatchObject({
      path: 'docs/report.pdf',
      name: 'report.pdf',
      folder: 'docs',
      format: 'pdf',
    });
    expect(planFileCreation({ path: './report', format: 'word' })).toMatchObject({
      path: 'report.docx',
      folder: '',
    });
    expect(planFileCreation({ path: 'page.HTM', format: 'html' }).path).toBe('page.HTM');
  });

  it('never writes a name that ends in something else', () => {
    expect(planFileCreation({ path: 'setup.exe', format: 'pdf' }).name).toBe('setup.exe.pdf');
    expect(problem(() => planFileCreation({ path: 'a.pdf', format: 'docx' }))).toBe(
      'format-mismatch',
    );
    expect(problem(() => planFileCreation({ path: 'setup.exe' }))).toBe('unknown-format');
  });

  it.each([
    '../out.pdf',
    '/etc/out.pdf',
    'C:\\out.pdf',
    'docs/',
    '',
    'a\u202Efdp.pdf',
    'a\u0000.pdf',
    'what?.pdf',
    'con.pdf',
    '.git/x.pdf',
  ])('refuses the path %j', (path) => {
    expect(problem(() => planFileCreation({ path, format: 'pdf' }))).toBe('unsafe-path');
  });

  it('refuses protected places, the built-in ones and the added ones', () => {
    expect(problem(() => planFileCreation({ path: '.vscode/settings.json' }))).toBe(
      'protected-path',
    );
    expect(problem(() => planFileCreation({ path: 'packages/a/package.json' }))).toBe(
      'protected-path',
    );
    expect(
      problem(() => planFileCreation({ path: 'legal/a.pdf', protectedPaths: ['legal/**'] })),
    ).toBe('protected-path');
  });

  it('numbers a name before its extension', () => {
    expect(numberedPath('docs/v1.2/report.pdf', 2)).toBe('docs/v1.2/report-2.pdf');
  });
});

describe('prepareFileSource', () => {
  it('masks a credential and counts its line', () => {
    const source = prepareFileSource('fine\ncall with Bearer abc.def.ghi\nend');
    expect(source.content).not.toContain('abc.def.ghi');
    expect(source.redactedLines).toBe(1);
  });

  it('refuses what cannot or must not be sent', () => {
    const key = ['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' ');
    expect(problem(() => prepareFileSource(`<pre>${key}</pre>`))).toBe('secret-in-source');
    expect(problem(() => prepareFileSource('a\u0000b'))).toBe('binary-source');
    expect(problem(() => prepareFileSource(' \n'))).toBe('empty-source');
    expect(problem(() => prepareFileSource('a'.repeat(FILE_CREATION_MAX_SOURCE_CHARS + 1)))).toBe(
      'source-too-large',
    );
  });

  it('keeps a title on one line, masked and within the limit', () => {
    expect(prepareFileTitle('  Q4\n report ')).toBe('Q4 report');
    expect(prepareFileTitle('x'.repeat(500))).toHaveLength(120);
    expect(prepareFileTitle(`${'x'.repeat(119)}\u{1F600}`)).toBe('x'.repeat(119));
    expect(prepareFileTitle('Bearer abc.def.ghi')).not.toContain('abc.def.ghi');
    expect(prepareFileTitle('   ')).toBeUndefined();
    expect(prepareFileTitle(undefined)).toBeUndefined();
  });
});

describe('isFileOfFormat', () => {
  it.each(fileCreationFormats())('accepts a %s and no other declared type', (format) => {
    const spec = FILE_CREATION_FORMATS[format];
    const bytes = SAMPLE_FILES[format];
    expect(isFileOfFormat(bytes, `${spec.mimeType}; charset=utf-8`, spec)).toBe(true);
    expect(isFileOfFormat(bytes, 'application/octet-stream', spec)).toBe(false);
    expect(isFileOfFormat(bytes, null, spec)).toBe(false);
    expect(isFileOfFormat(new Uint8Array(), spec.mimeType, spec)).toBe(false);
  });

  it('refuses content that is not what its type says', () => {
    const page = Buffer.from('<html>502 Bad Gateway</html>');
    for (const format of ['pdf', 'docx', 'xlsx', 'pptx', 'odt', 'rtf', 'epub', 'zip'] as const) {
      const spec = FILE_CREATION_FORMATS[format];
      expect(isFileOfFormat(page, spec.mimeType, spec), format).toBe(false);
    }
    const { txt, docx, epub } = FILE_CREATION_FORMATS;
    expect(isFileOfFormat(Buffer.from([0x4d, 0x5a, 0, 1]), txt.mimeType, txt)).toBe(false);
    expect(isFileOfFormat(Buffer.from([0xff, 0xfe, 0x41]), txt.mimeType, txt)).toBe(false);
    expect(isFileOfFormat(SAMPLE_FILES.xlsx, docx.mimeType, docx)).toBe(false);
    expect(isFileOfFormat(SAMPLE_FILES.odt, epub.mimeType, epub)).toBe(false);
  });

  it('refuses an Office file that carries macros', () => {
    const { docx } = FILE_CREATION_FORMATS;
    const bytes = Buffer.concat([SAMPLE_FILES.docx, Buffer.from('word/vbaProject.bin')]);
    expect(isFileOfFormat(bytes, docx.mimeType, docx)).toBe(false);
  });
});
