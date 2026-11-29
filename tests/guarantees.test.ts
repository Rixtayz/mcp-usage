import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The README promises no network code and no writes. This keeps the promise
// honest: a change that imports anything outside the list below fails here and
// has to be argued for in review.

const ALLOWED_MODULES = new Set([
  "node:fs",
  "node:fs/promises",
  "node:module",
  "node:os",
  "node:path",
  "node:util",
  "zod",
  "@modelcontextprotocol/sdk/server/mcp.js",
  "@modelcontextprotocol/sdk/server/stdio.js",
]);
/** The only file system functions the tool may use: all of them read. */
const ALLOWED_FS = new Set(["createReadStream", "readdir", "stat"]);
const FORBIDDEN = /\b(fetch|eval|WebSocket|XMLHttpRequest|Function)\s*\(/;

const srcDir = join(import.meta.dirname, "..", "src");

async function sources(): Promise<{ file: string; code: string }[]> {
  const files = (await readdir(srcDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
  return Promise.all(files.map(async (file) => ({ file, code: await readFile(join(srcDir, file), "utf8") })));
}

describe("guarantees", () => {
  it("imports nothing that can reach the network, spawn a process or write a file", async () => {
    const seen = new Set<string>();
    for (const { file, code } of await sources()) {
      for (const [, names, from] of code.matchAll(/import\s+(?:type\s+)?([^;]*?)\s+from\s+"([^"]+)"/g)) {
        if (!from || from.startsWith(".")) continue;
        expect(ALLOWED_MODULES, `${file} imports ${from}`).toContain(from);
        seen.add(from);
        if (from !== "node:fs" && from !== "node:fs/promises") continue;
        for (const name of (names ?? "").replace(/[{}]/g, "").split(",")) {
          expect(ALLOWED_FS, `${file} imports ${name.trim()} from ${from}`).toContain(name.trim());
        }
      }
      for (const [, from] of code.matchAll(/import\(\s*"([^"]+)"\s*\)/g)) {
        expect(from?.startsWith("."), `${file} dynamically imports ${from}`).toBe(true);
      }
      expect(code, `${file} uses a forbidden global`).not.toMatch(FORBIDDEN);
      expect(code, `${file} uses require()`).not.toMatch(/\brequire\s*\(/);
    }
    // Guards the scanner itself: if it stopped finding imports, the list would look unused.
    expect([...seen].sort()).toEqual([...ALLOWED_MODULES].sort());
  });
});
