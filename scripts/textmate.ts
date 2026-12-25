// Loads the extension's grammars into vscode-textmate, the tokenizer VS Code itself runs, so
// that the tests and the screenshot see exactly the tokens the editor would.

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import oniguruma from "vscode-oniguruma";
import textmate from "vscode-textmate";
import type { IGrammar, IOnigLib, IRawTheme, IToken, Registry } from "vscode-textmate";
import manifest from "../package.json" with { type: "json" };

export interface GrammarFile {
  readonly scopeName: string;
  readonly path: URL;
  readonly injectTo?: readonly string[];
}

export interface Token {
  readonly text: string;
  readonly scopes: readonly string[];
}

const root = new URL("../", import.meta.url);

interface ContributedGrammar {
  readonly scopeName: string;
  readonly path: string;
  readonly injectTo?: readonly string[];
}

const contributed: readonly ContributedGrammar[] = manifest.contributes.grammars;

/** The grammars package.json contributes, wired as VS Code wires them. */
export const contributedGrammars: readonly GrammarFile[] = contributed.map(({ scopeName, path, injectTo }) => ({
  scopeName,
  path: new URL(path, root),
  ...(injectTo === undefined ? {} : { injectTo }),
}));

let onigLib: Promise<IOnigLib> | undefined;

function loadOniguruma(): Promise<IOnigLib> {
  onigLib ??= (async () => {
    const wasm = createRequire(import.meta.url).resolve("vscode-oniguruma/release/onig.wasm");
    await oniguruma.loadWASM(await readFile(wasm));
    return {
      createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
      createOnigString: (text) => new oniguruma.OnigString(text),
    };
  })();
  return onigLib;
}

/** Compiles a regex with the engine VS Code uses, throwing if Oniguruma rejects it. */
export async function compileRegex(source: string): Promise<void> {
  await loadOniguruma();
  new oniguruma.OnigScanner([source]).dispose();
}

export function createRegistry(files: readonly GrammarFile[], theme?: IRawTheme): Registry {
  return new textmate.Registry({
    onigLib: loadOniguruma(),
    ...(theme === undefined ? {} : { theme }),
    loadGrammar: async (scopeName) => {
      const file = files.find((f) => f.scopeName === scopeName);
      return file === undefined ? null : textmate.parseRawGrammar(await readFile(file.path, "utf8"), fileURLToPath(file.path));
    },
    getInjections: (scopeName) => files.filter((f) => f.injectTo?.includes(scopeName)).map((f) => f.scopeName),
  });
}

export async function loadGrammar(registry: Registry, scopeName: string): Promise<IGrammar> {
  const grammar = await registry.loadGrammar(scopeName);
  if (grammar === null) {
    throw new Error(`no grammar for ${scopeName}`);
  }
  return grammar;
}

/** Splits text into lines as the editor does and tokenizes them in order. */
export function lines(text: string): string[] {
  return text.split(/\r?\n/);
}

export function tokenize(grammar: IGrammar, text: string): Token[][] {
  return tokenizeText(grammar, text).lines;
}

export interface Tokenized {
  readonly lines: Token[][];
  /** How many begin/end rules are still open after the last line. */
  readonly open: number;
}

export function tokenizeText(grammar: IGrammar, text: string): Tokenized {
  let state = textmate.INITIAL;
  const tokens = lines(text).map((line) => {
    const result = grammar.tokenizeLine(line, state);
    state = result.ruleStack;
    return result.tokens.map((token: IToken) => ({ text: line.slice(token.startIndex, token.endIndex), scopes: token.scopes }));
  });
  // The stack holds the grammar's root rule under every rule that is still open.
  return { lines: tokens, open: state.depth - 1 };
}
