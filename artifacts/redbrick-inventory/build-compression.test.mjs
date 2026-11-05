import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, brotliDecompressSync } from "node:zlib";
import { compressAssetDirectory } from "./build-compression.ts";

test("build compression creates lossless gzip and Brotli assets without changing originals", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "malo-assets-"));
  try {
    await mkdir(path.join(root, "assets"));
    const file = path.join(root, "assets", "app.js");
    const source = Buffer.from("export const startup = 'MALO';\n".repeat(200));
    await writeFile(file, source);
    await writeFile(path.join(root, "small.svg"), "<svg/>");
    await writeFile(path.join(root, "photo.png"), source);
    await compressAssetDirectory(root);
    assert.deepEqual(await readFile(file), source);
    const gzip = await readFile(`${file}.gz`);
    const brotli = await readFile(`${file}.br`);
    assert.deepEqual(gunzipSync(gzip), source);
    assert.deepEqual(brotliDecompressSync(brotli), source);
    assert.ok(gzip.length < source.length);
    assert.ok(brotli.length < source.length);
    assert.deepEqual((await readdir(root)).sort(), ["assets", "photo.png", "small.svg"]);
    await compressAssetDirectory(root);
    assert.deepEqual(gunzipSync(await readFile(`${file}.gz`)), source);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
