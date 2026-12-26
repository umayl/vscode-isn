import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export function clearClientIfCurrent<T>(current: T | undefined, failed: T): T | undefined {
  return current === failed ? undefined : current;
}

/** Start exactly the configured executable; stdout is reserved for LSP. */
export function startServer(executable: string, stderr: (text: string) => void): Promise<ChildProcessWithoutNullStreams> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ["lsp"], { stdio: "pipe", windowsHide: true });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { stderr(chunk); });
    child.once("error", reject);
    child.once("spawn", () => { resolve(child); });
  });
}
