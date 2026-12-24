import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkDiagramText,
  DIAGRAM_KINDS,
  parseXml,
} from '../../scripts/labs/diagram-file-checks.mjs';

const GOOD = {
  drawio:
    '<mxfile><diagram id="p"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>',
  excalidraw: '{"type":"excalidraw","version":2,"elements":[{"id":"a","type":"rectangle"}]}',
  mermaid: 'flowchart TD\n  n1["A"] --> n2["B"]\n',
  plantuml: '@startuml\nA -> B : hi\n@enduml\n',
  graphviz: 'digraph G {\n  a -> b [label="x"];\n}\n',
  d2: 'a: Web\nb: API\na -> b: calls\n',
  svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="5" height="5"/></svg>',
  structurizr: 'workspace "W" {\n  model {\n    a = person "A"\n  }\n}\n',
};

const BAD = {
  drawio:
    '<mxfile><diagram><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>',
  excalidraw: '{"type":"excalidraw","elements":[]}',
  mermaid: 'hello world',
  plantuml: '@startuml\nA -> B\n',
  graphviz: 'digraph G {\n  a -> b;\n',
  d2: 'a: Web\nb: API\n',
  svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>',
  structurizr: 'workspace {\n  model {\n}\n',
};

test('every diagram kind has a good and a bad sample', () => {
  assert.deepEqual(Object.keys(GOOD).sort(), [...DIAGRAM_KINDS].sort());
  assert.deepEqual(Object.keys(BAD).sort(), [...DIAGRAM_KINDS].sort());
});

for (const kind of DIAGRAM_KINDS) {
  test(`${kind}: a good file passes`, () => {
    assert.deepEqual(checkDiagramText(kind, GOOD[kind]), { ok: true, problem: '' });
  });
  test(`${kind}: a bad file fails with a reason`, () => {
    const result = checkDiagramText(kind, BAD[kind]);
    assert.equal(result.ok, false);
    assert.notEqual(result.problem, '');
  });
  test(`${kind}: empty text fails`, () => {
    assert.deepEqual(checkDiagramText(kind, '  \n'), { ok: false, problem: 'empty' });
  });
}

test('an unknown kind fails', () => {
  assert.equal(checkDiagramText('visio', 'x').ok, false);
});

test('brackets inside quoted labels do not count', () => {
  assert.equal(checkDiagramText('graphviz', 'digraph G { a [label="}"]; }').ok, true);
});

test('xml checker rejects a stray ampersand, two roots and a mismatched tag', () => {
  assert.notEqual(parseXml('<a>x & y</a>').problem, '');
  assert.notEqual(parseXml('<a/><b/>').problem, '');
  assert.notEqual(parseXml('<a><b></a></b>').problem, '');
  assert.equal(parseXml('<a x="1">&amp;<b/></a>').problem, '');
});
