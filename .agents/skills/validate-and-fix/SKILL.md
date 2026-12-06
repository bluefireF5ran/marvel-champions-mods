---
name: validate-and-fix
description: Run a kept pack's validate (with its typecheck) and test steps and get one compact list of issues with hints, then fix the mechanical ones. Use after any change to cards, abilities, decks or pack.json, before committing, and when CI fails.
---

# Validate and fix

In this registry the pack is the folder `packs/<id>/`; pass `--pack <id>` to the script (AGENTS.md).

Do not run `npm run pack:validate -- packs/<id>` and `npm run pack:test -- packs/<id>` by hand and read their raw output. Run the script: it runs both and prints a short, grouped list with a pointer to the explanation of each issue.

## 1. Run the script

```bash
node .agents/skills/validate-and-fix/scripts/check.mjs --pack <id>            # validate (typecheck included), test (1 game per deck)
node .agents/skills/validate-and-fix/scripts/check.mjs --pack <id> --no-test  # skip the games while editing (the result is Partial, exit 1)
node .agents/skills/validate-and-fix/scripts/check.mjs --pack <id> --json     # machine-readable
node .agents/skills/validate-and-fix/scripts/check.mjs --pack <id> --publish  # registry readiness (the games run as the registry runs them)
```

Without `--publish` a pass is a local authoring pass only. `--publish` first runs the registry's own preflight as a
`registry` step: the script the check and publish workflows run, `scripts/build-entry.sh`, stopped before any pack
code (`PREFLIGHT_ONLY=1`). It reads `packs/<id>.yaml` with yq and jq exactly as the registry does, and refuses what the
registry refuses: a malformed entry or missing field, an entry that is not `path: packs/<id>` (only a pack kept
here is checked, from its folder), a wrong path or id, a `DRAFT` file (which
`mc-pack validate --publish` alone would pass), a `requires.packs` pack that is not kept here (or has a `DRAFT`, or
loops back). It needs bash, yq v4 and jq (on Windows, Git Bash or
WSL; `MC_BASH` names the bash); where they cannot run, the step fails. The folder must be `packs/<id>/` for
pack.json's id. With no entry yet the step is skipped, nothing is run and the result is Partial (the describe-pack
skill drafts the entry; check the pack without `--publish` until then). When the step fails, the pack's code is
never run: `validate`, `test` and `build` are reported as skipped, as `build-entry.sh` would. After validate and
test, `--publish` builds the zip as the registry does (`mc-pack build` into a temporary folder; the pack folder is not
touched), and the built pack.json must need no other pack. With `--publish` the games run exactly as `build-entry.sh`
runs them (`mc-pack test .`, the SDK's own game count; `--games` is ignored). Only a full `--publish` pass (games and
build included) means the pack is ready for its pull request. Any skipped step, `--no-test` included, ends as
**Partial** and exits 1, with or without `--publish`: a pass without games is never reported as passing.

Output: one section per step (`validate`, `test`) with `[problem]`, `[unscripted]`, `[game]` and `[untested]`
lines. A broken pack is not played, so `test` is skipped when the others fail. Exit code 0 only when everything passes
(unscripted abilities count as failing).

## 2. What you do after

Handle the lines by kind, fixing, re-running, until clean:

- `[problem]`: mechanical, fix it. The `->` hint points into `docs/validation-errors.md`; the field shapes are in
  `docs/card-json.md`. Wrong code prefixes, missing fields, keyword shapes, encounter set records, stale
  `requires.dslFeatures` (delete it, the build writes it).
- `[type]`: a TypeScript error in a script. Check the builder's signature in `docs/dsl-reference-generated.md` and a
  recipe in `docs/recipes.md`. Fix the call; do not cast the error away.
- `[unscripted]`: not a fix. Hand them to the script-card skill.
- `uses DSL feature ... which this game version lacks`: the pack needs a newer SDK than the root `package.json` pins.
  Never bump it in a pack change (only the game's `feature/mod-sdk-bump` pull request moves it); if the newest SDK
  lacks it too, it is a DSL gap: report it (AGENTS.md).
- `[untested]`: a scripted card no game played or revealed. Its script loaded but never ran, so it is unverified:
  check it against its precedent's engine test (the ability-scripter agent's step 5) and list it as unverified in the
  pull request. A pass with `[untested]` lines is not proof the scripts work. More games (`--games 3`) may reach it.
- `[game]`: a headless game failed. Find the card involved, re-read its text against its script and report; do not
  delete cards or weaken the deck to pass.

Never edit printed card text, `files`, `totalBytes` or `requires.dslFeatures` to make a check pass, and do not use
`--allow-unscripted` to claim success.
