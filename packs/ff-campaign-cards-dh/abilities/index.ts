/**
 * FF Campaign: campaign cards (by DesignHacker; Hitch template): every ability of the pack, each modeled on the
 * base-game card named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings
 * for what the text does not override. Our rules review is the hand-off's `_handoff/RULINGS_REVIEW.md` (K1, K2, K5, K6,
 * K8, K9, K10 apply to these cards); the project owner's approved scenario rulings of 2026-12-04 (#2 Namor's defeat,
 * #9 who controls a flipped obligation, #10 the Cosmic Control Rod) are cited where they apply.
 *
 * These are cards 30-40 of DesignHacker's FF campaign set, the ones the campaign hands to the players (cards 01-29
 * ship in `ff-player-cards-dh`). Ability ids are `<card code>.<slug>`.
 *
 * The four double-sided obligations (36a-39a) are never shuffled into a deck: the campaign puts each into play in the
 * villain's area (booklet p. 10, game #1198, `putIntoPlay(..., { villainArea: true })`), where no player controls it
 * and "any player" may resolve it: its Actions are any player's, "you" being who uses it, and its optional responses
 * carry `triggerableBy: eachPlayer`. Each flips to its player-card face under the player who flipped it (ruling #9).
 *
 * Every ability is scripted (mod SDK 1.4.0, with game issues #1229, #1230 and #1231 from game PR #1232).
 */
import {
  addCounters,
  allOf,
  alterEgoResponse,
  attachCard,
  cards,
  chooseCards,
  chooseOne,
  choosePlayer,
  chooseTarget,
  chosen,
  chosenPlayer,
  constant,
  countersOn,
  countOf,
  dealtEncounterCards,
  dealtEncounterCount,
  defeatedWithoutThreat,
  defeatedWithExcessDamage,
  defeatExcessDamage,
  defeatingPlayer,
  definePackAbilities,
  discardThis,
  draw,
  engage,
  eventPlayer,
  exhaustThis,
  exhaustYourHero,
  exists,
  firstPlayerAction,
  flipCard,
  forcedResponse,
  gainsKeyword,
  giveBoostCard,
  heroResponse,
  inCampaign,
  inMode,
  interrupt,
  modifyStat,
  modifyStatOf,
  moveCards,
  moveCardsInto,
  nextAfter,
  not,
  on,
  option,
  perHero,
  query,
  ready,
  removeThreat,
  resource,
  self,
  statOf,
  theVillain,
  totalPrintedCost,
  each,
  eachPlayer,
  eventPaidAmount,
  reduceDamageTakenFrom,
  statCannotExceed,
  valueAtLeast,
  varOf,
  when,
  whenDefeated,
  action,
  applyRuleUntil,
  you,
  yourIdentity,
  zone,
  zoneCountOf,
  ifThen,
  ANY_NUMBER,
} from "@mc/mod-sdk";

const PREFIX = "x.ff-campaign-cards-dh";

// =========================================================================
// Moloids (30-33): "Setup." is data (the `setup` keyword, K5).
// =========================================================================

/**
 * "Resource: Discard [this card] → generate a [wild] resource (generate [X] [wild] resources instead if paying for an
 * [aspect] or Determination (purple) card.)". Modeled on Alien Physiology (56036): "generate a [wild] resource ([wild]
 * [wild] resources instead if paying for a Hulkling card)", whose `generatesAmount(..., ifElse(payingFor(...)))` reads
 * one resource type, and this card's "instead" gives two different ones ([X] and [wild]). So the card has two resource
 * abilities with the one cost (`discardThis`, Franklin's own "Discard ... → generate" below): the plain [wild], and the
 * [X][wild] usable only while paying for a card of the two aspects (`generatesFor`, Black Widow's Gauntlet 08007 /
 * the SDK's `engine-only.generates-for-aspect`, which names Determination as `"pool"`; the two aspects as Finesse's
 * `anyAspect`, 04033). Discarding the card
 * for one ends the other.
 */
