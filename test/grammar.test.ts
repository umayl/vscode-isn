import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pairs, scopesOf, value } from "./support/grammar.ts";

const name = "variable.other.isn";
const tag = "keyword.other.unit.tag.isn";
const number = "constant.numeric.decimal.isn";
const power = "constant.numeric.decimal.superscript.isn";
const arithmetic = "keyword.operator.arithmetic.isn";
const scopeArrow = "keyword.operator.arrow.scope.isn";
const valueArrow = "invalid.illegal.operator.arrow.value.isn";
const undefinedScope = "constant.language.undefined.isn";
const infinity = "constant.language.infinity.isn";
const invalid = "invalid.illegal.character.isn";
const key = "support.type.property-name.isn";
const binding = "entity.name.function.binding.isn";
const separator = "punctuation.separator.key-value.isn";
const comma = "punctuation.separator.comma.isn";
const comment = "comment.line.double-slash.isn";
const commentStart = "punctuation.definition.comment.isn";
const stream = "entity.name.function.isn";
const anchor = "variable.parameter.anchor.isn";
const input = "variable.parameter.input.isn";
const openScope = "punctuation.section.scope.begin.isn";
const closeScope = "punctuation.section.scope.end.isn";
const openBlock = "punctuation.section.block.begin.isn";
const closeBlock = "punctuation.section.block.end.isn";
const openParens = "punctuation.section.parens.begin.isn";
const closeParens = "punctuation.section.parens.end.isn";
const openArgs = "punctuation.definition.arguments.begin.isn";
const closeArgs = "punctuation.definition.arguments.end.isn";
const openParams = "punctuation.definition.parameters.begin.isn";
const closeParams = "punctuation.definition.parameters.end.isn";

describe("tags", () => {
  it("splits a run of trailing tags off a name as one token", () => {
    assert.deepEqual(value("x_t_t"), [["x", name], ["_t_t", tag]]);
    assert.deepEqual(value("xₜₜ"), [["x", name], ["ₜₜ", tag]]);
    assert.deepEqual(value("xₜ_t"), [["x", name], ["ₜ_t", tag]]);
    assert.deepEqual(value("x_tₜ"), [["x", name], ["_tₜ", tag]]);
  });

  it("keeps a `_t` that more name characters follow inside the name", () => {
    for (const word of ["a_tb", "x_tt", "_tx", "a_t_tb", "a_t1"]) {
      assert.deepEqual(value(word), [[word, name]], word);
    }
    assert.deepEqual(value("a_tb_t"), [["a_tb", name], ["_t", tag]]);
  });

  it("splits `_t` pairs from the end of a name, as the lexer does", () => {
    assert.deepEqual(value("x__t"), [["x_", name], ["_t", tag]]);
    assert.deepEqual(value("_t"), [["_t", tag]]);
    assert.deepEqual(value("_t_t"), [["_t_t", tag]]);
  });

  it("tags numbers, keywords and brackets", () => {
    assert.deepEqual(value("2_t"), [["2", number], ["_t", tag]]);
    assert.deepEqual(value("2ₜ"), [["2", number], ["ₜ", tag]]);
    assert.deepEqual(value("2"), [["2", number]]);
    assert.deepEqual(value("2_tx"), [["2", number], ["_tx", name]]);
    assert.deepEqual(value("inf_t + ∞ₜ"), [["inf", infinity], ["_t", tag], ["+", arithmetic], ["∞", infinity], ["ₜ", tag]]);
    assert.deepEqual(value("(a)_t"), [["(", openParens], ["a", name], [")", closeParens], ["_t", tag]]);
    assert.deepEqual(value("(a)ₜ"), [["(", openParens], ["a", name], [")", closeParens], ["ₜ", tag]]);
  });

  it("scopes a tag set off by a space", () => {
    assert.deepEqual(value("x _t"), [["x", name], ["_t", tag]]);
    assert.deepEqual(pairs("s(x _t) {}").slice(2, 4), [["x", anchor], ["_t", tag]]);
  });
});

