// Builds the TextMate grammars in syntaxes/ from their YAML sources.
//
// A source may define `variables`: `{{name}}` in a regex expands to the variable's value, and
// values may refer to other variables. The build fails on an unknown or unused variable, an
// unknown key, a malformed rule, an include that resolves to nothing, or a repository rule that
// nothing includes, so that the JSON VS Code loads holds no silent mistakes.

import { readFile, writeFile } from "node:fs/promises";
import { parse } from "yaml";

export const grammars = [
  { source: "syntaxes/isn.tmLanguage.yaml", target: "syntaxes/isn.tmLanguage.json" },
  { source: "syntaxes/isn.markdown.tmLanguage.yaml", target: "syntaxes/isn.markdown.tmLanguage.json" },
] as const;

export class GrammarError extends Error {
  override name = "GrammarError";
}

type Json = string | number | boolean | null | Json[] | JsonObject;
interface JsonObject {
  [key: string]: Json;
}

const grammarKeys = new Set(["name", "scopeName", "injectionSelector", "variables", "patterns", "repository"]);
const ruleKeys = new Set([
  "name",
  "contentName",
  "match",
  "begin",
  "end",
  "while",
  "captures",
  "beginCaptures",
  "endCaptures",
  "whileCaptures",
  "patterns",
  "include",
  "applyEndPatternLast",
]);
const captureKeys = new Set(["name", "patterns"]);
const root = "$root";

interface Context {
  readonly source: string;
  readonly variables: ReadonlyMap<string, string>;
  readonly usedVariables: Set<string>;
  // For each repository rule (and the root), the repository rules it includes.
  readonly includes: Map<string, Set<string>>;
  owner: string;
}

/** Expands a grammar's YAML source into the JSON text of the grammar. */
export function buildGrammar(yamlText: string, source: string): string {
  const grammar = object(parse(yamlText), "the grammar", source);
  checkKeys(grammar, grammarKeys, "the grammar", source);

  const ctx: Context = {
    source,
    variables: readVariables(grammar.variables, source),
    usedVariables: new Set(),
    includes: new Map([[root, new Set()]]),
    owner: root,
  };

  const output: JsonObject = {
    information_for_contributors: [
      `This file is generated from ${source} by scripts/build-grammar.ts. Edit the YAML and run \`npm run build\`.`,
    ],
  };
  for (const [key, value] of Object.entries(grammar)) {
    switch (key) {
      case "variables":
        break;
      case "patterns":
        output[key] = patterns(value, "patterns", ctx);
        break;
      case "repository": {
        const repository = object(value, "repository", source);
        const rules: JsonObject = {};
        for (const [name, rule] of Object.entries(repository)) {
          ctx.owner = name;
          ctx.includes.set(name, new Set());
          rules[name] = compileRule(rule, `repository.${name}`, ctx);
        }
        ctx.owner = root;
        output[key] = rules;
        break;
      }
      default:
        output[key] = string(value, key, source);
    }
  }
  string(grammar.scopeName, "scopeName", source);
  if (!("patterns" in grammar)) {
    throw new GrammarError(`${source}: the grammar has no patterns`);
  }

  checkIncludes(ctx);
  const unused = [...ctx.variables.keys()].filter((name) => !ctx.usedVariables.has(name));
  if (unused.length > 0) {
    throw new GrammarError(`${source}: unused variables: ${unused.join(", ")}`);
  }
  return `${JSON.stringify(output, null, 2)}\n`;
}

function readVariables(value: unknown, source: string): Map<string, string> {
  if (value === undefined) {
    return new Map();
  }
  const variables = object(value, "variables", source);
  return new Map(Object.entries(variables).map(([name, text]) => [name, string(text, `variables.${name}`, source)]));
}

function expand(text: string, path: string, ctx: Context, seen: readonly string[] = []): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (seen.includes(name)) {
      throw new GrammarError(`${ctx.source}: ${path}: variable {{${name}}} refers to itself`);
    }
    const value = ctx.variables.get(name);
    if (value === undefined) {
      throw new GrammarError(`${ctx.source}: ${path}: unknown variable {{${name}}}`);
    }
    ctx.usedVariables.add(name);
    return expand(value, `variables.${name}`, ctx, [...seen, name]);
  });
}

