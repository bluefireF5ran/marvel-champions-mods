// The transcribe-cards skill's stubs script: codes come from the picture names only, so a second run, a promoted draft
// or a new picture never gives a picture a different code.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/pack-cards.mjs";

const SCRIPT = join(REPO_ROOT, ".agents", "skills", "transcribe-cards", "scripts", "stubs.mjs");

function fixture(pictures) {
  const root = mkdtempSync(join(tmpdir(), "stubs-"));
  const pack = join(root, "pack");
  const images = join(root, "images");
  mkdirSync(pack);
  mkdirSync(images);
  writeFileSync(join(pack, "pack.json"), JSON.stringify({ id: "my-hero" }));
  for (const p of pictures) writeFileSync(join(images, p), "x");
  return { root, pack, images };
}
const run = (f, ...args) => spawnSync(process.execPath, [SCRIPT, "--pack", f.pack, f.images, ...args], { encoding: "utf8" });
const drafts = (f) => (existsSync(join(f.pack, ".drafts", "cards")) ? readdirSync(join(f.pack, ".drafts", "cards")).sort() : []);

test("two --write runs, a promoted draft and a new picture keep every code", () => {
  const f = fixture(["02-rook.webp", "01a-hero.webp", "01b-alter.webp"]);
  try {
    assert.equal(run(f, "--write").status, 0);
    assert.deepEqual(drafts(f), ["x.my-hero.01a.json", "x.my-hero.02.json"]);
    assert.equal(run(f, "--write").status, 0);
    assert.deepEqual(drafts(f), ["x.my-hero.01a.json", "x.my-hero.02.json"]);
    mkdirSync(join(f.pack, "cards"), { recursive: true });
    renameSync(join(f.pack, ".drafts", "cards", "x.my-hero.02.json"), join(f.pack, "cards", "x.my-hero.02.json"));
    writeFileSync(join(f.images, "03-bishop.webp"), "x");
    const out = run(f, "--write");
    assert.equal(out.status, 0);
    assert.deepEqual(drafts(f), ["x.my-hero.01a.json", "x.my-hero.03.json"]);
    assert.match(out.stdout, /02-rook\.webp -> x\.my-hero\.02 "Rook": has a card record/);
    assert.deepEqual(readdirSync(join(f.pack, "cards", "en")).sort(), [
      "x.my-hero.01a.webp",
      "x.my-hero.01b.webp",
      "x.my-hero.02.webp",
      "x.my-hero.03.webp",
    ]);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("a picture with no number is reported and --write writes nothing", () => {
  const f = fixture(["02-rook.webp", "knight.webp"]);
  try {
    const dry = run(f);
    assert.equal(dry.status, 0);
    assert.match(dry.stderr, /knight\.webp: no number.*next free number is 03/);
    const out = run(f, "--write");
    assert.equal(out.status, 2);
    assert.deepEqual(drafts(f), []);
    assert.equal(existsSync(join(f.pack, "cards")), false);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("two pictures for the same code are reported and --write refuses", () => {
  const f = fixture(["02-rook.webp", "02-rook-alt.png"]);
  try {
    const out = run(f, "--write");
    assert.equal(out.status, 2);
    assert.match(out.stderr, /02-rook-alt\.png, 02-rook\.webp: the same code x\.my-hero\.02|02-rook\.webp, 02-rook-alt\.png: the same code/);
    assert.deepEqual(drafts(f), []);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});


test("a revised picture is reported and replaced only with --replace-pictures", () => {
  const f = fixture(["02-rook.webp"]);
  try {
    assert.equal(run(f, "--write").status, 0);
    const shipped = join(f.pack, "cards", "en", "x.my-hero.02.webp");
    writeFileSync(join(f.images, "02-rook.webp"), "revised");
    const out = run(f, "--write");
    assert.equal(out.status, 2);
    assert.match(out.stderr, /02-rook\.webp: differs from cards\/en\/x\.my-hero\.02\.webp/);
    assert.equal(readFileSync(shipped, "utf8"), "x");
    const replaced = run(f, "--write", "--replace-pictures");
    assert.equal(replaced.status, 0);
    assert.match(replaced.stdout, /Replaced 1 changed picture/);
    assert.equal(readFileSync(shipped, "utf8"), "revised");
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("a back face is never taken as covered: the a draft says it has a back, and the b face is listed to check", () => {
  const f = fixture(["05a-front.webp", "05b-back.webp"]);
  try {
    const out = run(f, "--write");
    assert.equal(out.status, 0);
    assert.match(out.stdout, /05b-back\.webp -> x\.my-hero\.05b "Back": CHECK: .*NEEDS its own record x\.my-hero\.05b, linked to x\.my-hero\.05a by otherFaceId/);
    assert.match(out.stdout, /1 back face\(s\) to check against their pictures: x\.my-hero\.05b/);
    const draft = JSON.parse(readFileSync(join(f.pack, ".drafts", "cards", "x.my-hero.05a.json"), "utf8"));
    assert.match(draft._todo, /has a back \(x\.my-hero\.05b\).*also write x\.my-hero\.05b\.json and set otherFaceId on both/);

    // Once the back has its own record, it is covered.
    mkdirSync(join(f.pack, "cards"), { recursive: true });
    writeFileSync(join(f.pack, "cards", "x.my-hero.05b.json"), "{}");
    assert.match(run(f).stdout, /05b-back\.webp -> x\.my-hero\.05b "Back": has a card record/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