describe("scopes and paths", () => {
  it("tells the catcher from a scope that starts at undefined", () => {
    for (const catcher of ["[undefined_t]", "[undefinedₜ]", "[ undefined ]"]) {
      const scopes = scopesOf(`s {\n    ${catcher} : 0,\n}`, "undefined")[0];
      assert.ok(scopes?.includes("meta.scope.catcher.isn"), catcher);
    }
    for (const scope of ["[undefined_t => 3_t]", "[undefinedₜ ⇒ 3ₜ]"]) {
      const scopes = scopesOf(`s {\n    ${scope} : 0,\n}`, "undefined")[0];
      assert.ok(scopes?.includes("meta.scope.isn") === true && !scopes.includes("meta.scope.catcher.isn"), scope);
    }
    assert.deepEqual(pairs("s { [undefined_t => 3_t] : 1 }").slice(2, 9), [
      ["[", openScope],
      ["undefined", undefinedScope],
      ["_t", tag],
      ["=>", scopeArrow],
      ["3", number],
      ["_t", tag],
      ["]", closeScope],
    ]);
  });

  it("scopes arrows in brackets and marks value-position arrows as invalid", () => {
    assert.deepEqual(pairs("s { [0_t => 1_t] : 0 => 1 }").slice(2), [
      ["[", openScope],
      ["0", number],
      ["_t", tag],
      ["=>", scopeArrow],
      ["1", number],
      ["_t", tag],
      ["]", closeScope],
      [":", separator],
      ["0", number],
      ["=>", valueArrow],
      ["1", number],
      ["}", closeBlock],
    ]);
    assert.deepEqual(
      pairs("s { [0ₜ ⇒ 1ₜ] : 0 ⇒ 1 }")
        .filter(([text]) => text === "⇒")
        .map(([, scope]) => scope),
      [scopeArrow, valueArrow],
    );
  });

  it("accepts scopes with either endpoint left out", () => {
    for (const [scope, inner] of [
      ["[⇒]", [["⇒", scopeArrow]]],
      ["[=>]", [["=>", scopeArrow]]],
      ["[0ₜ ⇒]", [["0", number], ["ₜ", tag], ["⇒", scopeArrow]]],
      ["[=> 2_t]", [["=>", scopeArrow], ["2", number], ["_t", tag]]],
      ["[2_t]", [["2", number], ["_t", tag]]],
    ] as const) {
      assert.deepEqual(pairs(`s { ${scope} : 1 }`).slice(2, -3), [["[", openScope], ...inner, ["]", closeScope]], scope);
    }
  });

  it("marks value-position arrows invalid inside calls and parentheses", () => {
    assert.deepEqual(
      value("f(0 => 1) + (a ⇒ b)").filter(([, scope]) => scope === valueArrow).length,
      2,
    );
  });
});

