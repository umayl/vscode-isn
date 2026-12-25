import assert from "node:assert/strict";
import { describe, it } from "node:test";
import configuration from "../language-configuration.json" with { type: "json" };
import { lexLine } from "./support/lexer.ts";

// As VS Code compiles a wordPattern given as a string.
const wordPattern = new RegExp(configuration.wordPattern, "g");
const increase = new RegExp(configuration.indentationRules.increaseIndentPattern);
const decrease = new RegExp(configuration.indentationRules.decreaseIndentPattern);

/** The words of a line: each name, number or keyword with the tags that touch it, and each run of tags that follows no word. */
function lexedWords(line: string): string[] {
  const words: { start: number; end: number }[] = [];
  for (const token of lexLine(line)) {
    const text = line.slice(token.start, token.end);
    const head = token.kind === "name" || token.kind === "number" || token.kind === "undefined" || text === "inf";
    const word = words.at(-1);
    if (token.kind === "tag" && word?.end === token.start) {
      word.end = token.end;
    } else if (head || token.kind === "tag") {
      words.push({ start: token.start, end: token.end });
    }
  }
  return words.map(({ start, end }) => line.slice(start, end));
}

describe("the language configuration", () => {
  it("selects a name, number or keyword as one word with its tags, as in xₜ and x_t_t", () => {
    const source = [
      "ball(xₜ, v) {",
      "    [0_t ⇒ 2ₜ] : x·v − t²/2 + sqrt(1e3) * ∞ₜ + 1.5e-3ₜ + 2v + 1e + 2E+5,",
      "    [undefined_t => inf_t] : a_tb + x_t_t + xₜₜ + xₜ_t + xₜ_tb + x__t + _tx + 2_tx + _t + (a)ₜ + αβ + café + скорость,",
      "}",
    ];
    for (const line of source) {
      const words = [...line.matchAll(wordPattern)].map(([word]) => word);
      assert.deepEqual(words, lexedWords(line), line);
    }
    assert.deepEqual([..."xₜ + x_t + x_t_t + 2ₜ".matchAll(wordPattern)].map(([word]) => word), ["xₜ", "x_t", "x_t_t", "2ₜ"]);
  });

  it("indents after a line that leaves a bracket open", () => {
    for (const line of ["ball(xₜ, v) {", "    [0 ⇒ 1] : {", "    k: f(", "    [0 =>", "s { // a body"]) {
      assert.ok(increase.test(line), line);
    }
    for (const line of ["s { k: 1 }", "    k: f(1),", "// s {", "s { k: 1 } // {", "    [0 => 1] : 2,"]) {
      assert.ok(!increase.test(line), line);
    }
  });

  it("outdents a line that starts with a closing bracket", () => {
    for (const line of ["}", "    ]", "\t) {"]) {
      assert.ok(decrease.test(line), line);
    }
    for (const line of ["    k: 1 }", "    {"]) {
      assert.ok(!decrease.test(line), line);
    }
  });
});
