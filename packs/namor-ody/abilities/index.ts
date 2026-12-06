/**
 * Namor (by Odysseus / Juri Krasko; Hitch template, "Cycle 1"): every ability of the pack, each modeled on the
 * base-game card named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings
 * for what the text does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (N1-N7; errata
 * N4-N6 approved by Quin, already in the card text).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Restricted, Permanent, Setup) are card data.
 *
 * Deep (The Deep, 15, and the author's insert): "Deep abilities are active only while there are 15 or fewer cards in
 * your deck. A Deep ability on an identity, upgrade or support is a constant ability. On an event, also resolve it when
 * you play that event." Each Deep line carries that condition itself (`DEEP`, `deckCountOf`, the player deck only):
 * - on the identity and on Atlantis, a `while` on the constant;
 * - on an event, an `ifThen(DEEP, ...)` inside the event's own ability, resolved with it when the event is played
 *   ("also resolve it"), after the printed ability. The event's separate Deep id is `partOf` that ability, as a
 *   continuation line (Hulk 01050, Dance of Death 08004).
 * The Deep itself is a reference card (the author's bookmark, not in the starter deck); its text defines the keyword
 * and has no effect of its own.
 *
 * The three abilities that waited for an engine primitive are scripted against mod SDK 1.4.0 (game PR #1204):
 *   1. Arrogance (01a): `on.targeted` (#1177).
 *   2. Atlantis (07) Alter-Ego Action: `zone(..., { bottom })` (#1176).
 *   3. Neptune's Trident (09) Hero Response: `after.youPaidFor(..., { using })` (#1175).
 */
