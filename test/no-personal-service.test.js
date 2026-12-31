import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(".");

function walk(dir, files = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

test("built output does not publish a personal Army rank or service length", () => {
  const built = spawnSync(process.execPath, ["scripts/build-pages.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const dist = path.join(root, "dist");
  const hits = [];
  for (const file of walk(dist)) {
    const text = fs.readFileSync(file, "utf8");
    if (text.includes("Army Major") || text.includes("23 years")) {
      hits.push(path.relative(dist, file));
    }
  }
  assert.deepEqual(hits, []);
});
