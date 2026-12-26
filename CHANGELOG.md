# Changelog

## Unreleased

- Start an explicitly installed `isn lsp` server for standard LSP editor features; the server determines which features are available.
- Align grammar scopes with the current core: `t` and `progress` are ordinary names, `floor` is a native, and arrows in values are marked invalid.
- Keep ASCII source visible rather than simulating a Unicode replacement with incorrect editor positions.

## 0.1.0

The first release.

- A TextMate grammar for ISN, in both its ASCII and its Unicode spelling.
- A language configuration: line comments, brackets, auto-closing and surrounding pairs, indentation, and a word pattern that keeps a name or number together with its tags.
- Highlighting of ISN fences in Markdown.
