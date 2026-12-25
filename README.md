**Author:** Oladapo Oyelaja  
**Date:** 25 December 2026

# ISN for Visual Studio Code

Syntax highlighting and editor settings for [ISN](https://github.com/umayl/isn) (Interval-Scoped Notation), in both its ASCII and its Unicode spelling. The extension is a TextMate grammar and a language configuration. It runs no code and holds no model of the language: it colours tokens and leaves meaning to the ISN toolchain.

![ball.isn in the Unicode spelling and bounce.isn in the ASCII spelling, highlighted in Dark Modern](images/screenshot.png)

<sub>[`examples/ball.isn`](examples/ball.isn) (section I of the ISN README) and [`examples/bounce.isn`](examples/bounce.isn) (section III.D.5, in ASCII), coloured by this grammar under VS Code's Dark Modern theme. `npm run screenshot` renders the image from the tokens vscode-textmate produces, the tokenizer VS Code runs.</sub>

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
| Arrow in a value (a path) | `0.6 => 1.0` | `keyword.operator.arrow.path.isn` |
| Tag | `_t`, `ₜ`, `x_t_t`, `xₜₜ`, `2_t`, `(x + 1)ₜ` | `keyword.other.unit.tag.isn` |
| Keywords | `inf`, `∞`, `undefined` | `constant.language.infinity.isn`, `constant.language.undefined.isn` |
| Reserved names | `t`, `progress` | `variable.language.t.isn`, `variable.language.progress.isn` |
| Natives | `exp`, `sin`, `cos`, `sqrt` | `support.function.builtin.isn` |
| Call | `bounce(1_t, 4.9)` | `meta.function-call.isn`, `entity.name.function.isn` |
| Number | `9.8`, `1.5e-3`, `²`, `¹⁰` | `constant.numeric.decimal.isn`, `constant.numeric.decimal.superscript.isn` |
| Operator | `+`, `-` `−`, `*` `·`, `/`, `^`, `⁻` | `keyword.operator.arithmetic.isn` |
| Comment | `// …` | `comment.line.double-slash.isn` |
| A character the lexer rejects | `$` | `invalid.illegal.character.isn` |

The scope names are standard TextMate names, so every theme colours ISN without ISN-specific rules. The extension ships no theme and no icon.

In Markdown files, fenced blocks marked `isn` (with backticks or tildes) are highlighted as ISN.

The language configuration makes `//` the line comment, pairs, auto-closes and surrounds with `{}`, `[]` and `()`, indents after a line that leaves a bracket open, outdents a line that starts with a closing one, and selects a name or number together with its tags on a double-click: `xₜ`, `x_t_t`, `2_t`.

## What it cannot do

A TextMate grammar matches regular expressions line by line. It cannot resolve names or check a program, so these wait for the language server:

- telling a stream that shadows a native from the native;
- telling anchors, value inputs, bound names and free names apart where they are used (only parameter lists are scoped);
- reporting errors such as juxtaposition (`2v`), a tag on a definition name, or a path in a scope with no finite length.

The catcher is recognised in its one-line form, `[undefined_t]` or `[undefinedₜ]`. Other spellings of it, such as `[(undefined)_t]`, are highlighted as ordinary scopes.

## How it is tested

`npm test` runs two suites.

- **64 Node tests** (`node --test`), in 14 groups:
  - every program in the ISN README (`../isn/README.md`, or the path in `ISN_README`): 52 program blocks, 337 lines at umayl/isn 14493be. Each block must tokenize with nothing marked `invalid`, with each token the ISN lexer produces scoped as exactly one grammar token of a fitting kind, and with every bracket the grammar opens closed by its match. The `isn` blocks are also tokenized in place, inside the README as Markdown. Without an ISN checkout, this group is skipped;
  - a replica of the lexer in `src/lex.rs` that serves as the oracle for the README test;
  - grammar unit tests for tags, scopes and paths, names and keywords, numbers and operators, comments, definitions, invalid characters, and brackets left open at the end of a file;
  - the language configuration's word pattern and indentation rules;
  - Markdown fences, through VS Code's own Markdown grammar;
  - the build: the committed JSON grammars match their YAML sources, and Oniguruma compiles every regex;
  - a 10,000-line file tokenizes within a CPU-time bound, so no rule backtracks catastrophically.
- **177 scope assertions** ([`vscode-tmgrammar-test`](https://github.com/PanAeon/vscode-tmgrammar-test)) in [`test/syntax/`](test/syntax), covering every construct above in both spellings.

## Install from a .vsix

The extension is not on the Marketplace yet. To build and install it locally:

```
npm ci
npm run package
code --install-extension isn-0.1.0.vsix
```

## Planned

- A language server, `isn lsp`, backed by the Rust core, so that the editor shows exactly what the toolchain reports:
  - diagnostics;
  - semantic tokens that tell streams, anchors, value inputs, free names, block keys and `undefined` apart;
  - hovers that show readings.
- Highlighting on GitHub through Linguist, once `.isn` files are used widely enough to meet its threshold.
- Publishing to the Visual Studio Marketplace.

## Development

- `syntaxes/*.tmLanguage.yaml` are the grammar sources. `npm run build` writes the JSON that VS Code loads, and a test fails if the two disagree.
- `npm run typecheck` and `npm run lint` check the TypeScript in `scripts/` and `test/`.
- `npm run screenshot` drives Microsoft Edge through Playwright. Set `ISN_SCREENSHOT_CHANNEL=chrome` to use Chrome instead.

## License

MIT. [`test/fixtures`](test/fixtures) and [`scripts/theme`](scripts/theme) hold files from VS Code, each with its own MIT notice.