import {
  after,
  allOf,
  alterEgoAction,
  andThen,
  attackAnEnemy,
  attackDamageDealt,
  bindTargets,
  boost,
  cards,
  chooseCards,
  chooseOne,
  chooseTarget,
  chosen,
  constant,
  coveredByEngineRule,
  damageAnEnemy,
  dealEncounterCard,
  deckCountOf,
  definePackAbilities,
  discard,
  discardFromHand,
  divide,
  draw,
  each,
  exhaustThis,
  exists,
  firstPlayer,
  forcedResponse,
  forcedInterrupt,
  forEachPlayer,
  gainsKeyword,
  gainsTrait,
  gainTraitUntil,
  gets,
  giveTough,
  handCountOf,
  heroAction,
  heroInterrupt,
  heroResource,
  heroResponse,
  ifElse,
  ifThen,
  inForm,
  isHero,
  made,
  moveCards,
  not,
  ofIdentitySetTitled,
  on,
  option,
  packObligation,
  partOf,
  placeThreat,
  playersWhere,
  printedCostOf,
  query,
  ready,
  refMatches,
  remainingHpOf,
  removeThreatFromAScheme,
  selectCards,
  self,
  setup,
  shuffleDeck,
  spendResources,
  superlative,
  surge,
  thatPlayer,
  thwartAScheme,
  topOfDeck,
  valueAtMost,
  varAtLeast,
  whenRevealed,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
  zone,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const AERIAL = trait("Aerial");

/** Deep: "15 or fewer cards in your deck" (The Deep, 15). `you` is the ability's controller. */
const DEEP = valueAtMost(deckCountOf(you), 15);

/** "The Namor McKenzie player": the player whose identity is Namor, on either face (RRG 1.8 "Identity", p. 23). */
const NAMOR_PLAYER = playersWhere(
  exists(query("identity", { titled: { names: ["Namor", "Namor McKenzie"] }, controlledBy: thatPlayer })),
);

/** "The ally you control" (Incited Conflict). */
const ALLY_YOU_CONTROL = query("ally", { controller: "you" });
/**
 * "… or discard it. If no ally was discarded this way, this card gains surge.": `discard`'s `bind` holds only the cards
 * that discard really put in a discard pile, and `gone.count` counts them. The chosen card is already an ally you
 * control, so the count is the test: re-reading the discarded card's type would miss a minion controlled as an ally
 * (Mind Control 34009, Alicia's Figurine), which is a minion again once discarded (its temporary type ends).
 * A chosen ally that has left play (back to its hand) is not discarded (RRG 1.8 "In Play and Out of Play", p. 23;
 * the SDK's discard from play acts only on cards in play, game PR #1210).
 */
const DISCARD_THE_ALLY = [
  discard(chosen("ally"), { bind: "gone" }),
  ifThen(not(varAtLeast("gone.count")), surge()),
];

export default definePackAbilities({
  // =========================================================================
  // 01a Namor (hero) / 01b Namor McKenzie (alter-ego)
  // =========================================================================

  // "Deep: Namor gets +1 THW, +1 ATK and +1 DEF." Modeled on Thruster Boots (16039, "While in hero form, Rocket
  // Raccoon gets +1 THW ..."): `gets` on the identity. The card names the hero, so it holds in hero form only, and
  // only while Deep is active.
  "x.namor-ody.01a.namor-constant": constant(
    gets("thw", 1, YOUR_IDENTITY, { while: allOf(isHero(), DEEP) }),
    gets("atk", 1, YOUR_IDENTITY, { while: allOf(isHero(), DEEP) }),
    gets("def", 1, YOUR_IDENTITY, { while: allOf(isHero(), DEEP) }),
  ),

  // Arrogance: "Forced Interrupt: When Namor is targeted by another friendly character's Action, discard 1 card from
  // your hand." Game PR #1204's `on.targeted` (issue #1177), whose doc names this exact shape: `byTiming: "action"`,
  // `byOther` (performed by a character other than Namor; his own events are performed by him, RRG 1.8 "You, Your",
  // p. 49) and `byFriendly` (a player's character). Scope settled 2026-12-04 (rules expert, RRG p. 42-43): any Action
  // performed by another friendly character (allies' Actions, another player's identity, events and upgrades), not
  // supports, never a basic power. On the hero face, so hero form only. The player picks the card
  // (`discardFromHand`, as Spiritual Meditation 15019, "Choose and discard 1 card from your hand").
  "x.namor-ody.01a.arrogance": forcedInterrupt(
    on.targeted("self", { byTiming: "action", byOther: true, byFriendly: true }),
    discardFromHand(1, you),
  ),

  // "Deep: Namor McKenzie gets +2 REC." Modeled on Down Time (05033, "Your alter-ego gets +2 REC"): `gets("rec")` on
  // the identity, in alter-ego form (the card names the alter ego), while Deep is active.
  "x.namor-ody.01b.namor-mckenzie-constant": constant(
    gets("rec", 2, YOUR_IDENTITY, { while: allOf(inForm("alterEgo"), DEEP) }),
  ),

  // Symbol of Royalty: "Setup: Search your deck and discard pile for Neptune's Trident and add it to your hand.
  // (Shuffle.)" Modeled on Cable's Soldier X (40001b, "Setup: Search your deck and discard pile for a player side
  // scheme ... (Shuffle.)"): one pool of deck and discard pile, then the shuffle; here the card goes to the hand (Black
  // Panther's Foresight, 01040b).
  "x.namor-ody.01b.symbol-of-royalty": setup(
    chooseCards("found", zone(["deck", "discard"], you, { filter: query([], { name: "Neptune's Trident" }) }), {
      min: 1,
      max: 1,
    }),
    moveCards(cards(chosen("found")), "hand"),
    shuffleDeck(),
  ),

  // =========================================================================
  // 02 Atlantean Skin (event)
  // =========================================================================

  // "Hero Action: Give your hero a tough status card." Modeled on Invulnerability (06021). Its Deep line, "Deep: Draw
  // 1 card.", resolves with it when the event is played (see the header).
  "x.namor-ody.02.atlantean-skin-action": heroAction(giveTough(yourIdentity), ifThen(DEEP, draw(1))),
  "x.namor-ody.02.atlantean-skin-constant": partOf("x.namor-ody.02.atlantean-skin-action"),

  // =========================================================================
  // 03 Furious Strike (event)
  // =========================================================================

  // "Hero Action (attack): Deal 7 damage to an enemy." Modeled on Swinging Web Kick (01005, `attackAnEnemy`). Its
  // Deep line, "Deep: Ready Namor.", resolves with it (Furious Strike is played in hero form, so Namor is the hero).
  "x.namor-ody.03.furious-strike-action": heroAction(
    { label: "attack" },
    attackAnEnemy(7),
    ifThen(DEEP, ready(yourIdentity)),
  ),
  "x.namor-ody.03.furious-strike-constant": partOf("x.namor-ody.03.furious-strike-action"),

  // =========================================================================
  // 04 Imperius Rex! (event)
  // =========================================================================

  // "Hero Interrupt: When you use a basic power, choose to either deal 1 damage to an enemy or remove 1 threat from a
  // scheme. Then, look at the top 2 cards of your deck. Add one to your hand and discard the other." Modeled on Rapid
  // Growth (13005, "Hero Interrupt: When you use a basic power": `on.basicPowerUsing(YOUR_IDENTITY)`, any of THW, ATK
  // or DEF), Metro P.D. (32171b) for the choice, and Tony Stark A.I. (29011) for the look; the two looked-at cards are
  // held in one slot so the discard is the other one even with a single card left (Heimdall's look, 06020): with one
  // card it goes to hand and nothing is discarded, and a deck the kept card empties resets (RRG 1.8 "Player Deck",
  // p. 33) without its new top card being discarded.
  // "Then" is `andThen` (RRG 1.8 "Then", p. 44).
  "x.namor-ody.04.imperius-rex-interrupt": heroInterrupt(
    on.basicPowerUsing(YOUR_IDENTITY),
    chooseOne(
      option("Deal 1 damage to an enemy", damageAnEnemy(1)),
      option("Remove 1 threat from a scheme", removeThreatFromAScheme(1)),
    ),
    andThen(
      selectCards("looked", topOfDeck(2)),
      chooseCards("kept", cards(chosen("looked")), { min: 1, max: 1 }),
      moveCards(cards(chosen("kept")), "hand"),
      moveCards(cards(chosen("looked"), { excludeSlots: ["kept"] }), "discard"),
    ),
  ),

  // =========================================================================
  // 05 Royal Authority (event)
  // =========================================================================

  // "Hero Action (thwart): Remove 3 threat from a scheme." Modeled on Sneak By (05004, the same text). Its Deep line, "Deep: Remove 2 threat from a scheme.", resolves with
  // it, a removal that is not a thwart on a scheme chosen on its own (Metro P.D. 32171b).
  "x.namor-ody.05.royal-authority-action": heroAction(
    { label: "thwart" },
    thwartAScheme(3),
    ifThen(DEEP, removeThreatFromAScheme(2, "deepScheme")),
  ),
  "x.namor-ody.05.royal-authority-constant": partOf("x.namor-ody.05.royal-authority-action"),

  // =========================================================================
  // 06 Wrath of the Sea (event)
  // =========================================================================

  // "Hero Action: Deal 10 damage to an enemy. (Deep: You may divide damage dealt by this card among enemies as you
  // choose.)" No "(attack)": plain damage (`damageAnEnemy`, the recipe's non-attack damage). With Deep, Wasp Sting's
  // (13006) "deal a total of 4 damage divided among enemies you choose" (`divide`), which also lets all 10 go to one
  // enemy, so "you may" stays the player's.
  "x.namor-ody.06.wrath-of-the-sea-action": heroAction(
    ifThen(DEEP, divide("damage", 10, query("enemy"), { chooser: you }), damageAnEnemy(10)),
  ),

  // =========================================================================
  // 07 Atlantis (support)
  // =========================================================================

  // "Your hero gets +1 hand size (Deep: +2 hand size instead)." Modeled on Helpful Bystander (64013, "Your hero gets +1
  // hand size": `YOUR_HERO`), the amount as "N (M instead if ...)" (`ifElse`).
  "x.namor-ody.07.atlantis-constant": constant(gets("handSize", ifElse(DEEP, 2, 1), YOUR_HERO)),

  // "Alter-Ego Action: Exhaust Atlantis → choose to either discard the top 4 cards from your deck or shuffle the
  // bottom-most 4 cards from your discard pile into your deck." The cost as Ankle Wings (God of Thunder 06008,
  // `exhaustThis`); the choice as Imperius Rex! (Metro P.D. 32171b); the discard as Black Cat (01002, `topOfDeck`);
  // the bottom-most 4 cards with game PR #1204's `zone(..., { bottom })` (issue #1176; engine `zone-bottom.test.ts`:
  // the oldest discards, fewer when the pile holds fewer) shuffled in as Atlantis in Peril's `deckShuffle`.
  "x.namor-ody.07.atlantis-action": alterEgoAction(
    { cost: exhaustThis },
    chooseOne(
      option("Discard the top 4 cards of your deck", moveCards(topOfDeck(4, you), "discard")),
      option(
        "Shuffle the bottom-most 4 cards of your discard pile into your deck",
        moveCards(zone("discard", you, { bottom: 4 }), "deckShuffle"),
      ),
    ),
  ),

  // =========================================================================
  // 08 Ankle Wings (upgrade)
  // =========================================================================

  // "If you control another copy of Ankle Wings, your hero gains the Aerial trait." Modeled on Thruster Boots (16039,
  // "gains the aerial trait") for the trait and Silk (27010) for "another" (`self: false`).
  "x.namor-ody.08.ankle-wings-constant": constant(
    gainsTrait(AERIAL, YOUR_HERO, {
      while: exists(query("upgrade", { name: "Ankle Wings", controller: "you", self: false })),
    }),
  ),

  // "Hero Resource: Exhaust Ankle Wings → generate a [energy] resource." Modeled on God of Thunder (06008).
  "x.namor-ody.08.ankle-wings-resource": heroResource({ energy: 1 }, { cost: exhaustThis }),

  // =========================================================================
  // 09 Neptune's Trident (upgrade)
  // =========================================================================

  // "Restricted." is data. "Your hero gains retaliate 1." Modeled on Captain America's Shield (03009) as Prewind Stance
  // (night-thrasher-dh 11): the retaliate holds in hero form only.
  "x.namor-ody.09.neptunes-trident-constant": constant(
    gainsKeyword({ name: "retaliate", value: 1 }, YOUR_IDENTITY, { while: isHero() }),
  ),

  // "Hero Response: After you pay for an event using a [energy] resource, discard the top card of your deck. If it is
  // a Namor card, add it to your hand." Game PR #1204's `after.youPaidFor(query("event"), { using: "energy" })`
  // (issue #1175; engine `card-paid-for.test.ts`): after the costs are paid and before the event resolves, so the
  // discard can switch Deep on for that event; a [wild] counts, an overpaid [energy] or a cost of 0 does not. The
  // discard and its check as Abomination (10026, "discard the top card of your deck. If ...": the card bound, then
  // read in the discard pile, `refMatches(..., { anywhere: true })`). "A Namor card" is a card of Namor's
  // identity-specific set (RRG 1.8 "Identity-Specific Card", p. 23), as Miles Morales's "Spider-Man card" (27030b,
  // `ofIdentitySetTitled`).
  "x.namor-ody.09.neptunes-trident-response": heroResponse(
    after.youPaidFor(query("event"), { using: "energy" }),
    moveCards(topOfDeck(1, you), "discard", "milled"),
    ifThen(
      refMatches(chosen("milled"), query([], ofIdentitySetTitled("Namor")), { anywhere: true }),
      moveCards(cards(chosen("milled")), "hand"),
    ),
  ),

  // =========================================================================
  // Nemesis set: 10 Atlantis Attacks, 11 Attuma, 12 Atlantean Traitor, 13 Incited Conflict
  // =========================================================================

  // "When Revealed: If the Namor McKenzie player has 15 or fewer remaining cards in their deck, place 3 additional
  // threat here." (N4 erratum.) Modeled on Grow Invulnerable (52036, "place 1 additional threat here") for the
  // threat, and X-Mansion (32049, `playersWhere`) for "the [alter-ego] player", whoever revealed the card.
  "x.namor-ody.10.when-revealed": whenRevealed(
    forEachPlayer(NAMOR_PLAYER, ifThen(valueAtMost(deckCountOf(thatPlayer), 15), placeThreat(3, self))),
  ),

  // "When Revealed: Discard the top 5 cards of your deck." (N5 erratum.) Modeled on Black Cat (01002, "discard the
  // top 2 cards of your deck").
  "x.namor-ody.11.when-revealed": whenRevealed(moveCards(topOfDeck(5, you), "discard")),
  // "[star] Forced Response: After Attuma attacks you, discard cards from the top of your deck equal to damage
  // dealt." Modeled on Bulldozer's Helmet (07049, "After Bulldozer attacks you, discard 1 card from the top of your
  // deck for each point of damage dealt by this attack"). The [star] is the author's marker for his "2★ ATK" (N7).
  // `attackDamageDealt` is read after the whole attack, for the attacked player only (`againstYou`): an ally's
  // defense counts the damage dealt to the ally, a defense that leaves 0 discards nothing, and damage a tough status
  // card prevents still counts as dealt (the SDK's reading, RRG 1.8 "Damage", p. 14, as Bulldozer's Helmet; open
  // question for the owner, 2026-12-04).
  "x.namor-ody.11.attuma-forced-response": forcedResponse(
    on.enemyAttacks("self", { againstYou: true }),
    moveCards(topOfDeck(attackDamageDealt, you), "discard"),
  ),
  // "[star] Boost: Discard cards from the top of your deck equal to cards in your hand." Modeled on Tempo (40181,
  // "discard cards from the top of your deck equal to twice the number of cards in your hand").
  "x.namor-ody.11.boost": boost(
    selectCards("milled", zone("deck", you, { top: handCountOf(you) })),
    moveCards(cards(chosen("milled")), "discard"),
  ),

  // "When Revealed: Discard the top 3 cards of your deck." Black Cat (01002), as Attuma.
  "x.namor-ody.12.when-revealed": whenRevealed(moveCards(topOfDeck(3, you), "discard")),
  // "[star] Boost: Discard the top 3 cards of your deck." Black Cat (01002).
  "x.namor-ody.12.boost": boost(moveCards(topOfDeck(3, you), "discard")),

  // "When Revealed: Either pay the resource cost of the ally you control with the highest remaining hit points or
  // discard it. If no ally was discarded this way, this card gains surge." Modeled on A.I.M. Abductor (50080, "the
  // ally you control with the most remaining hit points"; ties: the first player picks, RRG 1.8 "First Player",
  // p. 19), Switching Sides (56158, "spend resources equal to that ally's cost", its `STEAL`: `spendResources` with
  // `times`, then `made`, and a cost of 0 asked as a plain choice) and Psychological Manipulation (50142, surge with
  // no ally). "Either pay ... or discard it": the spend is offered when it can be paid and may be declined; an
  // unpaid spend (declined, or more than the player can pay) discards the ally (`ifThen(not(made(...)))`, the
  // `spendResources` doc's "either spend ... or ..." shape). A cost of 0 takes nothing (RRG 1.8 "Cost", p. 13), so
  // keeping that ally is a plain option.
  // "If no ally was discarded this way" reads what this card's discard did, not where the ally is afterward (review
  // 4806040158): a paid cost discards nothing, so the card surges even if the ally left play some other way meanwhile
  // (a nested ability during the payment); and the discard happens only to an ally still in play (RRG 1.8 "In Play and
  // Out of Play", p. 23), so an ally already gone is not discarded this way either: surge. "Discarded this way" is
  // `discard(..., { bind: "gone" })`, which binds only the cards that discard put in a discard pile (SDK
  // `discardFromPlay.bind`; RRG 1.8 "Discard", p. 16, and "Replacement Effect", p. 37: an ally an "instead" sends
  // elsewhere, or one that could not leave play, is not one), counted as `gone.count` (abilityTest "13 Incited
  // Conflict: Front Organization replaces the ally's discard ...": Front Organization, 50028, replaces it, so the card
  // surges; and "... a minion controlled as an ally (Mind Control) ...": no surge).
  "x.namor-ody.13.when-revealed": whenRevealed(
    ifThen(
      exists(ALLY_YOU_CONTROL),
      [
        bindTargets("mostHp", superlative("highest", each(ALLY_YOU_CONTROL), remainingHpOf(chosen("candidate")))),
        chooseTarget("ally", { inSlot: "mostHp" }, { chooser: firstPlayer }),
        ifThen(
          valueAtMost(printedCostOf(chosen("ally")), 0),
          chooseOne(option("Pay its resource cost (0)", surge()), option("Discard it", DISCARD_THE_ALLY)),
          [
            spendResources({ generic: 1 }, "paid", you, { times: printedCostOf(chosen("ally")) }),
            ifThen(not(made("paid")), DISCARD_THE_ALLY, surge()),
          ],
        ),
      ],
      surge(),
    ),
  ),
  // "[star] Boost: Discard the top 3 cards of your deck." Black Cat (01002).
  "x.namor-ody.13.boost": boost(moveCards(topOfDeck(3, you), "discard")),

  // =========================================================================
  // 14b Atlantis in Peril (obligation)
  // =========================================================================

  // "Give to the Namor McKenzie player. You may flip to alter-ego form. Choose: • Exhaust Namor McKenzie → remove
  // Atlantis in Peril from the game. • Shuffle your discard pile into your deck. Deal an encounter card to you. Discard
  // this obligation." The base game's obligation shape (core `obligation`, the SDK's `packObligation`), the shuffle as
  // Ticket to the Multiverse (27008, "shuffle your discard pile into your deck") and the deal as `dealEncounterCard`
  // (Martial Law 04165, "Deal yourself an encounter card").
  "x.namor-ody.14b.obligation": packObligation("Namor McKenzie", {
    label: "Shuffle your discard pile into your deck, deal an encounter card to you, discard this obligation",
    effects: [moveCards(zone("discard", you), "deckShuffle"), dealEncounterCard(you)],
  }),

  // =========================================================================
  // 15 The Deep (support, reference card)
  // =========================================================================

  // "Permanent. Setup." are data. "Deep abilities are active only while there are 15 or fewer cards in your deck. (A
  // Deep ability on an identity, upgrade or support is a constant ability. On an event, also resolve it when you play
  // that event.)" The keyword's definition: each Deep ability carries the condition in its own script (`DEEP`, see
  // the header), so this text has no effect of its own. Modeled on Nathan Summers (40001b), a printed rule with no
  // effect of its own (`coveredByEngineRule`, kept so coverage stays exact).
  "x.namor-ody.15.the-deep-constant": coveredByEngineRule(),
});
