# Silver Surfer (`silver-surfer-dh`)

A fan-made hero pack by DesignHacker (sealed, MC4; Hitch template, Spanish by Francisco Merchán). It has Silver Surfer /
Norrin Radd, 14 more hero cards (Dawn Greenwood, The Silver Surfboard and the Cosmic events), the Silver Down
obligation, and a nemesis set (Galactus, The World Eater, The Life Stealer, Cosmic Power). See `CREDITS.md` and
`PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#87.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. The pictures
(`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` were copied as given. Then
`abilities/index.ts` was written by hand, with each ability commented with the base card it copies.

- **Resource icons.** The source has no resource icons, so they were read from the pictures: Dawn Greenwood
  [mental], The Silver Surfboard [wild], Rage of Retribution [physical], every other hero card [energy], and The
  Power Cosmic produces two [energy].
- **Compunction and Rage of Retribution.** Silver Surfer changes form after each basic attack. Rage of Retribution
  replaces a change of Silver Surfer to Norrin Radd only, not Norrin Radd's flip to hero form (rules expert,
  2026-12-04).
- **Galactus** uses our errata S1: "When Revealed: Find The World Eater and put it into play engaged with you."
- **Cosmic Power.** Its "[star]" marks the ATK line, not a Boost ability (S3), so the overkill is a constant. "Attach
  to Galactus. If you cannot, attach to the villain." is card data.
- **Silver Down.** "Summon Dawn Greenwood" finds her anywhere a find reaches; the option is not offered once she has
  been removed from the game (rules expert, 2026-12-04).
- **Deck** `decks/silver-surfer-dh-justice.json`: the author's Justice starter deck. It has no card from another
  custom pack, so nothing was replaced.

- **The Silver Surfboard's interrupt** ("deal 1 damage to Silver Surfer → draw a card") hears a discard made by you,
  as a cost (Cosmic Speed, Cosmic Strength, Silver Up), by a player card effect, or by an encounter card that has you
  discard an upgrade you control (Caught Off Guard; RRG 1.8 "You, Your", p. 49), never by another player. Its cost
  names Silver Surfer, the hero face, so it can be paid only in hero form: when Silver Up discards the Surfboard while
  you are Norrin Radd, it does not draw (project owner's ruling, 2026-12-04).
- **Silver Up** resolves its choice only if the flip to Silver Surfer happened (RRG 1.8 "Then", p. 44).
- **Silver Up's "you may discard The Silver Surfboard"** is part of the event's effect, made as it resolves (before
  the flip), not a cost or a choice made in the "when you play" interrupt window: it has no "→" and is not "As an
  additional cost". So when its effects are canceled (Counterspell), the Surfboard stays in play and nothing else of
  the card resolves; Silver Up is still played and discarded (RRG 1.8 "Cancel", p. 11; project owner's ruling,
  2026-12-04).

## Engine version

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR quincarter/marvel-champions-digital-game#1204): The
Silver Surfboard's interrupt uses "discarded by you" (#1176), and Silver Up reads whether its flip happened (#1173).

## Tests

`tests/abilities.test.mjs` has a targeted `abilityTest` of every ability: `node --test "packs/silver-surfer-dh/tests/*.test.mjs"`.
