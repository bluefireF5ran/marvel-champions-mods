---
name: transcribe-cards
description: Turn a folder of card pictures into card JSON records: a script lists the pictures with no record and writes draft stubs from the file names, then you fill each draft by reading its picture. Use when the creator has card images (or a card list) and cards/ is missing records.
---

# Transcribe cards from pictures

In this registry the pack is the folder `packs/<id>/`; pass `--pack <id>` to the script (AGENTS.md).

The script does the bookkeeping (codes, numbers, names, copying WebP pictures). You read the pictures.

## 1. Run the script

Name the pictures `<number>[a|b]-<card name>.<ext>` (`02-rook.webp`, `01a-sample-sentinel.png`, `01b-sam-pell.png`).
The number is required: the script reports a picture with no number, or two pictures for the same code, and `--write`
refuses until they are renamed, so a second run never gives a picture a new code.

```bash
node .agents/skills/transcribe-cards/scripts/stubs.mjs --pack <id> <images-dir>                 # dry run: what needs a record
node .agents/skills/transcribe-cards/scripts/stubs.mjs --pack <id> <images-dir> --lang en --write
```

With `--write` it creates `.drafts/cards/<code>.json` (never in `cards/`, so validate keeps passing) with the code,
number, set, `quantityInSet` and name filled and everything else marked `TODO`, and copies `.webp` pictures to
`cards/<lang>/<code>.webp`. It lists pictures that need converting to WebP.

A `b` picture is a card's back. The script never counts it as covered: it lists each back face with no record of its
own as `CHECK`, and the `a` draft says the card has a back. Read both pictures: a hero identity's two faces are one
record (`01a`); faces of different types are two records (`02a`, `02b`) linked by `otherFaceId` on both
(docs/card-json.md, "Double-sided cards"), so write the `b` record too.

A picture already in `cards/<lang>/` that differs from its source means the creator revised the card: the script
reports it and `--write` refuses. Rerun with `--replace-pictures` to take the new pictures, then re-read each one and
update its record (text, stats, traits), so the picture and the record never disagree.

## 2. What you do after

1. For each draft, open the picture and fill the record from what is printed. The fields for each card type, the
   keyword shapes and an example are in `docs/card-json.md`. Use the card-transcriber agent for many cards.
2. Copy the printed text exactly into both `text.printed` and `text.current`.
3. List each ability the card's text needs in `abilities` by id (`<card code>.<slug>`), one per timing word. Do not
   script them here.
4. Anything you cannot read with certainty (a blurry number, an ambiguous symbol, text that reads two ways) goes
   into a question for the author with your best reading as the default. Never guess silently and never leave `TODO`
   in a record under `cards/`.
5. Remove `_todo`, move the finished record from `.drafts/cards/` to `cards/`, and add what the card needs
   elsewhere: a hero's obligation card and nemesis cards with their `encounter-sets/<id>.json`.
6. Run the validate-and-fix skill (use `npm run pack:validate -- packs/<id> --allow-unscripted` while abilities are unwritten).
