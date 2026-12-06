# FF Campaign 1: Namor (`ff-namor-dh`)

A fan-made scenario pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): scenario 1 of his
Fantastic Four campaign. It has Namor (I, II, III), The Briny Deep main scheme, the Namor encounter set (with Atlantis,
Ankle Wings and Neptune's Trident), the Atlantean Wilds encounter set (War Sharks, Piranha Guards, Octopus Warrior,
Giganto), The Deep reminder environment, and DesignHacker's alternate art for the 8 core Standard and Expert encounter
cards (01186-01193; a player opts in). The recommended modular set is the official Experimental Weapons (The Rise of
Red Skull), as the main scheme prints it. See `CREDITS.md` and `PERMISSION.md`.
Tracking issue: quincarter/marvel-champions-mods#91.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`: Namor's three
stages are one villain record, the main scheme is one record (1A as its A side), and the Atlantean Wilds cards are their
own encounter set (`ff-namor-dh-atlantean-wilds`, numbered 1-8 in it), which the scenario uses beside the Namor set.
The pictures (`cards/<lang>/`, WebP; the villain stages renamed 01, 01b, 01c), `alt-art/`, `pack.json`, `CREDITS.md`,
`PERMISSION.md` and `cover.webp` were copied as given. Then `abilities/index.ts` was written by hand, with each ability
commented with the base card it copies. The review findings of `_handoff/RULINGS_REVIEW.md` (C1-C5) are applied.

- **Deep.** "While there are 15 or fewer cards remaining in the encounter deck, Namor is Deep" (1B, booklet p. 2,
  review C3). Every Deep ability reads one predicate, the encounter deck's count (game #1199), so no marker card is
  needed: the count is exact after any shuffle. On a treachery or side scheme the Deep line resolves as the card is
  revealed, if Namor is Deep then (approved scenario ruling #1); on a card in play it holds while Namor is Deep.
- **The Deep** (17) is the hand-off's digital stand-in for the printed Deep marker (review C4): an environment with
  Setup and Permanent that shows the rule in play. Its text and 1B's are the rule the Deep abilities read, so both are
  engine-rule ids.
- **Summon** (the booklet keyword, review C1) finds Neptune's Trident in or out of play when Namor (II) is revealed; a
  Trident already on Namor stays there.
- **Campaign setup.** In campaign mode the main scheme's setup also follows the booklet (scenario 1, "Campaign
  instructions"): Atlantis is put into play, the top 4 cards of the encounter deck are discarded (8 in Expert), and the
  Piranha Guards discarded this way are put into play engaged with the players, one each in player order starting with
  the first player (approved scenario ruling #4). Outside a campaign none of this happens and Atlantis is a card of the
  encounter deck (approved Mole Man reading: campaign-only setup runs only in campaign mode). The rest of the campaign
  (the Namor ally and hero pack rewards, the campaign log, expert hit points) belongs to the campaign box, a later pack.
- **Not shipped.** The hand-off's per-copy art variants (`card-variants/`): the SDK has no per-copy art, so each card
  keeps its one picture.
- **Atlantean Wilds is scenario-only.** Its encounter set is marked `scenarioBound` (game issue #1220), so the game
  deals it only in this scenario and never offers it as a modular set elsewhere.

## Abilities and tests

All 31 abilities are scripted (mod SDK 1.4.0, game PRs #1210 and #1232). `tests/abilities.test.mjs` tests each scripted ability
in the Namor scenario with the SDK's `abilityTest` (55 tests, four of them with two seats):
`node --test "packs/ff-namor-dh/tests/*.test.mjs"`. Namor is made Deep by cutting the encounter deck to 15 cards or
fewer, and the boundary is tested (15 cards is Deep, 16 is not). The campaign branch of the 1A setup is not reached by
any test: `abilityTest` starts a standalone Standard game only.

### Rules readings

Approved scenario rulings (project owner, 2026-12-04) applied: #1 (a Deep line on an encounter card resolves once when
the card is revealed while Deep) and #4 (the campaign's Piranha Guards are engaged with the players, as evenly as
possible, starting with the first player). The project owner settled the readings below on 2026-12-05, as
custom-content rulings (not confirmed by the author):

- **"Deep: Surge."** (Furious Strike): (a) checked as the card is revealed, before its own discards, by ruling #1; (b)
  checked when its reveal ends, so its own "discard 2 cards from the top of the encounter deck" could make it surge.
  Ruled (a).
- **Imperius Rex!**, "give him 1 additional boost card. Then, unless Namor is Deep, discard the top 2 cards": the
  printed "Then" sets the order. The additional boost card is dealt first (given to Namor as a facedown boost card,
  flipped with the activation), then the top 2 are discarded unless Namor is Deep, then the activation deals its own
  boost card. Deep is checked at the interrupt.
- **Wrath of the Sea**, "your hero takes X indirect damage": (a) indirect damage to you, assigned among the characters
  you control (RRG 1.8 "Indirect Damage"); (b) all of it to the hero. Ruled (a). Player cards print no boost icons,
  so only the encounter cards discarded count toward X.
- **Octopus Warrior**, "After Octopus Warrior defeats an ally": any ally Octopus Warrior defeats, not only by an
  attack (unlike Crossbones, its text names no attack).
- **Recommended modular**: the main scheme prints Experimental Weapons; the booklet's campaign page lists Weapon Master.
  The scenario recommends the printed one; the campaign box should use the booklet's.
- **Ankle Wings**: the picture and source text print "Deep: This card gains [amplify]" (the review's C5 says [boost]);
  the printed text is kept. Its printed [acceleration] icon counts while it is in play.

## Pictures

`art/villain.webp` is the scenario's villain picture (`pack.json` `pictures.villain`). The Game Over scenes
`art/villain-wins.webp` and `art/villain-loses.webp` are listed under `pictures` as `villain-wins` and `villain-loses`,
the base game's slot names; the game shows a pack's own scenes from game PR #1232 (issue #1226), with the
one-line credits in `pack.json` `pictureCredits` under each scene. Full credits: `CREDITS.md`.
