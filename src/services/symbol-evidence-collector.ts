import * as vscode from 'vscode';

import { numberedExcerpt } from '../core/code-excerpt';
import {
  SYMBOL_CURSOR_LINES,
  SYMBOL_DEFINITION_CHARACTERS,
  SYMBOL_DEFINITION_LINES,
  SYMBOL_MAX_CALLERS,
  SYMBOL_MAX_DEFINITIONS,
  SYMBOL_MAX_USES,
  SYMBOL_PROVIDER_TIMEOUT_MS,
  SYMBOL_TRIES_PER_PLACE,
  SYMBOL_USE_CHARACTERS,
  SYMBOL_USE_LINES,
} from '../core/symbol-explanation.constants';
import { positionOf } from '../infrastructure/vscode-workspace-symbols';

import type { SymbolPlace, SymbolPlaceKind } from '../core/symbol-explanation.types';
import type { ProviderLocation } from '../infrastructure/vscode-workspace-symbols';
import type {
  CollectedSymbol,
  FoundPlace,
  SymbolEvidenceRequest,
} from './symbol-evidence-collector.types';

/** A provider that fails, is missing or does not answer in time has no answer. */
async function answered<T>(
  signal: AbortSignal,
  ask: () => Thenable<readonly T[] | undefined>,
): Promise<readonly T[]> {
  signal.throwIfAborted();
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(SYMBOL_PROVIDER_TIMEOUT_MS)]);
  const stopped = new Promise<undefined>((resolve) => {
    bounded.addEventListener(
      'abort',
      () => {
        resolve(undefined);
      },
      { once: true },
    );
  });
  try {
    const answer = await Promise.race([ask(), stopped]);
    signal.throwIfAborted();
    return answer ?? [];
  } catch {
    signal.throwIfAborted();
    return [];
  }
}

async function locations(
  { document, position, signal }: SymbolEvidenceRequest,
  command: string,
): Promise<readonly FoundPlace[]> {
  const found = await answered(signal, () =>
    vscode.commands.executeCommand<readonly ProviderLocation[] | undefined>(
      command,
      document.uri,
      position,
    ),
  );
  return found.flatMap((entry) => {
    const at = positionOf(entry);
    return at === undefined ? [] : [{ uri: at.uri, line: at.range.start.line + 1 }];
  });
}

async function callers({
  document,
  position,
  signal,
}: SymbolEvidenceRequest): Promise<readonly FoundPlace[]> {
  const [item] = await answered(signal, () =>
    vscode.commands.executeCommand<readonly vscode.CallHierarchyItem[] | undefined>(
      'vscode.prepareCallHierarchy',
      document.uri,
      position,
    ),
  );
  if (item === undefined) return [];
  const calls = await answered(signal, () =>
    vscode.commands.executeCommand<readonly vscode.CallHierarchyIncomingCall[] | undefined>(
      'vscode.provideIncomingCalls',
      item,
    ),
  );
  return calls.map(({ from, fromRanges }) => ({
    uri: from.uri,
    line: (fromRanges[0] ?? from.selectionRange).start.line + 1,
  }));
}

/** One place of every file before the second of any, so one busy file cannot fill the list. */
function spread(found: readonly FoundPlace[]): readonly FoundPlace[] {
  const seen = new Map<string, number>();
  return found
    .map((place) => {
      const file = place.uri.toString();
      const turn = seen.get(file) ?? 0;
      seen.set(file, turn + 1);
      return { place, turn };
    })
    .sort((left, right) => left.turn - right.turn)
    .map(({ place }) => place);
}

class PlaceReader {
  readonly places: SymbolPlace[] = [];
  readonly uris = new Map<string, vscode.Uri>();
  withheld = 0;
  private readonly seen = new Set<string>();

  constructor(private readonly request: SymbolEvidenceRequest) {}

  async take(kind: SymbolPlaceKind, found: readonly FoundPlace[], limit: number): Promise<void> {
    let kept = 0;
    for (const place of spread(found).slice(0, limit * SYMBOL_TRIES_PER_PLACE)) {
      if (kept >= limit) return;
      this.request.signal.throwIfAborted();
      const key = `${place.uri.toString()}:${String(place.line)}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      if (await this.add(kind, place)) kept += 1;
      else this.withheld += 1;
    }
  }

  private async add(kind: SymbolPlaceKind, { uri, line, from, to }: FoundPlace): Promise<boolean> {
    const relativePath = this.request.relativePath(uri);
    const file =
      relativePath === undefined ? undefined : await this.request.files.read(relativePath);
    if (file === undefined || line > file.lines.length) return false;
    const id = `P${String(this.places.length + 1)}`;
    const main = kind === 'definition' || kind === 'here';
    const last = main ? (to ?? line + SYMBOL_DEFINITION_LINES) : line + SYMBOL_USE_LINES;
    const excerpt = numberedExcerpt(
      file.lines,
      from ?? line - SYMBOL_USE_LINES,
      last,
      main ? SYMBOL_DEFINITION_CHARACTERS : SYMBOL_USE_CHARACTERS,
    );
    this.places.push({ id, kind, path: file.path, line, excerpt });
    this.uris.set(id, file.uri);
    return true;
  }
}

/** The selected text, or the lines around the cursor. */
function askedPlace({ document, position, selection }: SymbolEvidenceRequest): FoundPlace {
  if (!selection.isEmpty) {
    const line = selection.start.line + 1;
    return { uri: document.uri, line, from: line, to: selection.end.line + 1 };
  }
  return {
    uri: document.uri,
    line: position.line + 1,
    from: position.line + 1 - SYMBOL_CURSOR_LINES,
    to: position.line + 1 + SYMBOL_CURSOR_LINES,
  };
}

/**
 * Reads where a name is defined, called and used, as VS Code's own providers report it.
 *
 * Every place in the result was opened and has that line. Without any answer from a language
 * service, the result holds only the text the user asked about.
 */
export async function collectSymbolEvidence(
  request: SymbolEvidenceRequest,
): Promise<CollectedSymbol> {
  const [definitions, references, incoming] = await Promise.all([
    locations(request, 'vscode.executeDefinitionProvider'),
    locations(request, 'vscode.executeReferenceProvider'),
    callers(request),
  ]);
  const reader = new PlaceReader(request);
  await reader.take('definition', definitions, SYMBOL_MAX_DEFINITIONS);
  if (reader.places.length === 0) await reader.take('here', [askedPlace(request)], 1);
  await reader.take('caller', incoming, SYMBOL_MAX_CALLERS);
  await reader.take('use', references, SYMBOL_MAX_USES);
  return {
    evidence: {
      name: request.name,
      places: reader.places,
      callersFound: incoming.length,
      usesFound: references.length,
      withheld: reader.withheld,
      languageService: definitions.length + references.length + incoming.length > 0,
    },
    uris: reader.uris,
  };
}
