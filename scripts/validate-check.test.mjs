// The validate-and-fix skill's check script: --publish runs the registry's own preflight (scripts/build-entry.sh with
// PREFLIGHT_ONLY=1, which reads the entry with yq and jq) before anything else, so a pack the registry refuses is never
// run and never reported as ready. The tests that need that preflight run where bash, yq v4 and jq work (CI), and are
// skipped elsewhere.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/pack-cards.mjs";

const SCRIPT = join(REPO_ROOT, ".agents", "skills", "validate-and-fix", "scripts", "check.mjs");
const tools = spawnSync(process.env.MC_BASH || "bash", ["-c", "yq --version && jq --version"], { encoding: "utf8" });
const PREFLIGHT = tools.status === 0 && /mikefarah|version v?4\./.test(tools.stdout) ? {} : { skip: "needs bash, yq v4 and jq" };

/** A copy of a kept pack outside packs/ (its folder does not match its id). */
function copyOfPack(change) {
  const root = mkdtempSync(join(tmpdir(), "check-"));
  const pack = join(root, "lost-traits-bf");
  cpSync(join(REPO_ROOT, "packs", "lost-traits-bf"), pack, { recursive: true });
  change(pack);
  return { root, pack };
}

/** A kept pack as packs/<id>/ with its entry packs/<id>.yaml (from lost-traits-bf). */
function keptPack(id, entryChange = (e) => e, packChange = () => {}) {
  const pack = join(REPO_ROOT, "packs", id);
  const entry = join(REPO_ROOT, "packs", `${id}.yaml`);
  cpSync(join(REPO_ROOT, "packs", "lost-traits-bf"), pack, { recursive: true });
  const path = join(pack, "pack.json");
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), id }, null, 2));
  packChange(pack);
  const text = readFileSync(join(REPO_ROOT, "packs", "lost-traits-bf.yaml"), "utf8").replaceAll("lost-traits-bf", id);
  writeFileSync(entry, entryChange(text));
  const root = mkdtempSync(join(tmpdir(), "check-"));
  return { root, pack, cleanup: () => [pack, entry, root].forEach((p) => rmSync(p, { recursive: true, force: true })) };
}

/**
 * Runs check.mjs with a stand-in mc-pack that only records that it was called, so a test sees whether pack code ran.
 * Its build writes a pack.json to --out, unless MC_FAKE_BUILD is "fail" (it exits 1) or "requires" (it needs a pack).
 */
function checkWithSentinel(root, pack, ...args) {
  return checkWithSentinelEnv(root, pack, {}, ...args);
}
function checkWithSentinelEnv(root, pack, env, ...args) {
  const cli = join(root, "fake-mc-pack.mjs");
  const marker = join(root, "mc-pack-was-run");
  writeFileSync(
    cli,
    [
      'import { appendFileSync, writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      `appendFileSync(${JSON.stringify(marker)}, process.argv[2] + "\\n");`,
      `appendFileSync(${JSON.stringify(marker + ".args")}, process.argv.slice(2).join(" ") + "\\n");`,
      'if (process.argv[2] === "build") {',
      '  if (process.env.MC_FAKE_BUILD === "fail") { console.error("build broke"); process.exit(1); }',
      '  const requires = process.env.MC_FAKE_BUILD === "requires" ? { packs: ["other"] } : {};',
      '  writeFileSync(join(process.argv[process.argv.indexOf("--out") + 1], "pack.json"), JSON.stringify({ id: "x", requires }));',
      '  console.log("  1 bytes, sha256 00");',
      '} else console.log("@x: valid");',
      "",
    ].join("\n"),
  );
  const out = spawnSync(process.execPath, [SCRIPT, "--pack", pack, "--json", ...args], {
    encoding: "utf8",
    env: { ...process.env, MC_PACK_CLI: cli, ...env },
  });
  return { out, ran: existsSync(marker) ? readFileSync(marker, "utf8").trim().split(/\r?\n/) : [] };
}
const json = (out) => JSON.parse(out.stdout);
const registryStep = (out) => json(out).steps.find((s) => s.name === "registry");

