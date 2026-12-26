import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";

function hasCoordinateHover(hovers: vscode.Hover[] | undefined, coordinate: string): boolean {
  return hovers?.some((hover) => hover.contents.some(
    (content) => (typeof content === "string" ? content : content instanceof vscode.MarkdownString ? content.value : "")
      .replace(/&nbsp;/g, " ").includes(`At ${coordinate}: 1`),
  )) ?? false;
}

function hasStreamToken(tokens: vscode.SemanticTokens | undefined, legend: vscode.SemanticTokensLegend | undefined): boolean {
  if (!tokens || !legend) {
    return false;
  }
  let line = 0;
  let character = 0;
  for (let index = 0; index + 4 < tokens.data.length; index += 5) {
    const lineDelta = tokens.data[index];
    const characterDelta = tokens.data[index + 1];
    const length = tokens.data[index + 2];
    const type = tokens.data[index + 3];
    if (lineDelta === undefined || characterDelta === undefined || type === undefined) {
      return false;
    }
    line += lineDelta;
    character = lineDelta === 0 ? character + characterDelta : characterDelta;
    if (line === 0 && character === 0 && length === 5 && legend.tokenTypes[type] === "stream") {
      return true;
    }
  }
  return false;
}

async function waitForDiagnostic(uri: vscode.Uri, character: number | undefined): Promise<void> {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const diagnostics = vscode.languages.getDiagnostics(uri);
    const found = diagnostics.some(
      (item) => item.message.includes("@") && item.range.start.character === character,
    );
    if (character === undefined ? diagnostics.length === 0 : found) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`No diagnostic for @ at UTF-16 column ${String(character)}`);
}

async function waitForHangingServerPid(marker: string): Promise<number> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      const pid = Number(await readFile(marker, "utf8"));
      assert.ok(Number.isSafeInteger(pid) && pid > 0, `Invalid timeout-test server PID: ${String(pid)}`);
      return pid;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail("The timeout-test server did not start.");
}

