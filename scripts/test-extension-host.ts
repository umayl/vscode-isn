import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

const vscode = process.env.ISN_VSCODE_EXECUTABLE;
const server = process.env.ISN_LSP_TEST_SERVER;
if (!vscode || !server) {
  throw new Error("Set ISN_VSCODE_EXECUTABLE and ISN_LSP_TEST_SERVER to absolute executable paths.");
}
const root = path.resolve("dist", `host-test-${randomUUID()}`);
await mkdir(root);
const marker = path.join(root, "passed");
const hangingServerPid = path.join(root, "hanging-server.pid");
let passed = false;
try {
  await writeFile(
    path.join(root, "lsp"),
    [
      'import fs from "node:fs";',
      'fs.writeFileSync(process.env.ISN_TEST_HANG_SERVER_PID, String(process.pid));',
      "setInterval(() => {}, 1000);",
    ].join("\n"),
  );
  const child = spawn(vscode, [
    `--user-data-dir=${path.join(root, "user-data")}`,
    `--extensions-dir=${path.join(root, "extensions")}`,
    "--disable-workspace-trust",
    "--skip-welcome",
    "--skip-release-notes",
    `--extensionDevelopmentPath=${process.cwd()}`,
    `--extensionTestsPath=${path.resolve("dist", "extension-host.cjs")}`,
    "--disable-gpu",
  ], {
    cwd: root,
    env: {
      ...process.env,
      ISN_TEST_HANG_SERVER_PID: hangingServerPid,
      ISN_TEST_MARKER: marker,
      ISN_TEST_NODE_EXECUTABLE: process.execPath,
    },
    stdio: "inherit",
  });
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (exitCode !== 0 || await readFile(marker, "utf8") !== "passed\n") {
    throw new Error(`VS Code extension-host test failed (exit ${String(exitCode)}).`);
  }
  passed = true;
  console.log("VS Code extension-host test passed.");
} finally {
  if (!passed) {
    try {
      const pid = Number(await readFile(hangingServerPid, "utf8"));
      if (Number.isSafeInteger(pid) && pid > 0) {
        process.kill(pid);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" &&
          (error as NodeJS.ErrnoException).code !== "ESRCH") {
        console.error(`Could not stop isolated timeout-test server: ${String(error)}`);
      }
    }
  }
  await setTimeout(1000);
  await rm(root, { recursive: true, force: true });
  await setTimeout(1000);
  await rm(root, { recursive: true, force: true });
}