const moloid = (code: string, slug: string, aspect: string, extra: "physical" | "mental" | "energy") => ({
  [`${PREFIX}.${code}.${slug}-resource`]: resource({ wild: 1 }, { cost: discardThis }),
  [`${PREFIX}.${code}.${slug}-resource-${aspect}`]: resource(
    { [extra]: 1, wild: 1 },
    { cost: discardThis, generatesFor: query([], { anyAspect: [aspect, "pool"] }) },
  ),
});

/** A player other than the one using the card may be chosen: "choose a player" (Helicarrier 01092). */
const CHOSEN = chosenPlayer("player");

export default definePackAbilities({
  ...moloid("30", "korr", "aggression", "physical"),
  ...moloid("31", "mik", "justice", "mental"),
  ...moloid("32", "tong", "protection", "energy"),
  ...moloid("33", "turg", "leadership", "mental"),

  // =========================================================================
  // 34 Namor (ally)
  // =========================================================================

  // "[star] Namor's ATK cannot exceed 4." The SDK's own example of this card (`engine-only.stat-cannot-exceed`, game
  // issue #1229): `statCannotExceed({ self: true }, "atk", 4)`, a cap read after every modifier.
  [`${PREFIX}.34.namor-constant`]: constant(statCannotExceed({ self: true }, "atk", 4)),

  // "Hero Response: After Namor defeats an enemy, draw 1 card for each point of excess damage dealt." Any defeat Namor
  // directly causes counts, not only his attack's (owner ruling 2026-12-05, as Octopus Warrior's "defeats an ally" in
  // ff-namor-dh: the raw `characterDefeated` pattern with Namor as its source). The excess is the defeat's own
  // (`defeatExcessDamage`, Shifting Apparition `sm` 27091), the value overkill would spill (RRG 1.8 "Overkill", p. 31).
  // With no excess there is nothing to draw, so it is not offered (`defeatedWithExcessDamage`; the owner's 2026-12-05
  // ruling: an optional ability that cannot change the game state is not offered).
  [`${PREFIX}.34.namor-response`]: heroResponse(
    { on: "characterDefeated", targetIs: query("enemy"), sourceIs: { self: true } },
    { while: defeatedWithExcessDamage },
    draw(defeatExcessDamage),
  ),

  // "When Defeated: Shuffle Namor into the next player's deck." Modeled on Spot (31036) and Elektra's nemesis cards
  // (63029: `whenDefeated(moveCards(cards(self), "encounterDeckShuffle"))`), into another player's deck as Mysterio II
  // does (27085, `moveCardsInto(..., "deckShuffle", player)`), that player `nextAfter(you)` (The Crazy Gang 48033).
  // The booklet (scenario 2 setup) adds: "In standard mode, when he is defeated, place him on top of the next player's
  // discard pile." Approved scenario ruling #2 (2026-12-04): in a standard campaign the booklet's line applies, in
  // expert the card's. Outside a campaign the card's text applies.
  [`${PREFIX}.34.namor-when-defeated`]: whenDefeated(
    ifThen(
      allOf(inCampaign, inMode("standard")),
      moveCardsInto(cards(self), "discard", nextAfter(you)),
      moveCardsInto(cards(self), "deckShuffle", nextAfter(you)),
    ),
  ),

  // =========================================================================
  // 35 Cosmic Control Rod (upgrade): "Permanent. Setup." is data (K6). The campaign puts it into play under the first
  // player (approved scenario ruling #10).
  // =========================================================================

  // "First Player Action: Exhaust Cosmic Control Rod → choose one: • Remove 1 card in your discard pile from the game.
  // • Your hero gets +1 THW and +1 ATK until the end of the round. • Draw 1 card." Modeled on the Milano's First Player
  // Action (`gmw`, `firstPlayerOnly`) with Multi-Gun's (20008) "Exhaust → choose one" (`chooseOne`); the first option
  // as Incinerate's removal (ff-player-cards-dh 15, `"removedFromGame"`), offered only with a card in your discard
  // pile; the second as Moxie (12016, `modifyStat(..., yourIdentity, "endOfRound")`).
  [`${PREFIX}.35.cosmic-control-rod-action`]: firstPlayerAction(
    { cost: exhaustThis },
    chooseOne(
      option(
        "Remove 1 card in your discard pile from the game",
        { when: valueAtLeast(zoneCountOf("discard", you), 1) },
        chooseCards("removed", zone("discard", you), { min: 1, max: 1 }),
        moveCards(cards(chosen("removed")), "removedFromGame"),
      ),
      option(
        "Your hero gets +1 THW and +1 ATK until the end of the round",
        modifyStat("thw", 1, yourIdentity, "endOfRound"),
        modifyStat("atk", 1, yourIdentity, "endOfRound"),
      ),
      option("Draw 1 card", draw(1)),
    ),
  ),

  // =========================================================================
  // 36a Extinguish Fires (obligation) / 36b Omega Room (support). "Hinder 4[per_hero]. Permanent." is data (K1).
  // =========================================================================

  // "Action: Exhaust your identity → remove threat from here equal to your REC." Modeled on the SDK's own example of
  // this card (game #1198, `engine/src/obligation-in-villain-area.test.ts`: cost `exhaustIdentity`, `removeThreat` of
  // the identity's REC), any player's from the villain's area. Only an alter-ego has a REC (a hero form reads 0), so
  // the action is offered only while your REC is 1 or more (owner ruling 2026-12-05: an optional ability that could
  // not change the game state is not offered).
  [`${PREFIX}.36a.extinguish-fires-action`]: action(
    { cost: exhaustYourHero, while: valueAtLeast(statOf(yourIdentity, "rec"), 1) },
    removeThreat(statOf(yourIdentity, "rec"), self),
  ),
  // "When Defeated" on an obligation that holds threat: defeated when its last threat is removed, as a side scheme is
  // (the SDK's `engine-only.defeated-without-threat`, game #1198; K1: treat it as a scheme with threat).
  [`${PREFIX}.36a.extinguish-fires-constant`]: constant(defeatedWithoutThreat()),
  // "When Defeated: Flip this card." Modeled on game #1198's example (`flipCard(self, { controller:
  // defeatingPlayer })`): Omega Room goes to the player who removed the last threat (approved scenario ruling #9).
  [`${PREFIX}.36a.extinguish-fires-when-defeated`]: whenDefeated(flipCard(self, { controller: defeatingPlayer })),

  // "Permanent." is data. "Interrupt: When the villain activates against you while you have a facedown encounter card
  // in front of you, exhaust Omega Room → give a facedown encounter card to the villain as a facedown boost card for
  // this activation. Ready your identity." Modeled on The Omega Room environment of ff-annihilus-dh (23): Intelligence
  // (50051, `dealtEncounterCards`) and Master of Magnetism (32151, `giveBoostCard(theVillain, { card })`) at
  // Songbird's timing (50143, `when.enemyActivates`), its "while you have" a `while` on Star-Lord's count
  // (`dealtEncounterCount`). The engine gives a named boost card only from an out-of-play zone, so the card steps
  // through the encounter set-aside area first, as there. Then Ready your identity (Moxie's `yourIdentity`).
  [`${PREFIX}.36b.omega-room-interrupt`]: interrupt(
    when.enemyActivates(query("villain"), { againstYou: true }),
    { cost: exhaustThis, while: valueAtLeast(dealtEncounterCount(you), 1) },
    chooseCards("omega", dealtEncounterCards(you), { min: 1, max: 1 }),
    moveCards(cards(chosen("omega")), "encounterSetAside"),
    giveBoostCard(theVillain, { card: chosen("omega") }),
    ready(yourIdentity),
  ),

  // =========================================================================
  // 37a Find Invisible Components (obligation) / 37b Enhanced Equipment (upgrade)
  // =========================================================================

  // "Alter-Ego Response: After you spend X [mental] resources on an upgrade, place X item counters here." The SDK's
  // own example of this card (`engine-only.paid-amount-of`, game issue #1230): `on.youPaidFor(query("upgrade"),
  // { amountOf: "mental" })` and `eventPaidAmount("mental")`; a [wild] counts only when its player declares it
  // [mental] (RRG 1.8 "Wild Resource", p. 48). In the villain's area any player may use it, "you" being who paid
  // (`triggerableBy: eachPlayer`, as this file's header says).
  [`${PREFIX}.37a.find-invisible-components-response`]: alterEgoResponse(
    on.youPaidFor(query("upgrade"), { amountOf: "mental" }),
    { triggerableBy: eachPlayer },
    addCounters("item", eventPaidAmount("mental")),
  ),

  // "Forced Response: After 5[per_hero] item counters have been placed here, flip this card." Modeled on Phoenix
  // Force's "After a power counter is placed here" (34002b, `on.countersPlaced`) with the count as a `while`
  // (`countersOn`, `perHero`); the player who placed them gets Enhanced Equipment (`eventPlayer`, the placing player;
  // approved scenario ruling #9).
  [`${PREFIX}.37a.find-invisible-components-forced-response`]: forcedResponse(
    on.countersPlaced("item", "self"),
    { while: valueAtLeast(countersOn(self, "item"), perHero(5)) },
    flipCard(self, { controller: eventPlayer }),
  ),

  // "Permanent." is data. "First Player Action: Exhaust Enhanced Equipment → choose a player. Reduce the damage dealt
  // by each minion engaged with that player by 1 until the end of the round." Modeled on Helicarrier (01092, "Exhaust
  // → choose a player") as a first player action, and Thumbelina's reduction (40182, `reducesAttackDamageTaken` with
  // `onlyAttacker`) applied until the end of the round (`applyRuleUntil`, Light It Up in ff-player-cards-dh), for the
  // minions engaged with that player (`engagedWithPlayer`, read live as `modifyStatOf`'s "each ..." is). The owner
  // ruled (2026-12-05) that all their damage is reduced, attack or not: `reduceDamageTakenFrom` (its `fromSource`,
  // game issue #1231), the SDK's own example of this card (`engine-only.reduce-damage-from-source`).
  [`${PREFIX}.37b.enhanced-equipment-action`]: firstPlayerAction(
    { cost: exhaustThis },
    choosePlayer("player"),
    applyRuleUntil(reduceDamageTakenFrom({}, 1, query("minion", { engagedWithPlayer: CHOSEN })), "endOfRound"),
  ),

  // =========================================================================
  // 38a Repair Security System (obligation) / 38b Enhanced Security (upgrade)
  // =========================================================================

  // "Each enemy gains quickstrike." Modeled on game #1198's example ("Each enemy gains quickstrike.", a constant
  // working from the villain's area) and Surge in Crime (31037, `gainsKeyword`).
  [`${PREFIX}.38a.repair-security-system-constant`]: constant(gainsKeyword({ name: "quickstrike" }, query("enemy"))),
  // "Action: Attach a card from your hand here." Modeled on the Disarm cards of ff-doctor-doom-dh (the same text:
  // `chooseCards` from the hand, `attachCard(chosen, self)`), offered with a card in hand.
  [`${PREFIX}.38a.repair-security-system-action`]: attachFromHand(),
  // "Forced Interrupt: When there are 1[per_hero] hero-specific, 1 aspect, and 1 basic card attached here, flip this
  // card." As printed (review K2, approved scenario ruling #9): [per_hero] on the first number only. Modeled on the
  // Disarm cards' "When 4 cards are attached here with printed costs ..." (ff-doctor-doom-dh: counts of the cards
  // attached here, `query([], { host: self, ... })`), heard as each card is attached (`on.cardAttached`, Hot-Headed
  // 46024) so the player who attached it gets Enhanced Security (`eventPlayer`, ruling #9). The cards' classes are
  // RRG 1.8's ("Identity-Specific Card", "Aspect Card", "Basic Card": `classification`).
  [`${PREFIX}.38a.repair-security-system-forced-interrupt`]: forcedResponse(
    on.cardAttached(query([]), { to: "self" }),
    {
      while: allOf(
        valueAtLeast(countOf(query([], { host: self, classification: "identitySpecific" })), perHero(1)),
        valueAtLeast(countOf(query([], { host: self, classification: "aspect" })), 1),
        valueAtLeast(countOf(query([], { host: self, classification: "basic" })), 1),
      ),
    },
    flipCard(self, { controller: eventPlayer }),
  ),

  // "Permanent." is data. "First Player Action: Exhaust Enhanced Security → Choose a player to engage a minion. Each
  // minion engaged with that player gets -1 SCH until the end of the round." Modeled on Helicarrier (01092, "choose a
  // player"), Get Over Here! (`engage(minion, player)`; that player picks a minion not engaged with them, if there is
  // one) and the live "each minion engaged with that player gets ... until ..." of `modifyStatOf`.
  [`${PREFIX}.38b.enhanced-security-action`]: firstPlayerAction(
    { cost: exhaustThis },
    choosePlayer("player"),
    chooseOne(
      option(
        "That player engages a minion",
        { when: exists(query("minion", { not: { engagedWithPlayer: CHOSEN } })) },
        chooseTarget("minion", query("minion", { not: { engagedWithPlayer: CHOSEN } }), { chooser: CHOSEN }),
        engage(chosen("minion"), CHOSEN),
      ),
      option("No minion to engage", { when: not(exists(query("minion", { not: { engagedWithPlayer: CHOSEN } }))) }),
    ),
    modifyStatOf("sch", -1, query("minion", { engagedWithPlayer: CHOSEN }), "endOfRound"),
  ),

  // =========================================================================
  // 39a Fix H.E.R.B.I.E. (obligation) / 39b H.E.R.B.I.E. Mk. II (support)
  // =========================================================================

  // "Action: Attach a card from your hand here." As 38a.
  [`${PREFIX}.39a.fix-herbie-action`]: attachFromHand(),
  // "Forced Interrupt: When there are at least 1[per_hero] upgrade and 1[per_hero] ally cards attached here with a
  // combined resource cost of 4[per_hero] or more, flip this card." As 38a's, with the combined printed cost of the
  // attached upgrades and allies (`totalPrintedCost`, Ice Blast's "printed cost" reading) (README, open question: the
  // cost counts those cards only).
  [`${PREFIX}.39a.fix-herbie-forced-interrupt`]: forcedResponse(
    on.cardAttached(query([]), { to: "self" }),
    {
      while: allOf(
        valueAtLeast(countOf(query("upgrade", { host: self })), perHero(1)),
        valueAtLeast(countOf(query("ally", { host: self })), perHero(1)),
        valueAtLeast(totalPrintedCost(each(query(["upgrade", "ally"], { host: self }))), perHero(4)),
      ),
    },
    flipCard(self, { controller: eventPlayer }),
  ),

  // "Permanent." is data. "First Player Action: Exhaust H.E.R.B.I.E. Mk. II → choose a player. That player may discard
  // X cards from their hand, then draw X cards." Modeled on Helicarrier (01092, "choose a player") and Experimental
  // Research (10001b: `chooseCards` over the hand, then `moveCards(..., "discard")`), any number of cards, 0 included
  // ("may"), chosen by that player; then they draw as many as were discarded (`<bind>.count`).
  [`${PREFIX}.39b.herbie-mk-ii-action`]: firstPlayerAction(
    { cost: exhaustThis },
    choosePlayer("player"),
    chooseCards("tossed", zone("hand", CHOSEN), { min: 0, max: ANY_NUMBER, chooser: CHOSEN }),
    moveCards(cards(chosen("tossed")), "discard", "tossedOut"),
    draw(varOf("tossedOut.count"), CHOSEN),
  ),

  // =========================================================================
  // 40 Franklin Richards (ally)
  // =========================================================================

  // "Franklin Richards cannot defend." Modeled on Grant Ward (50022): the `cannotDefend` rule on himself.
  [`${PREFIX}.40.franklin-richards-constant`]: constant({ rules: [{ kind: "cannotDefend", target: { self: true } }] }),
  // "Resource: Discard Franklin Richards → generate [mental] [wild] resources." Modeled on the Moloids above
  // (`resource(..., { cost: discardThis })`) with a fixed pair.
  [`${PREFIX}.40.franklin-richards-resource`]: resource({ mental: 1, wild: 1 }, { cost: discardThis }),
});

/** "Action: Attach a card from your hand here." (ff-doctor-doom-dh's Disarm cards.) */
function attachFromHand() {
  return action(
    { while: valueAtLeast(zoneCountOf("hand", you), 1) },
    chooseCards("attached", zone("hand", you), { min: 1, max: 1 }),
    attachCard(chosen("attached"), self),
  );
}

