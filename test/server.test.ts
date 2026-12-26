import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import { clearClientIfCurrent, startServer } from "../src/server.ts";

describe("language server launcher", () => {
  it("does not clear a replacement client when an older start fails late", () => {
    const oldClient = {};
    const currentClient = {};
    assert.equal(clearClientIfCurrent(oldClient, oldClient), undefined);
    assert.equal(clearClientIfCurrent(currentClient, oldClient), currentClient);
  });

  it("reports a missing executable instead of falling back", async () => {
    await assert.rejects(startServer("isn-no-such-executable-for-test", () => undefined), /ENOENT/);
  });

  it("launches one process and exposes its exit and stderr", async () => {
    let stderr = "";
    const child = await startServer(process.execPath, (text) => { stderr += text; });
    const [code] = await once(child, "close") as [number];
    assert.notEqual(code, 0);
    assert.match(stderr, /lsp/i);
  });
});
