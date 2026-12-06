# Infamous Iron Man (`infamous-iron-man-aqt`)

A fan-made hero pack by AquaTama (Hitch template, Spanish by Francisco Merchán). It has Iron Man / Victor von Doom,
12 more hero cards, the Road to Redemption obligation, and a nemesis set (Mephisto, Damnation, The Devil's
Machinations, Enough!). See `CREDITS.md` and `PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#90.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", 2026-12-02). Its `_handoff/cards.source.json` (marvelsdb
markup, English and Spanish) was converted to `cards/*.json`, with our wording review (`RULINGS_REVIEW.md`, I1-I18,
approved by the maintainer and the author). The pictures (`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`,
`PERMISSION.md` and `cover.webp` were copied as given. Then `abilities/index.ts` was written by hand, with each
ability commented with the base card it copies.

- **Resource icons.** The source has no resource icons, so they were read from the pictures: Magic Gauntlets and
  Repulsor Blast [physical], Cloak of Levitation and Arcane Might [energy], Recharge [wild], every other hero card
  [mental]. Magic and Technology produces two [wild] (the converter had guessed one).
- **Counters.** An all-purpose counter takes the type of the card it is on. Cloak of Levitation defines energy
  counters (card data `definedCounterTypes`), so counters placed or moved there count for its draw. The other Tech
  upgrades of the kit define no type, so a counter on them is a plain all-purpose counter.
- **MK-51.** "Ready Iron Man" is offered only in hero form (I4).
- **Magic and Technology.** The counters go on after the card it paid for is played, so a Tech upgrade it paid for
  gets one too (the author's answer, 2026-11-27). The delayed effect is tied to the paid card itself
  (`afterThatCardPlayed`, game #1208).
- **Enough!** If Mephisto was already in play, he activates against the player he is engaged with (the author's
  answer to I16).
- **The Devil's Machinations** stays in the player's area with its abilities (I1, like Press Conference). Its one
  converter ability id was split into one per printed ability.
- **Road to Redemption (custom erratum).** The second option prints a cost arrow ("Remove all counters from a Tech
  upgrade you control → discard this obligation"). A cost must be paid in full, so with no Tech upgrade the option
  could not be chosen, and with Victor already exhausted the obligation could have no legal option. We drop the arrow
  and play it as an effect (Quin, 2026-12-04; Captain Marvel's Energy Channel is the official precedent): "Remove all
  counters from a Tech upgrade you control. Discard this obligation. If fewer than 3 counters were removed this way,
  this card gains surge." With no Tech upgrade, or one without counters, none are removed, so it surges and is
  discarded. The card's `text.current` carries this wording; `text.printed` keeps the arrow.
- **Deck** `decks/infamous-iron-man-aqt-aggression.json`: the author's Aggression starter deck. It has no card from
  another custom pack, so nothing was replaced. It keeps Arrogance: each aspect Tech card (Hand Cannon, Air Cover)
  is a single copy.

## Engine requirements

Every ability is scripted. Three of them use primitives added by game PR quincarter/marvel-champions-digital-game#1204,
so the pack needs mod SDK 1.4.0 and an app release that ships that PR:

| Ability | Uses |
| --- | --- |
| Arrogance (01b), "During deck-building, you cannot include more than 1 copy of any aspect Tech card" | `deckbuilding.copyLimits` card data on the identity (game #1164) |
| Energy Surge (01b), "Remove a counter from a Tech upgrade you control → heal 1 damage from your identity" | `chooseTargetCost` + `removeCounter("any", 1, { from })`; with two counter types on the upgrade the payer picks which (game #1172) |
| The Iron Mage (08), "After Iron Man prevents any amount of damage, ..." | `on.damagePrevented`, any prevention, X = `eventAmount` (game #1180) |

`tests/abilities.test.mjs` tests every ability with the SDK's `abilityTest` (`node --test
"packs/infamous-iron-man-aqt/tests/*.test.mjs"`).
