import { contributedGrammars, createRegistry, loadGrammar, tokenize, type Token } from "../../scripts/textmate.ts";

const registry = createRegistry([
  ...contributedGrammars,
  { scopeName: "text.html.markdown", path: new URL("../fixtures/markdown.tmLanguage.json", import.meta.url) },
]);

export const isn = await loadGrammar(registry, "source.isn");
export const markdown = await loadGrammar(registry, "text.html.markdown");

export type Pair = readonly [text: string, scope: string];

export function innermost(token: Token): string {
  return token.scopes.at(-1) ?? "";
}

// Only the whitespace of the lexer, so that a stray no-break space still shows.
const blank = (token: Token): boolean => /^[ \t\r]*$/.test(token.text);

/** The tokens of an ISN program that are not blank, as [text, innermost scope] pairs. */
export function pairs(source: string): Pair[] {
  return tokenize(isn, source)
    .flat()
    .filter((token) => !blank(token))
    .map((token) => [token.text, innermost(token)]);
}

/** The pairs of an expression read as the value of a body entry, `[=>] : expression`. */
export function value(expression: string): Pair[] {
  return tokenize(isn, `s { [=>] : ${expression} }`)
    .flat()
    .filter((token) => !blank(token) && token.scopes.includes("meta.value.isn"))
    .map((token) => [token.text, innermost(token)]);
}

/** The full scope stack of each token whose text is `text`, in order. */
export function scopesOf(source: string, text: string, grammar = isn): (readonly string[])[] {
  return tokenize(grammar, source)
    .flat()
    .filter((token) => token.text === text)
    .map((token) => token.scopes);
}
