# FF Campaign 5: Doctor Doom (`ff-doctor-doom-dh`)

A fan-made scenario pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán): scenario 5, the
finale of his Fantastic Four campaign. It has Doctor Doom (I, II, III and IV), the Mystic Portals main scheme with the
nine schemes its Portals advance to, Leyline Network and the nine Portal environments, Demoralized, the rest of the
Doctor Doom encounter set, Doom Mode (Welcome Your Doom), and four encounter sets of its own: Doombot Factory, Nuclear
Threat, Possession and Vibranium Heist. It also has DesignHacker's alternate art for the 8 core Standard and Expert
encounter cards (01186-01193; a player opts in). See `CREDITS.md` and `PERMISSION.md`. Tracking issue:
quincarter/marvel-champions-mods#91.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02). Its
`_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`. Doctor Doom's
four stages are one villain record (III and IV are the two sides of one card). Mystic Portals 1A/1B and the nine
set-aside schemes (Latverian Industriousness to Limitless Arsenal, A and B) are one main scheme record with ten named
stages. The pictures (`cards/<lang>/`, 900 px WebP) were renamed to the SDK's stage lettering: villain 01, 01b, 01c,
01d; main scheme 05a-05t (05a/05b Mystic Portals 1A/1B, then 05c/05d for 06a/06b and so on to 05s/05t for 14a/14b).
Each stage's `printedCardId` keeps its printed number (06a-14a). `alt-art/`, `pack.json`, `CREDITS.md`, `PERMISSION.md`
and `cover.webp` were copied as given; the description was rewritten (it counted the main scheme sides as cards and
did not say that Franklin Richards is missing). Then `abilities/index.ts` was written by hand, with each ability
commented with the base card it copies.

- **The Portal deck.** The scenario sets aside the nine Portal environments, Leyline Network and Demoralized
  (`setAsideCardIds`) and declares the Portal deck (`separateDecks`, game issue #1191: no discard pile, stays empty once
  used up). Mystic Portals 1A's setup puts Leyline Network into play and builds the deck from the nine Portals,
  shuffled. Each Portal's When Revealed advances the main scheme to its named stage (game issue #1192); completing one
  of those stages is no loss (`completionToCardText`), and Leyline Network reveals the next Portal. The players lose
  when 4 Portal environments (Leyline Network included) are in play, and win by defeating Doctor Doom.
- **Modular sets.** Each of the nine schemes has its modular set bound to it (`mainSchemeModularSets`, game issue
  #1193): Doombot Factory, Vibranium Heist, Possession and Nuclear Threat always; the other five schemes offer the
  three official sets they print, with the booklet's picks as the recommended choice (Running Interference, Hydra
  Assault, Armies of Titan, Sinister Syndicate, and Experimental Weapons with Weapon Master). Each scheme's A side
  shuffles its set into the encounter deck. The scenario takes no other modular set (`modularSetCount: 0`).