test("without --publish there is no registry step (a local authoring pass)", () => {
  const f = copyOfPack((pack) => writeFileSync(join(pack, "DRAFT"), "unfinished\n"));
  try {
    const { out, ran } = checkWithSentinel(f.root, f.pack, "--no-test");
    assert.equal(registryStep(out), undefined);
    assert.deepEqual(ran, ["validate"]);
    // The games were skipped: partial, not a pass, locally too.
    assert.equal(json(out).result, "partial");
    assert.equal(out.status, 1);
    const played = checkWithSentinel(f.root, f.pack);
    assert.equal(json(played.out).result, "local");
    assert.equal(played.out.status, 0);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("--publish refuses a folder that is not packs/<pack.json id>/, and runs nothing", () => {
  const f = copyOfPack(() => {});
  try {
    const { out, ran } = checkWithSentinel(f.root, f.pack, "--publish");
    assert.equal(out.status, 1);
    assert.deepEqual(ran, []);
    assert.match(registryStep(out).problems[0].message, /this folder is not packs\/lost-traits-bf\//);
    assert.deepEqual(json(out).steps.map((s) => `${s.name}:${s.status}`), ["registry:fail", "validate:skipped", "test:skipped", "build:skipped"]);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("--publish with no entry yet runs nothing and is partial", () => {
  const g = keptPack("zz-check-noentry");
  try {
    rmSync(join(REPO_ROOT, "packs", "zz-check-noentry.yaml"));
    const { out, ran } = checkWithSentinel(g.root, g.pack, "--publish");
    assert.deepEqual(ran, []);
    assert.equal(registryStep(out).status, "skipped");
    assert.equal(json(out).result, "partial");
    assert.equal(out.status, 1);
  } finally {
    g.cleanup();
  }
});

test("when the registry's preflight cannot run, --publish fails and runs nothing", () => {
  const g = keptPack("zz-check-nobash");
  try {
    const cli = join(g.root, "fake-mc-pack.mjs");
    writeFileSync(cli, "process.exit(9);\n");
    const out = spawnSync(process.execPath, [SCRIPT, "--pack", g.pack, "--json", "--publish"], {
      encoding: "utf8",
      env: { ...process.env, MC_PACK_CLI: cli, MC_BASH: join(g.root, "no-such-bash") },
    });
    assert.equal(out.status, 1);
    assert.match(registryStep(out).problems[0].message, /could not run here: it needs bash, yq v4 and jq/);
    assert.equal(json(out).steps.find((s) => s.name === "validate").status, "skipped");
  } finally {
    g.cleanup();
  }
});

test("--publish: a matching entry is registry-ready; --no-test is only partial", PREFLIGHT, () => {
  const f = keptPack("zz-check-partial");
  try {
    const { out, ran } = checkWithSentinel(f.root, f.pack, "--publish", "--no-test");
    assert.deepEqual(ran, ["validate"]);
    assert.equal(out.status, 1);
    assert.equal(json(out).result, "partial");
    assert.equal(json(out).steps.find((s) => s.name === "build").status, "skipped");
    rmSync(join(f.root, "mc-pack-was-run"));
    const full = checkWithSentinel(f.root, f.pack, "--publish");
    assert.deepEqual(full.ran, ["validate", "test", "build"]);
    // The games run as the registry runs them: no --games, the SDK's own count.
    assert.match(readFileSync(join(f.root, "mc-pack-was-run.args"), "utf8"), /^test \.$/m);
    assert.equal(json(full.out).result, "registry-ready", full.out.stdout);
    assert.equal(full.out.status, 0);
  } finally {
    f.cleanup();
  }
});

test("--publish: a build that fails, or that needs another pack, is not registry-ready", PREFLIGHT, () => {
  const f = keptPack("zz-check-build");
  try {
    for (const mode of ["fail", "requires"]) {
      const { out } = checkWithSentinelEnv(f.root, f.pack, { MC_FAKE_BUILD: mode }, "--publish");
      assert.equal(out.status, 1, mode);
      assert.equal(json(out).result, "fail", mode);
      assert.equal(json(out).steps.find((s) => s.name === "build").status, "fail", mode);
    }
  } finally {
    f.cleanup();
  }
});

test("--publish refuses, without running it, every pack the registry's preflight refuses", PREFLIGHT, () => {
  const draft = (pack) => writeFileSync(join(pack, "DRAFT"), "unfinished\n");
  const requires = (pack) => {
    const path = join(pack, "pack.json");
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), requires: { packs: ["other"] } }));
  };
  const cases = [
    ["zz-check-draft", (e) => e, /DRAFT file/, draft],
    ["zz-check-requires", (e) => e, /requires other packs \(other\)/, requires],
    ["zz-check-entryid", (e) => e.replace(/^id: .*$/m, "id: some-other-pack"), /file name must be <id>\.yaml/],
    ["zz-check-entrypath", (e) => e.replace(/^path: .*$/m, "path: packs/elsewhere"), /path: packs\/zz-check-entrypath|path must be packs\/zz-check-entrypath/],
    ["zz-check-entryrepo", (e) => `${e}repo: https://github.com/someone/pack\ntag: v1.0.0\n`, /either path or repo\/tag\/commit/],
    [
      "zz-check-entryremote",
      (e) =>
        e.replace(/^path: .*\n/m, "").replace(/^adopt: .*\n/m, "") +
        "repo: https://github.com/someone/pack\ntag: v1.0.0\ncommit: 0123456789012345678901234567890123456789\n",
      /entry must be path: packs\/zz-check-entryremote/,
    ],
    ["zz-check-entrynull", (e) => e.replace(/^creator: .*$/m, "creator: null"), /\.creator is missing/],
    ["zz-check-entrytilde", (e) => e.replace(/^ {2}by: .*$/m, "  by: ~"), /\.permission\.by is missing/],
    ["zz-check-entrydate", (e) => e.replace(/^ {2}date: .*$/m, ""), /\.permission\.date is missing/],
    ["zz-check-entryquote", (e) => e.replace(/^ {2}date: .*$/m, '  date: "2026-11-13'), /./],
    ["zz-check-entryplain", (e) => e.replace(/^creator: .*$/m, "creator: Alice: Bob"), /./],
  ];
  for (const [id, change, message, packChange] of cases) {
    const f = keptPack(id, change, packChange);
    try {
      const { out, ran } = checkWithSentinel(f.root, f.pack, "--publish");
      assert.equal(out.status, 1, id);
      assert.deepEqual(ran, [], id);
      const step = registryStep(out);
      assert.equal(step.status, "fail", id);
      assert.match(step.problems.map((p) => p.message).join("\n"), message, id);
    } finally {
      f.cleanup();
    }
  }
});
