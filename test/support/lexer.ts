// A replica of the ISN lexer (src/lex.rs in umayl/isn), for tests only: the README test checks
// the grammar against it. It works a line at a time, which is exact because no ISN token spans
// a line break.

export type Kind =
  | "number"
  | "superscript"
  | "name"
  | "tag"
  | "arrow"
  | "inf"
  | "undefined"
  | "bracket"
  | "colon"
  | "comma"
  | "operator"
  | "comment"
  | "unknown";

export interface LexToken {
  readonly kind: Kind;
  // UTF-16 offsets in the line, as vscode-textmate reports them.
  readonly start: number;
  readonly end: number;
}

// LETTER in isn.ebnf; every character it admits is a single UTF-16 unit.
const letter = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u0391-\u03A9\u03B1-\u03C9\u0410-\u044F]$/;
const superscriptDigits = new Set("⁰¹²³⁴⁵⁶⁷⁸⁹");
const single = new Map<string, Kind>([
  ["⇒", "arrow"],
  ["ₜ", "tag"],
  ["∞", "inf"],
  ["(", "bracket"],
  [")", "bracket"],
  ["[", "bracket"],
  ["]", "bracket"],
  ["{", "bracket"],
  ["}", "bracket"],
  [":", "colon"],
  [",", "comma"],
  ["+", "operator"],
  ["-", "operator"],
  ["−", "operator"],
  ["*", "operator"],
  ["·", "operator"],
  ["/", "operator"],
  ["^", "operator"],
]);

const isDigit = (c: string): boolean => c >= "0" && c <= "9";
const isNameStart = (c: string): boolean => c === "_" || letter.test(c);
const isNameChar = (c: string): boolean => isNameStart(c) || isDigit(c);

export function lexLine(line: string): LexToken[] {
  const tokens: LexToken[] = [];
  const push = (kind: Kind, start: number, end: number): void => {
    tokens.push({ kind, start, end });
  };
  let pos = 0;
  while (pos < line.length) {
    const start = pos;
    const c = line.charAt(pos);
    if (c === " " || c === "\t" || c === "\r") {
      pos += 1;
    } else if (line.startsWith("//", pos)) {
      push("comment", pos, line.length);
      pos = line.length;
    } else if (isDigit(c)) {
      pos = number(line, pos);
      push("number", start, pos);
    } else if (isNameStart(c)) {
      pos = name(line, pos, push);
    } else if (c === "⁻" || superscriptDigits.has(c)) {
      pos = superscripts(line, pos, push);
    } else if (line.startsWith("=>", pos)) {
      pos += 2;
      push("arrow", start, pos);
    } else {
      pos += (line.codePointAt(pos) ?? 0) > 0xffff ? 2 : 1;
      push(single.get(c) ?? "unknown", start, pos);
    }
  }
  return tokens;
}

function digits(line: string, pos: number): number {
  let end = pos;
  while (isDigit(line.charAt(end))) {
    end += 1;
  }
  return end;
}

// `.digits` and an exponent belong to a number only when a digit follows.
function number(line: string, pos: number): number {
  let end = digits(line, pos);
  if (line.charAt(end) === "." && isDigit(line.charAt(end + 1))) {
    end = digits(line, end + 1);
  }
  if (line.charAt(end) === "e" || line.charAt(end) === "E") {
    const sign = line.charAt(end + 1) === "+" || line.charAt(end + 1) === "-" ? 1 : 0;
    if (isDigit(line.charAt(end + 1 + sign))) {
      end = digits(line, end + 1 + sign);
    }
  }
  return end;
}

// The longest run of name characters, then trailing `_t` pairs split off as tags.
function name(line: string, pos: number, push: (kind: Kind, start: number, end: number) => void): number {
  let end = pos;
  while (isNameChar(line.charAt(end))) {
    end += 1;
  }
  let base = end;
  while (line.slice(pos, base).endsWith("_t")) {
    base -= 2;
  }
  if (base > pos) {
    const text = line.slice(pos, base);
    push(text === "inf" ? "inf" : text === "undefined" ? "undefined" : "name", pos, base);
  }
  for (let at = base; at < end; at += 2) {
    push("tag", at, at + 2);
  }
  return end;
}

// `x²` is `x ^ 2` and `x⁻¹` is `x ^ -1`. The `^` has no width; a `⁻` after digits ends the run.
function superscripts(line: string, pos: number, push: (kind: Kind, start: number, end: number) => void): number {
  let end = pos;
  let digitsStart: number | undefined;
  for (let c = line.charAt(end); c === "⁻" || superscriptDigits.has(c); c = line.charAt(end)) {
    if (c === "⁻") {
      if (digitsStart !== undefined) {
        break;
      }
      push("operator", end, end + 1);
    } else {
      digitsStart ??= end;
    }
    end += 1;
  }
  if (digitsStart !== undefined) {
    push("superscript", digitsStart, end);
  }
  return end;
}
