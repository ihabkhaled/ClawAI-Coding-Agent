import { describe, expect, it } from 'vitest';

import { DIAGRAM_FORMATS, diagramFormatOfPath } from '../../src/core/diagrams/diagram-export';
import { writeDrawio } from '../../src/core/diagrams/diagram-write-drawio';
import { writeExcalidraw } from '../../src/core/diagrams/diagram-write-excalidraw';
import { writeSvg } from '../../src/core/diagrams/diagram-write-svg';
import {
  writeD2,
  writeGraphviz,
  writeMermaid,
  writePlantUml,
  writeStructurizr,
} from '../../src/core/diagrams/diagram-write-text';
import { fullGraph, hostileGraph } from '../helpers/diagram-graph';

/** Tag names of an XML text; a label can only ever add to them if its escaping is broken. */
function tags(xml: string): readonly string[] {
  return [
    ...new Set([...xml.matchAll(/<\/?([A-Za-z!?][\w:-]*)/gu)].map((match) => match[1] ?? '')),
  ];
}

describe('diagram formats', () => {
  it('finds a format by file name, in any case', () => {
    expect(diagramFormatOfPath('docs/A.DrawIO')?.id).toBe('drawio');
    expect(diagramFormatOfPath('a.gv')?.id).toBe('graphviz');
    expect(diagramFormatOfPath('a.svg.exe')).toBeUndefined();
  });

  it.each(DIAGRAM_FORMATS)('$name writes every node label, the same each time', (format) => {
    const text = format.write(fullGraph);
    for (const { label } of fullGraph.nodes) {
      const plain = label.replace('?', '');
      expect(text).toContain(plain);
    }
    expect(format.write(fullGraph)).toBe(text);
    expect(text.endsWith('\n')).toBe(true);
  });
});

describe('text formats', () => {
  it('writes Mermaid', () => {
    const text = writeMermaid(fullGraph);
    expect(text).toMatch(/^flowchart TD\n/u);
    expect(text).toContain(
      '  subgraph g1 ["Front end"]\n    n1("Web app")\n    n2["API"]\n  end\n',
    );
    expect(text).toContain('  n1 -->|"calls"| n2\n');
    expect(text).toContain('  n4[("Orders")]\n');
  });

  it('writes PlantUML', () => {
    const text = writePlantUml(fullGraph);
    expect(text).toMatch(/^@startuml\ntitle Order flow\n/u);
    expect(text).toContain('frame "Front end" as g1 {\n  card "Web app" as n1\n');
    expect(text).toContain('n1 --> n2 : calls\n');
    expect(text).toMatch(/\n@enduml\n$/u);
  });

  it('writes Graphviz', () => {
    const text = writeGraphviz(fullGraph);
    expect(text).toContain('subgraph cluster_g1 { label="Front end";');
    expect(text).toContain('n4 [label="Orders", shape=cylinder];');
    expect(text).toContain('n3 -> n4 [label="", dir=both];');
  });

  it('writes D2 with the path of a grouped node', () => {
    const text = writeD2(fullGraph);
    expect(text).toContain('g1: "Front end" {\n  n1: "Web app" {style.border-radius: 8}\n');
    expect(text).toContain('g1.n1 -> g1.n2: "calls"\n');
  });

  it('writes Structurizr with unique names and no repeated relationship', () => {
    const [first, second] = fullGraph.nodes;
    if (first === undefined || second === undefined) throw new Error('no nodes');
    const edge = { from: 'n1', to: 'n2', label: '', line: 'solid', arrow: 'end' } as const;
    const text = writeStructurizr({
      ...fullGraph,
      nodes: [first, { ...second, label: 'WEB APP' }],
      edges: [edge, edge],
    });
    expect(text).toContain('n1 = softwareSystem "Web app"');
    expect(text).toContain('n2 = softwareSystem "WEB APP (2)"');
    expect(text.match(/n1 -> n2/gu)).toHaveLength(1);
  });
});

