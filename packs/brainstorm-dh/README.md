# Brainstorm (`brainstorm-dh`)

A fan-made hero pack by DesignHacker (3.0 Beta; Hitch template, Spanish by Francisco Merchán). It has Brainstorm /
Valeria Richards, 15 more hero cards built on tough status cards and three player side schemes (her Theories), the
Strained Relationships obligation, and a nemesis set (The Maker, Mind Games, Mind Manipulation x3). See `CREDITS.md`
and `PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#85.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. The pictures
(`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` were copied as given. Then
`abilities/index.ts` was written by hand, with each ability commented with the base card it copies.

- **The Maker.** His printed "ignores attacks that deal 3 or less damage" is our erratum B1 (approved by Quin,
  2026-11-26): "When The Maker would take 3 or less damage from an attack, if he has a tough status card, prevent all
  of that damage. (He does not discard the tough status card.)"
- **Inspire** may search any deck, the encounter deck included. The side scheme is put into play, not revealed (no
  When Revealed), the player side scheme limit applies, and the searched deck is shuffled (Quin and the rules expert,
  2026-12-04).
- **String Theory (custom ruling, not rules as written).** "After you discard a tough status card from an enemy"
  would, as printed, mean only discards you cause. Following the author's rulings note B3, it triggers after a tough
  status card is discarded from an enemy by any means (damage, piercing, direct discards, other players' abilities)
  (Quin, 2026-12-04).
- **The Theories.** Broad Theory and Dangerous Theory's Victory display bonuses are read by String Theory itself.
- **Not shipped:** the hand-off's `card-variants/` (other art for extra copies of the same card).
- **Deck** `decks/brainstorm-dh-protection.json`: the author's Protection starter deck. It has no FF campaign cards,
  so nothing is replaced.
- **The Maker's return.** "When The Maker would enter the encounter discard pile, shuffle him into the encounter deck instead" applies while he is in play: when he is defeated or discarded from play (Quin, 2026-12-04; RRG "In Play and Out of Play"), not when he is discarded from the encounter deck, used as a boost card or removed from the game. Read it as "When The Maker would be discarded from play, shuffle him into the encounter deck instead."

## Engine requirements

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR quincarter/marvel-champions-digital-game#1204), which
added what the last six needed: Obviate's exhaust trigger (`after.exhausted`, #1166), Broad Theory and Dangerous
Theory's "only String Theory removes threat" (`onlyAbilityRemovesThreat`, #1168), Brainstorming's Focus keyword
(`gainsKeyword`, #1169), The Maker's prevention of attacks of 3 or less (`preventsAttackDamageAtMost`, #1170) and
Strained Relationships' "Spend 3 Focus resources" (`spendWithKeyword`, #1169). Strained Relationships is scripted as
its three printed parts (Doctor Doom cannot enter play; a Doctor Doom already in play is discarded as it enters play;
the Alter-Ego Action).

`mc-pack validate --publish`, the headless games and the build pass. `tests/abilities.test.mjs` checks each ability
against its printed text (run `node --test "packs/brainstorm-dh/tests/*.test.mjs"`).
