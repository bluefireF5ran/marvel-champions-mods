#!/usr/bin/env node
// Lists the card pictures that have no card record yet and writes draft stubs for them, with the code, number and name
// taken from the file names, so the assistant only reads each picture for the rest.
//
//   node .agents/skills/transcribe-cards/scripts/stubs.mjs --pack <id> <images-dir> [--lang en] [--write] [--replace-pictures]
//
// <images-dir> is resolved before the script moves into packs/<id>/.
//
// File names: `<number>[a|b]-<card name>.<ext>`, for example `02-rook.webp`, `01a-sample-sentinel.png`,
// `01b-sam-pell.png`). A `b` picture is copied, and its face is never taken as covered silently: a hero identity's two
// faces are one record (`01a`), but faces of different types are two records (`02a`, `02b`) linked by `otherFaceId`
// (docs/card-json.md), and only the picture's reader can tell which. So the `a` draft says the card has a back, and a
// `b` face with no record of its own is listed as one to check. Every picture must carry
// its number: a name with no number, or two pictures for the same code, is reported and --write refuses, so running the
// script again never gives the same picture a second code. Without --write nothing is changed. With --write, stubs go to
// `.drafts/cards/<code>.json` (never to cards/, so `npm run pack:validate -- packs/<id>` is not broken by unfinished records) and
// .webp pictures are copied to `cards/<lang>/<code>.webp`; other formats are listed for conversion. A picture already in
// cards/<lang>/ that differs from its source is a conflict: it is reported (the card's record may need the new text too)
// and --write refuses unless --replace-pictures says to take the new pictures.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { readJson, usePack } from "../../../../scripts/lib/pack-cards.mjs";

const given = process.argv.slice(2);
const rawDir = given.find((a, i) => !a.startsWith("--") && given[i - 1] !== "--lang" && given[i - 1] !== "--pack");
const dir = rawDir === undefined ? undefined : resolve(rawDir);
const argv = usePack(given);
const lang = argv.includes("--lang") ? argv[argv.indexOf("--lang") + 1] : "en";
const write = argv.includes("--write");
const replacePictures = argv.includes("--replace-pictures");
if (!dir || !existsSync(dir)) {
  console.error("usage: stubs.mjs --pack <id> <images-dir> [--lang en] [--write]");
  process.exit(2);
}

