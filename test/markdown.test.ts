import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tokenize } from "../scripts/textmate.ts";
import { markdown } from "./support/grammar.ts";

const embedded = "meta.embedded.block.isn";

/** For each line of a Markdown document, its text if ISN highlights it, else null. */
function isnLines(document: string): (string | null)[] {
  return tokenize(markdown, document).map((line) =>
    line.some((token) => token.scopes.includes(embedded)) ? line.map((token) => token.text).join("") : null,
  );
}

describe("Markdown fences", () => {
  it("highlights ```isn and ~~~isn fences, in either case and with attributes", () => {
    for (const open of ["```isn", "~~~isn", "``` isn", "````ISN", "```isn title=\"ball.isn\"", "  ```isn"]) {
      const close = open.trim().startsWith("~") ? "~~~" : open.includes("````") ? "````" : "```";
      const indent = open.startsWith("  ") ? "  " : "";
      assert.deepEqual(isnLines(`Text\n\n${open}\n${indent}a: 1\n${indent}${close}\n\nAfter`), [null, null, null, `${indent}a: 1`, null, null, null], open);
    }
  });

  it("scopes the code as ISN inside the embedded block", () => {
    const [scopes] = tokenize(markdown, "```isn\nball(xₜ) { [⇒] : 1 }\n```")
      .flat()
      .filter((token) => token.text === "ₜ")
      .map((token) => token.scopes);
    assert.deepEqual(scopes, [
      "text.html.markdown",
      "markup.fenced_code.block.markdown",
      embedded,
      "meta.parameters.isn",
      "keyword.other.unit.tag.isn",
    ]);
  });

  it("ends the block at the closing fence even if ISN left a bracket open", () => {
    const lines = tokenize(markdown, "```isn\nball(x_t) {\n    [0 => 1\n```\n\n# Heading");
    assert.deepEqual(lines[3]?.map((token) => token.scopes.at(-1)), ["punctuation.definition.markdown"]);
    assert.ok(lines[5]?.every((token) => token.scopes.includes("markup.heading.markdown") && !token.scopes.includes(embedded)));
  });

  it("leaves other fences alone", () => {
    for (const open of ["```text", "```isnx", "```", "```rust"]) {
      assert.deepEqual(isnLines(`${open}\na: 1\n\`\`\``), [null, null, null], open);
    }
  });

  it("does not open a fence inside code or an HTML comment", () => {
    assert.deepEqual(isnLines("````text\n```isn\na: 1\n```\n````"), [null, null, null, null, null]);
    assert.deepEqual(isnLines("Text\n\n    code\n    ```isn\n    a: 1\n    ```"), [null, null, null, null, null, null]);
    assert.deepEqual(isnLines("<!--\n```isn\na: 1\n```\n-->"), [null, null, null, null, null]);
  });
});
