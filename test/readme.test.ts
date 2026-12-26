// Tokenizes every ISN program in the README of umayl/isn and checks the grammar against the
// lexer: no character is marked invalid, each token the lexer produces is exactly one grammar
// token, with a scope that fits its kind, and the brackets the grammar opens it also closes. The
// one exception to one token each is a run of tags, such as `_tₜ`, which the grammar scopes as
// one token.
//
// The README is read from ISN_README, or from ../isn/README.md beside this repository. A program
// block is fenced ```isn or ```text, unless its first line shows that it is something else.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { lines, tokenize, tokenizeText, type Token } from "../scripts/textmate.ts";
import { innermost, isn, markdown } from "./support/grammar.ts";
import { lexLine, type Kind, type LexToken } from "./support/lexer.ts";

const path = process.env.ISN_README ?? fileURLToPath(new URL("../../isn/README.md", import.meta.url));

async function readReadme(): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (process.env.ISN_README === undefined && (error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

const readme = await readReadme();

interface Block {
  readonly info: string;
  // The index of the README line after the opening fence.
  readonly first: number;
  readonly lines: readonly string[];
}

function fencedBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let open: { fence: string; indent: number; info: string; first: number; lines: string[] } | undefined;
  lines(text).forEach((line, i) => {
    if (open === undefined) {
      const fence = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
      if (fence !== null) {
        open = { fence: fence[2] ?? "", indent: fence[1]?.length ?? 0, info: (fence[3] ?? "").toLowerCase(), first: i + 1, lines: [] };
      }
    } else if (new RegExp(`^\\s*${open.fence.charAt(0)}{${String(open.fence.length)},}\\s*$`).test(line)) {
      blocks.push(open);
      open = undefined;
    } else {
      // A fence's indentation is removed from each of its lines.
      open.lines.push(line.replace(new RegExp(`^ {0,${String(open.indent)}}`), ""));
    }
  });
  return blocks;
}

// First lines of fenced text that is not ISN: the grammar in EBNF, a trace of `read(`, a
// diagnostic, and the usage line of the `isn` tool.
const notPrograms = ["/*", "read(", "error:", "warning:", "hint:", "info:", "usage:"];

const isProgram = (block: Block): boolean =>
  (block.info === "isn" || block.info === "text") && !notPrograms.some((prefix) => (block.lines[0] ?? "").startsWith(prefix));

const scopeOf: Record<Exclude<Kind, "comment" | "unknown">, RegExp> = {
  number: /^constant\.numeric\.decimal\.isn$/,
  superscript: /^constant\.numeric\.decimal\.superscript\.isn$/,
  name: /^(?:variable\.(?:other|parameter\.anchor|parameter\.input)|support\.type\.property-name|support\.function\.builtin|entity\.name\.function(?:\.binding)?)\.isn$/,
  tag: /^keyword\.other\.unit\.tag\.isn$/,
  arrow: /^(?:keyword\.operator\.arrow\.scope|invalid\.illegal\.operator\.arrow\.value)\.isn$/,
  inf: /^constant\.language\.infinity\.isn$/,
  undefined: /^constant\.language\.undefined\.isn$/,
  bracket: /^punctuation\.(?:section\.(?:scope|block|parens)|definition\.(?:arguments|parameters))\.(?:begin|end)\.isn$/,
  colon: /^punctuation\.separator\.key-value\.isn$/,
  comma: /^punctuation\.separator\.comma\.isn$/,
  operator: /^keyword\.operator\.arithmetic\.isn$/,
};

/** Joins tags that touch into one token, as the grammar scopes them. */
function joinTagRuns(lexed: readonly LexToken[]): LexToken[] {
  const joined: LexToken[] = [];
  for (const token of lexed) {
    const last = joined.at(-1);
    if (token.kind === "tag" && last?.kind === "tag" && last.end === token.start) {
      joined[joined.length - 1] = { ...last, end: token.end };
    } else {
      joined.push(token);
    }
  }
  return joined;
}

/** What is wrong with the grammar's tokens for one line, given the lexer's. */
function mismatches(line: string, lexed: readonly LexToken[], tokens: readonly Token[]): string[] {
  const problems: string[] = [];
  const spans: { start: number; token: Token }[] = [];
  let offset = 0;
  for (const token of tokens) {
    spans.push({ start: offset, token });
    offset += token.text.length;
    if (token.scopes.some((scope) => scope.startsWith("invalid"))) {
      problems.push(`${JSON.stringify(token.text)} is marked invalid`);
    }
  }
  for (const { kind, start, end } of joinTagRuns(lexed)) {
    const text = JSON.stringify(line.slice(start, end));
    const token = spans.find((span) => span.start === start)?.token;
    if (kind === "unknown") {
      problems.push(`the lexer rejects ${text}`);
    } else if (kind === "comment") {
      // A comment runs to the end of the line, so every grammar token from its start is in it.
      const inside = spans.filter((span) => span.start >= start);
      if (inside.length === 0 || !inside.every((span) => span.token.scopes.includes("comment.line.double-slash.isn"))) {
        problems.push(`the comment ${text} is not scoped as one`);
      }
    } else if (token?.text.length !== end - start) {
      problems.push(`${text} (${kind}) is not one grammar token`);
    } else if (!scopeOf[kind].test(innermost(token))) {
      problems.push(`${text} (${kind}) is scoped ${innermost(token)}`);
    }
  }
  return problems;
}

const closers: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const bracketScope = /^punctuation\.(section\.(?:scope|block|parens)|definition\.(?:arguments|parameters))\.(begin|end)\.isn$/;

/** What is unbalanced among the brackets the grammar scopes in one block. */
function unbalanced(block: Block): string[] {
  const { lines: tokenLines, open } = tokenizeText(isn, block.lines.join("\n"));
  const at = (line: number): string => `README line ${String(block.first + line + 1)}`;
  const problems: string[] = [];
  const stack: { text: string; kind: string; line: number }[] = [];
  tokenLines.forEach((tokens, line) => {
    for (const token of tokens) {
      const [, kind = "", side] = bracketScope.exec(innermost(token)) ?? [];
      if (side === "begin") {
        stack.push({ text: token.text, kind, line });
      } else if (side === "end") {
        const opener = stack.pop();
        if (opener === undefined || closers[opener.text] !== token.text || opener.kind !== kind) {
          const opened = opener === undefined ? "nothing" : `${JSON.stringify(opener.text)} (${opener.kind})`;
          problems.push(`${at(line)}: ${JSON.stringify(token.text)} (${kind}) closes ${opened}`);
        }
      }
    }
  });
  for (const opener of stack) {
    problems.push(`${at(opener.line)}: ${JSON.stringify(opener.text)} (${opener.kind}) is never closed`);
  }
  if (open > 0) {
    problems.push(`${at(block.lines.length - 1)}: ${String(open)} grammar rules are still open at the end of the block`);
  }
  return problems;
}

describe("the README of umayl/isn", { skip: readme === undefined ? `no README at ${path}; set ISN_README` : false }, () => {
  const blocks = fencedBlocks(readme ?? "").filter(isProgram);

  it("has program blocks to check", (t) => {
    assert.ok(blocks.length > 0, `no ISN program blocks in ${path}`);
    t.diagnostic(`${String(blocks.length)} program blocks, ${String(blocks.reduce((n, b) => n + b.lines.length, 0))} lines`);
  });

  it("tokenizes every program block with each lexer token scoped and nothing invalid", () => {
    const problems: string[] = [];
    for (const block of blocks) {
      const grammarLines = tokenize(isn, block.lines.join("\n"));
      block.lines.forEach((line, i) => {
        for (const problem of mismatches(line, lexLine(line), grammarLines[i] ?? [])) {
          problems.push(`README line ${String(block.first + i + 1)}: ${problem}`);
        }
      });
    }
    assert.deepEqual(problems, []);
  });

  it("closes every bracket the grammar opens in a program block, with the matching bracket", () => {
    assert.deepEqual(blocks.flatMap(unbalanced), []);
  });

  it("highlights each ```isn block in the README itself as it would in a .isn file", () => {
    const document = tokenize(markdown, readme ?? "");
    const visible = (tokens: readonly Token[], after: string): string[] =>
      tokens
        .filter((token) => token.text.trim() !== "")
        .map((token) => `${token.text} ${token.scopes.slice(token.scopes.indexOf(after) + 1).join(" ")}`);
    const problems: string[] = [];
    for (const block of blocks.filter((b) => b.info === "isn")) {
      const alone = tokenize(isn, block.lines.join("\n"));
      block.lines.forEach((_, i) => {
        const embedded = document[block.first + i] ?? [];
        const expected = visible(alone[i] ?? [], "source.isn");
        if (expected.length > 0 && JSON.stringify(visible(embedded, "meta.embedded.block.isn")) !== JSON.stringify(expected)) {
          problems.push(`README line ${String(block.first + i + 1)} differs in Markdown`);
        }
      });
    }
    assert.deepEqual(problems, []);
  });
});
