# FF Campaign 3: Annihilus (`ff-annihilus-dh`)

A fan-made scenario pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): scenario 3 of his
Fantastic Four campaign. It has Annihilus (I-V: Standard uses II-IV, Expert I-V), the Insectoid Ambush! main scheme,
the Cosmic Control Rod, the Cosmic Control and The Omega Room environments and the Annihilus encounter set, plus
DesignHacker's Baxter Building modular set (7 cards, the scenario's recommended modular, first used here) and his
alternate art for the 8 core Standard and Expert encounter cards (01186-01193; a player opts in). See `CREDITS.md`
and `PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#91.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`: Annihilus' five
stages are one villain record, the main scheme is one record (1A as its A side), and the Baxter Building cards are
their own encounter set (`ff-annihilus-dh-baxter-building`, numbered 1-7 in it). The pictures (`cards/<lang>/`, 900 px
WebP; the villain stages renamed 01, 01b-01e), `alt-art/`, `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp`
were copied as given. Then `abilities/index.ts` was written by hand, with each ability commented with the base card it
copies. The review findings of `_handoff/RULINGS_REVIEW.md` (C1-C17) are cited where they apply.

- **The Rod and the "Special".** The Cosmic Control Rod starts attached (1A setup). While it is on Annihilus, damage
  to him is placed on the Rod instead, and at 2 damage the Rod is set aside, out of play (Mark V Armor's redirect,
  review C5). The Cosmic Control environment's "Special" summons it back to Annihilus, or, if it is already there,
  deals each player in hero form a facedown encounter card. Every "resolve the Cosmic Control environment's Special"
  is one helper, `cosmicControl()`.
- **Summon** (the booklet keyword, review C4) finds the card in or out of play: Blastaar takes the Rod from Annihilus,
  and the Special takes it back.
- **Acceleration X** on 1B is the number of villain stages remaining, the current one included: 5 (Standard) or 6
  (Expert) minus the stage number.
- **Insectoid Ambush! 1B** lets a hero's basic thwart of the main scheme use ATK instead of THW (game #1200).
- **Campaign setup.** In campaign mode the main scheme's setup also puts Eradica into play engaged with the first
  player (booklet, scenario 3 "Campaign instructions", review C17). The rest of the campaign (the Namor ally, the
  Moloid allies, the Cosmic Control Rod upgrade reward, expert campaign hit points) belongs to the campaign cards and
  the campaign box, later packs.
- **Not shipped.** The hand-off's per-copy art variants of the Standard and Expert cards: the SDK has no per-copy
  art (card variants), so each official code keeps one alternate picture.

## Abilities and tests

All 53 abilities are scripted (mod SDK 1.4.0, game PRs #1210 and #1232). `tests/abilities.test.mjs` tests each scripted
ability in the Annihilus scenario with the SDK's `abilityTest`: `node --test "packs/ff-annihilus-dh/tests/*.test.mjs"`.
Stage I and V and Expert are tested by state surgery (difficulty and last stage), as the scenario starts in Standard.

### Rules readings

The approved scenario rulings (project owner, 2026-12-04) do not cover these Annihilus cards; the review's findings
C1-C17 are applied as written. The project owner settled the readings below on 2026-12-05, as custom-content
rulings (not confirmed by the author):

- **Admiral Salo**, "starting hit points are equal to Annihilus' stage number": (a) his hit points follow the stage
  while he is in play; (b) fixed when he enters play. Ruled (a), the way the SDK writes a star value (review C9,
  Collector 16080). The card file prints 1 hit point because the validator refuses 0.
- **Hacked Security Drone**, "Name 2 card types": two different types (a custom clarification: one type named twice
  would skip the second requirement). The prompt cannot leave out a type already named, so each check asks for a
  discarded card of one named type and not of the other: one type named twice never meets it. It stays an ally through a "hacked" counter on itself,
  as its condition only lasts while the When Revealed resolves (review C15: cannot defend, discarded to the encounter
  discard pile).
- **Muster Forces**, "1 threat for each facedown encounter card in play": (a) the facedown cards dealt to players;
  (b) those and the villain's facedown boost cards. Ruled (a).
- **The Omega Room** is offered at an activation against you only while you have a facedown encounter card in front
  of you (with none it cannot change the game state). The chosen
  cards go to the encounter set-aside area and are given from there, facedown (the engine gives a named boost card
  only from out of play).
- **Annihilus V**, "After you damage Annihilus": (a) damage from your identity, events, resources and upgrades;
  (b) your allies too. Ruled (a), as Mole Man's Visor in ff-mole-man-dh.
- **Evolved Carapace**, "After Annihilus is stunned or confused": the response is offered when the status card lands
  and Annihilus is then actually stunned or confused (steady holds two).
- **Compromised Baxter Building**, "After an attachment is revealed": from anywhere (Takin' & Breakin' reveals one
  from the discard pile); the first player chooses.
- **Takin' & Breakin'** reveals the attachment for the first player.
- **Stolen Displacer Unit**'s Interrupt "When an acceleration token is placed on the main scheme" is a player's
  optional response: the engine announces a token only once it is placed, and the result is the same.
- **Curr** summoned by Ravenous and Seeker is found out of play only and put into play engaged with you (no incite,
  as it is not revealed).
- **Stolen Proto Spectrolyzer**'s Forced Interrupt resolves before the activation deals the villain its own boost card
  (as Namor's Imperius Rex!, approved ruling, and the SDK's own example for this card): it looks only at the facedown
  boost cards the villain holds then. With no other facedown boost card, the card it gave is the one discarded,
  unturned, and the attack is boosted by its own card as usual. The first player breaks a tie, seeing the tied cards
  face up (review C14).
- **Campaign setup** (Eradica) is scripted under campaign mode only, as the booklet lists it with the campaign setup.
  The campaign box must not repeat it.

## Pictures

`art/villain.webp` is the scenario's villain picture (`pack.json` `pictures.villain`). The Game Over scenes
`art/villain-wins.webp` and `art/villain-loses.webp` are listed under `pictures` as `villain-wins` and `villain-loses`,
the base game's slot names; the game shows a pack's own scenes from game PR #1232 (issue #1226), with the
one-line credits in `pack.json` `pictureCredits` under each scene. Full credits: `CREDITS.md`.
