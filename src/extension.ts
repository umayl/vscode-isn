import * as vscode from "vscode";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import {
  CloseAction,
  ErrorAction,
  LanguageClient,
  RevealOutputChannelOn,
  type LanguageClientOptions,
} from "vscode-languageclient/node.js";
import { clearClientIfCurrent, startServer } from "./server.js";

let client: LanguageClient | undefined;
let queue: Promise<void> = Promise.resolve();
let shuttingDown = false;
let output: vscode.OutputChannel;

function hoverCoordinate(): string | null {
  return vscode.workspace.getConfiguration("isn").get<string | null>("hoverCoordinate", null);
}

function updateHoverCoordinate(target: LanguageClient): void {
  if (target.isRunning()) {
    void target.sendNotification("workspace/didChangeConfiguration", {
      settings: { isn: { hoverCoordinate: hoverCoordinate() } },
    }).catch((error: unknown) => {
      output.appendLine(`Could not update ISN hover coordinate: ${String(error)}`);
    });
  }
}

function showFailure(message: string): void {
  void vscode.window.showErrorMessage(message, "Open Settings", "Show Output").then((choice) => {
    if (choice === "Open Settings") {
      void vscode.commands.executeCommand("workbench.action.openSettings", "isn.server.path");
    } else if (choice === "Show Output") {
      output.show();
    }
  });
}

async function restart(): Promise<void> {
  if (client !== undefined) {
    const previous = client;
    client = undefined;
    try {
      await previous.stop();
    } catch (error) {
      output.appendLine(`Could not stop the previous ISN client: ${String(error)}`);
    }
  }
  if (shuttingDown) {
    return;
  }
  const executable = vscode.workspace.getConfiguration("isn").get<string>("server.path", "isn").trim();
  if (!executable) {
    showFailure("ISN language server path is empty. Set isn.server.path to the ISN executable.");
    return;
  }
  let crashes = 0;
  let startingChild: ChildProcessWithoutNullStreams | undefined;
  let startupTimedOut = false;
  const stopStartingChild = (): void => {
    if (startingChild?.exitCode !== null) {
      return;
    }
    try {
      startingChild.kill();
    } catch (error) {
      output.appendLine(`Could not stop the failed ISN server process: ${String(error)}`);
    }
  };
  const options: LanguageClientOptions = {
    documentSelector: [{ language: "isn" }],
    initializationOptions: () => ({ hoverCoordinate: hoverCoordinate() }),
    outputChannel: output,
    revealOutputChannelOn: RevealOutputChannelOn.Never,
    errorHandler: {
      error: () => ({ action: ErrorAction.Continue }),
      closed: () => {
        if (startupTimedOut) {
          return { action: CloseAction.DoNotRestart, handled: true };
        }
        crashes += 1;
        const restarting = crashes <= 3 && !shuttingDown;
        showFailure(`ISN language server exited unexpectedly.${restarting ? " Restarting." : " Check the server executable and output, then change isn.server.path or reload the window."}`);
        return { action: restarting ? CloseAction.Restart : CloseAction.DoNotRestart };
      },
    },
  };
  const next = new LanguageClient("isn", "ISN Language Server", async () => {
    try {
      startingChild = await startServer(executable, (text) => { output.append(text); });
      if (startupTimedOut || shuttingDown) {
        stopStartingChild();
        throw new Error("Server startup was cancelled.");
      }
      return startingChild;
    } catch (error) {
      client = clearClientIfCurrent(client, next);
      stopStartingChild();
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not start "${executable} lsp": ${detail}`, { cause: error });
    }
  }, options);
  client = next;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      next.start(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          startupTimedOut = true;
          stopStartingChild();
          reject(new Error("The server did not respond to LSP initialization within 15 seconds."));
        }, 15000);
      }),
    ]);
    updateHoverCoordinate(next);
  } catch (error) {
    client = clearClientIfCurrent(client, next);
    stopStartingChild();
    const detail = error instanceof Error ? error.message : String(error);
    output.appendLine(detail);
    showFailure(`ISN language server failed to start. Install ISN or set isn.server.path. ${detail}`);
  } finally {
    clearTimeout(timer);
  }
}

function scheduleRestart(): void {
  queue = queue.then(restart).catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : String(error);
    output.appendLine(detail);
    showFailure(`ISN language server could not restart: ${detail}`);
  });
}

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("ISN Language Server");
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("isn.server.path")) {
      scheduleRestart();
    }
    if (event.affectsConfiguration("isn.hoverCoordinate") && client !== undefined) {
      updateHoverCoordinate(client);
    }
  }));
  scheduleRestart();
}

export async function deactivate(): Promise<void> {
  shuttingDown = true;
  await queue;
  if (client !== undefined) {
    await client.stop();
    client = undefined;
  }
}
