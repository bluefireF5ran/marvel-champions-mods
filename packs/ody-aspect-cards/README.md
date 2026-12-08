# Odysseus: aspect cards for the Namor precon (`ody-aspect-cards`)

A fan-made player-card pack by Odysseus (Juri Krasko; Hitch template, Spanish by Francisco Merchán). It has the four
aspect cards of his Namor starter deck: Captain America, Invisible Woman and Namora (Protection allies) and The Long
Game (Basic upgrade). They are his own cards, not the official cards of the same name. There is no hero and no deck.
See `CREDITS.md` and `PERMISSION.md`.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json` by hand (four
cards; the hero converter assumes a hero), with our errata A1 (`_handoff/RULINGS_REVIEW.md`). The card ids are the
source's (`x.ody-aspect-cards.01` to `04`). The pictures (`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`,
`PERMISSION.md` and `cover.webp` were copied as given. Then `abilities/index.ts` was written by hand, with each
ability commented with the base card it copies.

- **Aspects.** The source has none, so they were read from the pictures: Protection for the three allies, Basic for
  The Long Game.
- **Resource icons.** The source has no resource icons, so they were read from the pictures: [energy] on the three
  allies, [wild] on The Long Game.
- **The Long Game** uses our errata A1: its second ability is a Response ("After your player deck empties and you
  reshuffle it, ..."), not the printed Interrupt.
- **Captain America.** Retaliate 1 is card data. "Halve the damage taken (rounded up)" lowers the damage he takes from
  the villain's attack to half, rounded up; a minion's attack is not covered.
- **Namora** heals 3 instead of 2 when an [energy] resource paid for her.
- **The Namor precon.** The Namor pack's starter deck (`namor-ody`) uses these four cards. Until this pack was
  published, a pack couldn't require another one, so that deck (0.1.0) used a base-game stand-in of the same type,
  cost and aspect for each. Its next version requires this pack and switches back:

  | Odysseus aspect card | Stand-in in namor-ody 0.1.0 |
  | --- | --- |
  | Captain America (Protection ally, 4) | Luke Cage (01076) |
  | Invisible Woman (Protection ally, 3) | Black Widow (01075) |
  | Namora (Protection ally, 3) | Brother Voodoo (09012) |
  | The Long Game (Basic upgrade, 1) | Resourceful (10032) |

## Tests

Every ability is scripted. The pack's kind is `player-cards` (game #1189), so `mc-pack test` plays the SDK's own test
deck for it. `tests/abilities.test.mjs` checks each of the five abilities with the SDK's `abilityTest`
(`node --test "packs/ody-aspect-cards/tests/*.test.mjs"`), including Captain America and Namora, which the headless
games may not reach.
