/**
 * Infamous Iron Man (by AquaTama; Hitch template, Spanish by Francisco Merchán): every ability of the pack, each modeled
 * on the base-game card named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG
 * rulings for what the text does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (I1-I18,
 * cited below; I2-I18 wording errata approved by the maintainer, with the author's answers of 2026-11-27).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * Counters. Every "all-purpose counter" placed on a Tech upgrade takes the type that upgrade defines, or stays a plain
 * all-purpose counter on one that defines none (RRG 1.8 "All-Purpose Counter", p. 6; the engine stores it as
 * `allPurpose`). Cloak of Levitation defines energy counters (its card data has `definedCounterTypes: ["energy"]`), so
 * counters placed or moved onto it are energy counters, which its "Remove 3 energy counters" reads. MK-51, MK-51
 * Helmet, Magic Gauntlets and Forcefield define none, so every counter on them is an `allPurpose` one: a counter moved
 * there from another card loses its old type (same rule). Their "remove a counter from it" costs therefore read
 * `allPurpose`. "Any number" of counters is `removeUpToCounters(..., ANY_NUMBER)` (at least one, RRG 1.8 "Cost",
 * p. 14), as Power Man (21012) and Reinforcements (50005, `ANY_NUMBER`).
 *
 * The Devil's Machinations (16) had one converter id for its three printed abilities; it now lists one id per ability
 * (Forced Action, Alter-Ego Action, Boost), as Imprisoned (60150) does. As I1 says, it is an obligation with no When
 * Revealed, kept in the player's area with its abilities (Press Conference, 50029).
 *
 * Three abilities use primitives added by game PR quincarter/marvel-champions-digital-game#1204, so the pack needs mod
 * SDK 1.4.0 and an app release that ships it (tracked on quincarter/marvel-champions-mods#90):
 *   1. Arrogance (01b), "During deck-building, you cannot include more than 1 copy of any aspect Tech card": card data,
 *      `deckbuilding.copyLimits: [{ filter: { anyAspect: true, trait: "TECH" }, max: 1 }]` on the identity (#1164),
 *      which the deck check applies; the ability itself is `coveredByEngineRule()`.
 *   2. Energy Surge (01b), "Remove a counter from a Tech upgrade you control → heal 1 damage from your identity": a
 *      chosen Tech upgrade (`chooseTargetCost`) and a counter cost of any type read off it (`removeCounter("any", 1,
 *      { from })`, #1172); when the upgrade holds more than one type the payer picks which.
 *   3. The Iron Mage (08), "After Iron Man prevents any amount of damage, ... X is the amount of damage prevented":
 *      `on.damagePrevented` with the total as `eventAmount` (#1180). Settled reading (2026-12-04): any damage
 *      prevention on Iron Man counts (tough, Energy Barrier, ...).
 */
