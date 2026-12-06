# FF Campaign: campaign cards (`ff-campaign-cards-dh`)

A fan-made player-card pack by DesignHacker (sealed; Hitch template, Spanish by Francisco Merchán). It has the cards
his Fantastic Four campaign hands to the players: the four Moloid supports (Korr, Mik, Tong, Turg), the Namor ally,
the Cosmic Control Rod upgrade, the four double-sided Super-Skrull obligations (Extinguish Fires / Omega Room, Find
Invisible Components / Enhanced Equipment, Repair Security System / Enhanced Security, Fix H.E.R.B.I.E. / H.E.R.B.I.E.
Mk. II) and the Franklin Richards ally: 11 cards, 15 faces. See `CREDITS.md` and `PERMISSION.md`. Tracking issue:
quincarter/marvel-champions-mods#91.

## How it was made

The source is batch 3 of the curated hand-off ("lote 3", the Fantastic Four cycle, 2026-12-02), the pack
`ff-campaign-cards-dh`. This pack takes only its cards 30 and up, the campaign-only ones. **Cards 01-29 (the FF basic
and aspect cards any deck may use) ship in `ff-player-cards-dh`** and are not in this pack. The hand-off's ids are kept
(`x.ff-campaign-cards-dh.NN`), as the campaign box will name them.

The hand-off's `_handoff/cards.source.json` (marvelsdb markup, English and Spanish) was converted to `cards/*.json`.
Each obligation is one record per face: the A side (36a-39a, type `obligation`) and its player-card B side (36b-39b),
linked by `otherFaceId`. The pictures (`cards/<lang>/`, WebP), `cover.webp` and the credits and permission text were
copied as given. Then `abilities/index.ts` was written by hand, with each ability commented with the card it copies.

- **Pack kind: `player-cards`.** Every card here ends up under a player's control (supports, allies, upgrades, and
  obligations that flip into player cards). There is no hero, scenario, encounter set or campaign in it, and the
  registry accepts `player-cards` for this mix (the publish check's registry step passes it). The campaign itself
  (`ff-campaign-dh`) is a later pack.
- **Resource icons** come from the bottom-left corner of each picture: each Moloid has [mental], Namor [physical]
  and [mental]. The Rod and the B sides print none. Franklin Richards' icon is unreadable (a faint star), so it is
  left empty (see the open questions).
- **Aspects.** The Moloids are printed in their aspect's colour (Korr Aggression, Mik Justice, Tong Protection, Turg
  Leadership). Namor, the Rod, the B sides and Franklin are basic (no aspect frame). Each B side allows 1 copy in a
  deck (the pack format needs a deck limit; these cards are never put in a deck).
- **Franklin Richards** has the trait FANTASTIC FOUR (printed "Fantastic 4.").

## What the campaign box must do with each card

The campaign box (`ff-campaign-dh`) cannot load this pack until game issue #1222 (`mc-pack` cannot load
`requires.packs`), and a pack's encounter cards cannot be scenario-only until #1220. These are its jobs, from the
campaign booklet:

