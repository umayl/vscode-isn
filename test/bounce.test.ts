import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const executable = process.env.ISN_LSP_TEST_SERVER;
const sourcePath = fileURLToPath(new URL("../examples/bounce.isn", import.meta.url));

describe("the bounce example with the real ISN core", () => {
  it("reads the expected values at explicit coordinates", {
    skip: !executable && "Set ISN_LSP_TEST_SERVER to an ISN executable",
    timeout: 15000,
  }, async () => {
    assert.ok(executable);
    const source = await readFile(sourcePath, "utf8");
    for (const [coordinate, expected] of [
      ["0.5", "3.675"],
      ["1.5", "1.225"],
      ["2.25", "0.30625"],
      ["2.9", "0.00459375"],
      ["2.999", "8967/81920000000"],
      ["3", "0"],
      ["10", "0"],
    ] as const) {
      const result: SpawnSyncReturns<string> = spawnSync(executable, ["json"], {
        input: JSON.stringify({ source, query: `drop(${coordinate})`, at: coordinate }),
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      const response = JSON.parse(result.stdout) as { display: string; diagnostics: unknown[] };
      assert.equal(response.display, expected, `drop(${coordinate})`);
      assert.deepEqual(response.diagnostics, [], `diagnostics for drop(${coordinate})`);
    }
  });
});
