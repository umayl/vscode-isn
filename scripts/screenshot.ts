// Renders the files in examples/ with the extension's grammar and VS Code's Dark Modern theme, as
// the editor colours them, and saves the result as images/screenshot.png. The colours come from
// vscode-textmate itself, so the picture shows the grammar's real output.
//
// Set ISN_SCREENSHOT_CHANNEL to pick the browser Playwright drives (default: msedge).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import ts from "typescript";
import textmate from "vscode-textmate";
import type { IGrammar, IRawTheme, StateStack } from "vscode-textmate";
import { contributedGrammars, createRegistry, loadGrammar, tokenizeText } from "./textmate.ts";

const root = new URL("../", import.meta.url);
const examples = ["examples/ball.isn", "examples/bounce.isn"];
const output = new URL("images/screenshot.png", root);
const page = new URL("out/screenshot.html", root);

type ThemeRule = IRawTheme["settings"][number];

interface ThemeFile {
  readonly include?: string;
  readonly colors?: Readonly<Record<string, string>>;
  readonly tokenColors?: readonly ThemeRule[];
}

interface Theme {
  readonly colors: Readonly<Record<string, string>>;
  readonly tokenColors: readonly ThemeRule[];
}

/** Reads a VS Code colour theme, following `include` as VS Code does: the includer wins. */
async function readTheme(url: URL): Promise<Theme> {
  const parsed = ts.parseConfigFileTextToJson(fileURLToPath(url), await readFile(url, "utf8"));
  if (parsed.error !== undefined) {
    throw new Error(`${fileURLToPath(url)}: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, "\n")}`);
  }
  const file = parsed.config as ThemeFile;
  const base: Theme = file.include === undefined ? { colors: {}, tokenColors: [] } : await readTheme(new URL(file.include, url));
  return {
    colors: { ...base.colors, ...file.colors },
    tokenColors: [...base.tokenColors, ...(file.tokenColors ?? [])],
  };
}

function color(theme: Theme, key: string): string {
  const value = theme.colors[key];
  if (value === undefined) {
    throw new Error(`the theme has no ${key} colour`);
  }
  return value;
}

// Fields of the metadata word vscode-textmate packs into each token by tokenizeLine2.
const fontStyleMask = 0x00007800;
const fontStyleOffset = 11;
const foregroundMask = 0x00ff8000;
const foregroundOffset = 15;
const italic = 1;
const bold = 2;
const underline = 4;
const strikethrough = 8;

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function style(metadata: number, colorMap: readonly string[]): string {
  const fontStyle = (metadata & fontStyleMask) >>> fontStyleOffset;
  const decorations = [(fontStyle & underline) !== 0 ? "underline" : "", (fontStyle & strikethrough) !== 0 ? "line-through" : ""].filter((d) => d !== "");
  return [
    `color:${colorMap[(metadata & foregroundMask) >>> foregroundOffset] ?? "inherit"}`,
    (fontStyle & italic) !== 0 ? "font-style:italic" : "",
    (fontStyle & bold) !== 0 ? "font-weight:bold" : "",
    decorations.length > 0 ? `text-decoration:${decorations.join(" ")}` : "",
  ]
    .filter((s) => s !== "")
    .join(";");
}

function renderLines(grammar: IGrammar, text: string, colorMap: readonly string[]): string[] {
  let state: StateStack = textmate.INITIAL;
  return text.split("\n").map((line) => {
    const { tokens, ruleStack } = grammar.tokenizeLine2(line, state);
    state = ruleStack;
    const spans: string[] = [];
    for (let i = 0; i < tokens.length; i += 2) {
      const start = tokens[i] ?? 0;
      const end = tokens[i + 2] ?? line.length;
      spans.push(`<span style="${style(tokens[i + 1] ?? 0, colorMap)}">${escape(line.slice(start, end))}</span>`);
    }
    return spans.join("");
  });
}

/** Refuses to picture a file the grammar rejects or leaves unbalanced. */
function check(name: string, grammar: IGrammar, text: string): void {
  const { lines, open } = tokenizeText(grammar, text);
  const invalid = lines.flat().find((token) => token.scopes.some((scope) => scope.startsWith("invalid.")));
  if (invalid !== undefined) {
    throw new Error(`${name}: the grammar marks ${JSON.stringify(invalid.text)} invalid`);
  }
  if (open !== 0) {
    throw new Error(`${name}: ${String(open)} rule(s) still open at the end`);
  }
}

function html(theme: Theme, panes: readonly { name: string; lines: string[] }[]): string {
  const pane = ({ name, lines }: { name: string; lines: string[] }): string => {
    const rows = lines.map((line, i) => `<div class="row"><span class="number">${String(i + 1)}</span><span class="text">${line}</span></div>`);
    return `<section><div class="tabs"><div class="tab">${escape(name)}</div></div><div class="code">${rows.join("")}</div></section>`;
  };
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { margin: 0; background: ${color(theme, "editor.background")}; }
  main { display: inline-flex; align-items: stretch; }
  section { background: ${color(theme, "editor.background")}; }
  section + section { border-left: 1px solid ${color(theme, "editorGroup.border")}; }
  .tabs { display: flex; height: 35px; background: ${color(theme, "editorGroupHeader.tabsBackground")}; box-shadow: inset 0 -1px ${color(theme, "editorGroupHeader.tabsBorder")}; }
  .tab {
    display: flex; align-items: center; padding: 0 20px;
    font: 13px "Segoe UI", system-ui, sans-serif;
    color: ${color(theme, "tab.activeForeground")}; background: ${color(theme, "tab.activeBackground")};
    border-top: 1px solid ${color(theme, "tab.activeBorderTop")}; border-right: 1px solid ${color(theme, "tab.border")};
  }
  .code { padding: 8px 32px 12px 0; font: 14px/19px Consolas, "Courier New", monospace; font-variant-ligatures: none; color: ${color(theme, "editor.foreground")}; }
  .row { display: flex; white-space: pre; }
  .number { width: 48px; padding-right: 26px; text-align: right; color: ${color(theme, "editorLineNumber.foreground")}; }
</style>
</head>
<body><main>${panes.map(pane).join("")}</main></body>
</html>
`;
}

const theme = await readTheme(new URL("theme/dark_modern.json", import.meta.url));
const registry = createRegistry(contributedGrammars, {
  // VS Code puts the editor's own colours first, as the rule every token falls back to.
  settings: [{ settings: { foreground: color(theme, "editor.foreground"), background: color(theme, "editor.background") } }, ...theme.tokenColors],
});
const grammar = await loadGrammar(registry, "source.isn");
const colorMap = registry.getColorMap();

const panes = await Promise.all(
  examples.map(async (path) => {
    const text = (await readFile(new URL(path, root), "utf8")).replace(/\r\n/g, "\n").replace(/\n$/, "");
    const name = path.slice(path.lastIndexOf("/") + 1);
    check(name, grammar, text);
    return { name, lines: renderLines(grammar, text, colorMap) };
  }),
);

await mkdir(new URL("out/", root), { recursive: true });
await writeFile(page, html(theme, panes));
await mkdir(new URL("images/", root), { recursive: true });

const browser = await chromium.launch({ channel: process.env.ISN_SCREENSHOT_CHANNEL ?? "msedge" });
try {
  const tab = await browser.newPage({ deviceScaleFactor: 2 });
  await tab.goto(page.href);
  await tab.waitForFunction("document.fonts.status === 'loaded'");
  await tab.locator("main").screenshot({ path: fileURLToPath(output) });
} finally {
  await browser.close();
}
console.log(`wrote ${fileURLToPath(output)}`);