async function waitForProcessExit(pid: number): Promise<void> {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") {
        return;
      }
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Timed-out ISN server process ${String(pid)} is still running.`);
}

export async function run(): Promise<void> {
  const executable = process.env.ISN_LSP_TEST_SERVER;
  const nodeExecutable = process.env.ISN_TEST_NODE_EXECUTABLE;
  const hangingServerPid = process.env.ISN_TEST_HANG_SERVER_PID;
  assert.ok(executable, "ISN_LSP_TEST_SERVER is required");
  assert.ok(nodeExecutable, "ISN_TEST_NODE_EXECUTABLE is required");
  assert.ok(hangingServerPid, "ISN_TEST_HANG_SERVER_PID is required");
  const fullFeatures = process.env.ISN_TEST_FULL_FEATURES === "1";
  const hoverFeatures = fullFeatures || process.env.ISN_TEST_HOVER_FEATURES === "1";
  await vscode.workspace.getConfiguration("isn").update("server.path", executable, vscode.ConfigurationTarget.Global);
  if (hoverFeatures) {
    await vscode.workspace.getConfiguration("isn").update("hoverCoordinate", "0", vscode.ConfigurationTarget.Global);
  }
  const document = await vscode.workspace.openTextDocument({ language: "isn", content: "😀 @" });
  const editor = await vscode.window.showTextDocument(document);
  const extension = vscode.extensions.getExtension("umayl.isn");
  assert.ok(extension);
  await extension.activate();
  await waitForDiagnostic(document.uri, 3);
  assert.ok(await editor.edit((builder) => {
    builder.replace(new vscode.Range(0, 2, 0, 3), "  ");
  }));
  await waitForDiagnostic(document.uri, 4);
  const config = vscode.workspace.getConfiguration("isn");
  await config.update("server.path", "isn-no-such-executable-for-test", vscode.ConfigurationTarget.Global);
  await waitForDiagnostic(document.uri, undefined);
  await config.update("server.path", executable, vscode.ConfigurationTarget.Global);
  await waitForDiagnostic(document.uri, 4);
  const originalCwd = process.cwd();
  process.chdir(path.dirname(hangingServerPid));
  try {
    await config.update("server.path", nodeExecutable, vscode.ConfigurationTarget.Global);
    const pid = await waitForHangingServerPid(hangingServerPid);
    await waitForProcessExit(pid);
  } finally {
    process.chdir(originalCwd);
  }
  await waitForDiagnostic(document.uri, undefined);
  await config.update("server.path", executable, vscode.ConfigurationTarget.Global);
  await waitForDiagnostic(document.uri, 4);
  if (hoverFeatures) {
    const source = await vscode.workspace.openTextDocument({
      language: "isn",
      content: "speed() {\n [=>] : 1,\n}\n",
    });
    await vscode.window.showTextDocument(source);
    const position = new vscode.Position(0, 1);
    const deadline = Date.now() + 15000;
    let passed = false;
    let last = "";
    while (Date.now() < deadline) {
      const hovers = await vscode.commands.executeCommand<vscode.Hover[] | undefined>("vscode.executeHoverProvider", source.uri, position);
      const definitions = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[] | undefined>(
        "vscode.executeDefinitionProvider", source.uri, position,
      );
      const tokens = fullFeatures ? await vscode.commands.executeCommand<vscode.SemanticTokens | undefined>("vscode.provideDocumentSemanticTokens", source.uri) : undefined;
      const legend = fullFeatures ? await vscode.commands.executeCommand<vscode.SemanticTokensLegend | undefined>("vscode.provideDocumentSemanticTokensLegend", source.uri) : undefined;
      last = JSON.stringify({
        hoverTexts: hovers?.map((hover) => hover.contents.map((content) =>
          typeof content === "string" ? content : content instanceof vscode.MarkdownString ? content.value : "unknown")),
        definitions, expectedUri: source.uri.toString(), tokens, legend,
      });
      const definition = definitions?.find((item) => {
        const range = "range" in item ? item.range : item.targetSelectionRange;
        const uri = "uri" in item ? item.uri : item.targetUri;
        return uri.toString() === source.uri.toString() && range?.start.line === 0 && range.start.character === 0;
      });
      if (hasCoordinateHover(hovers, "0") &&
          definition && (!fullFeatures || hasStreamToken(tokens, legend))) {
        passed = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(passed, `Expected real hover and definition, plus the stream semantic token when requested: ${last}`);
    await config.update("hoverCoordinate", "2", vscode.ConfigurationTarget.Global);
    const changedDeadline = Date.now() + 15000;
    let changed = false;
    while (Date.now() < changedDeadline) {
      const hovers = await vscode.commands.executeCommand<vscode.Hover[] | undefined>(
        "vscode.executeHoverProvider", source.uri, position,
      );
      if (hasCoordinateHover(hovers, "2")) {
        changed = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(changed, "Changing the hover coordinate must change the reported coordinate");
    await config.update("hoverCoordinate", null, vscode.ConfigurationTarget.Global);
    const disabledDeadline = Date.now() + 15000;
    let disabled = false;
    while (Date.now() < disabledDeadline) {
      const hovers = await vscode.commands.executeCommand<vscode.Hover[] | undefined>(
        "vscode.executeHoverProvider", source.uri, position,
      );
      if (!hovers?.length) {
        disabled = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(disabled, "Clearing the hover coordinate must disable dynamic hover");
    await config.update("hoverCoordinate", "0", vscode.ConfigurationTarget.Global);
    const restoredDeadline = Date.now() + 15000;
    let restored = false;
    while (Date.now() < restoredDeadline) {
      const hovers = await vscode.commands.executeCommand<vscode.Hover[] | undefined>(
        "vscode.executeHoverProvider", source.uri, position,
      );
      if (hasCoordinateHover(hovers, "0")) {
        restored = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(restored, "Changing the hover coordinate must restore real hover");
  }
  const marker = process.env.ISN_TEST_MARKER;
  assert.ok(marker, "ISN_TEST_MARKER is required");
  await writeFile(marker, "passed\n");
}