describe("names and keywords", () => {
  it("scopes undefined, inf and ∞ as keywords only when they are whole names", () => {
    assert.deepEqual(value("undefined"), [["undefined", undefinedScope]]);
    assert.deepEqual(value("inf"), [["inf", infinity]]);
    assert.deepEqual(value("-∞"), [["-", arithmetic], ["∞", infinity]]);
    for (const word of ["infinity", "undefinedx", "inf_tx", "xinf", "Inf"]) {
      assert.deepEqual(value(word), [[word, name]], word);
    }
  });

  it("scopes t and progress as ordinary names that can be bound", () => {
    assert.deepEqual(value("t * progress"), [
      ["t", name],
      ["*", arithmetic],
      ["progress", name],
    ]);
    assert.deepEqual(value("t_t"), [["t", name], ["_t", tag]]);
    assert.deepEqual(pairs("t: progress\nprogress: t"), [
      ["t", binding],
      [":", separator],
      ["progress", name],
      ["progress", binding],
      [":", separator],
      ["t", name],
    ]);
    for (const word of ["tt", "t1", "progression", "a_t_t_tt"]) {
      assert.deepEqual(value(word), [[word, name]], word);
    }
  });

  it("scopes names in every letter range of the lexer", () => {
    for (const word of ["αβ", "Ωmega", "скорость", "café", "Ÿx", "x2"]) {
      assert.deepEqual(value(word), [[word, name]], word);
    }
    assert.deepEqual(value("θₜ"), [["θ", name], ["ₜ", tag]]);
  });

  it("scopes natives and stream calls, with the parenthesis on the same line", () => {
    assert.deepEqual(value("sqrt(2) + ball(1)"), [
      ["sqrt", "support.function.builtin.isn"],
      ["(", openArgs],
      ["2", number],
      [")", closeArgs],
      ["+", arithmetic],
      ["ball", stream],
      ["(", openArgs],
      ["1", number],
      [")", closeArgs],
    ]);
    for (const native of ["exp", "sin", "cos", "sqrt", "floor"]) {
      assert.equal(value(`${native}(t)`)[0]?.[1], "support.function.builtin.isn", native);
      assert.equal(value(`${native}x(t)`)[0]?.[1], stream, `${native}x`);
      assert.equal(value(native)[0]?.[1], name, `${native} without a call`);
    }
    assert.deepEqual(value("x_t(1)").slice(0, 3), [["x", stream], ["_t", tag], ["(", openArgs]]);
    assert.deepEqual(pairs("s {\n    [=>] : f\n        (1),\n}").slice(6, 10), [
      ["f", name],
      ["(", openParens],
      ["1", number],
      [")", closeParens],
    ]);
  });
});

describe("numbers and operators", () => {
  it("scopes whole numbers, decimals and exponents as one token", () => {
    for (const literal of ["12", "0.3", "1e9", "1.5e-3", "2E+10"]) {
      assert.deepEqual(value(literal), [[literal, number]], literal);
    }
  });

  it("leaves a dot or an exponent without digits out of the number", () => {
    assert.deepEqual(value("1. + 2"), [["1", number], [".", invalid], ["+", arithmetic], ["2", number]]);
    assert.deepEqual(value(".5"), [[".", invalid], ["5", number]]);
    assert.deepEqual(value("2e"), [["2", number], ["e", name]]);
    assert.deepEqual(value("1e+x"), [["1", number], ["e", name], ["+", arithmetic], ["x", name]]);
    assert.deepEqual(value("12abc"), [["12", number], ["abc", name]]);
  });

  it("scopes operators in both spellings", () => {
    assert.deepEqual(
      value("a + b - c * d / e ^ f − g · h")
        .filter((_, i) => i % 2 === 1)
        .map(([text, scope]) => `${text} ${scope}`),
      ["+", "-", "*", "/", "^", "−", "·"].map((op) => `${op} ${arithmetic}`),
    );
  });

  it("scopes superscript powers after names, numbers and brackets", () => {
    assert.deepEqual(value("x²"), [["x", name], ["²", power]]);
    assert.deepEqual(value("xₜ²"), [["x", name], ["ₜ", tag], ["²", power]]);
    assert.deepEqual(value("t¹⁰"), [["t", name], ["¹⁰", power]]);
    assert.deepEqual(value("x⁻¹"), [["x", name], ["⁻", arithmetic], ["¹", power]]);
    assert.deepEqual(value("(a + b)²"), [["(", openParens], ["a", name], ["+", arithmetic], ["b", name], [")", closeParens], ["²", power]]);
    assert.deepEqual(value("sin(t)⁻²").slice(-2), [["⁻", arithmetic], ["²", power]]);
    assert.deepEqual(value("2²"), [["2", number], ["²", power]]);
  });

  it("starts a new power at a minus after superscript digits", () => {
    assert.deepEqual(value("x²⁻¹"), [["x", name], ["²", power], ["⁻", arithmetic], ["¹", power]]);
  });
});

