#!/usr/bin/env node
// Imports a MarvelCDB-shaped community pack folder into this repo, then prints the compact list of abilities still to
// script (id, card, printed text), so the assistant only has to script those.
//
//   node .agents/skills/import-pack/scripts/import.mjs <src-folder> --id <pack-id> [--dry]
//
// Runs `mc-pack import-marvelcdb <src> --out packs/<pack-id> --id <pack-id>` (a dry run with --dry), then
// `mc-pack validate packs/<pack-id> --allow-unscripted`. Exit 0: imported and only unscripted abilities remain.
// Exit 1: a real problem. Exit 2: usage.
import { resolve } from "node:path";
import { clip, parseValidate, readCards, abilityIndex, packPath, run, unscriptedId } from "../../../../scripts/lib/pack-cards.mjs";

const args = process.argv.slice(2);
const src = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--id");
const idAt = args.indexOf("--id");
const id = idAt >= 0 ? args[idAt + 1] : undefined;
const dry = args.includes("--dry");
if (!src || !id) {
  console.error("usage: import.mjs <src-folder> --id <pack-id> [--dry]   (writes packs/<pack-id>/)");
  process.exit(2);
}
// Always packs/<id>/: the id must be a valid pack id, so it can never name another folder.
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64) {
  console.error(`--id ${id}: a pack id is lowercase letters, digits and single dashes, at most 64 characters`);
  process.exit(2);
}
const out = packPath(id);

const importArgs = ["import-marvelcdb", resolve(src), ...(dry ? [] : ["--out", out]), "--id", id];
const imported = run("mc-pack", importArgs);
const text = `${imported.stdout}${imported.stderr}`.trim();
// The importer's own report is long; show its header lines and its notes only.
const lines = text.split(/\r?\n/);
console.log(lines.filter((l) => !/^ {2}\S+: ability "/.test(l)).slice(0, 40).join("\n"));
if (imported.status !== 0) {
  console.error("\nimport failed: read the message above (a missing mod.json, an unusable pack id, a real problem in the cards).");
  process.exit(1);
}
if (dry) process.exit(0);
process.chdir(out);

const validated = run("mc-pack", ["validate", ".", "--allow-unscripted"]);
const { defects, unscripted, summary } = parseValidate(`${validated.stdout}\n${validated.stderr}`);
console.log(`\n${summary}`);
if (validated.status !== 0 && defects.length === 0) {
  // validate failed before it could list problems (the SDK did not start, the pack did not load): show why.
  console.log(`\nvalidate failed:\n${clip(`${validated.stdout}\n${validated.stderr}`, 1200)}`);
}
if (defects.length > 0) {
  console.log(`\n${defects.length} problem(s) to fix before scripting (see docs/validation-errors.md):`);
  for (const d of defects) console.log(`  ${d.path}: ${d.message}`);
}
const index = abilityIndex(readCards());
console.log(`\n${unscripted.length} ability script(s) to write:`);
for (const issue of unscripted) {
  const abilityId = unscriptedId(issue);
  const info = abilityId ? index.get(abilityId) : undefined;
  console.log(`- ${abilityId}\n    card ${info?.card} "${info?.name}" (${info?.type}, ${info?.where})\n    text: ${clip(info?.text ?? "", 300)}`);
}
console.log(`\nNext: script each ability (script-card skill --pack ${id}), then run validate-and-fix --pack ${id}. Add packs/${id}.yaml (a path entry, README "Packs kept in this repo") when the pack is ready.`);
process.exit(validated.status !== 0 || defects.length > 0 ? 1 : 0);