function compileRule(value: unknown, path: string, ctx: Context): JsonObject {
  const rule = object(value, path, ctx.source);
  checkKeys(rule, ruleKeys, path, ctx.source);
  checkShape(rule, path, ctx.source);

  const output: JsonObject = {};
  for (const [key, field] of Object.entries(rule)) {
    const at = `${path}.${key}`;
    switch (key) {
      case "match":
      case "begin":
      case "end":
      case "while":
        output[key] = expand(string(field, at, ctx.source), at, ctx);
        break;
      case "include": {
        const target = string(field, at, ctx.source);
        if (target.startsWith("#")) {
          ctx.includes.get(ctx.owner)?.add(target.slice(1));
        }
        output[key] = target;
        break;
      }
      case "patterns":
        output[key] = patterns(field, at, ctx);
        break;
      case "captures":
      case "beginCaptures":
      case "endCaptures":
      case "whileCaptures":
        output[key] = captures(field, at, ctx);
        break;
      case "applyEndPatternLast":
        if (typeof field !== "boolean") {
          throw new GrammarError(`${ctx.source}: ${at} must be true or false`);
        }
        output[key] = field;
        break;
      default:
        output[key] = string(field, at, ctx.source);
    }
  }
  return output;
}

function checkShape(rule: Record<string, unknown>, path: string, source: string): void {
  const has = (key: string): boolean => key in rule;
  const fail = (message: string): never => {
    throw new GrammarError(`${source}: ${path}: ${message}`);
  };
  if (has("include") && Object.keys(rule).length > 1) {
    fail("an include takes no other keys");
  }
  if (has("match") && (has("begin") || has("end") || has("while"))) {
    fail("a rule either matches or begins, not both");
  }
  if (has("begin") && has("end") === has("while")) {
    fail("a rule that begins needs exactly one of end and while");
  }
  if (!has("begin") && (has("end") || has("while"))) {
    fail("end and while need begin");
  }
  if (!has("match") && !has("begin") && !has("include") && !has("patterns")) {
    fail("a rule needs match, begin, include or patterns");
  }
}

function patterns(value: unknown, path: string, ctx: Context): Json[] {
  if (!Array.isArray(value)) {
    throw new GrammarError(`${ctx.source}: ${path} must be a list`);
  }
  return value.map((rule: unknown, i) => compileRule(rule, `${path}[${String(i)}]`, ctx));
}

function captures(value: unknown, path: string, ctx: Context): JsonObject {
  const output: JsonObject = {};
  for (const [group, capture] of Object.entries(object(value, path, ctx.source))) {
    const at = `${path}.${group}`;
    if (!/^\d+$/.test(group)) {
      throw new GrammarError(`${ctx.source}: ${at}: a capture is named by its group number`);
    }
    const fields = object(capture, at, ctx.source);
    checkKeys(fields, captureKeys, at, ctx.source);
    const compiled: JsonObject = {};
    for (const [key, field] of Object.entries(fields)) {
      compiled[key] = key === "patterns" ? patterns(field, `${at}.patterns`, ctx) : string(field, `${at}.${key}`, ctx.source);
    }
    output[group] = compiled;
  }
  return output;
}

function checkIncludes(ctx: Context): void {
  for (const [owner, targets] of ctx.includes) {
    for (const target of targets) {
      if (!ctx.includes.has(target) || target === root) {
        throw new GrammarError(`${ctx.source}: ${owner === root ? "patterns" : `repository.${owner}`} includes #${target}, which does not exist`);
      }
    }
  }
  const reached = new Set([root]);
  const queue = [root];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const target of ctx.includes.get(next) ?? []) {
      if (!reached.has(target)) {
        reached.add(target);
        queue.push(target);
      }
    }
  }
  const unreached = [...ctx.includes.keys()].filter((name) => !reached.has(name));
  if (unreached.length > 0) {
    throw new GrammarError(`${ctx.source}: repository rules that nothing includes: ${unreached.join(", ")}`);
  }
}

function object(value: unknown, path: string, source: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new GrammarError(`${source}: ${path} must be a mapping`);
  }
  return value as Record<string, unknown>;
}

function string(value: unknown, path: string, source: string): string {
  if (typeof value !== "string") {
    throw new GrammarError(`${source}: ${path} must be a string`);
  }
  return value;
}

function checkKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>, path: string, source: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new GrammarError(`${source}: ${path}: unknown key "${key}"`);
    }
  }
}

if (import.meta.main) {
  const repository = new URL("../", import.meta.url);
  for (const { source, target } of grammars) {
    const json = buildGrammar(await readFile(new URL(source, repository), "utf8"), source);
    await writeFile(new URL(target, repository), json);
    console.log(`${source} -> ${target}`);
  }
}