describe("comments", () => {
  it("runs a comment to the end of the line outside brackets", () => {
    assert.deepEqual(pairs("// a [ { (\nspeed: 3 // m/s"), [
      ["//", commentStart],
      [" a [ { (", comment],
      ["speed", binding],
      [":", separator],
      ["3", number],
      ["//", commentStart],
      [" m/s", comment],
    ]);
  });

  it("hides a closing bracket inside a comment, so the bracket stays open", () => {
    const tokens = pairs("s {\n    [a // ]\n        => b] : 1,\n}");
    assert.deepEqual(tokens.slice(2, 10), [
      ["[", openScope],
      ["a", name],
      ["//", commentStart],
      [" ]", comment],
      ["=>", scopeArrow],
      ["b", name],
      ["]", closeScope],
      [":", separator],
    ]);
    assert.ok(scopesOf("s(x_t // )\n  , v) {}", "v")[0]?.includes("meta.parameters.isn"));
  });

  it("starts a comment at `//` right after a token, but not at `/ /`", () => {
    assert.deepEqual(pairs("a: x//y"), [["a", binding], [":", separator], ["x", name], ["//", commentStart], ["y", comment]]);
    assert.deepEqual(value("x / /y"), [["x", name], ["/", arithmetic], ["/", arithmetic], ["y", name]]);
  });
});

describe("definitions", () => {
  it("scopes a stream, its anchors and its inputs in both spellings", () => {
    for (const [source, tagText] of [["ball(xₜ, v) {}", "ₜ"], ["ball(x_t, v) {}", "_t"]] as const) {
      assert.deepEqual(pairs(source), [
        ["ball", stream],
        ["(", openParams],
        ["x", anchor],
        [tagText, tag],
        [",", comma],
        ["v", input],
        [")", closeParams],
        ["{", openBlock],
        ["}", closeBlock],
      ]);
    }
  });

  it("scopes keyed entries and block values", () => {
    assert.deepEqual(pairs("s {\n    [=>] : { velocity: v, mass: 2 },\n}").slice(6), [
      ["{", openBlock],
      ["velocity", key],
      [":", separator],
      ["v", name],
      [",", comma],
      ["mass", key],
      [":", separator],
      ["2", number],
      ["}", closeBlock],
      [",", comma],
      ["}", closeBlock],
    ]);
  });

  it("ends a top-level binding at the line break unless a bracket is open", () => {
    assert.deepEqual(pairs("g: 9.8\nball(x_t) {}").slice(0, 4), [["g", binding], [":", separator], ["9.8", number], ["ball", stream]]);
    const held = "config: {\n    velocity: v,\n}\nnext: 1";
    assert.ok(scopesOf(held, "velocity")[0]?.includes("meta.binding.isn"));
    assert.deepEqual(pairs(held).slice(-3), [["next", binding], [":", separator], ["1", number]]);
  });

  it("scopes parameterized top-level bindings without changing block entries", () => {
    assert.deepEqual(pairs("half(x): x / 2"), [
      ["half", binding],
      ["(", openParams],
      ["x", input],
      [")", closeParams],
      [":", separator],
      ["x", name],
      ["/", arithmetic],
      ["2", number],
    ]);
    assert.deepEqual(pairs("f(a_t, v): v"), [
      ["f", binding],
      ["(", openParams],
      ["a", anchor],
      ["_t", tag],
      [",", comma],
      ["v", input],
      [")", closeParams],
      [":", separator],
      ["v", name],
    ]);
    assert.deepEqual(pairs("s { state: closed, f(x), }").slice(2, 12), [
      ["state", key],
      [":", separator],
      ["closed", name],
      [",", comma],
      ["f", stream],
      ["(", openArgs],
      ["x", name],
      [")", closeArgs],
      [",", comma],
      ["}", closeBlock],
    ]);
  });

  it("highlights wrapped parameter lists in shorthand bindings and stream headers", () => {
    const wrappedBinding = pairs("half(\n // input\n x // close next\n): x")
      .filter(([, scope]) => scope !== comment && scope !== commentStart);
    assert.deepEqual(wrappedBinding, [
      ["half", stream],
      ["(", openParams],
      ["x", input],
      [")", closeParams],
      [":", separator],
      ["x", name],
    ]);
    assert.deepEqual(pairs("half(\n x\n) { }").slice(0, 5), [
      ["half", stream],
      ["(", openParams],
      ["x", input],
      [")", closeParams],
      ["{", openBlock],
    ]);
  });

  it("scopes a call entry in a body", () => {
    assert.deepEqual(pairs("s {\n    velocity(x_t, falling),\n}").slice(2, 6), [
      ["velocity", stream],
      ["(", openArgs],
      ["x", name],
      ["_t", tag],
    ]);
  });
});

