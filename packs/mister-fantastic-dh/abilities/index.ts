/**
 * Mister Fantastic (by DesignHacker; Hitch template): every ability of the pack, each modeled on the base-game card
 * named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text
 * does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (M1-M4, cited below).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Uses, Restricted, Incite, Surge), "Play under any player's control"
 * (`playRestrictions.anyPlayerControl`, as Electrostatic Armor 10031) and Projection's "Attach to your identity card"
 * (`attachesTo`, as Frozen in Time 11016) are card data, not scripts.
 *
 * Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR quincarter/marvel-champions-digital-game#1204) for
 * Flexibility's triggers (`on.cardSpentFromHand`, `on.cardDiscardedFromHand` with `how: "handSize"`, game #1176).
 * H.E.R.B.I.E.'s second Action caps X at the cards left in your deck: Quin's custom ruling (README), not rules as
 * written.
 */
import {
  action,
  after,
  allOf,
  alterEgoAction,
  anAttackableEnemy,
  andThen,
  ANY_NUMBER,
  attachCard,
  attack,
  attackAnEnemy,
  boost,
  cards,
  changeForm,
  chooseCards,
  chooseNumber,
  chooseOne,
  chooseOneBy,
  choosePlayer,
  chooseTarget,
  chosen,
  chosenPlayer,
  confuse,
  constant,
  dealDamage,
  dealIndirectDamage,
  deckCountOf,
  definePackAbilities,
  discardFromHand,
  discardThis,
  draw,
  each,
  eachPlayer,
  eventTarget,
  exhaust,
  exhaustThis,
  exists,
  forEachPlayer,
  generatesAmount,
  gets,
  handCountOf,
  heal,
  heroAction,
  heroInterrupt,
  heroResponse,
  ifElse,
  ifThen,
  inForm,
  interrupt,
  isHero,
  modifyAttack,
  modifyStat,
  moveCards,
  on,
  oncePerPhase,
  oncePerRound,
  option,
  payingFor,
  placeThreat,
  playersWhere,
  preventDamage,
  query,
  ready,
  reduceNextCardCost,
  remainingHpOf,
  removeCounter,
  removeThreat,
  repeatTimes,
  resource,
  response,
  self,
  shuffleDeck,
  sum,
  surge,
  thatPlayer,
  theMainScheme,
  theVillain,
  thwartAScheme,
  titled,
  totalStatOf,
  valueAtLeast,
  valueAtMost,
  valueEquals,
  varOf,
  when,
  whenRevealed,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
  zone,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<NonNullable<Parameters<typeof query>[1]>["trait"]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const TECH = trait("Tech");
const SUPERPOWER = trait("Superpower");

/** "A Mister Fantastic card": a card of your identity's set (Visit Valhalla 25009, Serval Industries 14007). */
const MISTER_FANTASTIC_CARD = { identitySetOf: you };

/** "If you have no cards remaining in your hand." */
const handIsEmpty = valueAtMost(handCountOf(you), 0);

export default definePackAbilities({
  // =========================================================================
  // 01a Mister Fantastic / 01b Reed Richards
  // =========================================================================

  // Flexibility: "Response: After you spend a Superpower card as a resource or discard it from your hand without being
  // played, return it to your hand. (Limit once per phase.)" The game's own engine-only example for #1176
  // (`engine-only.card-spent-from-hand`, packages/cards/src/dsl/engine-only-features.ts, PR #1204): a card you spend
  // from hand to pay (`cardSpentFromHand`), or one discarded from your hand by an effect, a cost or the end-of-phase
  // discard down to hand size (`cardDiscardedFromHand` how effect/cost/handSize; any card's effect, the encounter
  // deck's included: "discard it from your hand"). `yours`: your own hand only. The limit as Super Speed (14001a).
  // "It" is the event's card, back from the discard pile (`moveCards(cards(eventTarget), "hand")`).
  "x.mister-fantastic-dh.01a.flexibility": response(
    on.either(
      on.cardSpentFromHand({ card: query([], { trait: SUPERPOWER }), yours: true }),
      on.cardDiscardedFromHand({
        card: query([], { trait: SUPERPOWER }),
        yours: true,
        how: ["effect", "cost", "handSize"],
      }),
    ),
    { limit: oncePerPhase },
    moveCards(cards(eventTarget), "hand"),
  ),

  // Great Minds: "Resource: Exhaust Reed Richards → generate a [mental] resource ([mental] [mental] resources instead if
  // Sue Storm is in play). If you paid for a Tech card using resources from this ability, ready Reed Richards. (Limit
  // once per round.)" Modeled on Pietro Maximoff's Superpowered Siblings (14001b) for "instead if [character] is in
  // play"; Alien Physiology (56036) for the amount and `payingFor`; Scientist (01001b) for the limit. M1: Sue Storm is
  // the Invisible Woman ally (subtitle Sue Storm), whoever controls it, or the Invisible Woman identity in alter-ego
  // form, not in hero form, so `titled`, which reads an ally's title or subtitle and an identity's faceup side only
  // (RRG 1.8 "Identity", p. 23; "Subtitle", p. 41). Invisible Woman's reciprocal Great Minds reads "Reed Richards" the
  // same way (`x.invisible-woman-dh.01b`). The engine matches a title exactly, so card 02's subtitle is stored in title
  // case ("Sue Storm"; the picture prints it in capitals) (abilityTest "01b Great Minds: ... Sue Storm ...", and
  // "01b Great Minds: p2's Invisible Woman identity ... (fixture pack)", which seats that identity in each form).
  "x.mister-fantastic-dh.01b.great-minds": resource(
    generatesAmount("mental", ifElse(exists(titled("Sue Storm")), 2, 1)),
    { cost: exhaustThis, limit: oncePerRound },
    ifThen(payingFor(query([], { trait: TECH })), ready(yourIdentity)),
  ),

  // =========================================================================
  // 02 Invisible Woman (ally)
  // =========================================================================

  // "Response: After Invisible Woman enters play, ready your identity." Modeled on Lady Sif (06002): "After Lady Sif
  // enters play, ready Thor."
  "x.mister-fantastic-dh.02.invisible-woman-response": response(after.entersPlay("self"), ready(yourIdentity)),

  // =========================================================================
  // 03 H.E.R.B.I.E. (support)
  // =========================================================================

  // "Action: Exhaust H.E.R.B.I.E. → discard X cards from your hand, then draw X cards." X is the number of cards the
  // player chooses to discard. Modeled on Manipulated Timestream (11027) for discarding chosen hand cards with a count
  // bound, and Gwenpool's That's Not Fair (`x.gwenpool-ptt.01b`, after Shield Toss 03006) for "draw X" from it. Not
  // offered with an empty hand. "Then": the draw needs the discard to have resolved (`andThen`).
  "x.mister-fantastic-dh.03.h-e-r-b-i-e-action": action(
    { cost: exhaustThis, while: valueAtLeast(handCountOf(you), 1) },
    chooseCards("dumped", zone("hand", you), { min: 1, max: ANY_NUMBER }),
    moveCards(cards(chosen("dumped")), "discard", "dumped"),
    andThen(draw(varOf("dumped.count"))),
  ),

  // "Action: Exhaust then discard H.E.R.B.I.E. → draw X cards, then discard X cards from your hand." The card prints no
  // bound for X; it is at most the cards left in your deck when the ability is initiated: Quin's custom ruling
  // (2026-12-04, README), not rules as written, so the draw never runs the deck out.
  // Modeled on Beat Cop (10029) for "exhaust and discard [this] →" and Break a Leg (39009) for the chosen number.
  // "Then": the discard needs the draw to have resolved (`andThen`).
  "x.mister-fantastic-dh.03.h-e-r-b-i-e-action-2": action(
    { cost: [exhaustThis, discardThis], while: valueAtLeast(deckCountOf(you), 1) },
    chooseNumber("x", deckCountOf(you), { min: 1 }),
    draw(varOf("x.amount")),
    andThen(discardFromHand(varOf("x.amount"))),
  ),

  // =========================================================================
  // 04 Baxter Building (support)
  // =========================================================================

  // "Alter-Ego Action: Exhaust Baxter Building → heal 2 damage from an identity." Modeled on First Aid (01086) for the
  // chosen target, Aunt May (01006) for the exhausted support; any player's identity.
  "x.mister-fantastic-dh.04.baxter-building-action": alterEgoAction(
    { cost: exhaustThis },
    chooseTarget("identity", query("identity")),
    heal(2, chosen("identity")),
  ),
  // "Hero Action: Exhaust Baxter Building → search the top 4 cards of your deck for a Mister Fantastic card, then add it
  // to your hand (top 8 instead if your hero has 10 or more hit points remaining)." Modeled on Jessica Drew's Apartment
  // (04034). The searched deck is shuffled afterwards, found or not (RRG 1.8 "Search", p. 39; "To Me, My X-Men!"
  // 36020 shuffles with no printed shuffle).
  "x.mister-fantastic-dh.04.baxter-building-action-2": heroAction(
    { cost: exhaustThis },
    chooseCards(
      "found",
      zone("deck", you, {
        top: ifElse(valueAtLeast(remainingHpOf(yourIdentity), 10), 8, 4),
        filter: MISTER_FANTASTIC_CARD,
      }),
      { min: 0, max: 1 },
    ),
    moveCards(cards(chosen("found")), "hand"),
    shuffleDeck(),
  ),

  // =========================================================================
  // 05 Fantasticar (support)
  // =========================================================================

  // "Mister Fantastic gets +1 hand size." Modeled on Helpful Bystander (64013); the card names the hero, so hero form
  // only.
  "x.mister-fantastic-dh.05.fantasticar-constant": constant(gets("handSize", 1, YOUR_IDENTITY, { while: isHero() })),
  // "Hero Action: Exhaust Fantasticar → choose a player in hero form. Reduce the cost of the next event card that player
  // plays this phase by 1." Modeled on Helicarrier (01092); the eligible players as `choosePlayerWithEngaged` narrows
  // them (`among: playersWhere(...)`), the event filter as Recruitment Drive (59023)'s ally filter.
  "x.mister-fantastic-dh.05.fantasticar-action": heroAction(
    { cost: exhaustThis },
    choosePlayer("player", you, { among: playersWhere(isHero(thatPlayer)) }),
    reduceNextCardCost(chosenPlayer("player"), 1, "phase", query("event")),
  ),

  // =========================================================================
  // 06 Unstable Uniform (upgrade)
  // =========================================================================

  // "Mister Fantastic gets +1 DEF." Modeled on Armored Vest (01064); the card names the hero, so hero form only.
  "x.mister-fantastic-dh.06.unstable-uniform-constant": constant(gets("def", 1, YOUR_IDENTITY, { while: isHero() })),
  // "Hero Response: After you defend against an attack, return the bottommost Mister Fantastic card from your discard
  // pile to your hand." Modeled on Electrostatic Armor (10031) for "after you defend against an attack" and
  // Conditioning Room (18008) for "the bottommost ... from your discard pile to your hand".
  "x.mister-fantastic-dh.06.unstable-uniform-response": heroResponse(
    after.defends(YOUR_HERO),
    moveCards(zone("discard", you, { filter: MISTER_FANTASTIC_CARD, bottommostOnly: true }), "hand"),
  ),

  // =========================================================================
  // 07 Fantasti-Flare (upgrade; Uses (4 flare counters) is data)
  // =========================================================================

  // "Action: Exhaust Fantasti-Flare and remove one flare counter from it → choose a player. Reduce the cost of the next
  // ally that player plays this phase by 1." Modeled on Helicarrier (01092) and Recruitment Drive (59023) for the ally
  // filter; the counter cost as Web-Shooter (01008).
  "x.mister-fantastic-dh.07.fantasti-flare-action": action(
    { cost: [exhaustThis, removeCounter("flare")] },
    choosePlayer("player"),
    reduceNextCardCost(chosenPlayer("player"), 1, "phase", query("ally")),
  ),

  // =========================================================================
  // 08 Neutralizer (upgrade; play under any player's control, Restricted, Uses (2 charge counters) are data)
  // =========================================================================

  // "Hero Interrupt: When you make a basic attack, exhaust Neutralizer and remove one charge counter from it → you get
  // +3 ATK for that attack. That attack gains overkill." Modeled on Made of Rage (32007): "When you make a basic attack,
  // discard a tough status card from your hero → you get +6 ATK for that attack. That attack gains overkill." "You" is
  // the player who controls Neutralizer.
  "x.mister-fantastic-dh.08.neutralizer-interrupt": heroInterrupt(
    when.attacks(YOUR_IDENTITY, { basic: true }),
    { cost: [exhaustThis, removeCounter("charge")] },
    modifyStat("atk", 3, yourIdentity, "endOfAttack"),
    modifyAttack({ overkill: true }),
  ),

  // =========================================================================
  // 09 Stretched Thin (event)
  // =========================================================================

  // "Hero Action (thwart): Remove 2 threat from a scheme. Then, if you have no cards remaining in your hand, remove 1
  // threat from each scheme in play." Modeled on Sneak By (05004) for the thwart and Infiltrate
  // (`x.invisible-woman-dh.09`, after Hive Mind 12004) for "each scheme"; "Then, if" is `andThen(ifThen(...))`
  // (docs/recipes.md, The Clockmaker).
  "x.mister-fantastic-dh.09.stretched-thin-action": heroAction(
    { label: "thwart" },
    thwartAScheme(2),
    andThen(ifThen(handIsEmpty, removeThreat(1, each(query("scheme"))))),
  ),

  // =========================================================================
  // 10 Big Reach (event)
  // =========================================================================

  // "Hero Action (attack): Deal 3 damage to the villain. Then, deal X damage to an enemy, where X is the number of
  // cards remaining in your hand." Modeled on Punch, Reverse Punch (64023): an attack with a second damage to a chosen
  // enemy (`anAttackableEnemy` then `dealDamage`); the hand is counted as the second damage resolves. The engine's
  // "(attack)" lifecycle (#1204 `resolve/attack-ability.ts`; RRG 1.8 "Attack (Player Ability Type)", p. 10; owner
  // ruling Q47) makes that `dealDamage` the same attack's damage (`fromAttack`), attacks the second enemy once, and
  // finishes the attack (retaliate, "after you attack") after the ability: no grouped-attack primitive is needed. A
  // villain skipped for guard stops the text after "Then" (RRG 1.8 "'Then'", p. 44; #1204 `attackTargetSkipped`,
  // `preThenUnresolved`).
  "x.mister-fantastic-dh.10.big-reach-action": heroAction(
    { label: "attack" },
    attack(3, theVillain),
    andThen(anAttackableEnemy("second"), dealDamage(handCountOf(you), chosen("second"))),
  ),

  // =========================================================================
  // 11 Slippery (event)
  // =========================================================================

  // "Interrupt: When you would take any amount of damage, prevent 2 of that damage and draw 2 cards." Modeled on Wiggle
  // Room (05005), which is a Hero Interrupt (defense); this one is neither, so it works in either form.
  "x.mister-fantastic-dh.11.slippery-interrupt": interrupt(when.damage(YOUR_IDENTITY), preventDamage(2), draw(2)),

  // =========================================================================
  // 12 Mental Gymnastics (event, cost X: `specialCost: "X"`)
  // =========================================================================

  // "Hero Action (attack): Deal 2 + X damage to an enemy. Then, if you have no cards remaining in your hand, confuse
  // that enemy." X is the play's bound var for the printed "X" cost, as Speed Cyclone (14006); the attack as Haymaker
  // (01087).
  "x.mister-fantastic-dh.12.mental-gymnastics-action": heroAction(
    { label: "attack" },
    attackAnEnemy(sum(2, varOf("x")), { slot: "enemy" }),
    andThen(ifThen(handIsEmpty, confuse(chosen("enemy")))),
  ),

  // =========================================================================
  // 13 Wizard (nemesis minion)
  // =========================================================================

  // "Each hero gets -1 THW." Modeled on Prepared Defenses (40195b), "Each hero gets +1 DEF".
  "x.mister-fantastic-dh.13.wizard-constant": constant(gets("thw", -1, query("hero"))),

  // =========================================================================
  // 14 Hubris (nemesis side scheme)
  // =========================================================================

  // "When Revealed: Place X additional threat here, where X is the combined THW of all heroes." Modeled on Sandstorm
  // (27069), "place X threat here"; the sum as Mass Attack (21016)'s `totalStatOf`.
  "x.mister-fantastic-dh.14.when-revealed": whenRevealed(
    placeThreat(totalStatOf(each(query("hero")), "thw"), self),
  ),

  // =========================================================================
  // 15 Projection (nemesis attachment; Incite 1, Surge, attach to your identity are data)
  // =========================================================================

  // "[star] Boost: Attach to your identity card." Modeled on Frozen in Time (11016).
  "x.mister-fantastic-dh.15.boost": boost(attachCard(self, yourIdentity)),

  // =========================================================================
  // 16 Execution (nemesis treachery)
  // =========================================================================

  // "When Revealed: Discard each Projection attachment in play. For each attachment discarded this way, each player must
  // choose to either discard 2 cards from their hand or take 2 indirect damage. If no Projection attachments were
  // discarded this way, shuffle Execution back into the encounter deck and this card gains surge." Modeled on Laser
  // Strike (23031) for the discard count and surge, Avalanche (14026) for each player's choice, All-Points Bulletin
  // (50003) for "for each", Shapeshifter Surprise (32083) for shuffling itself away as it resolves. The hand option is
  // barred only with an empty hand (RRG 1.8, p. 12: an encounter card's option is barred only if a needed target is
  // missing; v1.6's "most fully resolve" rule is gone), so 1 card in hand may be discarded (abilityTest "16 Execution").
  "x.mister-fantastic-dh.16.when-revealed": whenRevealed(
    moveCards(cards(each(query("attachment", { name: "Projection" }))), "discard", "projections"),
    repeatTimes(
      varOf("projections.count"),
      forEachPlayer(
        eachPlayer,
        chooseOneBy(
          thatPlayer,
          option(
            "Discard 2 cards from your hand",
            { when: valueAtLeast(handCountOf(thatPlayer), 1) },
            discardFromHand(2, thatPlayer),
          ),
          option("Take 2 indirect damage", dealIndirectDamage(thatPlayer, 2)),
        ),
      ),
    ),
    ifThen(valueEquals(varOf("projections.count"), 0), moveCards(cards(self), "encounterDeckShuffle")),
    ifThen(valueEquals(varOf("projections.count"), 0), surge()),
  ),

  // =========================================================================
  // 17b Ben's Cure (obligation)
  // =========================================================================

  // "Give to the Reed Richards player. You may flip to alter-ego form. Choose: • Exhaust Reed Richards and discard a card
  // with a printed [mental] resource → remove Ben's Cure from the game. • Take 1 damage and place 1 threat on the main
  // scheme → discard this obligation." Modeled on Affairs of State (01155) and the base game's obligation shape, written
  // out as Family Time (`x.invisible-woman-dh.18b`) because the first option has two costs. M4: the first option needs
  // Reed Richards, so only after flipping (and only with a [mental] card in hand).
  "x.mister-fantastic-dh.17b.obligation": whenRevealed(
    chooseOne(
      option("Flip to alter-ego form", { when: inForm("hero") }, changeForm(you, "alterEgo")),
      option("Stay in hero form", { when: inForm("hero") }),
    ),
    chooseOne(
      option(
        "Exhaust Reed Richards and discard a card with a printed [mental] resource → remove Ben's Cure from the game",
        {
          when: allOf(
            exists(query("alterEgo", { controller: "you", exhausted: false })),
            valueAtLeast(handCountOf(you, query([], { printedResource: "mental" })), 1),
          ),
        },
        exhaust(yourIdentity),
        discardFromHand(1, you, { filter: query([], { printedResource: "mental" }) }),
        moveCards(cards(self), "removedFromGame"),
      ),
      option(
        "Take 1 damage and place 1 threat on the main scheme → discard this obligation",
        dealDamage(1, yourIdentity),
        placeThreat(1, theMainScheme),
        moveCards(cards(self), "discard"),
      ),
    ),
  ),
});
