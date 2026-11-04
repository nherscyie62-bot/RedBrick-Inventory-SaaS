import { build } from "esbuild";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

// Use the application's existing compiler, rather than changing production
// imports to satisfy Node's different TypeScript module-resolution rules.
const packageDir = import.meta.dirname;
const sourceDir = path.join(packageDir, "src/lib");
const files = (await readdir(sourceDir)).filter((name) => name.endsWith(".test.mjs")).sort();
if (!files.length) throw new Error("No API unit tests were discovered");
const output = await mkdtemp(path.join(tmpdir(), "malo-api-tests-"));

try {
  await build({
    entryPoints: files.map((name) => path.join(sourceDir, name)),
    outdir: output,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    sourcemap: "inline",
    logLevel: "warning",
  });
  const tests = files.map((name) => path.join(output, name));
  if (!process.argv.includes("--unit")) {
    tests.push(fileURLToPath(new URL("./server.test.mjs", import.meta.url)));
  }
  const child = spawn(process.execPath, ["--test", ...tests], {
    cwd: packageDir,
    stdio: "inherit",
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`Test process terminated by ${signal}`));
      else resolve(code ?? 1);
    });
  });
} finally {
  await rm(output, { recursive: true, force: true });
}
