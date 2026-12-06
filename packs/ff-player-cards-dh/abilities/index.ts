/**
 * Fantastic Four: player cards (by DesignHacker; Hitch template): every ability of the pack, each modeled on the
 * base-game card named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings
 * for what the text does not override. Our rules review is the source hand-off's `_handoff/RULINGS_REVIEW.md` (K3, K4,
 * K7 apply to these cards).
 *
 * These are cards 01-29 of DesignHacker's FF campaign set (`ff-campaign-cards-dh`), re-keyed to this pack. Ability
 * ids are `<card code>.<slug>`.
 *
 * Flame counters: a counter type on enemies. Human Torch's identity (`human-torch-dh`) caps them at 3 per enemy with
 * its own constant; Weenie Roast prints its own cap ("to a maximum of 3", `addCounters` `upTo`).
 *
 * Afterburn (14) and Force Majeure (20) use the played-event results of game #1202 and #1203. Mister Fantastic (04)
 * hears the payment (`resourcesSpent`, see its comment): game #1176's per-card `on.cardSpentFromHand` cannot tell
 * whether the card paid for is an event.
 */
import {
  addCounters,
  after,
  anAttackableEnemy,
  anEnemy,
  anyOf,
  applyRuleUntil,
  aScheme,
  attack,
  attackingEnemy,
  cards,
  changeForm,
  chooseCardCost,
  chooseCards,
  chooseOne,
  chooseOptions,
  chooseTarget,
  chosen,
  confuse,
  constant,
  countersOn,
  damageOn,
  damageThisCardCost,
  dealDamage,
  definePackAbilities,
  discardStatusCost,
  divide,
  draw,
  each,
  eachTimeUntil,
  enemyActivates,
  eventSource,
  eventTarget,
  excludedFromAllyLimit,
  exhaustThis,
  exists,
  forEachCard,
  FRIENDLY_CHARACTER,
  gainTraitUntil,
  giveStatus,
  giveTough,
  heal,
  heroAction,
  heroInterrupt,
  heroResponse,
  host,
  ifThen,
  interrupt,
  modifyAttack,
  moveCards,
  not,
  on,
  option,
  paidWith,
  playedDamagedEnemies,
  playOnlyIf,
  query,
  ready,
  reduceNextCardCost,
  removeEachCounterFrom,
  response,
  self,
  shuffleDeck,
  teamUpCharacters,
  theVillain,
  thwart,
  topOfDeck,
  totalPrintedResources,
  valueAtLeast,
  valueEquals,
  varAtLeast,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
  youHaveTrait,
  zone,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const FIRE = trait("Fire");
const PSIONIC = trait("Psionic");
const TECH = trait("Tech");
const GENIUS = trait("Genius");
const ATTACK = trait("Attack");
const SUPERPOWER = trait("Superpower");
const DEFENSE = trait("Defense");
const AERIAL = trait("Aerial");

const FLAME = "flame";

export default definePackAbilities({
  // =========================================================================
  // Basic: FF allies (01-06)
  // =========================================================================

  // Brainstorm (01): "Play only if your identity has the Fantastic Four trait" is data
  // (`playRestrictions.requiresIdentityTrait`, K3). "Brainstorm does not count against your ally limit."
  // Modeled on Stinger (12014): the same two sentences, the first as data, the second this constant.
  "x.ff-player-cards-dh.01.brainstorm-constant": constant(excludedFromAllyLimit(query("ally", { self: true }))),

  // Human Torch (02): "Hero Action (attack): Exhaust Human Torch → deal 1 damage to the villain." The ally makes
  // the attack (`attack`'s `attacker: self`). Modeled on the SDK's own example of this card's shape
  // (`engine-only.ally-attack`, game #1211).
  "x.ff-player-cards-dh.02.human-torch-action": heroAction(
    { cost: exhaustThis, label: ["attack"] },
    attack(1, theVillain, { attacker: self }),
  ),

  // Invisible Woman (03): "Response: After Invisible Woman enters play, give a friendly character a tough status
  // card." Modeled on Polaris (32012): "Response: After Polaris enters play, give an X-Men character a tough status
  // card", with any friendly character in place of an X-Men one.
  "x.ff-player-cards-dh.03.invisible-woman-response": response(
    after.entersPlay("self"),
    chooseTarget("friend", FRIENDLY_CHARACTER),
    giveTough(chosen("friend")),
  ),

  // Mister Fantastic (04): "Hero Response: After you spend a card with a printed [mental] resource on an event, deal 1
  // damage to Mister Fantastic → return that card to your hand." Modeled on Ms. Marvel (28002): "Hero Response: After
  // you play an event, exhaust Ms. Marvel and deal 1 damage to her → return that event to your hand"
  // (`damageThisCardCost(1)`, a card back to your hand), and on Mister Fantastic's Flexibility (`mister-fantastic-dh`,
  // game #1176: a card in play hearing another card spent from hand). "On an event" names the card paid for, which
  // `on.cardSpentFromHand` does not read, so the trigger is the payment itself: `resourcesSpent`, as
  // `on.youSpendThis({ toPlay: query("event", ...) })` is for Defensive Energy (32018, "When you spend this card to
  // play a Defense event": `targetIs` the event being played, `eventIs.purpose: "playCard"`), heard from any card you
  // spent (`sourceIs`) with a printed [mental] resource (Black Cat 01002's `printedResource: "mental"`). "That card"
  // is that spent card, in your discard pile (`eventSource`); if one payment spent two such cards, you pick one
  // (README, open question).
  "x.ff-player-cards-dh.04.mister-fantastic-response": heroResponse(
    {
      on: "resourcesSpent",
      playerIs: "controller",
      targetIs: query("event"),
      eventIs: { purpose: "playCard" },
      sourceIs: query([], { printedResource: "mental" }),
    },
    { cost: damageThisCardCost(1) },
    chooseCards("spent", cards(eventSource, query([], { printedResource: "mental" })), { min: 1, max: 1 }),
    moveCards(cards(chosen("spent")), "hand"),
  ),

  // Powerhouse (05): as Brainstorm (01). Modeled on Stinger (12014).
  "x.ff-player-cards-dh.05.powerhouse-constant": constant(excludedFromAllyLimit(query("ally", { self: true }))),

  // The Thing (06): Toughness is data. "Interrupt: When The Thing attacks, discard a tough status card from him →
  // that attack deals 2 additional damage." Modeled on Warrior Skill (35016): "Interrupt: When your hero attacks,
  // remove 1 counter from here → that attack deals 1 additional damage" (`modifyAttack({ extraDamage })`), with the
  // tough-card cost of Steel Fist (32008, `discardStatusCost`) taken from The Thing himself.
  "x.ff-player-cards-dh.06.the-thing-interrupt": interrupt(
    on.attacks("self"),
    { cost: discardStatusCost("tough", self) },
    modifyAttack({ extraDamage: 2 }),
  ),

  // =========================================================================
  // Basic: Team-Up events (07-12). "Team-Up (A and B). Max 1 per deck." is data (`teamUp` keyword, deckLimit 1, K4).
  // =========================================================================

  // Flaming Force (07): "Hero Action: Until the end of the round, each time an enemy makes an undefended attack
  // against you, deal 2 damage to them first." Modeled on Schadenfreude (16032): "Until the end of the turn, ... each
  // time you deal any amount of damage to an enemy" (`eachTimeUntil`). "Undefended attack against you ... first" is
  // the damage-step window of Robert Kelly (32066, "When an enemy resolves an undefended attack against you":
  // `on.enemyAttacks(..., { againstYou, atDamage, undefended })`), so the 2 damage lands before the attack's damage.
  "x.ff-player-cards-dh.07.flaming-force-action": heroAction(
    eachTimeUntil(
      "endOfRound",
      on.enemyAttacks({ categories: ["enemy"] }, { againstYou: true, atDamage: true, undefended: true }),
      dealDamage(2, attackingEnemy),
    ),
  ),

  // Light it Up (08): "Hero Action: Your hero's attacks gain piercing, ranged, and overkill until the end of the
  // phase." Modeled on Ruby Quartz Visor (33003; `thatAttackGainsKeywords` is `applyRuleUntil` of an
  // `attackKeywords` rule) and Hawkeye's Bow (`attacksGainKeywords`, the rule for "each of your attacks gain"), here
  // for every attack your hero makes until the phase ends.
  "x.ff-player-cards-dh.08.light-it-up-action": heroAction(
    applyRuleUntil({ kind: "attackKeywords", keywords: ["piercing", "ranged", "overkill"], attacker: YOUR_HERO }, "endOfPhase"),
  ),

  // Shields Up! (09): "Hero Action: Give Invisible Woman and The Thing a tough status card." Modeled on
  // Super-Soldiers (54022): "Give Captain America and Winter Soldier each a tough status card"
  // (`giveStatus(teamUpCharacters(), "tough")`).
  "x.ff-player-cards-dh.09.shields-up-action": heroAction(giveStatus(teamUpCharacters(), "tough")),

  // Fiery Projections (10): "Hero Action: Draw 2 cards, then deal X damage to an enemy, where X is the total printed
  // resources on those 2 cards." Modeled on Hawkeye (04011): "deal X damage to an enemy, where X is the number of
  // printed resources on that card" (`totalPrintedResources`), reading the cards `draw` bound.
  "x.ff-player-cards-dh.10.fiery-projections-action": heroAction(
    draw(2, you, { bind: "drawn" }),
    anEnemy(),
    dealDamage(totalPrintedResources(chosen("drawn")), chosen("enemy")),
  ),

  // Better Together (11): "Hero Action: Choose 2 of the following (you may choose the same option twice): • Change
  // your form. • Ready a friendly character." Modeled on Double Time (14004): "Choose two of the following (you may
  // choose the same option twice)" (`chooseOptions(2, ..., { allowRepeat: true })`).
  "x.ff-player-cards-dh.11.better-together-action": heroAction(
    chooseOptions(
      2,
      [
        option("Change your form", changeForm()),
        option("Ready a friendly character", chooseTarget("friend", FRIENDLY_CHARACTER), ready(chosen("friend"))),
      ],
      { allowRepeat: true },
    ),
  ),

  // Smart Move (12): "Hero Action (attack/thwart): Remove 3 threat from a scheme, then deal 2 damage to a minion."
  // Modeled on Hit and Run (18020): "Hero Action (attack/thwart): Deal 2 damage to an enemy. Remove 2 threat from a
  // scheme", in this card's order, the removal a thwart (Clear the Area 04049) and the damage an attack on a minion
  // (Stealth Strike 08013, `anAttackableEnemy` limited to minions).
  "x.ff-player-cards-dh.12.smart-move-action": heroAction(
    { label: ["attack", "thwart"] },
    aScheme(),
    thwart(3, chosen("scheme")),
    anAttackableEnemy("minion", "minion"),
    attack(2, chosen("minion")),
  ),

  // =========================================================================
  // Aggression (13-16, 26)
  // =========================================================================

  // Weenie Roast (13): "Attach to a minion. Max 1 per minion." is data (`attachesTo`, `maxPerHost`). "Hero Response:
  // After the player phase ends, place 1 flame counter on attached enemy (to a maximum of 3). Then, deal X damage to
  // attached minion and heal X damage from your hero, where X is equal to the number of flame counters on attached
  // enemy." "Attached enemy" and "attached minion" are the same card (K7). Modeled on Growth Spurt (16001b, "to a
  // maximum of 10": `addCounters` `upTo`) for the counter and Heavy Cannon (16163) for a fixed damage target, at the
  // player phase's end (`on.phaseEnding("player")`, Rogue's timing). The heal is read before the damage: damage that
  // defeats the minion discards Weenie Roast and its counters, and X is one number for both halves of the sentence.
  "x.ff-player-cards-dh.13.weenie-roast-response": heroResponse(
    on.phaseEnding("player"),
    addCounters(FLAME, 1, host, { upTo: 3 }),
    heal(countersOn(host, FLAME), yourIdentity),
    dealDamage(countersOn(host, FLAME), host),
  ),

  // Afterburn (14): "Max 1 per player" is data. "Hero Response (attack): After you play an Aerial or Fire event that
  // damages an enemy, place 1 flame counter on that enemy. If they have 3 or more flame counters on them, remove each
  // flame counter and deal 3 damage to them." Modeled on the SDK's own example of game #1202 (`engine-only.played-
  // event-damaged`: `on.youPlayedEventThat(..., { damagesEnemy: true })`, each damaged enemy in `playedDamagedEnemies`,
  // this card's text verbatim), with Counter-Punch's (01077) "(attack)" label and its damage as an attack on that
  // enemy (`attack(n, eventSource)`), and Ghost Rider (26) above for the flame counters (Boom Boom 32090,
  // `removeEachCounterFrom`).
  "x.ff-player-cards-dh.14.afterburn-response": heroResponse(
    on.youPlayedEventThat(query("event", { anyTrait: [AERIAL, FIRE] }), { damagesEnemy: true }),
    { label: "attack" },
    forEachCard(
      "enemy",
      playedDamagedEnemies,
      addCounters(FLAME, 1, chosen("enemy")),
      ifThen(valueAtLeast(countersOn(chosen("enemy"), FLAME), 3), [
        removeEachCounterFrom(chosen("enemy"), FLAME),
        attack(3, chosen("enemy")),
      ]),
    ),
  ),

  // Incinerate (15): "Hero Action (attack): Remove a card in your hand from the game → deal 2 damage to the villain
  // and each minion engaged with you." Modeled on Beat 'Em Up (14032): "Deal 1 damage to the villain and each minion
  // engaged with you", as an attack. The cost picks the card with Wolverine's Claws' (35002) `chooseCardCost`, and the
  // first effect removes it from the game (`"removedFromGame"`), before any damage.
  "x.ff-player-cards-dh.15.incinerate-action": heroAction(
    { label: "attack", cost: chooseCardCost("burned", { zone: "hand", player: "you" }) },
    moveCards(cards(chosen("burned")), "removedFromGame"),
    attack(2, theVillain),
    attack(2, each(query("minion", { engagedWith: "you" }))),
  ),

  // Pyrokinesis (16): "Play only if your identity has the Fire or Psionic trait." Modeled on Moon Girl (28018):
  // "Play only if your identity has the champion or genius trait" — `requiresIdentityTrait` holds one trait, so the
  // OR is `playOnlyIf(anyOf(youHaveTrait(A), youHaveTrait(B)))`.
  "x.ff-player-cards-dh.16.pyrokinesis-constant": constant(playOnlyIf(anyOf(youHaveTrait(FIRE), youHaveTrait(PSIONIC)))),
  // "Hero Action: Place up to 3 flame counters on minions divided as you choose. Draw 1 card." Modeled on Wasp Sting
  // ("Deal a total of N damage divided among X you choose", `divide`), with counters (`{ counters }`) and `upTo`.
  "x.ff-player-cards-dh.16.pyrokinesis-action": heroAction(
    divide({ counters: FLAME }, 3, query("minion"), { upTo: true }),
    draw(1),
  ),

  // Ghost Rider (26): "Response: After Ghost Rider attacks an enemy, place 1 flame counter on them. Then, if there are
  // 3 or more flame counters on that enemy, remove each flame counter from them and add either a Fire card or a
  // Superpower card from your discard pile to your hand." Modeled on Psylocke (42002, "After [ally] attacks":
  // `after.attacks("self")`, the attacked enemy as `eventTarget`), Boom Boom (32090, `removeEachCounterFrom`) and
  // Pixie (36017, a card from your discard pile to your hand).
  "x.ff-player-cards-dh.26.ghost-rider-response": response(
    after.attacks("self"),
    addCounters(FLAME, 1, eventTarget),
    ifThen(valueAtLeast(countersOn(eventTarget, FLAME), 3), [
      removeEachCounterFrom(eventTarget, FLAME),
      chooseCards("card", zone("discard", you, { filter: query([], { anyTrait: [FIRE, SUPERPOWER] }) }), {
        min: 1,
        max: 1,
      }),
      moveCards(cards(chosen("card")), "hand"),
    ]),
  ),

  // =========================================================================
  // Protection (17-19, 29)
  // =========================================================================

  // Top Up (17): "Action: Heal 4 damage from your identity. If you heal in excess of your maximum hit points this way,
  // give your identity a tough status card." Modeled on Magic Muscle (24070, "If no tough status card was given this
  // way": a bound result tested after the effect). `heal`'s `<bind>.amount` is the damage actually healed, so healing
  // in excess is fewer than 4 healed.
  "x.ff-player-cards-dh.17.top-up-action": heroAction(
    heal(4, yourIdentity, { bind: "healed" }),
    ifThen(not(varAtLeast("healed.amount", 4)), giveTough(yourIdentity)),
  ),

  // Brace Yourself (18): "Hero Action: Give your hero a tough status card. Choose one: • The villain activates against
  // you. Draw a card. • A minion engaged with you activates against you." Modeled on No Time to Think! (65044, "The
  // villain activates against you": `enemyActivates(theVillain, { against: you })`) and Perseverance (13033, "give
  // your hero a tough status card"). The minion option is offered only with a minion engaged with you.
  "x.ff-player-cards-dh.18.brace-yourself-action": heroAction(
    giveTough(yourIdentity),
    chooseOne(
      option("The villain activates against you. Draw a card", enemyActivates(theVillain, { against: you }), draw(1)),
      option(
        "A minion engaged with you activates against you",
        { when: exists(query("minion", { engagedWith: "you" })) },
        chooseTarget("minion", query("minion", { engagedWith: "you" })),
        enemyActivates(chosen("minion"), { against: you }),
      ),
    ),
  ),

  // Knuckle Crackin' (19): "Max 1 per player" is data. "Hero Interrupt: When you make an attack, exhaust Knuckle
  // Crackin' and discard a tough status card from your hero → this attack deals 3 additional damage." Modeled on
  // Warrior Skill (35016, "When your hero attacks ... that attack deals 1 additional damage") with Shield Sidearm's
  // exhaust (54020) and Steel Fist's tough-card cost (32008).
  "x.ff-player-cards-dh.19.knuckle-crackin-interrupt": heroInterrupt(
    on.attacks(YOUR_IDENTITY),
    { cost: [exhaustThis, discardStatusCost("tough", yourIdentity)] },
    modifyAttack({ extraDamage: 3 }),
  ),

  // Hulk (29): "Response: After Hulk takes damage, discard the top card of your deck. If a Superpower or Defense card
  // was discarded this way, add it to your hand." Modeled on Black Cat (01002): "discard the top 2 cards of your
  // deck. Add each card with a printed [mental] resource discarded this way to your hand", for one card and a trait.
  "x.ff-player-cards-dh.29.hulk-response": response(
    after.damage("self", { taken: true }),
    moveCards(topOfDeck(1), "discard", "milled"),
    moveCards(cards(chosen("milled"), { anyTrait: [SUPERPOWER, DEFENSE] }), "hand"),
  ),

  // =========================================================================
  // Justice (20-22, 28)
  // =========================================================================

  // Force Majeure (20): "Play only if your identity has the Psionic trait. Max 1 per player." is data. "Hero Response:
  // After you remove any amount of threat from 2 or more schemes with a single event, exhaust Force Majeure → give a
  // Justice (yellow) ally you control a tough status card." Modeled on the SDK's own example of game #1203
  // (`engine-only.played-event-schemes`: `on.youPlayedEventThat(query("event"), { threatRemovedFromAtLeast: 2 })`
  // with `exhaustThis`), and on Polaris (32012, "give an X-Men character a tough status card": a chosen character),
  // the ally picked by its aspect as Deadpool Corps Ship's 'Pool ally (44049, `query("ally", { aspect: "pool" })`).
  "x.ff-player-cards-dh.20.force-majeure-response": heroResponse(
    on.youPlayedEventThat(query("event"), { threatRemovedFromAtLeast: 2 }),
    { cost: exhaustThis },
    chooseTarget("ally", query("ally", { controller: "you", aspect: "justice" })),
    giveTough(chosen("ally")),
  ),

  // Double Duty (21): "Hero Response (thwart): After you change form, remove 1 threat from each scheme in play."
  // Modeled on Lay Down the Law (12031): "Hero Response (thwart): After you change form, remove 3 threat from a
  // scheme", with Arc Reactor's "each scheme" thwart (Iron Man core kit).
  "x.ff-player-cards-dh.21.double-duty-response": heroResponse(
    on.youChangeForm(),
    { label: "thwart" },
    thwart(1, each(query("scheme"))),
  ),

  // Slip Away (22): "Response: After you change form, confuse a minion (confuse an enemy instead if you paid for this
  // card using a [mental] resource)." Modeled on Lay Down the Law (12031): "After you change form ... (4 threat
  // instead if you paid for this card using a [mental] resource)" (`paidWith("mental")`), without the Hero limit.
  "x.ff-player-cards-dh.22.slip-away-response": response(
    on.youChangeForm(),
    ifThen(
      paidWith("mental"),
      [chooseTarget("confused", query("enemy")), confuse(chosen("confused"))],
      [chooseTarget("confused", query("minion")), confuse(chosen("confused"))],
    ),
  ),

  // Wolverine (28): "Hero Response: After Wolverine enters play from your hand, search the top 5 cards of your deck for
  // an Attack event and add it to your hand." Modeled on Pixie (36017, "After you play Pixie from your hand":
  // `after.youPlayThisFromHand()`) and Ignition (human-torch-dh 01b, after Jessica Drew's Apartment 04034: pick
  // among the top N, then shuffle, RRG 1.8 "Search", p. 39). Open question (README): "enters play from your hand"
  // read as played from your hand.
  "x.ff-player-cards-dh.28.wolverine-response": heroResponse(
    after.youPlayThisFromHand(),
    chooseCards("found", zone("deck", you, { top: 5, filter: query("event", { trait: ATTACK }) }), { min: 0, max: 1 }),
    moveCards(cards(chosen("found")), "hand"),
    shuffleDeck(),
  ),

  // =========================================================================
  // Leadership (23-25, 27)
  // =========================================================================

  // Weird Flex (23): "Hero Action (attack/thwart): Remove 1 threat from a scheme. If this removes the last threat on
  // that scheme, deal 1 damage to an enemy. If this defeats that enemy, heal 1 damage from a friendly character. If
  // that character has no damage remaining, draw 2 cards." Modeled on Clear the Area (04049, "If this removes the last
  // threat on that scheme": `thwart` with `<bind>.removedLastThreat`) and Stealth Strike (08013, "If that enemy is
  // defeated by this attack": `attack` with `<bind>.defeated`).
  "x.ff-player-cards-dh.23.weird-flex-action": heroAction(
    { label: ["attack", "thwart"] },
    aScheme(),
    thwart(1, chosen("scheme"), { bind: "flex" }),
    ifThen(varAtLeast("flex.removedLastThreat"), [
      anAttackableEnemy("enemy"),
      attack(1, chosen("enemy"), { bind: "hit" }),
      ifThen(varAtLeast("hit.defeated"), [
        chooseTarget("friend", FRIENDLY_CHARACTER),
        heal(1, chosen("friend")),
        ifThen(valueEquals(damageOn(chosen("friend")), 0), draw(2)),
      ]),
    ]),
  ),

  // Eureka! (24): "Response: After you play a Tech card, ready a Genius character." Modeled on Morphogenetics (05001a,
  // "After you play an [X] card": `after.youPlayedCard`) and Polaris (32012, a chosen character of a trait). "A Genius
  // character" is any character with the trait, as printed.
  "x.ff-player-cards-dh.24.eureka-response": response(
    after.youPlayedCard(query([], { trait: TECH })),
    chooseTarget("genius", query(["identity", "ally", "villain", "minion"], { trait: GENIUS })),
    ready(chosen("genius")),
  ),

  // Lend a Hand (25): "Max 1 per player" is data. "Hero Response: After you add a card to your hand, exhaust Lend a
  // Hand → reduce the cost of the next Leadership (blue) card you play this phase by 1." Modeled on Avengers Tower
  // (03024, "reduce the cost of the next Avenger ally played this phase by 1": `reduceNextCardCost(..., "phase",
  // filter)`) and Infiltration (32082, "After this card enters your hand": the `cardEntersHand` event, here for any
  // card entering your hand). A drawn card counts (RRG 1.8 "Draw": the player takes the top card "and adds it to their
  // hand"); open question in the README.
  "x.ff-player-cards-dh.25.lend-a-hand-response": heroResponse(
    { on: "cardEntersHand", playerIs: "controller" },
    { cost: exhaustThis },
    reduceNextCardCost(you, 1, "phase", { aspect: "leadership" }),
  ),

  // Spider-Man (27): "Response: After Spider-Man enters play, ready a Tech support or upgrade you control." Modeled on
  // Polaris (32012, "After Polaris enters play, give an X-Men character ...") with Reload's Tech upgrades you control
  // (16031).
  "x.ff-player-cards-dh.27.spider-man-response": response(
    after.entersPlay("self"),
    chooseTarget("tech", query(["support", "upgrade"], { controller: "you", trait: TECH })),
    ready(chosen("tech")),
  ),
});
