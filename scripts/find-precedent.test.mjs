// The find-precedent skill's script: its index belongs to one clone and one revision of it, every result names its
// source, and a clone that is not the pinned SDK's release is flagged. Also: the generated DSL reference names the SDK
// the registry pins, so a bump cannot leave it stale.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/pack-cards.mjs";

const SCRIPT = join(REPO_ROOT, ".agents", "skills", "find-precedent", "scripts", "find.mjs");
const PINNED = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).devDependencies[
  "@champions-digital-game/mod-sdk"
].replace(/^[^0-9]*/, "");

const git = (cwd, ...args) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
};

/** A minimal game checkout: one card with its printed text and the script that implements it. */
function gameClone(root, name, text) {
  const repo = join(root, name);
  mkdirSync(join(repo, "packages", "content", "src", "data", "core"), { recursive: true });
  mkdirSync(join(repo, "packages", "cards", "src", "core"), { recursive: true });
  writeFileSync(
    join(repo, "packages", "content", "src", "data", "core", "cards.ts"),
    `{ id: cardId("01099"), name: "Test Ally", type: "ally", text: { printed: ${JSON.stringify(text)} }, abilities: [abilityId("01099.test-response")] },\n`,
  );
  writeFileSync(
    join(repo, "packages", "cards", "src", "core", "test.ts"),
    `export const X = defineAbilities({\n  "01099.test-response": response(on.entersPlay("self"), draw(1)),\n});\n`,
  );
  git(repo, "init", "-q");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "fixture");
  return repo;
}
const find = (repo, words) =>
  spawnSync(process.execPath, [SCRIPT, "--repo", repo, words, "--limit", "1"], { encoding: "utf8" });

test("each clone has its own index, rebuilt after a nested edit, and every result names its source", () => {
  const root = mkdtempSync(join(tmpdir(), "find-"));
  try {
    const one = gameClone(root, "one", "Response: After Test Ally enters play, draw 1 card.");
    const two = gameClone(root, "two", "Response: After Test Ally enters play, heal 2 damage.");

    const a = find(one, "draw card");
    assert.equal(a.status, 0, a.stderr);
    assert.match(a.stdout, new RegExp(`^source: .*one at [0-9a-f]+; the registry pins SDK ${PINNED.replaceAll(".", "\\.")}`, "m"));
    assert.match(a.stdout, /01099 Test Ally/);
    assert.match(a.stderr, /is not at v.*the release of the SDK the registry pins/);

    // Another clone never reuses the first one's index.
    const b = find(two, "heal damage");
    assert.match(b.stderr, /Indexing/);
    assert.match(b.stdout, /heal 2 damage/);
    assert.doesNotMatch(find(two, "draw card").stdout, /01099 Test Ally/);

    // An edit under packages/content/src/data/<set>/ rebuilds the index, committed or not.
    const cards = join(one, "packages", "content", "src", "data", "core", "cards.ts");
    writeFileSync(cards, readFileSync(cards, "utf8").replace("draw 1 card", "gain 3 shields"));
    const c = find(one, "gain shields");
    assert.match(c.stderr, /Indexing/);
    assert.match(c.stdout, /with uncommitted changes/);
    assert.match(c.stdout, /gain 3 shields/);
    git(one, "commit", "-q", "-am", "edit");
    assert.match(find(one, "gain shields").stderr, /Indexing/);

    // A clone at the pinned release's tag is not flagged.
    git(one, "tag", `v${PINNED}`);
    assert.doesNotMatch(find(one, "gain shields").stderr, /is not at v/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the generated DSL reference names the SDK the registry pins", () => {
  const header = readFileSync(join(REPO_ROOT, "docs", "dsl-reference-generated.md"), "utf8").split("\n").slice(0, 5).join("\n");
  assert.match(
    header,
    new RegExp(`\\(SDK ${PINNED.replaceAll(".", "\\.")}\\)`),
    "docs/dsl-reference-generated.md is stale: regenerate it from the game repo for the pinned SDK (AGENTS.md)",
  );
});
