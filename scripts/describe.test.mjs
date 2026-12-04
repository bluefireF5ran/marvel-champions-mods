// scripts/describe.mjs: the permission wording follows the recorded status, the registry entry is written only for a
// complete grant, and a curated CREDITS.md / PERMISSION.md is never mistaken for the template's sample.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/pack-cards.mjs";

const SCRIPT = join(REPO_ROOT, "scripts", "describe.mjs");

/** A copy of a kept pack as packs/<id>/ (the entry is only written from there), with no permission recorded. */
function fixture(id) {
  const pack = join(REPO_ROOT, "packs", id);
  cpSync(join(REPO_ROOT, "packs", "lost-traits-bf"), pack, { recursive: true });
  const path = join(pack, "pack.json");
  const json = JSON.parse(readFileSync(path, "utf8"));
  json.id = id;
  delete json.permission;
  writeFileSync(path, JSON.stringify(json, null, 2));
  for (const f of ["CREDITS.md", "PERMISSION.md"]) unlinkSync(join(pack, f));
  return {
    pack,
    entry: join(REPO_ROOT, "packs", `${id}.yaml`),
    cleanup: () => {
      rmSync(pack, { recursive: true, force: true });
      rmSync(join(REPO_ROOT, "packs", `${id}.yaml`), { force: true });
    },
  };
}
const describe = (id, ...args) =>
  spawnSync(process.execPath, [SCRIPT, "--pack", id, "--creator", "Bluefire", ...args], { encoding: "utf8" });
const GRANT = [
  "--permission-by", "Bluefire",
  "--permission-date", "2026-11-13",
  "--permission-evidence", "https://example.org/grant",
  "--permission-scope", "inclusion",
];

test("pending permission is worded as pending and writes no entry", () => {
  const f = fixture("zz-describe-pending");
  try {
    const out = describe("zz-describe-pending", ...GRANT, "--permission-status", "pending", "--permission-languages", "en,es", "--write");
    const text = readFileSync(join(f.pack, "PERMISSION.md"), "utf8");
    assert.match(text, /is pending: the pack is not submitted until it is granted/);
    assert.doesNotMatch(text, /gives permission/);
    assert.equal(existsSync(f.entry), false);
    assert.match(out.stderr, /not writing packs\/zz-describe-pending\.yaml/);
  } finally {
    f.cleanup();
  }
});

test("a grant without evidence writes no entry", () => {
  const f = fixture("zz-describe-noevidence");
  try {
    const args = GRANT.filter((a, i) => a !== "--permission-evidence" && GRANT[i - 1] !== "--permission-evidence");
    describe("zz-describe-noevidence", ...args, "--permission-status", "granted", "--permission-languages", "en,es", "--write");
    assert.equal(existsSync(f.entry), false);
  } finally {
    f.cleanup();
  }
});

test("a grant that does not cover a shipped language writes no entry", () => {
  const f = fixture("zz-describe-lang");
  try {
    const out = describe("zz-describe-lang", ...GRANT, "--permission-status", "granted", "--permission-languages", "en", "--write");
    assert.equal(existsSync(f.entry), false);
    assert.match(out.stderr, /lacks permission for es/);
  } finally {
    f.cleanup();
  }
});

test("a complete grant writes the entry and an affirmative statement", () => {
  const f = fixture("zz-describe-granted");
  try {
    const out = describe("zz-describe-granted", ...GRANT, "--permission-status", "granted", "--permission-languages", "en,es", "--write");
    assert.equal(out.status, 0, out.stderr);
    assert.match(readFileSync(join(f.pack, "PERMISSION.md"), "utf8"), /Bluefire gives permission/);
    assert.match(readFileSync(f.entry, "utf8"), /^path: packs\/zz-describe-granted$/m);
  } finally {
    f.cleanup();
  }
});

