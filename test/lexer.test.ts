import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lexLine, type Kind } from "./support/lexer.ts";

const kinds = (line: string): string[] => lexLine(line).map((token) => `${token.kind} ${line.slice(token.start, token.end)}`);

// The cases of the unit tests in src/lex.rs, and the edges the README test relies on.
describe("the lexer replica", () => {
  it("lexes both spellings to the same kinds", () => {
    const only = (line: string): Kind[] => lexLine(line).map((token) => token.kind);
    assert.deepEqual(only("[xₜ ⇒ ∞ₜ]"), only("[x_t => inf_t]"));
    assert.deepEqual(only("a·b − c"), only("a*b - c"));
    assert.deepEqual(kinds("x⁻¹"), ["name x", "operator ⁻", "superscript ¹"]);
  });

  it("splits trailing tags off names, repeatedly", () => {
    assert.deepEqual(kinds("x_t_t"), ["name x", "tag _t", "tag _t"]);
    assert.deepEqual(kinds("(a)_t"), ["bracket (", "name a", "bracket )", "tag _t"]);
    assert.deepEqual(kinds("undefined_t"), ["undefined undefined", "tag _t"]);
    assert.deepEqual(kinds("x_tt a_tb x__t _t"), ["name x_tt", "name a_tb", "name x_", "tag _t", "tag _t"]);
  });

  it("follows the letters of the grammar", () => {
    assert.deepEqual(kinds("ΔA"), ["name ΔA"]);
    assert.deepEqual(kinds("× ÷ ½"), ["unknown ×", "unknown ÷", "unknown ½"]);
  });

  it("takes a dot or an exponent into a number only before a digit", () => {
    assert.deepEqual(kinds("1.5e-3 1. 2e 3e+x"), [
      "number 1.5e-3",
      "number 1",
      "unknown .",
      "number 2",
      "name e",
      "number 3",
      "name e",
      "operator +",
      "name x",
    ]);
  });

  it("ends a superscript run at a minus after digits, and a line at a comment", () => {
    assert.deepEqual(kinds("x²⁻¹ // [ ]"), ["name x", "superscript ²", "operator ⁻", "superscript ¹", "comment // [ ]"]);
    assert.deepEqual(kinds("a = > => b"), ["name a", "unknown =", "unknown >", "arrow =>", "name b"]);
  });
});