describe("recovery", () => {
  it("survives brackets left open at the end of the file", () => {
    for (const source of ["s {\n    [0 => 1", "s(xₜ", "a: (1 + 2", "s { [=>] : f(1, ", "s {\n    k: {", "s {\n    [⇒] : 1 //"]) {
      const tokens = pairs(source);
      assert.ok(tokens.length > 0, source);
      for (const [text, scope] of tokens) {
        assert.ok(!scope.startsWith("meta.") && scope !== "source.isn", `${JSON.stringify(text)} in ${JSON.stringify(source)} has no scope of its own`);
      }
    }
  });

  it("closes an unclosed scope at the colon and goes on with the value", () => {
    assert.deepEqual(pairs("s { [0 => 1 : 2, [⇒] : 3 }").slice(6), [
      [":", separator],
      ["2", number],
      [",", comma],
      ["[", openScope],
      ["⇒", scopeArrow],
      ["]", closeScope],
      [":", separator],
      ["3", number],
      ["}", closeBlock],
    ]);
  });

  it("ends a value at the next entry when a comma is missing", () => {
    assert.deepEqual(pairs("s {\n    [0 => 1] : 2\n    [1 =>] : 3\n}").slice(9, 11), [["[", openScope], ["1", number]]);
    assert.deepEqual(pairs("s {\n    a: 1\n    b: 2\n}").slice(5, 7), [["b", key], [":", separator]]);
  });

  it("closes a call or parentheses left open at the end of the block", () => {
    assert.deepEqual(pairs("s { [=>] : f(1 }\nnext: 2").slice(-4), [["}", closeBlock], ["next", binding], [":", separator], ["2", number]]);
    assert.deepEqual(pairs("s { [=>] : (1 }\nnext: 2").slice(-4), [["}", closeBlock], ["next", binding], [":", separator], ["2", number]]);
  });
});

describe("invalid characters", () => {
  it("marks exactly the characters the lexer rejects", () => {
    assert.deepEqual(value("x = 1 > y"), [["x", name], ["=", invalid], ["1", number], [">", invalid], ["y", name]]);
    assert.deepEqual(value("a × ½"), [["a", name], ["×", invalid], ["½", invalid]]);
    assert.deepEqual(value("a\u00A0b"), [["a", name], ["\u00A0", invalid], ["b", name]]);
    assert.deepEqual(value("a # b"), [["a", name], ["#", invalid], ["b", name]]);
  });

  it("keeps recognized arrows as one token while marking their value use invalid", () => {
    assert.deepEqual(value("a => b"), [["a", name], ["=>", valueArrow], ["b", name]]);
    assert.deepEqual(value("a ⇒ b"), [["a", name], ["⇒", valueArrow], ["b", name]]);
    assert.deepEqual(value("a ==> b"), [["a", name], ["=", invalid], ["=>", valueArrow], ["b", name]]);
    assert.deepEqual(value("a =>> b"), [["a", name], ["=>", valueArrow], [">", invalid], ["b", name]]);
  });

  it("leaves every character of a legal program unmarked", () => {
    const source = "ball(xₜ, v) {\n    [0_t ⇒ 2ₜ] : x·v − t²/2 + sqrt(1e3) * ∞ₜ,\n    [undefined_t] : -inf,\n    k: { a: progress⁻¹ },\n}";
    assert.deepEqual(
      pairs(source).filter(([, scope]) => scope.startsWith("invalid")),
      [],
    );
  });
});