test("a kept PERMISSION.md whose languages or scope differ from the grant writes no entry", () => {
  const f = fixture("zz-describe-kept");
  try {
    const grant = [...GRANT, "--permission-status", "granted", "--permission-languages", "en,es"];
    // Write the generated file, then narrow what it records: only English, and a different scope.
    describe("zz-describe-kept", ...grant, "--write");
    const path = join(f.pack, "PERMISSION.md");
    const generated = readFileSync(path, "utf8");
    rmSync(f.entry, { force: true });
    writeFileSync(path, generated.replace(/^- Languages: .*$/m, "- Languages: en"));
    const out = describe("zz-describe-kept", ...grant, "--write");
    assert.equal(existsSync(f.entry), false);
    assert.match(out.stderr, /Languages does not cover es/);

    writeFileSync(path, generated.replace(/^- Scope: .*$/m, "- Scope: inclusion only in English"));
    assert.match(describe("zz-describe-kept", ...grant, "--write").stderr, /Scope is inclusion only in English/);
    assert.equal(existsSync(f.entry), false);

    // An otherwise matching grant for a different pack.
    writeFileSync(path, generated.replace(/gives permission for .+? to be distributed/, "gives permission for Another Pack to be distributed"));
    assert.match(describe("zz-describe-kept", ...grant, "--write").stderr, /the grant is for Another Pack/);
    assert.equal(existsSync(f.entry), false);

    writeFileSync(path, generated);
    assert.equal(describe("zz-describe-kept", ...grant, "--write").status, 0);
    assert.equal(existsSync(f.entry), true);
  } finally {
    f.cleanup();
  }
});

test("a curated PERMISSION.md that mentions a sample pack is kept", () => {
  const f = fixture("zz-describe-curated");
  try {
    const curated = "# Permission\n\nBluefire allows this pack, which began as a copy of the sample pack.\n";
    writeFileSync(join(f.pack, "PERMISSION.md"), curated);
    describe("zz-describe-curated", ...GRANT, "--permission-status", "granted", "--permission-languages", "en,es", "--write");
    assert.equal(readFileSync(join(f.pack, "PERMISSION.md"), "utf8"), curated);
  } finally {
    f.cleanup();
  }
});

test("with an existing entry, a changed grant writes nothing; an unchanged legacy record is kept", () => {
  const f = fixture("zz-describe-entry");
  try {
    const grant = [...GRANT, "--permission-status", "granted", "--permission-languages", "en,es"];
    assert.equal(describe("zz-describe-entry", ...grant, "--write").status, 0);
    const manifest = join(f.pack, "pack.json");
    const before = readFileSync(manifest, "utf8");
    const entry = readFileSync(f.entry, "utf8");

    // New evidence: the kept entry and PERMISSION.md still record the old grant, so nothing changes.
    const changed = grant.map((a) => (a === "https://example.org/grant" ? "https://example.org/another" : a));
    const out = describe("zz-describe-entry", ...changed, "--write");
    assert.equal(out.status, 2);
    assert.match(out.stderr, /nothing written: .*Via is https:\/\/example\.org\/grant.*zz-describe-entry\.yaml records a different grant/);
    assert.equal(readFileSync(manifest, "utf8"), before);
    assert.equal(readFileSync(f.entry, "utf8"), entry);

    // A grant narrowed to English, while the pack ships Spanish too: refused, nothing written.
    const narrowed = describe("zz-describe-entry", ...GRANT, "--permission-status", "granted", "--permission-languages", "en", "--write");
    assert.equal(narrowed.status, 2);
    assert.match(narrowed.stderr, /lacks permission for es/);
    assert.equal(readFileSync(manifest, "utf8"), before);

    // A curated PERMISSION.md in its own words, grant unchanged, not the copy reviewed on main: refused until the
    // maintainer accepts it after reading it; then kept as it is, never rewritten into the generated form.
    const legacy = "# Permission\n\nBluefire allowed this pack on the Digital Discord server.\n";
    writeFileSync(join(f.pack, "PERMISSION.md"), legacy);
    const unreviewed = describe("zz-describe-entry", ...grant, "--write");
    assert.equal(unreviewed.status, 2);
    assert.match(unreviewed.stderr, /not the copy reviewed on main.*--accept-permission/);
    assert.equal(describe("zz-describe-entry", ...grant, "--write", "--accept-permission").status, 0);
    assert.equal(readFileSync(join(f.pack, "PERMISSION.md"), "utf8"), legacy);
  } finally {
    f.cleanup();
  }
});

test("a grant changed to pending is refused while PERMISSION.md or the entry still assert it", () => {
  const f = fixture("zz-describe-withdrawn");
  try {
    const grant = [...GRANT, "--permission-languages", "en,es"];
    assert.equal(describe("zz-describe-withdrawn", ...grant, "--permission-status", "granted", "--write").status, 0);
    const manifest = join(f.pack, "pack.json");
    const before = readFileSync(manifest, "utf8");

    const out = describe("zz-describe-withdrawn", ...grant, "--permission-status", "pending", "--write");
    assert.equal(out.status, 2);
    assert.match(out.stderr, /PERMISSION\.md still records the grant as given/);
    assert.match(out.stderr, /zz-describe-withdrawn\.yaml still lists the pack with its grant/);
    assert.equal(readFileSync(manifest, "utf8"), before);

    // Once the entry is withdrawn and PERMISSION.md replaced, pending is written and worded as pending.
    rmSync(f.entry);
    const done = describe("zz-describe-withdrawn", ...grant, "--permission-status", "pending", "--write", "--force");
    assert.equal(done.status, 0, done.stderr);
    assert.match(readFileSync(join(f.pack, "PERMISSION.md"), "utf8"), /is pending/);
    assert.equal(JSON.parse(readFileSync(manifest, "utf8")).permission.status, "pending");
  } finally {
    f.cleanup();
  }
});

