# Powerhouse (`powerhouse-dh`)

A fan-made hero pack by DesignHacker (3.0 Beta; Hitch template, Spanish by Francisco Merchán). It has Powerhouse /
Franklin Richards, 10 more hero cards in 16 copies (Brainstorm, the three Manipulation events, "What's in my Pocket?",
Status Quo, the three Twice the ... upgrades and the Pocket Dimension support), the Restrained Wild Side obligation,
and a nemesis set (The Maker, Mind Games, Mind Manipulation). See `CREDITS.md` and `PERMISSION.md`. Tracking issue:
quincarter/marvel-champions-mods#86.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. The pictures
(`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` were copied as given. Then
`abilities/index.ts` was written by hand, with each ability commented with the base card it copies.

- **Manipulation events (errata P1).** Matter, Quantum and Reality Manipulation use our curated text, approved by Quin:
  "play an aspect or basic [type] from your hand, reducing its resource cost by 1. If you do, cancel all of that
  card's effects and discard it." Each is only offered while you have such a card you could play with the
  1-resource reduction, outside your turn too (Quin, 2026-12-04; RRG 1.8 "Playing Cards": "If you do" governs the
  cancel, not whether the event may be played).
- **Empowerment.** "An aspect or basic card you play" means events and the effects of a card as it is played; player
  side schemes such as Lay the Trap don't count (Quin, 2026-12-04, on #86).
- **Twice the Genius (custom erratum, Quin 2026-12-04).** Read as "Hero Action: If you have at least 1 facedown
  encounter card, deal X damage to a character you control …"; the rest is unchanged. With no exhaust or limit, X = 0
  would be free, repeatable card draw. This is our erratum, not the designer's.
- **Twice the Genius, "a Genius was damaged this way" (literal reading).** The script draws X only when a Genius
  took at least 1 of the cost's damage (`damageCardsCost`'s `bindDamaged`, game PR #1204). A Genius whose damage a
  tough status card prevents, or that Brainstorm redirects to Powerhouse, was not damaged and draws 1.
- **Twice the Genius, X.** X is your number of facedown encounter cards when the cost is determined (RRG 1.8
  "Initiating Abilities", p. 24), bound once (`chooseXCost` with min = max = that count) and used for both the damage
  and the Genius draw, so a nested effect during the cost's damage that changes the count does not change the draw.
- **"If you do" (Manipulation events)** means the card was played: its cost paid and played, even if it is then
  discarded (ally limit) or its effects are canceled (RRG 1.8 "Cancel").
- **Brainstorm's hand size** names Franklin Richards, so it holds only in alter-ego form (P2).
- **Restrained Wild Side** lists two abilities, its constant and its Alter-Ego Action, so each can be scripted on its
  own.
- **Deck** `decks/powerhouse-dh-aggression.json`: the author's Aggression starter deck ("The Karate Kid", 43 cards).
  It has no FF campaign cards (`ff-campaign-cards-dh`), so nothing had to be substituted.
- **The Maker's return.** "When The Maker would enter the encounter discard pile, shuffle him into the encounter deck instead" applies while he is in play: when he is defeated or discarded from play (Quin, 2026-12-04; RRG "In Play and Out of Play"), not when he is discarded from the encounter deck, used as a boost card or removed from the game. Read it as "When The Maker would be discarded from play, shuffle him into the encounter deck instead."

## Engine requirements

Every ability is scripted. Nine of them use primitives added by game PR quincarter/marvel-champions-digital-game#1204,
so the pack needs mod SDK 1.4.0 and an app release that ships that PR:

| Ability | Uses |
| --- | --- |
| Empowerment (01a) | `increaseAmount` heard through `fromPlayOf` (game #1171) |
| Franklin Richards, deck-building (01b) | `deckbuilding.offAspectAllowance.maxCardsPerAspect` card data (game #1164) |
| Franklin Richards, "reduce your REC by X →" (01b) | `reduceStatCost` (game #1172) |
| Matter, Quantum and Reality Manipulation (03-05) | `playFromHandReducingCost` with `bind`, for "If you do" (game #1173); offered only while `canPlayFromHand` with the reduction and `ignoreActionTiming` |
| Twice the Genius (09) | `damageCardsCost` sized by a value (game #1172) |
| The Maker (12), first Forced Interrupt | `preventsAttackDamageAtMost` (game #1170) |
| Restrained Wild Side (15b), "You cannot spend cards with a printed [wild] resource" | `cannotSpendCards` (game #1174) |

Status Quo's either-or choice is made as the ability resolves rather than as an either-or cost: a triggered ability's
`eitherCost` always pays its first branch in the engine, so "discard Status Quo" could not be chosen.

`tests/abilities.test.mjs` tests every ability with the SDK's `abilityTest` (`node --test
packs/powerhouse-dh/tests/abilities.test.mjs`).
