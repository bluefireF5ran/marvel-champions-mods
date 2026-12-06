# Mister Fantastic (`mister-fantastic-dh`)

A fan-made hero pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán). It has Mister Fantastic /
Reed Richards, 15 hero cards, the Ben's Cure obligation, and a nemesis set (Wizard, Hubris, Projection, Execution). See
`CREDITS.md` and `PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#81.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. The pictures
(`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` were copied as given. Then
`abilities/index.ts` and the deck below were written by hand, with each ability commented with the base card it copies.

- **Great Minds.** "If Sue Storm is in play" counts the Invisible Woman ally (subtitle Sue Storm) under any player's
  control and the Invisible Woman identity only while it is in alter-ego form (M1; RRG 1.8 "Identity", p. 23). Invisible
  Woman's pack reads her "Reed Richards" the same way. Tested here with the ally under p1 and p2, and with an Invisible
  Woman identity under p2 in each form (2 resources in alter-ego form, 1 in hero form), seated from a test-only stand-in
  of that pack's identity card (`extraPacks`), since a registry branch holds one pack.
- **Neutralizer.** "Play under any player's control", Restricted and Uses (2 charge counters) are card data.
- **Deck** `decks/mister-fantastic-dh-leadership.json`: the author's Leadership starter deck. Four of its cards are FF
  campaign basics (`ff-campaign-cards-dh`), and a pack can't require another pack yet. So each one is replaced by a
  Leadership or basic base-game card of the same type and cost:

  | FF campaign card | Replaced by |
  | --- | --- |
  | Brainstorm (ally) | Blade (21019) |
  | The Thing (ally) | Vision (01068) |
  | Better Together (event) | Morale Boost (05032) |
  | Smart Move (event) | Ready for Action (04017) |

  Restore the originals once `requires.packs` is supported.

- **H.E.R.B.I.E.'s second Action (custom ruling, not rules as written).** "Draw X cards, then discard X cards" prints
  no bound for X, and by the official rules a draw goes on after the deck reshuffles. We play it as: X cannot exceed
  the number of cards in your deck when the ability is initiated (Quin, 2026-12-04). This follows the author's own
  description of the card (BoardGameGeek, 2021-11-12) as drawing the rest of your deck and discarding as many.

## SDK and tests

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR quincarter/marvel-champions-digital-game#1204):
Flexibility hears a Superpower spent from hand (`on.cardSpentFromHand`) or discarded from hand by an effect, a cost or
the discard down to hand size (`on.cardDiscardedFromHand` with `how: "handSize"`), game #1176.

`tests/abilities.test.mjs` has an `abilityTest` for every scripted ability, each with a positive case and a
negative or limit case where the text has one. Run `node --test "packs/mister-fantastic-dh/tests/*.test.mjs"`.

- **The ally's subtitle.** Card 02 prints its subtitle in capitals; it is stored in title case ("Sue Storm"), since
  the engine matches titles exactly and the SDK refuses multi-word names in capitals.
- **Execution's hand option (RRG 1.8 "Choose (Option)", p. 12).** An encounter card's option is barred only if a
  target it needs is missing, so "discard 2 cards from your hand" is open with 1 card in hand (that card is
  discarded) and closed with none.
- **Big Reach is one attack.** Its second damage is that attack's damage too (the engine's "(attack)" ability
  lifecycle, owner ruling Q47): the second enemy is attacked by the same attack and retaliates once, after both hits.
  With a guard minion engaged the villain is not attacked, so the damage after "Then" is not dealt either
  (RRG 1.8 "'Then'", p. 44; SDK 1.4.0 build pr1204.6 and later).
