# Fantastic Four Campaign (`ff-campaign-dh`)

The campaign box for DesignHacker's Fantastic Four campaign (batch 3): the campaign log, the five linked scenarios in
order, the campaign pool and the story. It has no cards of its own. See `CREDITS.md` and `PERMISSION.md`. Tracking issue:
quincarter/marvel-champions-mods#91.

## A box set

- **Required packs** (`requires.packs`, needed to load it): the five scenarios (`ff-namor-dh`, `ff-mole-man-dh`,
  `ff-annihilus-dh`, `ff-super-skrull-dh`, `ff-doctor-doom-dh`), the campaign cards (`ff-campaign-cards-dh`, the pool:
  the Namor ally, the Moloids, the Cosmic Control Rod, the four obligations) and the Namor hero (`namor-ody`), whom a
  player may switch to after scenario 1 (the SDK needs a switched-to hero's pack in `requires.packs`).
- **Included packs** (`includes.packs`, installed with the box but not needed to load it): the four Fantastic Four
  heroes, Mister Fantastic, Invisible Woman, Human Torch and The Thing (project owner, 2026-12-06: a campaign box
  holds two to four heroes; the other batch 3 heroes stay standalone).

`includes` is game PR quincarter/marvel-champions-digital-game#1267 ("Mod Store box sets"), so the box needs the game release
that ships it (`requires.app` ">=1.5.0"; until then `mc-pack validate` does not know the field).

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", 2026-12-02): `_handoff`'s `pack.json`, a campaign stub
(`campaigns/ff-campaign-dh-fantastic-four.json`, story and the booklet's instructions as notes, `definition: null`)
and the 12-page booklet. The campaign definition was written from the booklet's Setup and Victory blocks (pp. 2, 4,
6, 8, 10), each instruction citing its page, with the SDK's campaign vocabulary (docs/custom-content-packs.md §11.10).

- **Scenario setup lines** that only put the scenario's own cards into play (Atlantis and the Piranha Guards, Mole
  Man's Stave and the Moloid counters, Eradica, the Super-Skrull attachment) are the scenario packs' own campaign
  setup (under `inCampaign`), not here.
- **The Namor ally** is set aside and given to the player with the fewest remaining hit points (scenarios 2, 3 and 5)
  when no player plays Namor. His "when he is defeated, place him on top of the next player's discard pile" is his own
  When Defeated (`ff-campaign-cards-dh` 34).
- **The Moloids** (scenarios 3 to 5) are set aside, one copy each, and each player in turn chooses one of those left.
- **The Cosmic Control Rod** (scenarios 4 and 5) is put into play under the first player's control (ruling #10,
  `ff-campaign-cards-dh` README).
- **The obligations** (scenario 5) earned at scenario 4 for each of Super-Skrull's attachment traits in play when he
  was defeated (FIRE, INVISIBILITY, SHAPESHIFTING, STONE) are put into play in the villain's area.
- **Expert campaign:** each identity's remaining hit points are recorded after each scenario and set before the next.
  The Victory heals ("If Mole Man was defeated", "If Eradica, Ravenous, and Blastaar were defeated") are recorded as
  flags and resolved at the next game's setup, after the hit points are set (the SDK's carry-over shape). A player who
  switches to Namor records 11. Losing scenario 5 loses the campaign.
- **Loss.** The booklet prints no retry rule, so a lost scenario is replayed (`retry: "byInstruction"`, needed for
  scenario 5's expert Defeat block), from the log as it stood when the scenario began.

### Not scripted

- **Scenario 4, Expert Campaign Only:** "Heal 2 damage from each identity for each card remaining in the Stabilized
  Powers deck when Super-Skrull was defeated." A campaign `record` cannot count the cards left in a scenario deck
  (`cardsInEncounterDeckAndDiscard` also reads the encounter deck and discard pile), so this heal is not applied.

## Story

`story.comic` shows the 31 story pages (`art/pages/`, chosen by the project owner, 2026-12-05) in the comic reader:
C1-C2 before scenario 1, C3 before 2, C4-C5 before 3, C6 before 4, C7 before 5 and C8 as the Finale. The finale lines
are from the booklet (pp. 10 and 12). Each issue's blurb, briefing, aftermath and rewind taunt (project owner, 2026-12-06)
are drawn from the booklet's story pages (pp. 2, 4, 6, 8 and 10), trimmed to one line each. The story's Spanish is
`story.translations.es` (game PR quincarter/marvel-champions-digital-game#1288, issue #1275); DesignHacker's grant covers
Spanish for all his content (project owner, 2026-12-07).

## Pictures

`cover.webp` (the store cover, 600 x 984) is the project owner's box render (`art/box.webp`, "FAN-MADE BY
DESIGNHACKER") centred over a blurred, darkened copy of itself. `art/box.webp` is the campaign's own cover
(`art.cover`, The Saga tile).

## Tests

`mc-pack test` plays the campaign through the real campaign runner with a base precon (18 games, all passed on an SDK
built from the box-set branch). The greedy driver loses every node, which then advances with a staged win, so gated
instructions are not all exercised.
