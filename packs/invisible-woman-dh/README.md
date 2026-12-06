# Invisible Woman (`invisible-woman-dh`)

A fan-made hero pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán). It has Invisible Woman /
Sue Storm with two hero forms (Invisible and Psionic), 11 more hero cards, the Family Time obligation, and a nemesis
set (Psycho-Man, Emotional Masterplan, Microversal Maneuvers, Titanic Terror, End Of The Line). See `CREDITS.md` and
`PERMISSION.md`. Tracking issue: quincarter/marvel-champions-mods#82.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. The pictures
(`cards/<lang>/`, 900 px WebP), `pack.json`, `CREDITS.md`, `PERMISSION.md` and `cover.webp` were copied as given. Then
`abilities/index.ts` and the deck below were written by hand, with each ability commented with the base card it copies.

- **Two hero forms.** Boo! and Spectral Shift move between the Invisible and Psionic hero forms. A form change made
  by a card ability doesn't use her one voluntary form change.
- **Emotional Masterplan.** "Heroes cannot change form" locks each player who is in hero form. A player in alter-ego
  form may still flip to hero form, and is then locked (RRG 1.8 "Identity", p. 24).
- **Deck** `decks/invisible-woman-dh-justice.json`: the author's Justice starter deck. Four of its cards are FF
  campaign basics (`ff-campaign-cards-dh`), and a pack can't require another pack yet. So each one is replaced by a
  base-game card of the same type and cost:

  | FF campaign card | Replaced by |
  | --- | --- |
  | Human Torch (ally) | Daredevil (01058) |
  | Powerhouse (ally) | Blade (21019) |
  | Flaming Force (event) | Clear the Area (04049) |
  | Better Together (event) | Multitasking (15013) |

  Restore the originals once `requires.packs` is supported.

## Abilities and tests

Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR #1204): Forceful uses its chosen-size status cost
(`discardStatusesCost`, game #1172) and Spectral Shift its "if you changed form" result (`changeForm` with `bind`, game
#1173). `tests/abilities.test.mjs` tests each ability with the SDK's `abilityTest`:
`node --test "packs/invisible-woman-dh/tests/*.test.mjs"`.

- **Great Minds.** "If Reed Richards is in play" reads the title as Mister Fantastic's pack reads its reciprocal "Sue
  Storm": the Mister Fantastic ally (subtitle Reed Richards) under any player's control, or a Mister Fantastic identity
  in alter-ego form, not in hero form (RRG 1.8 "Identity", p. 23; "Subtitle", p. 41). Tested here with the ally under
  p1 and p2, and with a Mister Fantastic identity under p2 in each form (2 resources in alter-ego form, 1 in hero form),
  seated from a test-only stand-in of that pack's identity card (`extraPacks`), since a registry branch holds one pack.
- **Force Shields** gives its tough cards to any friendly characters, any player's (Quin, 2026-12-04), each one that can
  still take a tough card. X is the number of [physical] cards discarded, at least 1.
- **Psionic Fields** is one attack, as Fists of Fury (64004): its second damage is that attack's damage too (the
  engine's "(attack)" ability lifecycle, owner ruling Q47; confirmed by the project owner 2026-12-04 under RRG 1.8
  "Attack"), so each enemy hit is attacked once, retaliates once after
  both hits, and the attack's keywords (Flying Disk's ranged) reach both. The two options are picked together and
  resolve in the order picked (as See No Evil, Hear No Evil, 60055), so the stun can come before the damage. A stun
  goes only to an enemy that can take a stunned card: not one already stunned, nor the first stun's enemy again.
