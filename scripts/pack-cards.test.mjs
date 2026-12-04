// The skills' shared helper (scripts/lib/pack-cards.mjs): `--pack <id>` resolves to packs/<id>/ from anywhere, and the
// parsers read mc-pack's output.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { packPath, parseValidate, REPO_ROOT, unscriptedId } from "./lib/pack-cards.mjs";

test("packPath: a bare pack id is the folder under packs/", () => {
  assert.equal(packPath("carnage-nep"), join(REPO_ROOT, "packs", "carnage-nep"));
});

test("packPath: a path is resolved as given", () => {
  assert.equal(packPath("packs/carnage-nep"), join(process.cwd(), "packs", "carnage-nep"));
});

test("packPath: a bare id stays under packs/ even when the current folder has an entry of that name", () => {
  const here = process.cwd();
  try {
    process.chdir(REPO_ROOT);
    assert.equal(packPath("scripts"), join(REPO_ROOT, "packs", "scripts"));
    assert.equal(packPath("./scripts"), join(REPO_ROOT, "scripts"));
  } finally {
    process.chdir(here);
  }
});

test("parseValidate: problems, unscripted abilities and the summary", () => {
  const out = [
    "my-hero@1.0.0: invalid",
    "1 problem:",
    "  cards/x.my-hero.02.json: missing cost",
    "1 unscripted ability:",
    '  cards/x.my-hero.03.json: ability "x.my-hero.03.response" is defined by neither the pack nor the base game',
  ].join("\n");
  const parsed = parseValidate(out);
  assert.equal(parsed.summary, "my-hero@1.0.0: invalid");
  assert.deepEqual(parsed.defects, [{ path: "cards/x.my-hero.02.json", message: "missing cost" }]);
  assert.equal(unscriptedId(parsed.unscripted[0]), "x.my-hero.03.response");
});