| Card | Who gets it, and when |
| --- | --- |
| Namor (34) | Added to the players' pool when scenario 1 (Namor) is won. In the setups of scenarios 2, 3 and 5, if no player plays Namor, the player with the fewest remaining hit points starts with the Namor ally in hand. His When Defeated is scripted here: in a campaign game on Standard it follows the booklet (on top of the next player's discard pile), otherwise the card (ruling #2). |
| Korr, Mik, Tong, Turg (30-33) | Added to the pool if 2 or more Giganto are in the victory display at the end of scenario 2 (Mole Man). In the setups of scenarios 3, 4 and 5, each player chooses one and puts it into play under their control. |
| Cosmic Control Rod (35) | Added when scenario 3 (Annihilus) is won. In the setups of scenarios 4 and 5 it is put into play under the first player's control (ruling #10). |
| Extinguish Fires, Find Invisible Components, Repair Security System, Fix H.E.R.B.I.E. (36a-39a) | Each is earned at the end of scenario 4 (Super-Skrull) for the matching attachment he had (FIRE, INVISIBILITY, SHAPESHIFTING, STONE). In the setup of scenario 5 each earned obligation is put into play in the villain's area (`putIntoPlay(..., { villainArea: true })`, game #1198), where any player may resolve it. The player who flips it controls the B side (ruling #9). |
| Franklin Richards (40) | Earned through Rescue Franklin! in `ff-doctor-doom-dh` (scenario 5), which names this card: that needs #1222. |

Campaign-only setup runs only in campaign mode (owner ruling, 2026-12-05).

## Abilities and tests

All 28 abilities are scripted (mod SDK 1.4.0: game PRs #1210 and #1232). `tests/abilities.test.mjs` tests each
ability with the SDK's `abilityTest` (65 tests, two seats wherever the text names a player):
`node --test "packs/ff-campaign-cards-dh/tests/*.test.mjs"`. The campaign box is stood in for by a test-only fixture
pack whose events put the four obligations into the villain's area, place item counters and give Namor +2 ATK.

- **Namor's "ATK cannot exceed 4"** is a cap read after every modifier (`statCannotExceed`, game issue #1229).
- **Find Invisible Components' "spend X [mental] resources on an upgrade"** counts the [mental] resources of that
  payment (`on.youPaidFor` with `amountOf`, game issue #1230); a [wild] counts only when its player declares it
  [mental]. Any player may use it from the villain's area.

- **Moloids.** "Generate a [wild] resource (generate [X] [wild] resources instead if paying for an [aspect] or
  Determination card)" is two resource abilities with the same cost (discard the card): a plain [wild], and [X][wild]
  usable only while paying for a card of that aspect or a Determination card. Using one discards the card, so only
  one can be used.
- **Extinguish Fires** is defeated when its last threat is removed (`defeatedWithoutThreat`, game #1198; that constant
  has its own ability id). Only an alter-ego has a REC, so its Action is offered only while yours is 1 or more.
- **The obligations flip** to their B side under the player who caused the flip (ruling #9): who removed the last
  threat, placed the last item counter, or attached the last card. The cards attached to Repair Security System or
  Fix H.E.R.B.I.E. are discarded when it flips (the engine's behaviour; see the open questions).
- **Repair Security System's "Forced Interrupt: When there are ... attached here"** and Fix H.E.R.B.I.E.'s are
  scripted as forced responses to a card being attached here, with the condition as a gate. Both flip as the
  condition is met, which gives the same result.
- **"[per_hero]"** counts on the first number only, as printed (ruling #9): Repair Security System needs
  1[per_hero] hero-specific cards but 1 aspect and 1 basic; Fix H.E.R.B.I.E. needs 1[per_hero] upgrades, 1[per_hero]
  allies and a cost of 4[per_hero].
- **Optional abilities** that could not change the game state are not offered (owner ruling, 2026-12-05): Namor's
  response with no excess damage, the Omega Room with no facedown encounter card in front of you, the Rod's first
  option with an empty discard pile, and the attach actions with an empty hand.

### Rules readings

The project owner settled these on 2026-12-05, as custom-content rulings (not confirmed by the author):

- **Franklin Richards' resource icon and frame** (provisional until the original artwork is confirmed): the picture
  shows a faint star that cannot be read, so he has no resource icon; and although he is printed in
  `ff-doctor-doom-dh`'s Possession set (1/7), he is a basic player card with a player back, as the campaign gives him
  to a player. `ff-doctor-doom-dh` sets him aside from its Possession set by requiring this pack (`requires.packs`,
  game issues #1222 and #1238).
- **Franklin Richards' trait** "Fantastic 4.": FANTASTIC FOUR, the trait the FF cards use.
- **Namor, "After Namor defeats an enemy"**: any defeat he directly causes, not only his attack's (as Octopus
  Warrior's "defeats an ally" in `ff-namor-dh`), drawing 1 card per point of that defeat's excess damage. No
  difference for this card today: an ally deals damage only by attacking.
- **Namor's When Defeated in a one-player game**, "the next player's deck": there is no next player, so the effect
  does nothing and Namor stays in your discard pile (a player is not their own next player). Namor stays owned by the
  player who brought him.
- **Enhanced Equipment, "Reduce the damage dealt by each minion"**: all the damage they deal, attack or not (a When
  Revealed too), as the printed text does not restrict it to attacks (`reduceDamageTakenFrom`, game issue #1231).
- **"Each minion engaged with that player"** (Enhanced Equipment, Enhanced Security): whichever minions are engaged
  with that player at the time, so a minion engaged later is included.
- **Enhanced Security with no minion to engage**: the -1 SCH still applies to the minions already engaged with that
  player.
- **Fix H.E.R.B.I.E.'s "combined resource cost"**: of the attached upgrades and allies; an event attached here adds
  nothing.
- **The cards attached to an obligation when it flips**: they are discarded (RRG 1.8 "Flip": a card that changes card
  type discards its attachments).
- **Cosmic Control Rod, "Your hero gets +1 THW and +1 ATK"**: read as your identity, as Moxie does; in alter-ego form
  it changes nothing until you change form.

## Pictures

The card pictures are in `cards/en/` and `cards/es/` (WebP), one per face. `cover.webp` is the store cover. Credits:
`CREDITS.md`.
