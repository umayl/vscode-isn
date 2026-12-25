import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { buildGrammar, GrammarError, grammars } from "../scripts/build-grammar.ts";
import { compileRegex } from "../scripts/textmate.ts";

const root = new URL("../", import.meta.url);
const read = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

/** Every regex in a built grammar, as [path, source]. */
function regexes(value: unknown, path: string): [string, string][] {
  if (Array.isArray(value)) {
    return value.flatMap((item: unknown, i) => regexes(item, `${path}[${String(i)}]`));
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, field]: [string, unknown]): [string, string][] =>
    ["match", "begin", "end", "while"].includes(key) && typeof field === "string" ? [[`${path}.${key}`, field]] : regexes(field, `${path}.${key}`),
  );
}

describe("the committed grammars", () => {
  for (const { source, target } of grammars) {
    it(`${target} is what ${source} builds to`, async () => {
      assert.equal(await read(target), buildGrammar(await read(source), source), `${target} is stale: run npm run build`);
    });

    it(`${target} has only regexes that Oniguruma compiles`, async () => {
      const found = regexes(JSON.parse(await read(target)), "grammar");
      assert.ok(found.length > 0);
      for (const [path, regex] of found) {
        // vscode-textmate fills back-references in end and while from the begin match before it
        // compiles them, so they are filled with sample text here.
        const filled = /\.(?:end|while)$/.test(path) ? regex.replace(/\\(\d+)/g, "x") : regex;
        await assert.doesNotReject(compileRegex(filled), path);
      }
    });
  }

  it("would notice a regex that Oniguruma rejects", async () => {
    await assert.rejects(compileRegex("a(b"));
  });
});

describe("the grammar build", () => {
  const valid = [
    "scopeName: source.test",
    "variables:",
    "  letter: '[a-z]'",
    "  word: '{{letter}}+'",
    "patterns:",
    "  - include: '#word'",
    "repository:",
    "  word:",
    "    match: '\\b{{word}}\\b'",
    "    name: variable.other.test",
    "",
  ].join("\n");

  const edited = (from: string, to: string): string => {
    assert.ok(valid.includes(from), `the valid grammar has no ${from}`);
    return valid.replace(from, to);
  };

  it("expands variables, including variables inside variables", () => {
    const built = JSON.parse(buildGrammar(valid, "test.yaml")) as { repository: Record<string, { match?: string }> };
    assert.equal(built.repository.word?.match, "\\b[a-z]+\\b");
  });

  for (const [mistake, yaml, message] of [
    ["an unknown variable", edited("{{word}}\\b", "{{wrod}}\\b"), /repository\.word\.match: unknown variable \{\{wrod\}\}/],
    ["an unused variable", edited("variables:\n", "variables:\n  spare: x\n"), /unused variables: spare/],
    ["a variable that refers to itself", edited("'{{letter}}+'", "'{{word}}+'"), /variable \{\{word\}\} refers to itself/],
    ["an include of a missing rule", edited("'#word'", "'#wrod'"), /patterns includes #wrod, which does not exist/],
    ["a rule that nothing includes", `${valid}  spare:\n    match: x\n`, /repository rules that nothing includes: spare/],
    ["an unknown key", edited("    name:", "    nmae:"), /repository\.word: unknown key "nmae"/],
    ["a begin without an end", edited("    match:", "    begin:"), /a rule that begins needs exactly one of end and while/],
    ["a capture not named by its group", `${valid}    captures:\n      first: { name: x }\n`, /a capture is named by its group number/],
    ["a grammar without patterns", edited("patterns:\n  - include: '#word'\n", ""), /the grammar has no patterns/],
  ] as const) {
    it(`rejects ${mistake}`, () => {
      assert.throws(() => buildGrammar(yaml, "test.yaml"), (error: unknown) => error instanceof GrammarError && message.test(error.message));
    });
  }
});
