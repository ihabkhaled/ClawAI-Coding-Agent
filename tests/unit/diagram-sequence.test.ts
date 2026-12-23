import { describe, expect, it } from 'vitest';

import { renderSequenceDiagram } from '../../src/core/diagram-sequence';
import { parseSequenceDiagram } from '../../src/core/diagram-sequence-parser';

const LOGIN = `sequenceDiagram
  participant U as User
  actor S as Web server
  U->>S: Sign in
  activate S
  S-->>U: Token
  deactivate S
  Note over U,S: Kept for an hour
  loop Every minute
    U-)S: Ping
  end
  alt Expired
    S-xU: Refused
  else Valid
    S->>S: Renew
  end`;

describe('parseSequenceDiagram', () => {
  it('reads participants, messages, notes and frames in order', () => {
    const diagram = parseSequenceDiagram(LOGIN);

    expect(diagram?.participants.map(({ id, lines }) => [id, lines.join('|')])).toEqual([
      ['U', 'User'],
      ['S', 'Web server'],
    ]);
    expect(diagram?.events.map(({ kind }) => kind)).toEqual([
      'message',
      'message',
      'note',
      'frame-start',
      'message',
      'frame-end',
      'frame-start',
      'message',
      'frame-split',
      'message',
      'frame-end',
    ]);
    expect(diagram?.events[1]).toEqual({
      dashed: true,
      from: 1,
      head: 'arrow',
      kind: 'message',
      lines: ['Token'],
      to: 0,
    });
    expect(diagram?.events[4]).toMatchObject({ dashed: false, head: 'open' });
    expect(diagram?.events[7]).toMatchObject({ dashed: false, head: 'cross' });
  });

  it('adds undeclared participants, reads names with a hyphen, and numbers messages', () => {
    const diagram = parseSequenceDiagram(
      'sequenceDiagram\nautonumber\nweb-app->>+db: Read\ndb-->>-web-app: Rows: 3',
    );

    expect(diagram?.participants.map(({ id }) => id)).toEqual(['web-app', 'db']);
    expect(
      diagram?.events.map((event) => (event.kind === 'message' ? event.lines.join(' ') : '')),
    ).toEqual(['1. Read', '2. Rows: 3']);
  });

  it.each([
    'sequenceDiagram',
    'sequenceDiagram\nA->>B',
    'sequenceDiagram\nA->>B: hi\nend',
    'sequenceDiagram\nloop forever\nA->>B: hi',
    'sequenceDiagram\nloop x\nelse y\nend',
    'sequenceDiagram\nbox Group\nparticipant A\nend',
    'sequenceDiagram\nrect rgb(0,0,0)\nA->>B: hi\nend',
    'sequenceDiagram\nlink A: Site @ https://evil.example',
    'sequenceDiagram\nA<<->>B: both',
    'sequenceDiagram\nparticipant A\nparticipant A',
    `sequenceDiagram\n${'A->>B: hi\n'.repeat(151)}`,
    `sequenceDiagram\n${Array.from({ length: 21 }, (_, index) => `participant p${String(index)}`).join('\n')}`,
    'graph TD\nA-->B',
  ])('refuses what it does not draw: %#', (source) => {
    expect(parseSequenceDiagram(source)).toBeNull();
    expect(renderSequenceDiagram(source)).toBeNull();
  });
});

describe('renderSequenceDiagram', () => {
  it('describes the diagram in words', () => {
    const diagram = renderSequenceDiagram(LOGIN);

    expect(diagram?.names).toEqual(['User', 'Web server']);
    expect(diagram?.connections[0]).toEqual({ from: 'User', label: 'Sign in', to: 'Web server' });
    expect(diagram?.remarks).toEqual([
      'Kept for an hour',
      'loop: Every minute',
      'alt: Expired',
      'else: Valid',
    ]);
  });

  it('keeps every box inside the picture and every number finite', () => {
    const picture = renderSequenceDiagram(LOGIN)?.picture;
    if (picture === undefined) throw new Error('not drawn');

    expect(JSON.stringify(picture)).not.toMatch(/null|NaN|Infinity/u);
    for (const shape of picture.shapes) {
      if (shape.kind !== 'rect') continue;
      expect(shape.x).toBeGreaterThanOrEqual(picture.x);
      expect(shape.x + shape.width).toBeLessThanOrEqual(picture.x + picture.width);
      expect(shape.y + shape.height).toBeLessThanOrEqual(picture.y + picture.height);
    }
  });

  it('makes room between two columns for a long message', () => {
    const gap = (text: string): number => {
      const shapes = renderSequenceDiagram(`sequenceDiagram\nA->>B: ${text}`)?.picture.shapes ?? [];
      const [left, right] = shapes.filter(
        (shape) => shape.kind === 'rect' && shape.tone === 'node',
      );
      return left?.kind === 'rect' && right?.kind === 'rect' ? right.x - left.x : 0;
    };

    expect(gap('a message of some length')).toBeGreaterThan(gap('hi'));
  });
});
