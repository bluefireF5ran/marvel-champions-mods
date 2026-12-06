// node --test "scripts/*.test.mjs" (the script tests workflow). scripts/build-entry.sh refuses what the registry can't build
// yet before any pack code runs: `path` entries without the root SDK manifest, and packs that require packs it can't
// hand to mc-pack (not kept here, a DRAFT, a loop). Packs that require packs kept here pass the preflight with them
// copied to <work>/requires/.
// Needs bash, jq and yq on the PATH (the workflow's runner has them).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(tmpdir(), "build-entry-"));
after(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
/** A copy of this repo's layout with one `path` entry, `packs/<id>.yaml` and `packs/<id>/pack.json`. */
function repoWith(id, { manifest = {}, rootManifest = true } = {}) {
  const repo = join(root, `repo-${n++}`);
  mkdirSync(join(repo, "scripts"), { recursive: true });
  copyFileSync(join(scripts, "build-entry.sh"), join(repo, "scripts", "build-entry.sh"));
  addPack(repo, id, { manifest });
  if (rootManifest) {
    writeFileSync(join(repo, "package.json"), "{}");
    writeFileSync(join(repo, "package-lock.json"), "{}");
  }
  return repo;
}

/** Adds a pack kept here, packs/<id>.yaml (`path` entry, or `entry` lines instead) and packs/<id>/pack.json. */
function addPack(repo, id, { manifest = {}, entry } = {}) {
  mkdirSync(join(repo, "packs", id), { recursive: true });
  writeFileSync(
    join(repo, "packs", `${id}.yaml`),
    (entry ?? [`id: ${id}`, `path: packs/${id}`]).concat([
      "creator: Someone",
      "permission:",
      "  by: Someone",
      "  evidence: https://example.com/grant",
      "  date: 2026-11-01",
      "",
    ]).join("\n"),
  );
  writeFileSync(join(repo, "packs", id, "pack.json"), JSON.stringify({ id, version: "1.0.0", ...manifest }));
}
const needs = (...packs) => ({ manifest: { requires: { app: "0.40.0", packs } } });

const preflight = (repo, id) =>
  spawnSync("bash", ["scripts/build-entry.sh", `packs/${id}.yaml`, join(repo, "work")], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, PREFLIGHT_ONLY: "1" },
  });

const build = (repo, id) =>
  spawnSync("bash", ["scripts/build-entry.sh", `packs/${id}.yaml`, join(repo, "work")], {
    cwd: repo,
    encoding: "utf8",
  });

const missingTool = ["bash", "jq", "yq"].find(
  (tool) => spawnSync(tool, ["--version"], { cwd: root }).status !== 0,
);

describe("build-entry.sh", { skip: missingTool && `${missingTool} is not on the PATH` }, () => {
  it("refuses a path entry while the repo has no root package.json / package-lock.json", () => {
    const result = build(repoWith("fan-a", { rootManifest: false }), "fan-a");
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /path entries are not supported yet/);
  });

  it("refuses a pack that requires a pack with no entry here, before installing anything", () => {
    const repo = repoWith("fan-b", needs("fan-a"));
    const result = build(repo, "fan-b");
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /requires pack fan-a, which has no entry packs\/fan-a\.yaml/);
    assert.doesNotMatch(result.stdout + result.stderr, /npm/);
  });

  it("passes a pack that requires packs kept here, and copies them and theirs side by side", () => {
    const repo = repoWith("fan-d", needs("fan-e"));
    addPack(repo, "fan-e", needs("fan-f"));
    addPack(repo, "fan-f");
    const result = preflight(repo, "fan-d");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /preflight ok: fan-d/);
    for (const id of ["fan-e", "fan-f"]) assert.ok(existsSync(join(repo, "work", "requires", id, "pack.json")), id);
  });

  it("refuses a required pack that is not kept here, has a DRAFT, or leads back in a loop", () => {
    const cases = [
      [(repo) => addPack(repo, "req", { entry: ["id: req", "repo: https://github.com/someone/req", "tag: v1", `commit: ${"0".repeat(40)}`] }), /req, which is not kept in this repo/],
      [(repo) => { addPack(repo, "req"); writeFileSync(join(repo, "packs", "req", "DRAFT"), ""); }, /req, which has a DRAFT file/],
      [(repo) => addPack(repo, "req", needs("fan-g")), /leads back to fan-g itself/],
    ];
    for (const [setup, message] of cases) {
      const repo = repoWith("fan-g", needs("req"));
      setup(repo);
      const result = preflight(repo, "fan-g");
      assert.notEqual(result.status, 0, String(message));
      assert.match(result.stdout + result.stderr, message);
    }
  });

  it("refuses a pack with a DRAFT file", () => {
    const repo = repoWith("fan-c");
    writeFileSync(join(repo, "packs", "fan-c", "DRAFT"), "");
    const result = build(repo, "fan-c");
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /DRAFT file/);
  });
});