- **Bound sets.** The scenario's own Doctor Doom set and this pack's four scheme sets (Doombot Factory, Vibranium
  Heist, Possession, Nuclear Threat) are bound to the scenario (`scenarioBound`, game issue #1220) and never offered as
  modular sets elsewhere. The four scheme sets are bound through the main scheme that sets them aside (game PR #1255,
  issue #1256), which needs the mod SDK release after 1.4.0.
- **Vibranium-Infused Armor (50b)** is the back of Vibranium Stores: the set is on the front only and both records name
  each other in `otherFaceId`, the shape the SDK's pack docs ask for. Game PR #1232 (issue #1225) also stops a back
  face that sorts after its front from being dealt as a card of its own. Flipping Vibranium Stores shows it.
- **Doom Mode** is the scenario's expert setup variant: Welcome Your Doom is revealed and Doctor Doom III and IV are
  used instead of II and III.
- **Franklin Richards.** Possession's ally (tucked under Rescue Franklin!) is card 40 of the FF campaign cards pack,
  which this pack requires (`requires.packs`, game issue #1222). The Possession set sets it aside (its own `setAsideCardIds`, game issue #1238:
  set aside at setup while Possession waits for Go To Hell, kept out when the set is shuffled in), Rescue Franklin! tucks it
  and the defeating player takes it.
- **Not shipped.** The hand-off's per-copy art variants (`card-variants/`, the Doombots, Eldritch Shield, Energy
  Inversion Spell, Eldritch Bolts, Deadlines, Global Attack, Demon Guards, Demon Enforcer, Break In and Vaultbreaker):
  the SDK has no per-copy art, so each card keeps its main picture.

## Abilities and tests

All 93 abilities are scripted (mod SDK 1.4.0, game PRs #1210 and #1232). `tests/abilities.test.mjs` tests each scripted
ability in the Doctor Doom scenario with the SDK's `abilityTest` (two seats where the text names a player), 81 tests:
`node --test "packs/ff-doctor-doom-dh/tests/*.test.mjs"`. The nine schemes and the cards of their modular sets are
tested by state surgery (the scheme's stage, the card on top of the encounter deck). Doom Mode's setup (reveal Welcome
Your Doom, Doctor Doom III and IV) is data the tests do not start; Welcome Your Doom's abilities are tested in play.

### Rules readings

The approved scenario rulings (project owner, 2026-12-04) settle two of these cards: #7 Vibranium Vault keeps its
environment type (it takes damage and is attacked, but is no minion: no guard, no "each minion", never engaged), and
#8 a City environment's printed icon counts while it is in play. The Mole Man readings and the owner rulings of
2026-12-05 are reused where the shape recurs (an encounter card's "you" is the player its event names). The readings
below were settled by the project owner on 2026-12-05, as custom-content rulings (not confirmed by the author):

- **"You" on Doctor Doom (I-IV)**: the player whose card dealt the damage, else the first player (Mole Man's Visor).
  "Your hero" on Doctor Doom IV is that player's identity, in hero form only.
- **Hydra Base**, "After you defeat a Hydra minion ... put the first minion discarded into play engaged with you":
  (a) the first Hydra minion discarded; (b) the first minion of any kind. Read (a), as the sentence before names Hydra
  minions. "You" is the player who defeated it.
- **Protection Spell**, "remove that much threat from here instead": all the damage is replaced, even when less threat
  is here (Sonic Bubble).
- **Limitless Arsenal B**, "After you discard an attachment from Doctor Doom": a player-caused discard only, a player
  using the attachment's own Hero Action or a player card's effect; an encounter effect's discard does not count (owner
  ruling 2026-12-05). Scripted with `on.cardDiscardedFromPlay` `by: "you"` (game issue #1228), which tells a
  player's use of the attachment's own Hero Action from an encounter effect and keeps the host the card left.
- **Space Invaders B**, "a defending ally is defeated": an ally defeated by an enemy's attack it was defending
  against. An undefended attack made directly against an ally does not count (owner ruling 2026-12-05, RRG 1.8
  "Defend").
- **Disarm: X**, "When 4 cards are attached here with printed costs of ...": exactly four cards, their costs matching
  the printed list as a multiset (London 1, 2, 2, 3 is not met by 1, 1, 2, 3). The attached cards go to their owners'
  discard piles when the City leaves (booklet Q&A, review D5).
- **Doombot Multiplication**, "After step 1 of the villain phase": it also fires in the round it is revealed in step 1.
- **Vibranium Vault** has 10 hit points, not per hero (the card prints no [per_hero]).
- **Welcome Your Doom**, "After your hero readies on your turn": each player's hero readied during that player's own
  turn; the readying at the end of the round does not count.
- **Vaultbreaker**, "If no damage was dealt this way": no Vibranium Vault in play. Prevented damage is still dealt
  (RRG 1.8 "Prevent", p. 35), so a tough Vault does not confuse anyone (owner ruling 2026-12-05).

## Pictures

`art/villain.webp` is the scenario's villain picture (`pack.json` `pictures.villain`). The Game Over scenes
`art/villain-wins.webp` and `art/villain-loses.webp` are listed under `pictures` as `villain-wins` and `villain-loses`,
the base game's slot names; the game shows a pack's own scenes from game PR #1232 (issue #1226), with the
one-line credits in `pack.json` `pictureCredits` under each scene. Full credits: `CREDITS.md`.
