# Human Torch (`human-torch-dh`)

A fan-made hero pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): Human Torch / Johnny
Storm, 9 more hero cards around his flame counters, the Flame Off obligation and a nemesis set (Hydro-Man, Dam It,
Tidal Surge). See `CREDITS.md` and `PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#83.

## How it was made

From batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02): `_handoff/cards.source.json`
(marvelsdb markup, English and Spanish) converted to `cards/*.json`, with the pictures (`cards/<lang>/`, 900 px WebP),
`pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` copied as given. Then by hand: `abilities/index.ts`, each
ability commented with the base card it copies, and the deck below.

- **Tidal Surge.** A player whose identity is already exhausted must take the 3 indirect damage: a player must
  choose an option they can fulfill (FFG ruling on Sonic Boom, 01123).
- **Flame counters.** The identity's "An enemy cannot have more than 3 flame counters on them" is its own ability
  (`01a.flame-limit`), so counters past the cap are never placed and Flame On! deals no damage for them.
  Flame On! answers only flame counters Human Torch's player places ("when you place"), not another player's.
- **Spark.** Its only effect is a flame counter, so an enemy at 3 flame counters and Hydro-Man are no valid targets
  (RRG 1.8 "Target", p. 42): with no other enemy, Spark's Action cannot be used.
- **Nova Flame.** "Place up to 3 flame counters" places at least one when it can (owner decision Q16 on "up to N"):
  placing none is offered only on Hydro-Man or an enemy already at 3. The 7 damage follows whatever was placed: its
  "then" (RRG 1.8 "Then", p. 44) needs the "up to 3" to fully resolve, and placing as many as can be placed, none
  included, does that (FFG ruling, September 10, 2026 - Ruling 1: an effect resolves by doing as much as it can). It
  is also why such an enemy stays a valid target (RRG 1.8 "Target", p. 42; FFG rulings March 19, 2026 - Ruling 2 and
  April 30, 2026 - Ruling 1; SDK thread verdict on PR #1204).
- **Fly-By.** The further threat after "then" comes off even when the first scheme held less than 2 threat (the same
  September 10, 2026 ruling; core Crisis Interdiction 01012 is scripted the same way). A scheme whose threat cannot be
  removed (a crisis icon) is never offered.
- **Blaze and Daze.** Damage a tough card prevents is still dealt (RRG 1.8 "Prevent", p. 35, as in `the-thing-dh`),
  so the counters and stun after "then" follow; a stunned Human Torch loses the stun and nothing else happens.
- **Radiate (attack).** "X enemies" are enemies Human Torch may attack (Guard), X of them or as many as there are
  (Shield Toss). Hydro-Man and an enemy at 3 flame counters are not offered: flame counters are all the attack does
  to them (RRG 1.8 "Target", p. 42). Nova Flame still offers them, since its 7 damage can affect them.
- **Deck** `decks/human-torch-dh-aggression.json`: the author's Aggression starter deck. Three of its cards are FF
  campaign basics (`ff-campaign-cards-dh`), and a pack cannot require another yet, so they are replaced by Aggression
  cards of the same type and cost: Mister Fantastic (ally) by Spider-Girl (04040), Fiery Projections by Press the
  Advantage (04043), Light it Up by Chase Them Down (01052). Restore them once `requires.packs` is supported.

## Engine version

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR #1204): Radiate's Action half picks its X enemies
as a cost (`chooseTargetCost` with `count: varOf("x")`) and removes every flame counter from them
(`removeAllCounters`, game #1172).

## Tests

`tests/abilities.test.mjs` has a targeted `abilityTest` for every ability, run with
`node --test "packs/human-torch-dh/tests/*.test.mjs"`.
