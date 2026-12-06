// node --test "scripts/*.test.mjs" (the script tests workflow). scripts/copy-required.mjs copies the packs that packs kept
// here require, entry and folder, so the check job's build-entry.sh can hand them to mc-pack.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "copy-required.mjs");
const root = mkdtempSync(join(tmpdir(), "copy-required-"));
after(() => rmSync(root, { recursive: true, force: true }));

const pack = (base, id, requires = []) => {
  mkdirSync(join(base, "packs", id), { recursive: true });
  writeFileSync(join(base, "packs", `${id}.yaml`), `id: ${id}\npath: packs/${id}\n`);
  writeFileSync(join(base, "packs", id, "pack.json"), JSON.stringify({ id, requires: { packs: requires } }));
};

it("copies the required packs and theirs, and the entry of a required pack that changed too", () => {
  const head = join(root, "head");
  const to = join(root, "to");
  pack(head, "a", ["b", "c"]);
  pack(head, "b", ["d", "../escape"]);
  pack(head, "c");
  pack(head, "d");
  pack(head, "unrelated");
  // The gate copied the changed packs' folders (a and c), not their entries.
  for (const id of ["a", "c"]) {
    mkdirSync(join(to, "packs", id), { recursive: true });
    writeFileSync(join(to, "packs", id, "pack.json"), JSON.stringify({ id, requires: { packs: id === "a" ? ["b", "c"] : [] } }));
  }
  const result = spawnSync(process.execPath, [script, head, to, "a", "c"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/).sort(), ["b", "c", "d"]);
  for (const id of ["b", "c", "d"]) {
    assert.ok(existsSync(join(to, "packs", `${id}.yaml`)), id);
    assert.ok(existsSync(join(to, "packs", id, "pack.json")), id);
  }
  assert.ok(!existsSync(join(to, "packs", "unrelated")));
  assert.ok(!existsSync(join(to, "escape")));
});

it("leaves out a required pack the head doesn't have (build-entry.sh refuses it by name)", () => {
  const head = join(root, "head2");
  const to = join(root, "to2");
  pack(head, "a", ["missing"]);
  mkdirSync(join(to, "packs"), { recursive: true });
  pack(to, "a", ["missing"]);
  const result = spawnSync(process.execPath, [script, head, to, "a"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "");
});