describe('drawn formats', () => {
  it('writes draw.io cells that all have a place and known ends', () => {
    const text = writeDrawio(fullGraph);
    const ids = new Set([...text.matchAll(/<mxCell id="([^"]+)"/gu)].map((match) => match[1]));
    for (const [, , id] of text.matchAll(/ (parent|source|target)="([^"]+)"/gu)) {
      expect(ids).toContain(id);
    }
    expect(text.match(/vertex="1"/gu)).toHaveLength(fullGraph.nodes.length + 1);
    expect(text.match(/edge="1"/gu)).toHaveLength(fullGraph.edges.length);
    expect(text).not.toContain('html=1');
  });

  it('writes an Excalidraw scene whose references all exist', () => {
    const scene = JSON.parse(writeExcalidraw(fullGraph)) as {
      type: string;
      elements: {
        id: string;
        link: unknown;
        containerId?: string | null;
        startBinding?: { elementId: string } | null;
      }[];
    };
    const ids = scene.elements.map(({ id }) => id);
    expect(scene.type).toBe('excalidraw');
    expect(new Set(ids).size).toBe(ids.length);
    for (const { containerId, startBinding, link } of scene.elements) {
      if (typeof containerId === 'string') expect(ids).toContain(containerId);
      if (startBinding) expect(ids).toContain(startBinding.elementId);
      expect(link).toBeNull();
    }
  });

  it('writes an SVG of shapes and text only', () => {
    expect([...tags(writeSvg(fullGraph))].sort()).toEqual([
      'ellipse',
      'path',
      'polygon',
      'rect',
      'svg',
      'text',
      'title',
    ]);
  });
});

describe('hostile labels', () => {
  const markup = '"/><script>alert(1)</script><image href="https://a.test/x"/><!ENTITY x>&x;';

  it('cannot add a tag to SVG or draw.io', () => {
    const plain = hostileGraph('label');
    for (const write of [writeSvg, writeDrawio]) {
      expect(tags(write(hostileGraph(markup)))).toEqual(tags(write(plain)));
      expect(write(hostileGraph(markup))).not.toMatch(/&x;|href="|on\w+="/u);
    }
  });

  it('cannot leave the text of an Excalidraw element', () => {
    const scene = JSON.parse(writeExcalidraw(hostileGraph('","link":"https://a.test'))) as {
      elements: { link: unknown }[];
    };
    expect(scene.elements.every(({ link }) => link === null)).toBe(true);
  });

  it.each([
    '!include https://a.test/x',
    'a\n!includeurl x\n@enduml',
    '%getenv("HOME")',
    '[[https://a.test click]]',
    '<img:https://a.test/x.png>',
    '$secret <&key> "quote" \\n',
  ])('cannot start a PlantUML command: %s', (label) => {
    const text = writePlantUml(hostileGraph(label));
    const lines = text.trim().split('\n');
    expect(lines).toHaveLength(writePlantUml(hostileGraph('x')).trim().split('\n').length);
    expect(text).not.toMatch(/!|%|\[\[|<img|\$|<&/u);
    expect(lines.filter((line) => line.startsWith('@'))).toEqual(['@startuml', '@enduml']);
  });

  it('cannot start a Mermaid directive, tag, click or second statement', () => {
    const text = writeMermaid(
      hostileGraph('%%{init: {}}%%"]\nclick n1 "javascript:alert(1)"\n<img src=x>`$$'),
    );
    expect(text).not.toMatch(/%%\{|<img|^\s*click|`|\$\$/mu);
    expect(text.split('\n')).toHaveLength(writeMermaid(hostileGraph('x')).split('\n').length);
  });

  it('cannot close a Graphviz or D2 string, or read a D2 variable', () => {
    const label = 'a"]; b [URL="https://a.test"] \\';
    expect(writeGraphviz(hostileGraph(label))).toContain(
      'n1 [label="a\\"]; b [URL=\\"https://a.test\\"] \\\\", shape=box];',
    );
    expect(writeD2(hostileGraph('${env.X} "x" \\'))).toContain('n1: "\\${env.X} \\"x\\" \\\\" {');
  });

  it('cannot open a Structurizr block, include a file or read a variable', () => {
    const text = writeStructurizr(hostileGraph('"\n!include x ${HOME} \\'));
    expect(text).not.toContain('${');
    expect(text).not.toMatch(/^\s*!/mu);
    expect(text).not.toContain('\\');
    expect(writeStructurizr(hostileGraph('{'))).toContain('softwareSystem "\'{\'"');
  });
});
