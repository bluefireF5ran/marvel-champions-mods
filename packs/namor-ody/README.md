# Namor (`namor-ody`)

A fan-made hero pack by Odysseus (Juri Krasko; Hitch template, "Cycle 1"; Spanish by Francisco Merchán). It has
Namor / Namor McKenzie, his 15 hero cards, The Deep reference card, the Atlantis in Peril obligation, and a nemesis set
(Attuma, Atlantis Attacks, Atlantean Traitor x2, Incited Conflict). See `CREDITS.md` and `PERMISSION.md`. Tracking
issue: quincarter/marvel-champions-mods#88.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`, with our errata
N4-N6 (`_handoff/RULINGS_REVIEW.md`). The pictures (`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`,
`PERMISSION.md` and `cover.webp` were copied as given. Then `abilities/index.ts` and the deck below were written by
hand, with each ability commented with the base card it copies.

- **Deep.** Deep abilities are active only while your deck has 15 or fewer cards. On the identity and on Atlantis
  they are constant abilities; on an event, the Deep line resolves together with the event when you play it.
- **Deck** `decks/namor-ody-protection.json`: the author's Protection starter deck. Four of its cards are Odysseus's
  own aspect cards (`ody-aspect-cards`), and a pack can't require another pack yet. So each one is replaced by a
  base-game card of the same type, cost and aspect:

  | Odysseus aspect card | Replaced by |
  | --- | --- |
  | Captain America (Protection ally, 4) | Luke Cage (01076) |
  | Invisible Woman (Protection ally, 3) | Black Widow (01075) |
  | Namora (Protection ally, 3) | Brother Voodoo (09012) |
  | The Long Game (Basic upgrade, 1) | Resourceful (10032) |

  Restore the originals once `requires.packs` is supported. The Deep (Permanent, Setup) is also in the deck: the game
  needs every card of the identity's set there, and it starts the game in play.

## Mod SDK version

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR #1204), which added what the last three needed:
Arrogance (`on.targeted`, game #1177), Atlantis's Alter-Ego Action (the bottom-most cards of a pile, the `bottom`
option of `zone`, game #1176) and Neptune's Trident's Hero Response (`after.youPaidFor`, game #1175).

`tests/abilities.test.mjs` has a targeted ability test (`abilityTest`) for each scripted ability: run
`node --test "packs/namor-ody/tests/*.test.mjs"`.

Lead from the Front's "each character that player controls gets …" targets only the chosen player, not Namor (RRG
1.8 p. 26; FFG rulings 2026-06-02 and 2023-06-15 #26), so Arrogance is not heard for it.

Incited Conflict's "If no ally was discarded this way" reads what its own discard did (`discard`'s `bind`, game PR
#1210): an ally it really put in a discard pile. A paid cost, an ally already gone from play, or a discard another
card replaces (Front Organization, 50028) is not one, so the card gains surge. It counts the cards the discard took (`gone.count`)
rather than re-reading their type, so a minion controlled as an ally (Mind Control, Alicia's Figurine), a minion again
once discarded, still counts as an ally discarded this way: no surge.