import {
  ANY_NUMBER,
  FRIENDLY_CHARACTER,
  YOUR_HERO,
  YOUR_IDENTITY,
  action,
  allOf,
  addCounters,
  after,
  afterThatCardPlayed,
  alterEgoAction,
  attackAnEnemy,
  boost,
  chooseNumber,
  chooseTarget,
  chosen,
  chooseTargetCost,
  coveredByEngineRule,
  constant,
  countOf,
  countersOn,
  dealDamage,
  definePackAbilities,
  discard,
  draw,
  each,
  engagedPlayerOf,
  enemyActivates,
  eventAmount,
  eventTarget,
  exhaustThis,
  exists,
  find,
  forcedAction,
  forcedResponse,
  gainsTrait,
  gainTraitUntil,
  gets,
  giveBoostCard,
  heroAction,
  heroResponse,
  heal,
  ifThen,
  interrupt,
  isHero,
  min,
  moveCounters,
  named,
  not,
  on,
  oncePerPhase,
  packObligation,
  preventDamage,
  query,
  ready,
  removeCounter,
  removeEachCounterFrom,
  removeThreatFromAScheme,
  removeUpToCounters,
  repeatTimes,
  resource,
  response,
  revealCard,
  rule,
  scaled,
  self,
  setVar,
  surge,
  theVillain,
  thwartAScheme,
  varAtLeast,
  valueAtLeast,
  varOf,
  when,
  whenRevealed,
  you,
  yourIdentity,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (invisible-woman-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const TECH = trait("Tech");
const SPELL = trait("Spell");
const AERIAL = trait("Aerial");

/** "A Tech upgrade you control" (Reload, 16031: `query("upgrade", { controller: "you", trait: TECH })`). */
const TECH_YOU = query("upgrade", { controller: "you", trait: TECH });
/** A Tech upgrade you control that holds at least one counter of any type (RRG 1.8 "All-Purpose Counter"). */
const TECH_YOU_WITH_COUNTERS = query("upgrade", { controller: "you", trait: TECH, hasCounter: "any" });

/** Iron Man's nemesis minion and side scheme, by exact printed name (not Neptune's Mephisto villain). */
const MEPHISTO = query("minion", { name: "Mephisto" });
const DAMNATION = query("sideScheme", { name: "Damnation" });

/**
 * "Place 2 all-purpose counters on a Tech upgrade you control": the player chooses one. Modeled on Nick Fury (50002)
 * `chooseTarget` + `addCounters("allPurpose", ...)`. With no Tech upgrade in play nothing is asked and nothing placed.
 */
const placeOnATechUpgrade = (n: number, slot: string) => [
  chooseTarget(slot, TECH_YOU),
  addCounters("allPurpose", n, chosen(slot)),
];

export default definePackAbilities({
  // =========================================================================
  // 01a Iron Man (hero) / 01b Victor von Doom (alter-ego)
  // =========================================================================

  // "[star] Response: After you use one of Iron Man's basic powers, place 2 all-purpose counters on a Tech upgrade you
  // control." Modeled on Black Panther (51001a) `response(after.basicPowerUsed("self"), ...)` (I3: the stars on his
  // stats point to this Response), and Nick Fury (50002) for the counters. On the hero face, so hero form only.
  "x.infamous-iron-man-aqt.01a.iron-man-response": response(
    after.basicPowerUsed("self"),
    ...placeOnATechUpgrade(2, "tech"),
  ),

  // Arrogance: "During deck-building, you cannot include more than 1 copy of any aspect Tech card." Card data, not a
  // script: `deckbuilding.copyLimits` on the identity (#1164; the PR's own example names this card), which the deck
  // check applies by title, below each card's own deck limit (Adam Warlock 21031b's `maxCopiesPerTitle`, narrowed).
  "x.infamous-iron-man-aqt.01b.arrogance": coveredByEngineRule(),

  // Energy Surge: "Action: Remove a counter from a Tech upgrade you control → heal 1 damage from your identity."
  // The PR #1204 example `engine-only.any-counter-cost` (#1172): `chooseTargetCost` picks the Tech upgrade and
  // `removeCounter("any", 1, { from: chosen(...) })` takes one counter of whatever type it holds (energy on Cloak,
  // charge on a Uses card, all-purpose elsewhere); with more than one type on it the payer picks which (#1172 review).
  // Only upgrades holding a counter are candidates, so with none the action is not offered. A plain Action on the
  // alter-ego face, so alter-ego form only; heal as Victor von Doom's own recovery would (`heal(1, yourIdentity)`).
  "x.infamous-iron-man-aqt.01b.energy-surge": action(
    {
      cost: {
        ...chooseTargetCost(TECH_YOU_WITH_COUNTERS, "tech"),
        ...removeCounter("any", 1, { from: chosen("tech") }),
      },
    },
    heal(1, yourIdentity),
  ),

  // =========================================================================
  // Hero cards
  // =========================================================================

  // Arc Reactor: "Resource: Exhaust Arc Reactor → generate a [wild] resource." Modeled on Karmic Staff (21034)
  // `resource({ wild: 1 }, { cost: exhaustThis })` (I6).
  "x.infamous-iron-man-aqt.02.arc-reactor-resource": resource({ wild: 1 }, { cost: exhaustThis }),

  // Arc Reactor: "Action: Exhaust Arc Reactor → move up to 3 counters from a Tech upgrade you control to another Tech
  // upgrade you control." Modeled on Battery Pack (16034): choose the other Tech upgrade with `excludeSlots`, then
  // `moveCounters`; a moved counter takes the type of the card it lands on (RRG 1.8 "All-Purpose Counter"; Battery Pack
  // FAQ). "Counters" is any type (`"any"`). "Up to 3" is the player's number, at least 1 (`chooseNumber`, Break a Leg
  // 39009, read as `<bind>.amount`), never more than the source holds. Offered only while you control a Tech upgrade
  // holding a counter and another Tech upgrade to move them to (a result that cannot happen is not offered).
  "x.infamous-iron-man-aqt.02.arc-reactor-action": action(
    {
      cost: exhaustThis,
      while: allOf(exists(TECH_YOU_WITH_COUNTERS), valueAtLeast(countOf(TECH_YOU), 2)),
    },
    chooseTarget("from", TECH_YOU_WITH_COUNTERS),
    chooseTarget("to", query("upgrade", { controller: "you", trait: TECH, excludeSlots: ["from"] })),
    chooseNumber("moved", min(3, countersOn(chosen("from"), "any")), { min: 1 }),
    moveCounters(chosen("from"), chosen("to"), "any", varOf("moved.amount")),
  ),

  // MK-51: "Interrupt: When you would take any amount of damage, remove a counter from MK-51 → prevent 1 of that
  // damage." Modeled on Energy Barrier (05017) `interrupt(when.damage(YOUR_IDENTITY), { cost: removeCounter(...) },
  // preventDamage(1))` (I7). MK-51 defines no counter type, so its counters are `allPurpose` (module docblock).
  "x.infamous-iron-man-aqt.03.mk-51-interrupt": interrupt(
    when.damage(YOUR_IDENTITY),
    { cost: removeCounter("allPurpose", 1) },
    preventDamage(1),
  ),

  // MK-51: "Action: Exhaust MK-51 → ready Iron Man." Modeled on Arc Reactor (01035) `ready(yourIdentity)` with
  // `exhaustThis`. A plain Action as printed, but it names Iron Man, so it is offered only in hero form (I4: in
  // alter-ego form there is no Iron Man in play to ready).
  "x.infamous-iron-man-aqt.03.mk-51-action": action({ cost: exhaustThis, while: isHero() }, ready(yourIdentity)),

  // MK-51 Helmet: "Hero Action (thwart): Exhaust MK-51 Helmet and remove any number of counters from it → remove that
  // much threat from a scheme." Modeled on Power Man (21012) `removeUpToCounters(..., { bind })` for "any number of
  // counters ... for each one discarded this way" (with `ANY_NUMBER`, Reinforcements 50005), and Mark V Helmet (01037)
  // for the exhausting thwart (`label: "thwart"`, `thwartAScheme`).
  "x.infamous-iron-man-aqt.04.mk-51-helmet-action": heroAction(
    { label: "thwart", cost: [exhaustThis, removeUpToCounters("allPurpose", ANY_NUMBER, { bind: "removed" })] },
    ...thwartAScheme(varOf("removed")),
  ),

  // Magic Gauntlets: "Hero Action (attack): Exhaust Magic Gauntlets and remove any number of counters from them → deal
  // that much damage to an enemy." As MK-51 Helmet (Power Man 21012), with Powered Gauntlets (01038)'s exhausting
  // attack (`label: "attack"`, `attackAnEnemy`) (I8).
  "x.infamous-iron-man-aqt.05.magic-gauntlets-action": heroAction(
    { label: "attack", cost: [exhaustThis, removeUpToCounters("allPurpose", ANY_NUMBER, { bind: "removed" })] },
    ...attackAnEnemy(varOf("removed")),
  ),

  // Cloak of Levitation: "Your hero gains the Aerial trait." Modeled on Cosmic Flight (01017)
  // `gainsTrait(AERIAL, YOUR_HERO)`: your identity while it is in hero form.
  "x.infamous-iron-man-aqt.06.cloak-of-levitation-constant": constant(gainsTrait(AERIAL, YOUR_HERO)),

  // Cloak of Levitation: "Response: After you play a Spell event, place 1 energy counter on Cloak of Levitation." (I2)
  // Modeled on Gamora's Sword (18010) `response(after.youPlayedCard(query("event", { trait })), ...)`.
  "x.infamous-iron-man-aqt.06.cloak-of-levitation-response": response(
    after.youPlayedCard(query("event", { trait: SPELL })),
    addCounters("energy", 1, self),
  ),

  // Cloak of Levitation: "Action: Remove 3 energy counters from Cloak of Levitation → draw 1 card." Modeled on Keep
  // 'Em Coming (64011) `removeCounter(type, 2)` as the cost, with `draw(1)` as Captain Marvel (04032).
  "x.infamous-iron-man-aqt.06.cloak-of-levitation-action": action({ cost: removeCounter("energy", 3) }, draw(1)),

  // Doctor Strange: "Response: After Doctor Strange attacks or thwarts, place 1 all-purpose counter on each of up to 3
  // Tech upgrades you control." (I9) Modeled on Agent 13 (27046) `after.attacksOrThwarts("self")`, and Speed Cyclone
  // (14006) `chooseTarget(..., { count })` with `upTo` for "each of up to 3" different upgrades (at least one whenever
  // one exists; docs/phase7-wave3.md §4 Q16), 1 counter on each (Reinforcements 50005).
  "x.infamous-iron-man-aqt.07.doctor-strange-response": response(
    after.attacksOrThwarts("self"),
    chooseTarget("tech", TECH_YOU, { count: 3, upTo: true }),
    addCounters("allPurpose", 1, chosen("tech")),
  ),

  // The Iron Mage: "Response: After Iron Man prevents any amount of damage, place 1 all-purpose counter on each of up
  // to X Tech upgrades you control, where X is the amount of damage prevented. (Limit once per phase.)" The PR #1204
  // example `engine-only.damage-prevented` (#1180): `on.damagePrevented`, whatever prevented it (settled reading
  // 2026-12-04: tough, Energy Barrier, MK-51, Forcefield, ...), with the total prevented as `eventAmount`, once per
  // damage event. "Iron Man" is your identity in hero form (`YOUR_HERO`); damage prevented on Victor von Doom does
  // not count. "Each of up to X" different upgrades, 1 counter each, as Doctor Strange (07, Speed Cyclone 14006's
  // `chooseTarget(..., { count, upTo })`), X read from the event. `oncePerPhase` (Limit once per phase).
  "x.infamous-iron-man-aqt.08.the-iron-mage-response": response(
    on.damagePrevented({ to: YOUR_HERO }),
    { limit: oncePerPhase },
    chooseTarget("tech", TECH_YOU, { count: eventAmount, upTo: true }),
    addCounters("allPurpose", 1, chosen("tech")),
  ),

  // Forcefield: "Interrupt: When a friendly character would take any amount of damage, exhaust Forcefield and remove X
  // counters from it → prevent X of that damage." (I7) Modeled on Magic Shield (15008)
  // `on.damage(FRIENDLY_CHARACTER)` + `preventDamage`, with Power Man's (21012) chosen-count counter cost bound to X.
  "x.infamous-iron-man-aqt.09.forcefield-interrupt": interrupt(
    when.damage(FRIENDLY_CHARACTER),
    { cost: [exhaustThis, removeUpToCounters("allPurpose", ANY_NUMBER, { bind: "x" })] },
    preventDamage(varOf("x")),
  ),

  // Magic and Technology: "Hero Response: After you use this card to pay for an upgrade or event, place 1 all-purpose
  // counter on each Tech upgrade you control." The trigger is Special Funding's (50007) `on.youSpendThis({ toPlay })`;
  // `toPlay` hears only a play (`purpose: "playCard"`), so paying for an ability does not trigger it. The counters go
  // on once the paid card is played (the author's answer, RULINGS_REVIEW 2026-11-27: "after the card is played (in
  // play)"), so a Tech upgrade it paid for gets its counter too: `afterThatCardPlayed(eventTarget, ...)` (game #1208),
  // tied to the paid card itself and resolved at its cardPlayed point, before responses (RRG 1.8 p. 16). Two printed
  // [wild] icons (producesIcons fixed from the picture).
  "x.infamous-iron-man-aqt.10.magic-and-technology-response": heroResponse(
    on.youSpendThis({ toPlay: query(["upgrade", "event"]) }),
    afterThatCardPlayed(eventTarget, addCounters("allPurpose", 1, each(TECH_YOU))),
  ),

  // Recharge: "Hero Action: Place 2 all-purpose counters, divided as you choose among Tech upgrades you control, for
  // each resource spent to pay for this card." (I12) The count is the resources the cost took, `paid.count` (Swinging
  // Silk Kick 52003 / Wallcrawl 52004 read the same var), not the chosen X: a cost reduction or increase changes the
  // amount paid without changing X (RRG 1.8 "Non-Numerical Variable", p. 30), and overpaid resources were not paid for
  // the cost (RRG 1.8 "Cost", p. 13; PR #100 review 4806040737). "Divided as you choose" is one counter at a time on a
  // Tech upgrade of the player's choice, as Super Spies (50024) places its total of 3 one by one, repeated 2 x paid
  // times (`repeatTimes`, All-Points Bulletin 50003).
  "x.infamous-iron-man-aqt.11.recharge-action": heroAction(
    repeatTimes(scaled(varOf("paid.count"), { times: 2 }), ...placeOnATechUpgrade(1, "tech")),
  ),

  // Arcane Might: "Hero Action (thwart): Remove 2 threat from a scheme. Place 2 all-purpose counters on a Tech upgrade
  // you control." (I13) Modeled on Mark V Helmet (01037) / the thwart recipe (`label: "thwart"`, `thwartAScheme(2)`),
  // then Nick Fury (50002) for the counters.
  "x.infamous-iron-man-aqt.12.arcane-might-action": heroAction(
    { label: "thwart" },
    ...thwartAScheme(2),
    ...placeOnATechUpgrade(2, "tech"),
  ),

  // Repulsor Blast: "Hero Action (attack): Deal 2 damage to an enemy. Place 2 all-purpose counters on a Tech upgrade
  // you control." (I13) Modeled on Swinging Web Kick (01005) `heroAction({ label: "attack" }, attackAnEnemy(n))`, then
  // Nick Fury (50002) for the counters.
  "x.infamous-iron-man-aqt.13.repulsor-blast-action": heroAction(
    { label: "attack" },
    ...attackAnEnemy(2),
    ...placeOnATechUpgrade(2, "tech"),
  ),

  // =========================================================================
  // Nemesis set and obligation
  // =========================================================================

  // Damnation: "[star] Hinder 2[per_hero]." is a keyword (data). "Mephisto cannot take damage while this card is in
  // play." Modeled on Puppet Master / Black Tom Cassidy (40132): `rule({ kind: "cannotTakeDamage", target })`; the
  // constant only exists while Damnation is in play.
  "x.infamous-iron-man-aqt.14.damnation-constant": constant(rule({ kind: "cannotTakeDamage", target: MEPHISTO })),

  // Damnation: "Forced Response: After the player phase ends, deal 1 damage to each friendly character." (I14)
  // Modeled on Press Conference (50029) `forcedResponse(on.phaseEnding("player"), ...)` and Rogue Vessel (16143) for
  // the damage to each; "friendly character" is every identity and ally (`FRIENDLY_CHARACTER`).
  "x.infamous-iron-man-aqt.14.damnation-forced-response": forcedResponse(
    on.phaseEnding("player"),
    dealDamage(1, each(FRIENDLY_CHARACTER)),
  ),

  // Mephisto: "[star] Mephisto gets +1 SCH and +1 ATK for each upgrade the engaged player controls." (I15) Word for
  // word Taskmaster (08026): `gets(stat, countOf(query("upgrade", { controlledBy: engagedPlayerOf(self) })))`.
  "x.infamous-iron-man-aqt.15.mephisto-constant": constant(
    gets("sch", countOf(query("upgrade", { controlledBy: engagedPlayerOf(self) })), { self: true }),
    gets("atk", countOf(query("upgrade", { controlledBy: engagedPlayerOf(self) })), { self: true }),
  ),

  // Mephisto: "[star] Boost: Reveal this card." Modeled on Imprisoned (60150) `boost(revealCard(self, you))`: "you" in
  // a Boost is the player the activation is against, who reveals (and is engaged by) him.
  "x.infamous-iron-man-aqt.15.boost": boost(revealCard(self, you)),

  // The Devil's Machinations: "Forced Action: Exhaust this card → give the villain a facedown boost card and draw 1
  // card." Modeled on "Protect." (60106) `forcedAction({ cost: exhaustThis ... }, ...)`, with Soul Stone (21133)'s
  // facedown boost card (`giveBoostCard(theVillain, 1)`).
  "x.infamous-iron-man-aqt.16.forced-action": forcedAction(
    { cost: exhaustThis },
    giveBoostCard(theVillain, 1),
    draw(1),
  ),

  // The Devil's Machinations: "Alter-Ego Action: Exhaust this card → discard this card." Modeled on Press Conference
  // (50029) `alterEgoAction({ cost }, discard(self))`, its cost being this card instead of your identity.
  "x.infamous-iron-man-aqt.16.alter-ego-action": alterEgoAction({ cost: exhaustThis }, discard(self)),

  // The Devil's Machinations: "[star] Boost: Reveal this card." As Imprisoned (60150), an obligation with the same
  // Boost: `boost(revealCard(self, you))`.
  "x.infamous-iron-man-aqt.16.boost": boost(revealCard(self, you)),

  // Enough!: "When Revealed: Find Mephisto and Damnation and reveal them. If Mephisto was already in play, he
  // activates." Modeled on Batroc the Leaper (50163) `revealCard(find(...), you)` + `enemyActivates`. "Was already in
  // play" is read before the reveal (`setVar`, Sanctuary 21116), and a card already in play is not revealed again.
  // "He activates" against the player he is engaged with, not "against you" (author's answer to I16, 2026-11-27).
  "x.infamous-iron-man-aqt.17.when-revealed": whenRevealed(
    ifThen(exists(MEPHISTO), setVar("mephistoInPlay", 1)),
    ifThen(not(exists(MEPHISTO)), revealCard(find(MEPHISTO), you)),
    ifThen(not(exists(DAMNATION)), revealCard(find(DAMNATION), you)),
    ifThen(
      varAtLeast("mephistoInPlay"),
      enemyActivates(named("Mephisto"), { against: engagedPlayerOf(named("Mephisto")) }),
    ),
  ),

  // Road to Redemption: "Give to the Victor von Doom player. You may flip to alter-ego form. Choose: • Exhaust Victor
  // von Doom → remove Road to Redemption from the game. • Remove all counters from a Tech upgrade you control → discard
  // this obligation. If fewer than 3 counters were removed this way, this card gains surge." (I17) Modeled on Home by
  // Dawn (05025) via the shared obligation shape (`packObligation`, which adds "Discard this obligation"), and Boom
  // Boom (32090) `removeEachCounterFrom(..., { bind })` for "remove all counters ... removed this way", every type
  // (`"any"`). With 0 counters on the chosen upgrade, none were removed: fewer than 3, so surge. Custom erratum (Quin,
  // 2026-12-04, as Captain Marvel's Energy Channel): the cost arrow is read as an effect, so the option can always be
  // chosen, with no Tech upgrade too (README). The card's `text.current` carries the erratum wording, `text.printed`
  // the arrow (registry docs/card-json.md: "`current` is the text with errata"; as Energy Transfer, 38007).
  "x.infamous-iron-man-aqt.18b.obligation": packObligation("Victor von Doom", {
    label: "Remove all counters from a Tech upgrade you control",
    effects: [
      chooseTarget("tech", TECH_YOU),
      removeEachCounterFrom(chosen("tech"), "any", { bind: "removed" }),
      ifThen(not(varAtLeast("removed.amount", 3)), surge()),
    ],
  }),
});
