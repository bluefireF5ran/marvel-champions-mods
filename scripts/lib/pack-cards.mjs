// Shared helpers for the skills' scripts (.agents/skills/*/scripts): pick the pack folder (`--pack <id>`), read the
// pack's cards, map each ability id to the card text it implements, list the ids already scripted, and run mc-pack.
// Plain Node, no dependencies.
//
// Adapted from the pack template (quincarter/marvel-champions-mod-template), where the repo is one pack. Here every
// pack kept in the registry is a folder, `packs/<id>/`, and the SDK is installed once at the repo root, so each script
// takes `--pack <id>` (or a path), works inside that folder, and runs the root's mc-pack.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The registry's root folder (this file is scripts/lib/pack-cards.mjs). */
export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/**
 * `packs/<id>` for a bare pack id, always, even where the current folder has an entry of that name (`scripts`, run from
 * the repo root, is packs/scripts, never the repo's scripts/). Anything else is a path, relative to the current folder:
 * write `./name` for a local folder whose name is a valid id.
 */
export function packPath(value) {
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return join(REPO_ROOT, "packs", value);
  return isAbsolute(value) ? value : resolve(value);
}

/**
 * Reads `--pack <id|path>` from argv, checks the folder holds a pack.json, makes it the current folder and returns the
 * other arguments. Without `--pack`, the current folder must already be a pack folder (`cd packs/<id>`). Exits 2 on a
 * usage error.
 */
export function usePack(argv, { required = true } = {}) {
  const at = argv.indexOf("--pack");
  const rest = at >= 0 ? [...argv.slice(0, at), ...argv.slice(at + 2)] : [...argv];
  const dir = at >= 0 ? packPath(argv[at + 1] ?? "") : process.cwd();
  if (at >= 0 && !argv[at + 1]) {
    console.error("--pack needs a pack id (packs/<id>/) or a folder");
    process.exit(2);
  }
  if (!existsSync(join(dir, "pack.json"))) {
    if (!required) return rest;
    console.error(`${relative(REPO_ROOT, dir) || "."} is not a pack folder (no pack.json): pass --pack <id> for packs/<id>/`);
    process.exit(2);
  }
  process.chdir(dir);
  return rest;
}

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

export function readCards(root = ".") {
  const dir = join(root, "cards");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => readJson(join(dir, f)));
}

/**
 * Every ability id a card lists, with where it is and the printed text next to it:
 * `Map<abilityId, { card, name, type, where, text }>`. `where` says which face or stage carries it.
 */
export function abilityIndex(cards) {
  const index = new Map();
  const add = (card, where, refs, text) => {
    for (const ref of refs ?? []) index.set(ref.id, { card: card.id, name: card.name, type: card.type, where, text: text ?? "" });
  };
  for (const card of cards) {
    if (card.type === "hero_identity") {
      add(card, "hero face", card.hero?.abilities, card.hero?.text?.current);
      add(card, "alter-ego face", card.alterEgo?.abilities, card.alterEgo?.text?.current);
      for (const form of card.additionalHeroForms ?? []) add(card, `form ${form.faceName}`, form.abilities, form.text?.current);
    } else if (card.type === "villain") {
      for (const side of card.sides ?? []) for (const stage of side.stages ?? []) add(card, `side ${side.side} stage ${stage.stageNumber}`, stage.abilities, stage.text?.current);
    } else if (card.type === "main_scheme") {
      for (const stage of card.stages ?? []) {
        add(card, `stage ${stage.stageNumber} (B side)`, stage.abilities, stage.text?.current);
        add(card, `stage ${stage.stageNumber} (A side)`, stage.aSide?.abilities, stage.aSide?.text?.current);
      }
    } else {
      add(card, "card", card.abilities, card.text?.current);
      if (card.flipSide) add(card, "flip side", card.flipSide.abilities, card.flipSide.text?.current);
    }
  }
  return index;
}

/** The ability ids `abilities/index.ts` defines (its keys), found by text, so the file need not be loaded. */
export function scriptedIds(root = ".") {
  const path = join(root, "abilities", "index.ts");
  if (!existsSync(path)) return new Set();
  // Comments never count (a TODO block names ids too); then any quoted key, plain or computed: "x", 'x', `x`, ["x"].
  const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const id = String.raw`x\.[a-z0-9-]+\.\d+[a-z]?\.[a-z0-9-]+`;
  const key = new RegExp(String.raw`(?:^|[{,\s])\[?\s*(["'\x60])(${id})\1\s*\]?\s*(?::|\()`, "gm");
  return new Set([...text.matchAll(key)].map((m) => m[2]));
}

/**
 * The scripted ability ids as the SDK sees them: every ability the cards list, minus the ones `mc-pack validate` reports
 * unscripted (validate loads abilities/index.ts itself, so any valid way of writing a key counts). Falls back to
 * scriptedIds() with `exact: false` when validate did not run to its result line (for example a load failure).
 */
export function scriptedIdsFromSdk(index) {
  const validated = run("mc-pack", ["validate", "."]);
  const output = `${validated.stdout}\n${validated.stderr}`;
  const { unscripted, summary } = parseValidate(output);
  if (!summary) return { ids: scriptedIds(), exact: false };
  const missing = new Set(unscripted.map(unscriptedId).filter(Boolean));
  return { ids: new Set([...index.keys()].filter((id) => !missing.has(id))), exact: true };
}

/**
 * Runs the root's installed `mc-pack` (the SDK the registry pins) with the current Node, with no shell and no npx, so it works
 * the same on every OS; returns { status, stdout, stderr }.
 */
export function run(bin, args, options = {}) {
  const sdk = join(REPO_ROOT, "node_modules", "@champions-digital-game", "mod-sdk");
  let entry;
  if (bin === "mc-pack") {
    const pkg = existsSync(join(sdk, "package.json")) ? readJson(join(sdk, "package.json")) : undefined;
    const rel = typeof pkg?.bin === "string" ? pkg.bin : pkg?.bin?.["mc-pack"];
    entry = rel ? join(sdk, rel) : undefined;
    // Tests only: a stand-in CLI, to check which steps run a pack's code at all.
    if (process.env.MC_PACK_CLI) entry = process.env.MC_PACK_CLI;
  }
  if (!entry || !existsSync(entry)) {
    return { status: 1, stdout: "", stderr: `${bin} is not installed: run \`npm ci\` at the repo root first` };
  }
  const result = spawnSync(process.execPath, [entry, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

/** Parses `mc-pack validate` output into { defects, unscripted, summary }. */
export function parseValidate(output) {
  const defects = [];
  const unscripted = [];
  let group;
  for (const line of output.split(/\r?\n/)) {
    if (/^\d+ problems?:/.test(line)) group = defects;
    else if (/^\d+ unscripted abilit/.test(line)) group = unscripted;
    else if (group && /^ {2}\S/.test(line)) {
      const m = /^ {2}(.+?): (.*)$/.exec(line);
      if (m) group.push({ path: m[1], message: m[2] });
    }
  }
  return { defects, unscripted, summary: output.split(/\r?\n/).find((l) => /@\S+: (valid|invalid)/.test(l)) ?? "" };
}

/** The ability id inside an unscripted-ability message: `ability "<id>" is defined by neither ...`. */
export const unscriptedId = (issue) => /ability "([^"]+)"/.exec(issue.message)?.[1];

export const clip = (s, n) => {
  const one = String(s).replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};
