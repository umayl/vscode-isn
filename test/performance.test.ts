import assert from "node:assert/strict";
import { it } from "node:test";
import { tokenize } from "../scripts/textmate.ts";
import { isn } from "./support/grammar.ts";

// A stream in each spelling, and entries built to make a backtracking regex blow up (long tag
// runs that do or do not end a name, deep brackets, long numbers, names and superscripts) or to
// make the tokenizer itself quadratic (many tagged names and calls on one line).
const ascii = (i: number): string[] => [
  `ball${String(i)}(x_t, v) {`,
  "    [0_t => 2_t] : x*v - t^2/2 + sqrt(1e3) * inf_t, // a comment [ { (",
  "    [x_t => x_t + 2_t] : { velocity: v, mass: 2.5e-3 },",
  "    [undefined_t] : -inf,",
  "    k: sin(t)^-1 + a_tb_t_t,",
  "}",
  `g${String(i)}: 9.8 * progress`,
];
const unicode = (i: number): string[] => [
  `ball${String(i)}(xₜ, v) {`,
  "    [0ₜ ⇒ 2ₜ] : x·v − t²/2 + sqrt(1e3) · ∞ₜ, // a comment [ { (",
  "    [xₜ ⇒ xₜ + 2ₜ] : { velocity: v, mass: 2.5e-3 },",
  "    [undefinedₜ] : −∞,",
  "    k: sin(t)⁻¹ + αβₜₜ,",
  "}",
  `gₐ${String(i)}: 9.8 · progress`,
];
const adversarial = [
  "s {",
  `    a: x${"_t".repeat(2000)},`,
  `    b: a${"_t".repeat(2000)}b,`,
  `    c: ${"(".repeat(500)}1${")".repeat(500)},`,
  `    d: ${"9".repeat(4000)}.${"9".repeat(4000)}e+${"9".repeat(4000)},`,
  `    e: ${"x".repeat(8000)}: ${"=".repeat(4000)},`,
  `    f: 2${"²⁻".repeat(2000)},`,
  `    [${"a + ".repeat(2000)}a => ${"ₜ".repeat(2000)}] : ${"undefined_tx ".repeat(500)},`,
  "}",
];

it("tokenizes a generated 10,000-line file within a CPU-time bound", () => {
  const source: string[] = [...adversarial];
  for (let i = 0; source.length < 10_000; i += 1) {
    source.push(...(i % 2 === 0 ? ascii(i) : unicode(i)));
  }
  const text = source.slice(0, 10_000).join("\n");

  // CPU time rather than wall time, so that a busy machine does not fail the test.
  const start = process.cpuUsage();
  const tokens = tokenize(isn, text);
  const { user, system } = process.cpuUsage(start);
  const elapsed = (user + system) / 1000;

  assert.equal(tokens.length, 10_000);
  // 1.5 to 2 s of CPU on a busy laptop. A regex that backtracks, or a tag scoped through a
  // capture that the tokenizer must rescan (20 s on the tagged-names line alone), goes far past.
  assert.ok(elapsed < 8_000, `took ${elapsed.toFixed(0)} ms of CPU`);
});
