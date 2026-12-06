# Fantastic Four: player cards (`ff-player-cards-dh`)

A fan-made player-card pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán). It has the
Fantastic Four's basic and aspect player cards, which any deck may use, campaign or not: six FF basic allies
(Brainstorm, Human Torch, Invisible Woman, Mister Fantastic, Powerhouse, The Thing), six Team-Up events, and seventeen
FF aspect cards (Aggression, Protection, Justice and Leadership, with the Ghost Rider, Hulk, Wolverine and Spider-Man
allies). It also has alternate art for the official Pitchback (28012). See `CREDITS.md` and `PERMISSION.md`. Tracking
issue: quincarter/marvel-champions-mods#91.

## Where these cards came from

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02), the pack
`ff-campaign-cards-dh`. This pack takes only its cards 01-29, the ones any deck may use, as the author's curator
(bluefireF5ran) split it on 2026-12-04. The campaign-only cards (30 and up: the Moloid supports, Namor, the Cosmic
Control Rod, the four double-sided Super-Skrull obligations and Franklin Richards) stay out. They will ship later in
`ff-campaign-cards-dh`, with the campaign.

Every card was re-keyed from `x.ff-campaign-cards-dh.NN` to `x.ff-player-cards-dh.NN` (same `NN`): ids, ability ids
and picture names. The hand-off's `_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted
to `cards/*.json`. The aspect of each card comes from the hand-off's rulings review and the card frame, and the
resource icon from the bottom-left corner of each picture. The pictures (`cards/<lang>/`, WebP), the Pitchback
alternate art (`alt-art/<lang>/28012.webp`), `cover.webp` and the credits and permission text were copied as given.
Then `abilities/index.ts` was written by hand, with each ability commented with the base card it copies.

- **Copies in a deck.** The hand-off lists one copy of each card. Unique allies and Team-Up events ("Max 1 per deck")
  allow 1 copy in a deck. Every other card allows 3 (RRG 1.8, deck building: up to 3 copies of a card by title).
- **Team-Up events** can only go in a deck whose identity is one of the two heroes named, so they need the FF hero
  packs to be played.

## The FF precons

The Mister Fantastic, Invisible Woman, Human Torch and The Thing packs (mods PRs #93, #94, #101 and #102) use some of
these cards in their starter decks. They were made before a pack could require another, so their decks use base-game
cards in their place. A pack can now require another (`requires.packs`, game issue #1222), so those decks can switch
back to these cards in a later version of each hero pack, once this pack is published.

## Abilities

Every ability is scripted. Human Torch (02)'s attack is made by the ally himself (`attack`'s `attacker`, game
#1211). Afterburn (14) and Force Majeure (20) use the played-event triggers added for game #1202 and #1203, and
Mister Fantastic (04) the payment's own trigger (see the open question below). `tests/abilities.test.mjs` checks
them with the SDK's `abilityTest`.

## Open rules questions

- **Mister Fantastic (04)**, "After you spend a card with a printed [mental] resource on an event ... return that
  card": if one payment for an event spends two such cards, (a) the response triggers once and returns one of them
  (your pick), or (b) it triggers once per card. Scripted as (a), on the payment (`resourcesSpent`), since the per-card
  trigger (`on.cardSpentFromHand`, game #1176) cannot tell whether the card paid for is an event. Settled as (a)
  by the project owner (2026-12-05, a custom ruling): one trigger per event paid for, returning one card of your choice.
- **Wolverine (28)**, "After Wolverine enters play from your hand": read as played from your hand.
- **Lend a Hand (25)**, "After you add a card to your hand": a drawn card counts (RRG 1.8 "Draw").
