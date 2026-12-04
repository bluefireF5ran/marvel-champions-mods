// The script-card skill's stub script: --review lists a named card's scripted abilities, so a script that does not
// match its card text or a ruling can be checked and corrected; without a card or ability it refuses.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, scriptedIds } from "./lib/pack-cards.mjs";

const SCRIPT = join(REPO_ROOT, ".agents", "skills", "script-card", "scripts", "stub.mjs");
const run = (...args) => spawnSync(process.execPath, [SCRIPT, "--pack", "carnage-nep", ...args], { encoding: "utf8" });

test("--review lists a card's scripted abilities with their text", () => {
  const out = run("--review", "--card", "x.carnage-nep.10");
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /scripted ability\(ies\) to review/);
  assert.match(out.stdout, /ids to review: x\.carnage-nep\.10\.sinister-flight-action/);
  assert.match(out.stdout, /Remove 2 threat from a scheme/);
});

test("--review --card with an alter-ego face code lists that face's abilities", () => {
  const out = run("--review", "--card", "x.carnage-nep.01b");
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /x\.carnage-nep\.01b\.dark-urges/);
  assert.doesNotMatch(out.stdout, /No scripted abilities/);
  const unknown = run("--review", "--card", "x.carnage-nep.99");
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /not a card or card face in this pack/);
});

test("--review --ability names one ability", () => {
  const out = run("--review", "--ability", "x.carnage-nep.10.sinister-flight-action");
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^1 scripted ability/m);
});

test("--review without a card or ability refuses", () => {
  const out = run("--review");
  assert.equal(out.status, 2);
  assert.match(out.stderr, /--review needs --card/);
});

test("a script under a single-quoted or computed key counts as scripted", () => {
  const copy = join(REPO_ROOT, "packs", "zz-script-card-keys");
  cpSync(join(REPO_ROOT, "packs", "carnage-nep"), copy, { recursive: true });
  try {
    const path = join(copy, "abilities", "index.ts");
    const id = "x.carnage-nep.10.sinister-flight-action";
    const source = readFileSync(path, "utf8");
    assert.ok(source.includes(`"${id}"`));
    writeFileSync(path, source.replace(`"${id}"`, `['${id}']`));
    const run2 = (...args) => spawnSync(process.execPath, [SCRIPT, "--pack", "zz-script-card-keys", ...args], { encoding: "utf8" });
    assert.match(run2("--review", "--ability", id).stdout, /^1 scripted ability/m);
    assert.doesNotMatch(run2().stdout, /sinister-flight-action/);
    // The text fallback reads the same key.
    assert.ok(scriptedIds(copy).has(id));
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
