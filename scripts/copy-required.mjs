#!/usr/bin/env node
// Copies the packs that packs kept here require, so the check job can build them (scripts/build-entry.sh hands each to
// `mc-pack --with`):
//
//   node scripts/copy-required.mjs <from root> <to root> <id>...
//
// For each <id> whose folder is under <to root>/packs/<id>/, reads its pack.json `requires.packs` and copies each pack it
// names, packs/<rid>.yaml and the folder packs/<rid>/, from <from root> (the pull request head, read as data) into <to
// root>, then does the same for those packs' own requirements. It copies files only and runs nothing; whether a
// required pack may be required (a path entry, no DRAFT, no loop) is build-entry.sh's to decide, so anything this
// can't find is left out for build-entry.sh to refuse by name. Prints the ids it copied.
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [from, to, ...ids] = process.argv.slice(2);
if (!from || !to) {
  console.error("usage: copy-required.mjs <from root> <to root> <id>...");
  process.exit(2);
}

const PACK_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const requiredBy = (dir) => {
  try {
    const packs = JSON.parse(readFileSync(join(dir, "pack.json"), "utf8")).requires?.packs;
    return Array.isArray(packs) ? packs.filter((p) => typeof p === "string" && PACK_ID.test(p)) : [];
  } catch {
    return [];
  }
};

// A required pack that is also one of <id>... is copied too: its folder is there already, but not its entry.
const seen = new Set();
const queue = ids.filter((id) => PACK_ID.test(id)).flatMap((id) => requiredBy(join(to, "packs", id)));
while (queue.length > 0) {
  const rid = queue.shift();
  if (seen.has(rid)) continue;
  seen.add(rid);
  const entry = join(from, "packs", `${rid}.yaml`);
  const folder = join(from, "packs", rid);
  if (!existsSync(entry) || !existsSync(folder)) continue;
  cpSync(entry, join(to, "packs", `${rid}.yaml`));
  cpSync(folder, join(to, "packs", rid), { recursive: true });
  console.log(rid);
  queue.push(...requiredBy(join(to, "packs", rid)));
}
