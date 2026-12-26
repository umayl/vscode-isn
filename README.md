**Author:** Oladapo Oyelaja  
**Date:** 25 December 2026

# ISN for Visual Studio Code

Syntax highlighting and language-server integration for [ISN](https://github.com/umayl/isn) (Interval-Scoped Notation), in both its ASCII and Unicode spelling. The TextMate grammar and language configuration work without a server. For language-aware features, the extension starts a locally installed ISN executable.

![ball.isn in the Unicode spelling and bounce.isn in the ASCII spelling, highlighted in Dark Modern](images/screenshot.png)

<sub>[`examples/ball.isn`](examples/ball.isn) (section I of the ISN README) and [`examples/bounce.isn`](examples/bounce.isn) (section III.D.5, in ASCII with an explicit `position` input), coloured by this grammar under VS Code's Dark Modern theme. `npm run screenshot` renders the image from the tokens vscode-textmate produces, the tokenizer VS Code runs.</sub>

## What it highlights

| Construct | Example | Scope |
| --- | --- | --- |
| Stream definition | `ball(xₜ) {` | `entity.name.function.isn` |
| Top-level binding | `g: 9.8` | `entity.name.function.binding.isn` |
| Block key | `velocity: falling` | `support.type.property-name.isn` |
| Anchor parameter | `x_t` or `xₜ` in a parameter list | `variable.parameter.anchor.isn` |
| Value input | `v` in `bounce(x_t, v) {` | `variable.parameter.input.isn` |
| Scope | `[a => b]`, `[a]`, `[=>]`, `[a =>]`, `[=> b]` | `meta.scope.isn`, `punctuation.section.scope.begin.isn` / `.end.isn` |
| Catcher | `[undefined_t]`, `[undefinedₜ]` | `meta.scope.catcher.isn` |
| Arrow in a scope | `=>`, `⇒` inside `[…]` | `keyword.operator.arrow.scope.isn` |
| Arrow in a value (invalid path) | `0.6 => 1.0` | `invalid.illegal.operator.arrow.value.isn` |
| Tag | `_t`, `ₜ`, `x_t_t`, `xₜₜ`, `2_t`, `(x + 1)ₜ` | `keyword.other.unit.tag.isn` |
| Keywords | `inf`, `∞`, `undefined` | `constant.language.infinity.isn`, `constant.language.undefined.isn` |
| Ordinary names | `t`, `progress` | `variable.other.isn` |
| Natives | `exp`, `sin`, `cos`, `sqrt`, `floor` | `support.function.builtin.isn` |
| Call | `bounce(1_t, 4.9)` | `meta.function-call.isn`, `entity.name.function.isn` |
| Number | `9.8`, `1.5e-3`, `²`, `¹⁰` | `constant.numeric.decimal.isn`, `constant.numeric.decimal.superscript.isn` |
| Operator | `+`, `-` `−`, `*` `·`, `/`, `^`, `⁻` | `keyword.operator.arithmetic.isn` |
| Comment | `// …` | `comment.line.double-slash.isn` |
| A character the lexer rejects | `$` | `invalid.illegal.character.isn` |

The scope names are standard TextMate names, so every theme colours ISN without ISN-specific rules. The extension ships no theme and no icon.

The core treats `t` and `progress` as ordinary bindable names. The lexer recognizes `=>` and `⇒` everywhere, but the core rejects arrows outside scope brackets; the grammar marks the arrow token as invalid-like, while the language server supplies the authoritative diagnostic and source span.

In Markdown files, fenced blocks marked `isn` (with backticks or tildes) are highlighted as ISN.

The grammar scopes top-level shorthand stream definitions such as `name: value` and `name(inputs): expression`; inside a stream or block body, `name: value` remains a keyed entry. A wrapped parameter list can still be highlighted, but TextMate's line-by-line matching cannot distinguish its binding name from a stream name, so it receives the generic function-name scope.

The language configuration makes `//` the line comment, pairs, auto-closes and surrounds with `{}`, `[]` and `()`, indents after a line that leaves a bracket open, outdents a line that starts with a closing one, and selects a name or number together with its tags on a double-click: `xₜ`, `x_t_t`, `2_t`.

## Language server

Install an ISN executable that supports `isn lsp` and make it available on the extension host's `PATH`, or set **ISN: Server Path** (`isn.server.path`) to the executable's absolute path. The default is `isn`. The setting is machine-scoped, not workspace-scoped. In a remote VS Code window, install/configure the executable on the remote extension host.

The extension launches exactly that executable with the single argument `lsp`, using standard input/output for LSP. It does not bundle, download, install, or silently fall back to a server. Changing the setting restarts the server; closing the extension host stops it. If startup fails or the server exits unexpectedly, the notification links to the setting and the **ISN Language Server** output channel. Check that the selected executable runs `isn lsp` and is compatible with the installed core. The editor's syntax highlighting remains available when the server is absent.

The client uses VS Code's standard LSP support for diagnostics, hover, go-to-definition, semantic tokens and code actions. Availability depends on the capabilities advertised by the particular server and its core; the client does not invent semantic results or quick fixes. The server baseline provides diagnostics and UTF-16 incremental document synchronization. In particular, a server without code actions provides no quick fixes. Semantic highlighting also depends on the active theme and VS Code's semantic-highlighting setting.

For a server that supports dynamic hover, set **ISN: Hover Coordinate** (`isn.hoverCoordinate`) to an ISN coordinate expression such as `0` or `3/2`. It is unset by default, so no coordinate is silently assumed and dynamic hover remains disabled. Changing or clearing it takes effect without restarting the server. An expression may resolve differently in different documents; the server reports invalid or unresolvable expressions.

A TextMate grammar matches regular expressions line by line and cannot itself resolve names or check a program. Without the relevant server capabilities, it cannot distinguish shadowed natives, resolve names, or report semantic errors.

The catcher is recognised in its one-line form, `[undefined_t]` or `[undefinedₜ]`. Other spellings of it, such as `[(undefined)_t]`, are highlighted as ordinary scopes.

### Unicode display

The extension displays the actual source: ASCII stays ASCII and Unicode stays Unicode. It does not convert or rewrite either spelling.

VS Code's [decoration API](https://code.visualstudio.com/api/references/vscode-api#DecorationRenderOptions) can style a source range or attach text before or after it, but cannot replace that range's glyphs while preserving its editor positions. For example, hiding `=>` and adding `⇒` would leave two source positions behind one displayed symbol, so the caret, selection and accessibility representation could disagree with the display. Inlay hints likewise add text rather than replace source. A custom editor would require a separate editing surface and position mapping; it is not the standard text editor. The extension therefore offers no simulated Unicode-display toggle.

A font with suitable ligatures may change how some sequences look when VS Code font ligatures are enabled. This is font-dependent and does not provide a complete ISN Unicode display mode. To use Unicode source instead, type it explicitly; that changes the document, rather than only its display.

## How it is tested

`npm test` runs the grammar tests and launcher tests. Set `ISN_LSP_TEST_SERVER` to an ISN executable to also run the real-core bounce readings and the real-server protocol test. The readings execute `examples/bounce.isn` through `isn json` at several coordinates; the protocol test checks initialization, UTF-16 diagnostics (including the core's whole-path arrow error), incremental changes and shutdown. Both are skipped without the variable.

- Node tests (`node --test`), including:
  - every program in the ISN README (`../isn/README.md`, or the path in `ISN_README`): 49 program blocks, 344 lines at umayl/isn fa5bd5e. Each block must tokenize with nothing marked `invalid`, with each token the ISN lexer produces scoped as exactly one grammar token of a fitting kind, and with every bracket the grammar opens closed by its match. The `isn` blocks are also tokenized in place, inside the README as Markdown. Without an ISN checkout, this group is skipped;
  - a replica of the lexer in `src/lex.rs` that serves as the oracle for the README test;
  - grammar unit tests for tags, scopes and paths, names and keywords, numbers and operators, comments, definitions, invalid characters, and brackets left open at the end of a file;
  - the language configuration's word pattern and indentation rules;
  - Markdown fences, through VS Code's own Markdown grammar;
  - the build: the committed JSON grammars match their YAML sources, and Oniguruma compiles every regex;
  - a 10,000-line file tokenizes within a CPU-time bound, so no rule backtracks catastrophically.
- **177 scope assertions** ([`vscode-tmgrammar-test`](https://github.com/PanAeon/vscode-tmgrammar-test)) in [`test/syntax/`](test/syntax), covering every construct above in both spellings.

For a real VS Code extension-host test, set `ISN_VSCODE_EXECUTABLE` to the VS Code executable and `ISN_LSP_TEST_SERVER` to the server executable, then run `npm run test:extension-host`. This opens an isolated VS Code profile under `dist/`, tests diagnostics, UTF-16 editing and recovery after a missing executable, then removes that profile. It does not use or change the normal user profile.

When testing a server built with the combined semantic and hover/definition core APIs, also set `ISN_TEST_FULL_FEATURES=1` to require real hover, definition and semantic-token results in the extension host. Do not set it for the diagnostics-only baseline server.
For a server with hover/definition but without semantic tokens, use `ISN_TEST_HOVER_FEATURES=1` instead.

## Install from a .vsix

The extension is not on the Marketplace yet. To build and install it locally:

```
npm ci
npm run package
code --install-extension isn-0.1.0.vsix
```

## Planned

- Highlighting on GitHub through Linguist, once `.isn` files are used widely enough to meet its threshold.
- Publishing to the Visual Studio Marketplace.

## Development

- [CI](https://github.com/umayl/vscode-isn/actions/workflows/ci.yml) runs on every push and pull request, and can be started manually. It uses Ubuntu and Node.js 24, installs dependencies with `npm ci`, runs `npm test`, typecheck and lint, and builds a VSIX with `npm run package` (including the prepublish build). It also rejects changes to the committed generated grammars.
- CI builds the reference core at `umayl/isn` commit `ff76fe0622758f27045b2736c859ea778bc91f38` with stable Rust and `cargo build --locked --release`. Explicit `ISN_LSP_TEST_SERVER` and `ISN_README` paths enable the real-core readings, LSP protocol and README grammar tests rather than skipping them. Core sources and build output stay under `dist/`; update the pinned core commit deliberately when compatibility changes.
- CI does not run the optional VS Code extension-host or screenshot tests, publish to the Marketplace, or install the VSIX in VS Code. Packaging is checked, not editor-host behavior.
- `syntaxes/*.tmLanguage.yaml` are the grammar sources. `npm run build` writes the JSON that VS Code loads, and a test fails if the two disagree.
- `npm run typecheck` and `npm run lint` check the TypeScript in `src/`, `scripts/` and `test/`.
- `npm run screenshot` drives Microsoft Edge through Playwright. Set `ISN_SCREENSHOT_CHANNEL=chrome` to use Chrome instead.

## License

MIT. [`test/fixtures`](test/fixtures) and [`scripts/theme`](scripts/theme) hold files from VS Code, each with its own MIT notice.