test("a translation added later is rechecked against the kept PERMISSION.md", () => {
  const f = fixture("zz-describe-translation");
  try {
    const grant = [...GRANT, "--permission-status", "granted", "--permission-languages", "en,es"];
    // Ship English only first: the grant claims en and es, the entry is written.
    rmSync(join(f.pack, "cards", "es"), { recursive: true, force: true });
    assert.equal(describe("zz-describe-translation", ...grant, "--write").status, 0);
    // The kept PERMISSION.md records English only, although pack.json claims Spanish too.
    const path = join(f.pack, "PERMISSION.md");
    writeFileSync(path, readFileSync(path, "utf8").replace(/^- Languages: .*$/m, "- Languages: en"));
    // Spanish pictures arrive: the same grant, a new shipped language, so the file is checked again and refused.
    cpSync(join(REPO_ROOT, "packs", "lost-traits-bf", "cards", "es"), join(f.pack, "cards", "es"), { recursive: true });
    const out = describe("zz-describe-translation", ...grant, "--write");
    assert.equal(out.status, 2);
    assert.match(out.stderr, /Languages does not cover es, which the grant claims or the pack ships/);
  } finally {
    f.cleanup();
  }
});

test("alternate-art languages count as shipped: mixed and art-only packs", () => {
  const f = fixture("zz-describe-altart");
  try {
    // English card faces, Spanish alternate art: an English-only grant does not cover it.
    rmSync(join(f.pack, "cards", "es"), { recursive: true, force: true });
    mkdirSync(join(f.pack, "alt-art", "es"), { recursive: true });
    writeFileSync(join(f.pack, "alt-art", "es", "x.zz-describe-altart.01a.webp"), "x");
    const grantEn = [...GRANT, "--permission-status", "granted", "--permission-languages", "en", "--write"];
    const mixed = describe("zz-describe-altart", ...grantEn);
    assert.equal(mixed.status, 2);
    assert.match(mixed.stderr, /lacks permission for es/);
    assert.equal(existsSync(f.entry), false);

    // Art only: no card faces at all, French alternate art.
    rmSync(join(f.pack, "cards"), { recursive: true, force: true });
    rmSync(join(f.pack, "alt-art"), { recursive: true, force: true });
    mkdirSync(join(f.pack, "alt-art", "fr"), { recursive: true });
    writeFileSync(join(f.pack, "alt-art", "fr", "x.zz-describe-altart.01a.webp"), "x");
    const artOnly = describe("zz-describe-altart", ...grantEn);
    assert.equal(artOnly.status, 2);
    // (pack.json still declares the Spanish card languages it had: those count too.)
    assert.match(artOnly.stderr, /lacks permission for (es, )?fr/);
    assert.equal(existsSync(f.entry), false);
  } finally {
    f.cleanup();
  }
});

