# FF Campaign 4: Super-Skrull (`ff-super-skrull-dh`)

A fan-made scenario pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): scenario 4 of his
Fantastic Four campaign. It has Super-Skrull (I, II, III), the three-stage main scheme (Enraged Escapee, Partial
Powers, Now or Never), eight Superpower attachments, four Stabilizing side schemes, the four Stabilized environments
that make the Stabilized Powers deck, and the rest of the Super-Skrull encounter set, plus DesignHacker's alternate
art for the 8 core Standard and Expert encounter cards (01186-01193; a player opts in). See `CREDITS.md` and
`PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#91.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`: Super-Skrull's
three stages are one villain record, and the three main schemes are one main scheme record with three stages (1A/1B
to 3A/3B). The pictures (`cards/<lang>/`, 900 px WebP) were renamed to the SDK's stage lettering (villain 01, 01b,
01c; main scheme 04a-04f for 1A, 1B, 2A, 2B, 3A, 3B); `alt-art/`, `pack.json`, `CREDITS.md`, `PERMISSION.md` and
`cover.webp` were copied as given. Then `abilities/index.ts` was written by hand, with each ability commented with the
base card it copies. Our erratum C1 (Scorching Skin, a constant "Super-Skrull gains retaliate 1.") from
`_handoff/RULINGS_REVIEW.md` is already in the card text.

- **The Stabilized Powers deck.** The scenario sets the four Stabilized environments aside (`setAsideCardIds`) and
  declares the deck (`separateDecks`, game issue #1191, no discard pile, stays empty once used up). Enraged Escapee
  1A's setup builds it from the set-aside cards, shuffled (approved ruling #6). Enraged Escapee 1B (When Revealed and
  When Completed), Partial Powers 2B (When Completed) and Super-Skrull III (When Revealed) reveal its top card; an
  empty deck reveals nothing.
- **Modular set.** The scenario recommends the official Experimental Weapons, as Enraged Escapee 1A prints (review
  C4). The campaign booklet uses DesignHacker's Baxter Building instead, which ships in `ff-annihilus-dh`: a pack
  cannot require another pack yet (game issue #1222), so Experimental Weapons is the recommendation for now, and with
  `ff-annihilus-dh` installed a player can pick Baxter Building, the booklet's intended modular set.
- **The Super-Skrull encounter set** is scenario-only: it is marked `scenarioBound` (game issue #1220), so the game
  never offers it as a modular set at other scenarios.
- **Campaign setup.** In campaign mode the main scheme's setup also runs the booklet's line "Discard cards from the
  encounter deck until an attachment is discarded. Reveal that attachment." (scenario 4 setup). The other campaign
  lines (a Moloid ally per player, the Cosmic Control Rod upgrade into play, expert campaign hit points, and the
  victory's obligations and expert heal, which can read the deck with `scenarioDeckCountOf`) use the campaign cards
  and the campaign box, later packs.
- **Not shipped.** The hand-off's per-copy art variants (`card-variants/`, Skrull Aerialist, Skrull Soldier and the
  treacheries): the SDK has no per-copy art, so each card keeps its main picture.

## Abilities and tests

All 52 abilities are scripted (mod SDK 1.4.0, game PRs #1210 and #1232). `tests/abilities.test.mjs` tests each scripted
ability in the Super-Skrull scenario with the SDK's `abilityTest` (two seats where the text names a player):
`node --test "packs/ff-super-skrull-dh/tests/*.test.mjs"`. Stage III and expert mode are tested by state surgery. The
campaign setup line is not tested: `abilityTest` cannot start a game in campaign mode.

### Rules readings

The approved scenario rulings (project owner, 2026-12-04) settle two of these cards: #5 Preak with no clone counter
makes no attack, and #6 the Stabilized Powers deck is shuffled. The project owner settled the readings below on
2026-12-05, as custom-content rulings (not confirmed by the author):

- **"If an [X] attachment is discarded this way, reveal it"** (the Stabilizing side schemes, Praxagora, Skrull
  Aerialist) with two matching attachments among the discarded cards: (a) reveal the first one discarded; (b) reveal
  each. Ruled (a), as "it" names one card (Mob Mentality's "the first minion discarded this way").
- **Hard Hide**, "After your turn ends": every player's turn (an encounter card's "you" is the player whose turn
  ended), as Mojo's "After your turn ends".
- **Force Fields**, "only your hero can defend": no other character, another player's hero included (Taunt's "Other
  characters cannot defend").
- **Built to Clobber**, "[star] Forced Interrupt: When Super-Skrull attacks, that attack gains overkill": his attacks
  have overkill while it is attached (Laser Rifle's and Biomorphing's shape).
- **Hero Actions** "Spend [..] resources": a printed [wild] needs a wild resource (booklet Q&A); a typed slot may be paid
  with a wild, as the text does not say "printed". A power that cannot be discarded (its Stabilizing side scheme or
  Stabilized environment is in play) does not offer its Hero Action: it has no valid target, as the attachment cannot
  be affected by its own discard (RRG 1.8 "Target" and "Cost"; this replaces review C8).
- **Preak**, "attacks once for each clone counter here": each attack he would make (his activation's, or one a card
  makes him do) is replaced by one attack per counter against the same player.
- **Campaign setup** (discard until an attachment, reveal it) is scripted under campaign mode only, as the booklet lists
  it with the campaign setup (approved for Mole Man). The campaign box must not repeat it.

## Pictures

`art/villain.webp` is the scenario's villain picture (`pack.json` `pictures.villain`). The Game Over scenes
`art/villain-wins.webp` and `art/villain-loses.webp` are listed under `pictures` as `villain-wins` and `villain-loses`,
the base game's slot names; the game shows a pack's own scenes from game PR #1232 (issue #1226), with the
one-line credits in `pack.json` `pictureCredits` under each scene. Full credits: `CREDITS.md`.