const pack = readJson("pack.json");
const packId = pack.id;
const existing = new Set(existsSync("cards") ? readdirSync("cards").filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")) : []);
const drafts = new Set(existsSync(join(".drafts", "cards")) ? readdirSync(join(".drafts", "cards")).map((f) => f.replace(/\.json$/, "")) : []);
const used = [...existing, ...drafts].map((c) => Number(/\.(\d+)[a-z]?$/.exec(c)?.[1] ?? 0));

const titleCase = (s) => s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const images = readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort();
const NAMED = /^(\d{1,3})([a-c])?[-_. ]+(.+)$/;
const fileNumbers = images.map((f) => NAMED.exec(f.replace(/\.[^.]+$/, ""))).filter(Boolean).map((m) => Number(m[1]));
const next = Math.max(0, ...used, ...fileNumbers) + 1;
const rows = [];
const unnumbered = [];
for (const file of images) {
  const base = file.replace(/\.[^.]+$/, "");
  const m = NAMED.exec(base);
  if (!m) {
    unnumbered.push(file);
    continue;
  }
  const number = Number(m[1]);
  const face = m[2] ?? "";
  const name = titleCase(m[3]);
  const nn = String(number).padStart(2, "0");
  const code = `x.${packId}.${nn}${face}`;
  const recordCode = `x.${packId}.${nn}${face === "b" ? "a" : face}`;
  rows.push({ file, code, recordCode, name, face, number });
}

// Two pictures for one code (`02-rook.webp` and `02-rook-alt.png`) would silently keep only the first.
const byCode = new Map();
for (const r of rows) byCode.set(r.code, [...(byCode.get(r.code) ?? []), r.file]);
const clashes = [...byCode].filter(([, files]) => files.length > 1);

// A shipped picture that differs from its source: the creator revised the card, so the record may be stale too.
const changed = rows.filter((r) => {
  const target = join("cards", lang, `${r.code}.webp`);
  return extname(r.file).toLowerCase() === ".webp" && existsSync(target) && !readFileSync(target).equals(readFileSync(join(dir, r.file)));
});

console.log(`${images.length} picture(s) in ${dir}:`);
const backs = new Set(rows.filter((r) => r.face === "b").map((r) => r.recordCode));
const toCheck = [];
for (const r of rows) {
  let status;
  if (existing.has(r.code)) status = "has a card record";
  else if (drafts.has(r.code)) status = "has a draft";
  else if (r.face !== "b") status = existing.has(r.recordCode) ? "has a card record" : drafts.has(r.recordCode) ? "has a draft" : "NEEDS a record";
  else {
    // The back of `a`: covered by its record only if both faces are one record (a hero identity, or one type).
    status = `CHECK: part of ${r.recordCode}'s record only if both faces are one record (a hero identity, or faces of one type); otherwise it NEEDS its own record ${r.code}, linked to ${r.recordCode} by otherFaceId`;
    toCheck.push(r);
  }
  console.log(`- ${r.file} -> ${r.code} "${r.name}": ${status}`);
}
if (toCheck.length > 0)
  console.log(`\n${toCheck.length} back face(s) to check against their pictures: ${toCheck.map((r) => r.code).join(", ")} (docs/card-json.md, "Double-sided cards").`);

if (unnumbered.length > 0 || clashes.length > 0) {
  for (const f of unnumbered)
    console.error(`- ${f}: no number. Rename it \`<number>[a|b]-<card name>${extname(f)}\` (the next free number is ${String(next).padStart(2, "0")}).`);
  for (const [code, files] of clashes) console.error(`- ${files.join(", ")}: the same code ${code}. Keep one, or renumber the others.`);
  if (write) {
    console.error("\nNothing written: fix the names above first.");
    process.exit(2);
  }
}
if (changed.length > 0) {
  for (const r of changed)
    console.error(`- ${r.file}: differs from cards/${lang}/${r.code}.webp. Re-read the new picture and update ${r.recordCode}'s record to match.`);
  if (write && !replacePictures) {
    console.error("\nNothing written: the pictures above changed. Rerun with --replace-pictures to take them, then update their records.");
    process.exit(2);
  }
}
if (!write) {
  console.log("\nDry run. Pass --write to create drafts in .drafts/cards/ and copy .webp pictures.");
  process.exit(0);
}
mkdirSync(join(".drafts", "cards"), { recursive: true });
mkdirSync(join("cards", lang), { recursive: true });
const toConvert = [];
for (const r of rows) {
  const draftPath = join(".drafts", "cards", `${r.recordCode}.json`);
  if (r.face !== "b" && !existing.has(r.recordCode) && !existsSync(draftPath)) {
    const text = { printed: "TODO: copy the printed text", current: "TODO: same as printed" };
    const stub = {
      id: r.recordCode,
      type: "TODO: one of hero_identity, ally, event, support, upgrade, resource, player_side_scheme, villain, minion, attachment, main_scheme, side_scheme, treachery, obligation, environment",
      name: r.name,
      setCode: packId,
      cycleId: packId,
      collectorNumber: String(r.number),
      quantityInSet: 1,
      unique: false,
      text,
      traits: [],
      keywords: [],
      abilities: [],
      _todo:
        `Fill every field from the picture ${r.file} (see docs/card-json.md for the fields of the card's type), delete this _todo and move the file to cards/.` +
        (backs.has(r.recordCode)
          ? ` The card has a back (${r.recordCode.replace(/a$/, "b")}): a hero identity's two faces are this one record; faces of different types are two records, so also write ${r.recordCode.replace(/a$/, "b")}.json and set otherFaceId on both.`
          : ""),
    };
    writeFileSync(draftPath, `${JSON.stringify(stub, null, 2)}\n`);
  }
  if (extname(r.file).toLowerCase() === ".webp") {
    const target = join("cards", lang, `${r.code}.webp`);
    if (!existsSync(target) || changed.includes(r)) copyFileSync(join(dir, r.file), target);
  }
  else toConvert.push(r.file);
}
console.log(`\nwrote drafts to .drafts/cards/ and copied .webp pictures to cards/${lang}/.`);
if (changed.length > 0)
  console.log(`Replaced ${changed.length} changed picture(s): ${changed.map((r) => r.code).join(", ")}. Update each record to match its new picture.`);
if (toConvert.length > 0) console.log(`Convert to WebP (about 900 px long side, quality ~85) and save as cards/${lang}/<code>.webp: ${toConvert.join(", ")}`);
console.log("Next: read each picture and fill its draft (the card-transcriber agent does this), then move it to cards/.");
