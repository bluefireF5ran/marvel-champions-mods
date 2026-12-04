---
name: describe-pack
description: Draft the pack's metadata (pack.json, CREDITS.md, PERMISSION.md, registry yaml) from the finished cards with the describe helper, then fill the TODOs by asking the creator. Use when the cards are done and the pack needs its description, credits or permission, or when mapping a community mod.json.
---

# Describe the pack

In this registry the pack is the folder `packs/<id>/`; pass `--pack <id>` to the script (AGENTS.md).

The helper (`scripts/describe.mjs`, also `npm run describe -- --pack <id>`) drafts everything derivable from the repo. You ask only
for what it cannot know.

## 1. Run the script

```bash
node .agents/skills/describe-pack/scripts/describe.mjs --pack <id>           # compact summary and the TODO list
node .agents/skills/describe-pack/scripts/describe.mjs --pack <id> --full    # also print the drafted files
```

It prints what was found (cards by type, heroes, decks, scenarios, picture languages, a `mod.json` if present) and the
TODOs: creator, permission (status, who, date, evidence, scope, languages), template credit, translators,
`requires.app`, the registry repo and commit.

## 2. What you do after

1. Ask the creator for each fact the TODOs list, in one short batch. Never invent permission, a date or evidence. If
   the creator did not make the cards, the author's permission is required.
2. Re-run with the answers as flags, then write:

```bash
node .agents/skills/describe-pack/scripts/describe.mjs --pack <id> --creator "Name" --permission-status granted \
  --permission-by "Name" --permission-date 2026-11-11 --permission-evidence "https://..." \
  --permission-scope "inclusion and translation" --permission-languages en,es --template-credit "Hitch" \
  --translator es="Name" --repo https://github.com/you/pack --write
```

   (`--mod path/to/mod.json` reads a community `mod.json`; the field mapping is in `docs/pack-metadata.md`.)
   `--permission-status granted` only when the creator told you permission was given and gave you the evidence;
   otherwise `--permission-status pending --permission-note "what is missing"`, and the pack is not submitted.
3. Proofread the generated `description` (it is the store's text) and `CREDITS.md`; improve wording, keep facts.
   Replace any remaining `TODO:` in `CREDITS.md` (where the art comes from, who wrote the scripts) with the creator's
   answers.
4. Run the validate-and-fix skill with `--publish`. A new pack also needs its entry, `packs/<id>.yaml` (the `path:` form,
   README "Packs kept in this repo"): `--write` drafts it when it does not exist yet, and only from
   the folder `packs/<id>/` whose `pack.json` has that id, for a recorded grant: status granted, the grantor, date,
   evidence, scope, and languages covering every language the pack ships. Pending permission is worded as pending.
   A granted permission that is new or changed must agree everywhere it is recorded (pack.json, PERMISSION.md and an
   existing entry); otherwise `--write` writes nothing, names each conflict and exits 2. The entry is the
   maintainer's: reconcile it by hand. An unchanged grant is checked too: in the generated form field by field; a
   curated PERMISSION.md in its own words is kept as it is while it, pack.json's permission and the entry match the
   copy reviewed on main, and otherwise needs `--accept-permission` once you have read it against the grant. A grant changed
   from granted to pending is refused while PERMISSION.md or the entry still assert it (withdraw the entry first).
