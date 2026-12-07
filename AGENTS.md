# Agent instructions: the Mod Store registry

For any AI coding assistant (Claude Code, Codex, Gemini CLI, Copilot, Cursor, ...) working in this repo. `CLAUDE.md`
points here.

## What this repo is

The list of community content packs approved for the Mod Store in the
[Marvel Champions digital game](https://github.com/quincarter/marvel-champions-digital-game): one `packs/<id>.yaml`
per pack, plus the workflows that check a submission (`.github/workflows/check.yml`) and publish merged packs to the
store (`.github/workflows/publish.yml`). **Merging a pull request to `main` publishes the pack to every player.**
Some packs are kept here as folders, `packs/<id>/`; "Authoring packs kept in this repo" below is how to work on them.

- [README.md](README.md): how it works, packs kept in this repo, maintainer setup and repository settings.
- [CONTRIBUTING.md](CONTRIBUTING.md): for submitters; the entry file's fields, the check, updates, withdrawals.
- [REVIEWING.md](REVIEWING.md): the maintainer's checklist before a merge.
- Making a pack happens in the creator's own repo, made from the
  [pack template](https://github.com/quincarter/marvel-champions-mod-template); its `SUBMITTING.md` and its
  `submit-pack` skill cover the steps up to a pull request here.

This is a fan-made, non-commercial project. Marvel Champions, its card text, artwork and characters are the
intellectual property of Fantasy Flight Games and Marvel.

## What you may do

- **Prepare an entry for a creator**: write `packs/<id>.yaml` from the creator's `pack.json` and git (the tag, and
  `git rev-parse <tag>^{commit}` for the full sha), or copy the `submission/<id>.yaml` their template's submit script
  wrote. The fields and rules are in CONTRIBUTING.md.
- **Check an entry locally** before it is pushed, where the tools exist (bash, `yq` v4, `jq`, `git`, Node 24, `npm`,
  GNU `stat` and `sha256sum`; on Windows, WSL or Git Bash with those installed):

  ```bash
  bash scripts/fetch-release.sh packs/<id>.yaml /tmp/check-<id>    # needs gh signed in; downloads the release zip
  bash scripts/build-entry.sh packs/<id>.yaml /tmp/check-<id>      # rebuilds, validates, tests, compares the zip
  cat /tmp/check-<id>/summary.md
  ```

  `build-entry.sh` installs and **runs the pack's code** (`npm ci`, `mc-pack`): run it only on a pack you were asked
  to check, and never in a shell that holds secrets (cloud credentials, tokens in the environment). It never needs a
  GitHub token; keep `GH_TOKEN` out of its environment.
- **Run this repo's own tests**: `node --test "scripts/*.test.mjs"` and `node scripts/check-workflow-secrets.mjs`
  (the Script tests workflow runs both). The Check submission workflow runs `main`'s copies of the scripts, never a
  pull request's, so a script change is only checked there once merged.
- **Read a pull request's check** for a creator: `gh pr checks <number> --repo quincarter/marvel-champions-mods`, and
  `gh run view <run id> --repo quincarter/marvel-champions-mods --log-failed` for a failure. The template's
  [Troubleshooting](https://github.com/quincarter/marvel-champions-mod-template/blob/main/SUBMITTING.md#troubleshooting)
  table maps each message to its fix.
- **Draft a review** for a maintainer from REVIEWING.md: what you checked, with links, and what only a human can
  judge (the evidence's author, the art's rights, play). The maintainer decides.

## What you must not do

- **Never invent permission.** `permission.by`, `evidence` and `date` come from the creator or from evidence you were
  shown. If they are missing, ask; if nobody can show them, the pack is not submitted.
- **Never approve, merge, or enable auto-merge** on a pull request, and never post an approving review. Merging is the
  maintainer's decision, and it publishes.
- **Never run or trigger the publish**: no `workflow_dispatch` of `publish.yml`, no upload to R2, no edit of the
  store's `index.json`, no use of the `store` environment's secrets.
- **Never edit another pack's entry or folder**, and never change `scripts/`, `.github/`, `package.json` or
  `package-lock.json` in a submission pull request. Changes to the workflows and scripts are maintainer work in their
  own pull requests, and must keep `node scripts/check-workflow-secrets.mjs` passing (no job that runs pack code may
  hold a secret or a write token).
- **Never add or change a pack kept in this repo** (`path:` entries, `packs/<id>/`) unless the maintainer asked you to,
  or you are working for one of that pack's editors (its entry's `editors:` on `main`), and then only inside its
  `packs/<id>/` folder, with `pack.json`'s `version` raised.
- **Never move a creator's tag or replace a release zip**, and never point `commit` at anything but the tag's commit.
- **Ask before anything that leaves the machine**: forking, pushing a branch, opening or commenting on a pull request
  or issue. Show the human the exact file and text first, and write as them, with no assistant attribution lines.

## Authoring packs kept in this repo

When the maintainer asks you to add or change a pack kept here (`packs/<id>/`, a `path:` entry), use the same
authoring kit as the [pack template](https://github.com/quincarter/marvel-champions-mod-template): skills, subagents
and docs, adapted so each one works on one pack folder. A pack is still data, never code, and these rules from the
template apply unchanged:

1. **Never invent a mechanic.** If no DSL builder expresses part of a card's text, leave that ability unscripted and
   report it as a DSL gap (the card, the text, what you searched, the closest builder). The game adds the primitive
   in a release, through a game repo issue.
2. **Never guess unclear card text.** Ask the author (both readings, a recommended default) or the `rules-reader`
   agent. Record the answer as a comment in the script.
3. **Cite the precedent.** Every script starts from a base-game card that does the same thing and says so in a comment
   (`// Modeled on Swinging Web Kick (01005): ...`); the find-precedent skill finds it.
4. **The pack's printed text is the authority** for what a custom card does; the Rules Reference and FFG rulings for
   everything it does not override. Never edit printed text to fit a script. Keywords are card data, not scripts.
5. Never hand-edit `files`, `totalBytes` or `requires.dslFeatures` in `pack.json`; the build writes them. A change to
   a published pack raises its `version`.

Set up once with `npm ci` at the repo root: every kept pack builds with the SDK the root `package.json` pins. Never
bump it in a pack change; the game's release workflow opens that bump (`feature/mod-sdk-bump`).

| Command (repo root)                                        | What it does                                                   |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run pack:validate -- packs/<id> [--publish]`          | Schema, codes, abilities, files, credits; type-checks scripts. |
| `npm run pack:test -- packs/<id>`                          | Plays headless games with the pack's decks and scenarios.      |
| `npm run pack:build -- packs/<id> --out build/<id>`        | Builds the zip and prints the app version it needs.            |
| `npm run describe -- --pack <id>`                          | Drafts `pack.json`, `CREDITS.md`, `PERMISSION.md`, the entry.  |
| `npm run agents:link`                                      | Recreates the agent links and the generated Codex agent files. |

**Run the skill's script first, then use AI for the rest.** Each `SKILL.md` says when to run its script and what to
do after; the scripts take `--pack <id>` (find-precedent needs no pack; import-pack takes `--id <id>` and writes
`packs/<id>/`).

| Skill (`.agents/skills/<name>/`) | Script runs                                                                    | You do after                                         |
| -------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `import-pack`                    | `mc-pack import-marvelcdb` into `packs/<id>/`, then validate; lists unscripted ids | Script only the listed abilities; ask the open items |
| `transcribe-cards`               | Lists pictures with no record; writes draft stubs to `packs/<id>/.drafts/`     | Read each picture, fill its draft, ask about unclear fields |
| `find-precedent`                 | Searches the game's card text and scripts (a sparse clone in `.cache/`)        | Read one script, copy its shape, cite it             |
| `script-card`                    | Lists unscripted abilities with card text and a suggested builder              | Write each script from a precedent; report gaps      |
| `validate-and-fix`               | Runs validate (with typecheck) and test; one compact issue list with hints and `[untested]` cards | Fix mechanical issues; report DSL gaps, questions and unverified cards |
| `describe-pack`                  | Drafts the metadata and the `path:` entry; prints facts and TODOs              | Ask for the TODO facts, rerun with flags, proofread  |

| Subagent (`.agents/agents/`) | Use when                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `card-transcriber`           | There are card pictures or a card list but no card JSON, or a record is incomplete.        |
| `ability-scripter`           | Abilities are unscripted or a script does not match its text. Finds a precedent first.     |
| `pack-validator`             | After any change to a pack, before committing, and when the check fails.                   |
| `pack-describer`             | The cards are done and metadata, credits, permission or a `mod.json` mapping is needed.     |
| `rules-reader`               | A card's text reads two ways or a rules reading is about to be guessed. Read-only.         |

Reference docs (`docs/`): `card-json.md` (every card field by type), `dsl-reference.md` and the complete
`dsl-reference-generated.md` (copied from the template; regenerate it from the game repo for each SDK, with
`node packages/mod-sdk/scripts/dsl-reference.mjs`), `recipes.md`, `finding-a-precedent.md`, `validation-errors.md`,
`pack-metadata.md`. The game repo is the source of truth for the engine: card schema in
`packages/content/src/schema/cards/`, the DSL in `packages/cards/src/dsl/`, base-card scripts in `packages/cards/src/`.

A new kept pack goes in one pull request: its folder and its entry, `packs/<id>.yaml` in the `path:` form (README,
"Packs kept in this repo"). Before opening it, `npm run pack:validate -- packs/<id> --publish` and
`npm run pack:test -- packs/<id>` pass. A pack may list other packs kept here in `requires.packs` (README, "Packs that need other packs").

### Agent links on every system

The canonical files are `AGENTS.md`, `.agents/agents/*.md` and `.agents/skills/`. `CLAUDE.md`, `GEMINI.md`,
`.github/copilot-instructions.md`, `.claude/agents` and `.claude/skills` are symlinks to them (committed as
symlinks), and `.codex/agents/*.toml` is generated from the agents. On Windows without Developer Mode git checks a
symlink out as a small text file: run `npm run agents:link` (it links, or copies where it cannot). After editing an
agent, rerun it to regenerate the Codex files; `npm run agents:link -- --check` exits 1 if anything is stale. Edit only
the canonical files.

## Facts to keep straight

- One pack per pull request; a submission changes only its `packs/<id>.yaml`.
- The check builds from `commit`, never the tag, and requires the release zip to match the rebuilt one byte for byte.
- Published versions are immutable. An update is a new version with a new `tag` and `commit`.
- Deleting `packs/<id>.yaml` withdraws the pack: it leaves the store, installed copies keep working.
- A pack id has one publisher: this repo (`source: "registry"`) or the game repo (`source: "game"`). An id the game
  repo publishes is refused here, unless the maintainer's `path` entry adopts it (`adopt: game`, README).
- The check runs `mc-pack validate --publish`: `pack.json`'s permission must record the creator's grant. A pack
  with a `DRAFT` file, or that requires a pack not kept here (`requires.packs`), is refused before it builds.
- A card that needs a rule the engine lacks can't be approved until a game release adds it
  ([custom content discussion](https://github.com/quincarter/marvel-champions-digital-game/issues/488)).