test("an unchanged grant still checks PERMISSION.md and the entry", () => {
  const f = fixture("zz-describe-same");
  try {
    const grant = [...GRANT, "--permission-status", "granted", "--permission-languages", "en,es"];
    assert.equal(describe("zz-describe-same", ...grant, "--write").status, 0);
    const path = join(f.pack, "PERMISSION.md");
    const kept = readFileSync(path, "utf8");
    const entry = readFileSync(f.entry, "utf8");

    // PERMISSION.md deleted: refused unless --force regenerates it.
    unlinkSync(path);
    const missing = describe("zz-describe-same", ...grant, "--write");
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /PERMISSION\.md is missing/);
    assert.equal(existsSync(path), false);
    assert.equal(describe("zz-describe-same", ...grant, "--write", "--force").status, 0);
    assert.equal(existsSync(path), true);

    // Its status edited to pending: refused, the file is left as it is.
    writeFileSync(path, kept.replace(/^- Status:.*$/m, "- Status: pending"));
    const pending = describe("zz-describe-same", ...grant, "--write");
    assert.equal(pending.status, 2);
    assert.match(pending.stderr, /records the grant as pending, but pack.json/);
    writeFileSync(path, kept);

    // The entry names another grantor: refused, the entry is the maintainer's.
    writeFileSync(f.entry, entry.replace(/^ {2}by:.*$/m, "  by: Someone Else"));
    const by = describe("zz-describe-same", ...grant, "--write");
    assert.equal(by.status, 2);
    assert.match(by.stderr, /has permission\.by Someone Else/);
    writeFileSync(f.entry, entry);

    // A generated file with its scope or grantor edited, still "granted": refused, the fields are checked.
    for (const edit of [[/^- Scope:.*$/m, "- Scope: something else"], [/ gives permission for /, " (not Bluefire) gives permission for "]]) {
      writeFileSync(path, kept.replace(...edit));
      const edited = describe("zz-describe-same", ...grant, "--write");
      assert.equal(edited.status, 2);
      assert.match(edited.stderr, /not the copy reviewed on main/);
    }
    writeFileSync(path, kept);

    // The entry's evidence edited: refused.
    writeFileSync(f.entry, entry.replace(/^ {2}evidence:.*$/m, '  evidence: "somewhere else"'));
    assert.equal(describe("zz-describe-same", ...grant, "--write").status, 2);
    writeFileSync(f.entry, entry);

    // A curated file in its own words that reads as withdrawn: refused, even with --accept-permission.
    writeFileSync(path, "# Permission\n\nBluefire's permission was withdrawn in 2026.\n");
    assert.equal(describe("zz-describe-same", ...grant, "--write", "--accept-permission").status, 2);

    // Unchanged and in the generated form: still succeeds.
    writeFileSync(path, kept);
    assert.equal(describe("zz-describe-same", ...grant, "--write").status, 0);
  } finally {
    f.cleanup();
  }
});

test("the card text's language counts as shipped: a text-only translation and a later text change", () => {
  const f = fixture("zz-describe-textlang");
  try {
    // Spanish pictures only. With English card text, a Spanish-only grant does not cover the pack.
    rmSync(join(f.pack, "cards", "en"), { recursive: true, force: true });
    const grantEs = [...GRANT, "--permission-status", "granted", "--permission-languages", "es", "--base-language", "es"];
    const english = describe("zz-describe-textlang", ...grantEs, "--text-language", "en", "--write");
    assert.equal(english.status, 2);
    assert.match(english.stderr, /lacks permission for en/);
    assert.equal(existsSync(f.entry), false);

    // Spanish text too: covered, the entry is written.
    assert.equal(describe("zz-describe-textlang", ...grantEs, "--write").status, 0, "spanish only");
    assert.equal(existsSync(f.entry), true);

    // The text later changed to English, the same grant: a new shipped language, refused.
    const later = describe("zz-describe-textlang", ...grantEs, "--text-language", "en", "--write");
    assert.equal(later.status, 2);
    assert.match(later.stderr, /lacks permission for en/);
  } finally {
    f.cleanup();
  }
});

test("coverage is checked against the languages pack.json records: a text language reset, and no pictures", () => {
  const f = fixture("zz-describe-manifestlang");
  try {
    rmSync(join(f.pack, "cards", "en"), { recursive: true, force: true });
    const grantEsEn = [...GRANT, "--permission-status", "granted", "--permission-languages", "es,en", "--base-language", "es"];
    assert.equal(describe("zz-describe-manifestlang", ...grantEsEn, "--text-language", "en", "--write").status, 0);
    const manifest = () => JSON.parse(readFileSync(join(f.pack, "pack.json"), "utf8"));
    assert.equal(manifest().languages.text, "en");

    // The text set back to the base language: the old English text is not left in pack.json.
    rmSync(f.entry);
    const grantEs = [...GRANT, "--permission-status", "granted", "--permission-languages", "es", "--base-language", "es"];
    assert.equal(describe("zz-describe-manifestlang", ...grantEs, "--text-language", "es", "--write").status, 0);
    assert.equal(manifest().languages.text, undefined);

    // No pictures at all: pack.json keeps its languages, and the grant must still cover them.
    const json = manifest();
    json.languages = { base: "es", available: ["es"], text: "en" };
    writeFileSync(join(f.pack, "pack.json"), JSON.stringify(json, null, 2));
    rmSync(join(f.pack, "cards", "es"), { recursive: true, force: true });
    rmSync(f.entry);
    const none = describe("zz-describe-manifestlang", ...grantEs, "--write");
    assert.equal(none.status, 2);
    assert.match(none.stderr, /lacks permission for en/);
  } finally {
    f.cleanup();
  }
});
