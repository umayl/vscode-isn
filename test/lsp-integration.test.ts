import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from "vscode-jsonrpc/node.js";
import { startServer } from "../src/server.ts";

interface Diagnostic {
  code?: number | string;
  message: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}
interface Diagnostics {
  uri: string;
  version: number;
  diagnostics: Diagnostic[];
}

function nextDiagnostics(connection: MessageConnection, uri: string, version: number): Promise<Diagnostics> {
  return new Promise((resolve) => {
    const subscription = connection.onNotification("textDocument/publishDiagnostics", (params: Diagnostics) => {
      if (params.uri === uri && params.version === version) {
        subscription.dispose();
        resolve(params);
      }
    });
  });
}

describe("real ISN language server", () => {
  const executable = process.env.ISN_LSP_TEST_SERVER;
  it("negotiates, publishes UTF-16 diagnostics, applies incremental edits, and shuts down", {
    skip: !executable && "Set ISN_LSP_TEST_SERVER to an executable with isn lsp support",
    timeout: 15000,
  }, async () => {
    assert.ok(executable);
    let stderr = "";
    const child = await startServer(executable, (text) => { stderr += text; });
    const exited = once(child, "close");
    const connection = createMessageConnection(new StreamMessageReader(child.stdout), new StreamMessageWriter(child.stdin));
    connection.listen();
    try {
      const initialized = await connection.sendRequest<{ capabilities: { positionEncoding?: string } }>("initialize", {
        processId: process.pid,
        rootUri: null,
        capabilities: {},
      });
      assert.equal(initialized.capabilities.positionEncoding ?? "utf-16", "utf-16");
      await connection.sendNotification("initialized", {});
      const uri = "file:///integration-test.isn";
      const first = nextDiagnostics(connection, uri, 1);
      await connection.sendNotification("textDocument/didOpen", {
        textDocument: { uri, languageId: "isn", version: 1, text: "😀 @" },
      });
      const original = await first;
      const at = original.diagnostics.find((diagnostic) => diagnostic.message.includes("@"));
      assert.deepEqual(at?.range, { start: { line: 0, character: 3 }, end: { line: 0, character: 4 } });

      const second = nextDiagnostics(connection, uri, 2);
      await connection.sendNotification("textDocument/didChange", {
        textDocument: { uri, version: 2 },
        contentChanges: [{ range: { start: { line: 0, character: 2 }, end: { line: 0, character: 3 } }, text: "  " }],
      });
      const updated = await second;
      const shifted = updated.diagnostics.find((diagnostic) => diagnostic.message.includes("@"));
      assert.deepEqual(shifted?.range, { start: { line: 0, character: 4 }, end: { line: 0, character: 5 } });
      await connection.sendNotification("textDocument/didClose", { textDocument: { uri } });

      const arrowUri = "file:///arrow-in-value.isn";
      const arrowDiagnostics = nextDiagnostics(connection, arrowUri, 1);
      await connection.sendNotification("textDocument/didOpen", {
        textDocument: {
          uri: arrowUri,
          languageId: "isn",
          version: 1,
          text: "bad() {\n [⇒] : 0.6 ⇒ 1.0,\n}\n",
        },
      });
      const arrowResult = await arrowDiagnostics;
      const arrowError = arrowResult.diagnostics.find((diagnostic) => diagnostic.code === "arrow-in-value");
      assert.deepEqual(arrowError?.range, { start: { line: 1, character: 7 }, end: { line: 1, character: 16 } });
      await connection.sendNotification("textDocument/didClose", { textDocument: { uri: arrowUri } });

      await connection.sendRequest("shutdown");
      await connection.sendNotification("exit");
      const [code] = await exited as [number];
      assert.equal(code, 0, stderr);
    } finally {
      connection.dispose();
      if (child.exitCode === null) {
        child.kill();
      }
    }
  });
});
