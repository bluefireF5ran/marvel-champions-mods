# The Thing (`the-thing-dh`)

A fan-made hero pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): The Thing / Ben Grimm,
14 more hero cards around his tough status cards, the Annual Shedding obligation and a 5-card nemesis set (Puppet
Master, Pulling The Strings, Hulk, Friendly Fire x2). See `CREDITS.md` and `PERMISSION.md`. Tracking issue:
quincarter/marvel-champions-mods#84.

## How it was made

From batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02): `_handoff/cards.source.json`
(marvelsdb markup, English and Spanish) converted to `cards/*.json`, with the pictures (`cards/<lang>/`, 900 px WebP),
`pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` copied as given. Then by hand: `abilities/index.ts`, each
ability commented with the base card it copies, and the deck below.

- **Guardian printing.** The author's Guardian printing of the identity (`01c` hero, `01d` alter-ego) reads Fantastic
  Four. Guardian. Stone. instead of Avenger. Fantastic Four. Stone. Different traits make it a different printing, not
  alternate art (Quin, 2026-12-04, mods #84), so it ships as an alternate identity printing (game #1186, SDK 1.4.0):
  `alternatePrintings` on `cards/x.the-thing-dh.01a.json`, with its own pictures `cards/<lang>/x.the-thing-dh.01c.webp`
  and `01d.webp`. The player picks it per deck in the deck builder. It changes only the hero face's traits and keeps
  every ability; the alter-ego face is the same card but for its picture (and flavor text, which the picture carries).
- **Not shipped:** the hand-off's `card-variants/` (other art for extra copies of the same card).
- **Deck** `decks/the-thing-dh-protection.json`: the author's Protection starter deck. Three of its cards are FF
  campaign basics (`ff-campaign-cards-dh`), and a pack cannot require another yet, so they are replaced by Core Set
  Protection cards of the same type and cost range: Invisible Woman (ally) by Luke Cage (01076), Light it Up by
  Counter-Punch (01077), Shields Up! by Get Behind Me! (01078). Restore them once `requires.packs` is supported.

## Abilities

Every ability is scripted (`abilities/index.ts`, each with the base card or game example it copies). Four of them, and
the Guardian printing, use what game PR #1204 added, so the pack needs **mod SDK 1.4.0** (game PR #1204): Take That!
(#1182), Ever-Lovin' Blue-Eyed Thing (#1165), Yancy Street Gang (#1167) and Pulling The Strings (#1181; a tie is the
first player's pick, RRG 1.8 "First Player", p. 19). The build lists the feature keys they need, so an older app does
not offer the pack.

`tests/abilities.test.mjs` tests each ability against its printed text with the SDK's `abilityTest`:
`node --test packs/the-thing-dh/tests/abilities.test.mjs`.
