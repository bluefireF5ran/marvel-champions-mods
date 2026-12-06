/**
 * FF Campaign 2: Mole Man (by DesignHacker): every ability of the scenario pack, each modeled on the base-game card
 * named in its comment. The printed text is the authority, then the RRG (v1.8), the booklet's Q&A and the approved
 * scenario rulings (vault "Scenario rulings APPROVED", 2026-12-04).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Permanent, Setup, Victory, Guard, Patrol, Retaliate, Toughness,
 * Peril, Hazard) are card data.
 *
 * Dig (the booklet's keyword): "Dig X: discard the top X cards of the encounter deck." Every "dig" here is `dig(n)`,
 * one pack-level helper, so the three things that read a dig read it the same way:
 *   1. Cover of Darkness (10) "When you would dig for any amount, increase that amount by 2": the helper adds 2 for each
 *      Cover of Darkness in play to the amount, before anything is discarded. Its ability id is that reading
 *      (`coveredByEngineRule`, the helper being this pack's rule for the keyword).
 *   2. Amassing the Moloids 1B and Surfacing Moloids (21) react to a card "discarded while resolving the dig keyword":
 *      the helper raises the moment `ff-mole-man-dh.dig-discard` once per discarded card, carrying it as `dugCard`
 *      (Discard N cards from the encounter deck with `forEachDiscarded`, Taskmaster/Luminous, `discardEncounterCards`;
 *      the moment as Bishop's "After you resolve" answers, `raiseMoment` + `on.moment`).
 *   3. Radar Sense reads the star icons the dig discarded (`<bind>.starIcons`).
 * An empty encounter deck ends a dig early (the booklet's Q&A: dig until the deck runs out; `discardEncounterCards`
 * stops at an empty deck and does not reshuffle).
 */
import {
  addCounters,
  after,
  allOf,
  applyRuleUntil,
  attacksGainKeywords,
  bindTargets,
  boost,
  cards,
  modifyStat,
  putIntoPlay,
  selectCards,
  varAtLeast,
  chooseOne,
  chooseTarget,
  chosen,
  confuse,
  constant,
  countAmong,
  countersOn,
  countOf,
  coveredByEngineRule,
  definePackAbilities,
  discard,
  discardEncounterCards,
  each,
  endGame,
  enemyAttack,
  enemyScheme,
  exhaustYourHero,
  exists,
  extraBoostCardsForVillain,
  firstPlayer,
  flipCard,
  forcedInterrupt,
  forcedResponse,
  gainsKeyword,
  gainTraitUntil,
  gets,
  heroAction,
  ifThen,
  inCampaign,
  instead,
  min,
  modifyAttack,
  moveCounters,
  not,
  on,
  option,
  perHero,
  placeThreat,
  playerOrElse,
  product,
  query,
  raiseMoment,
  refMatches,
  repeatTimes,
  response,
  revealCard,
  rule,
  scaled,
  searchAndReveal,
  self,
  setup,
  setVar,
  spend,
  stateCheck,
  statOf,
  sum,
  takeDamage,
  theMainScheme,
  theVillain,
  valueAtLeast,
  varOf,
  victoryDisplayCount,
  withFewestCounters,
  withMostCounters,
  eventAmount,
  eventSource,
  controllerOf,
  chooseOneBy,
  when,
  whenDefeated,
  whenRevealed,
  you,
  yourIdentity,
  type Amount,
  cannotEnterPlay,
} from "@champions-digital-game/mod-sdk";

type EffectSpec = ReturnType<typeof discardEncounterCards>;
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;

const SUBTERRANEAN = trait("Subterranean");
const SUBTERRANEAN_MINION = query("minion", { trait: SUBTERRANEAN });
const EXIT = "Subterranean Exit";
/** The Subterranean Exit environments in play (their flipped faces have other names and are no longer Exits). */
const EXITS = query("environment", { name: EXIT });
const FLIPPABLE_EXITS = each(query("environment", { name: EXIT, canFlip: true }));
const GIGANTO = query("minion", { name: "Giganto" });
const COVER_OF_DARKNESS = query("attachment", { name: "Cover of Darkness" });
const MOLOID = "moloid";

/** The moment each card a dig discards raises, carrying that card as `dugCard`. */
const DIG_MOMENT = "ff-mole-man-dh.dig-discard";
/** The player resolving a dig: the player the ability is resolving for, else the first player (RRG 1.8 "First Player"). */
const DIGGER = playerOrElse(you, firstPlayer);
/** The player whose card dealt the damage (Mole Man's Visor). */
const DAMAGE_DEALER = controllerOf(eventSource);

/**
 * "Dig N": discard the top N cards of the encounter deck (+2 for each Cover of Darkness in play), raising the dig
 * moment for each card discarded. `bind` exposes the discarded cards (`chosen(bind)`) and their `.starIcons`.
 * Modeled on Taskmaster's "Discard the top N cards of the encounter deck" (`discardEncounterCards`, docs/phase7-wave2.md
 * §3.6) with `forEachDiscarded`, and the moment shape of Bishop's "After you resolve …" (`raiseMoment`, §3.39/§3.71).
 */
const dig = (n: Amount, bind = "dig", player = DIGGER): EffectSpec =>
  discardEncounterCards(sum(n, scaled(countOf(COVER_OF_DARKNESS), { times: 2 })), {
    bind,
    forEachDiscarded: { slot: "dugCard", effects: [raiseMoment(DIG_MOMENT, player, ["dugCard"])] },
  });

/** "Radar Sense": dig N, then reduce the attack's damage by 1 for each star icon the dig discarded. */
const radarSense = (n: number) =>
  // Modeled on Stealth Mastery (63014): "When you attack …, reduce the damage by 3" as `modifyAttack({ extraDamage: -3 })`
  // on a player's attack; the attack trigger on the attacked card as Whiplash (60081), `when.thisIsAttacked()`.
  forcedInterrupt(
    when.thisIsAttacked(),
    // "You" is the attacking player (the controller of the attacker), the player resolving this dig.
    dig(n, "radar", playerOrElse(controllerOf(eventSource), DIGGER)),
    modifyAttack({ extraDamage: scaled(varOf("radar.starIcons"), { times: -1 }) }),
  );

/** "Giganto gets +3[per_hero] hit points and …" on a flipped Exit. */
const gigantoGets = (...rest: ReturnType<typeof gets>[]) => constant(gets("hp", perHero(3), GIGANTO), ...rest);

/**
 * "Forced Interrupt: When a fifth Moloid counter would be placed here, search the encounter deck and discard pile for
 * Giganto and reveal it instead. Then, place 1[per_hero] threat on the main scheme."
 * Modeled on Prime Real Estate 1B (`tt` 55004b): `when.countersWouldBePlaced(type, "self")` with `instead(...)`, here
 * keeping the placement up to the fourth counter (`addCounters` `upTo`, Growth Spurt 16001b) so a placement of several
 * counters at once still fills the Exit to 4; the reveal as Rhino (II) (01095, `searchAndReveal`); the threat as
 * Ionic Boots (27148). `notWhileResolving` keeps the kept placement from retriggering this interrupt.
 */
const fifthMoloid = () =>
  forcedInterrupt(
    when.countersWouldBePlaced(MOLOID, "self"),
    {
      while: valueAtLeast(sum(countersOn(self, MOLOID), eventAmount), 5),
      notWhileResolving: true,
    },
    instead(
      addCounters(MOLOID, eventAmount, self, { upTo: 4 }),
      searchAndReveal("Giganto", ["deck", "discard"], DIGGER),
      placeThreat(perHero(1), theMainScheme),
    ),
  );

export default definePackAbilities({
  // =========================================================================
  // 01 Mole Man (villain, stages I-III)
  // =========================================================================
  "x.ff-mole-man-dh.01.radar-sense-i": radarSense(2),
  "x.ff-mole-man-dh.01.radar-sense-ii": radarSense(3),
  "x.ff-mole-man-dh.01.radar-sense-iii": radarSense(4),

  // =========================================================================
  // 04 Amassing the Moloids (main scheme)
  // =========================================================================

  // 1A "Setup: Advance to stage 1B." Modeled on The Break-In! 1A (01097a): `setup()` (the engine always continues onto
  // the B side). In campaign mode the booklet's campaign setup (p. 4) adds: "Search for Mole Man's Stave and attach it
  // to Mole Man. Place 1 Moloid counter on each Subterranean Exit." — under `inCampaign` (Zemo's Manipulations 50167a).
  // The campaign box itself (the campaign log, Namor's ally step and the expert hit points) is a separate pack.
  "x.ff-mole-man-dh.04a.setup": setup(
    ifThen(inCampaign, [searchAndReveal("Mole Man's Stave", ["deck", "discard"], firstPlayer), addCounters(MOLOID, 1, each(EXITS))]),
  ),
  // 1B "Forced Interrupt: When a Subterranean minion is discarded while resolving the dig keyword, place a Moloid
  // counter on the Subterranean Exit environment with the fewest Moloid counters (first player decides ties.)"
  // Answers the dig moment (raised once the card is in the discard pile, hence a response; see the header). The
  // fewest as the Board Member with the fewest secret counters (Baron Zemo, `aos` 50165a, `withFewestCounters`), the
  // first player choosing among the tied (RRG 1.8 "First Player", p. 19; `bindTargets` + `inSlot`).
  "x.ff-mole-man-dh.04b.dig-forced-interrupt": forcedResponse(
    on.moment(DIG_MOMENT, { anyPlayer: true }),
    { while: allOf(refMatches(chosen("moment.dugCard"), SUBTERRANEAN_MINION, { anywhere: true }), exists(EXITS)) },
    bindTargets("fewestExits", withFewestCounters(each(EXITS), MOLOID, { ties: "all" })),
    chooseTarget("moloidExit", query("environment", { inSlot: "fewestExits" }), { chooser: firstPlayer }),
    addCounters(MOLOID, 1, chosen("moloidExit")),
  ),

  // =========================================================================
  // 05 Monster Isle (environment)
  // =========================================================================

  // "Hero Action: Exhaust your hero → move X Moloid counters from 1 copy of Subterranean Exit to other environments in
  // play (including this one) divided as you choose, where X is equal to your ATK."
  // Modeled on Safe House #30 (54007, an encounter-side environment's action with an exhaust cost; here
  // `exhaustYourHero`, Magic Crowbar) and the Green Goblin glider move (`moveCounters`, MC27 p. 17), one counter at a
  // time so the player divides them (All-Points Bulletin 50003, `repeatTimes`). X is capped at the counters there.
  // The number moved is carried to Mole Man's Visor (12) by a moment.
  "x.ff-mole-man-dh.05.hero-action": heroAction(
    { cost: exhaustYourHero },
    chooseTarget("isleFrom", query("environment", { name: EXIT, hasCounter: MOLOID })),
    setVar("isleFrom.moved", min(statOf(yourIdentity, "atk"), countersOn(chosen("isleFrom"), MOLOID))),
    repeatTimes(
      varOf("isleFrom.moved"),
      chooseTarget("isleTo", query("environment", { not: { inSlot: "isleFrom" } })),
      moveCounters(chosen("isleFrom"), chosen("isleTo"), MOLOID, 1),
    ),
    raiseMoment("ff-mole-man-dh.moloids-moved", you, ["isleFrom"]),
  ),
  // "If there are 4 copies of Giganto in the victory display, the players win the game."
  // Modeled on Kang's stage 3 standing "If …" (`stateCheck`) and the victory-display count of Mission Planning
  // (`victoryDisplayCount`); the win as `endGame("win", "cardAbility")` (docs/phase7-wave2.md §3.4).
  "x.ff-mole-man-dh.05.alternate-win": stateCheck(
    valueAtLeast(victoryDisplayCount(GIGANTO), 4),
    endGame("win", "cardAbility"),
  ),

  // =========================================================================
  // 06-09 Subterranean Exit (environment) / Vicious!, Quickened!, Protective!, Enraged!
  // =========================================================================
  "x.ff-mole-man-dh.06a.fifth-moloid-forced-interrupt": fifthMoloid(),
  "x.ff-mole-man-dh.07a.fifth-moloid-forced-interrupt": fifthMoloid(),
  "x.ff-mole-man-dh.08a.fifth-moloid-forced-interrupt": fifthMoloid(),
  "x.ff-mole-man-dh.09a.fifth-moloid-forced-interrupt": fifthMoloid(),

  // "Giganto gets +3[per_hero] hit points and gains villainous." Modeled on From Every Direction (27146,
  // `gainsKeyword`) and Formidable Foe (24049b), with `gets("hp", perHero(...))` as Tower Defense's per-player HP.
  "x.ff-mole-man-dh.06b.vicious-constant": gigantoGets(gainsKeyword({ name: "villainous" }, GIGANTO)),
  // "Giganto gets +3[per_hero] hit points and +1 SCH and gains quickstrike." Same shape.
  "x.ff-mole-man-dh.07b.quickened-constant": gigantoGets(
    gets("sch", 1, GIGANTO),
    gainsKeyword({ name: "quickstrike" }, GIGANTO),
  ),
  // "Giganto gets +3[per_hero] hit points and gains guard." Same shape.
  "x.ff-mole-man-dh.08b.protective-constant": gigantoGets(gainsKeyword({ name: "guard" }, GIGANTO)),
  // "Giganto gets +3[per_hero] hit points and +1 ATK and his attacks gain piercing." Same shape; the piercing as
  // Hawkeye's Bow (`attacksGainKeywords` with `attacker`).
  "x.ff-mole-man-dh.09b.enraged-constant": gigantoGets(
    gets("atk", 1, GIGANTO),
    attacksGainKeywords(["piercing"], { attacker: GIGANTO }),
  ),

  // =========================================================================
  // 10 Cover of Darkness (attachment)
  // =========================================================================

  // "Forced Interrupt: When you would dig for any amount, increase that amount by 2." Read by the `dig` helper
  // (see the header): kept as an engine-rule id so coverage stays exact (Nathan Summers 40001b shape).
  "x.ff-mole-man-dh.10.dig-forced-interrupt": coveredByEngineRule(),
  // "Hero Response: After a copy of Giganto is added to the victory display, discard this card."
  // Modeled on Thanos's Helmet (21118), an encounter attachment's "Hero Response: … discard this card" written as
  // `response(...)` (any player may use it); the trigger as Atonement (59001a), `on.leavesPlay(q, { to: "victoryDisplay" })`.
  "x.ff-mole-man-dh.10.hero-response": response(
    after.leavesPlay(GIGANTO, { to: "victoryDisplay" }),
    discard(self),
  ),
  // "[star] Boost: Dig 2." Modeled on Black Cat's boost discard (`boost`, 01002) with this pack's `dig`.
  "x.ff-mole-man-dh.10.boost": boost(dig(2)),

  // =========================================================================
  // 11 Mole Man's Stave (attachment, +1 ATK is data)
  // =========================================================================

  // "Forced Response: After Mole Man attacks and damages your hero, dig 1." Modeled on Ionic Boots (27148):
  // `after.enemyAttacks("host", { damagesYou: true })`.
  "x.ff-mole-man-dh.11.forced-response": forcedResponse(after.enemyAttacks("host", { damagesYou: true }), dig(1)),
  // "Hero Action: Spend [energy][physical] resources → discard this attachment." Modeled on Hysteria (02020):
  // `heroAction({ cost: spend(...) }, discard(self))`.
  "x.ff-mole-man-dh.11.hero-action": heroAction({ cost: spend({ energy: 1, physical: 1 }) }, discard(self)),
  // "[star] Boost: Dig 3." As Cover of Darkness's boost.
  "x.ff-mole-man-dh.11.boost": boost(dig(3)),

  // =========================================================================
  // 12 Mole Man's Visor (attachment)
  // =========================================================================

  // "Forced Response: After your hero deals damage to Mole Man, choose to either take 1 damage or dig 2."
  // Modeled on Schadenfreude (16032): `after.youDealDamage`'s damage dealt by a player's identity, event, resource or
  // upgrade, here to the attached villain ("host") and by any player's (an encounter card has no "you" of its own;
  // the spread-and-narrow shape of Stealth Mastery 63014); "deals damage" is the dealt reading of `on.damage` (RRG 1.8
  // "Prevent"). The choice as Hunting Down Heroes (04096b), "choose to either take damage or …", made by the player whose card
  // dealt the damage (`chooseOneBy(controllerOf(eventSource))`, as X-Mansion's `controllerOf`).
  "x.ff-mole-man-dh.12.forced-response": forcedResponse(
    { ...after.damage("host", { dealt: true }), sourceIs: { categories: ["identity", "event", "resource", "upgrade"] } },
    chooseOneBy(DAMAGE_DEALER, option("Take 1 damage", takeDamage(1, DAMAGE_DEALER)), option("Dig 2", dig(2))),
  ),
  // "Hero Response: After you move 2 or more Moloid counters from a copy of Subterranean Exit this turn, discard this
  // attachment." Answers the moment Monster Isle's action raises with the number it moved (Bishop's "After you
  // resolve …", `on.moment` reading a carried var in `while`), as an encounter attachment's `response(...)` (Thanos's
  // Helmet 21118). Reading: 2 or more in one use of the action (see README).
  "x.ff-mole-man-dh.12.hero-response": response(
    on.moment("ff-mole-man-dh.moloids-moved"),
    { while: valueAtLeast(varOf("moment.isleFrom.moved"), 2) },
    discard(self),
  ),

  // =========================================================================
  // 13 Giganto (minion x4)
  // =========================================================================

  // "This card cannot enter play unless it is revealed." The SDK's own example for this card (engine-only-features.ts,
  // `cannot-enter-play-unless-revealed`, game #1214): a rule read from the card while it is out of play; a reveal puts
  // it into play, an effect that puts it into play does not.
  "x.ff-mole-man-dh.13.constant": constant(rule(cannotEnterPlay({ self: true }, { exceptRevealed: true }))),  // "When Revealed: Flip a Subterranean Exit environment with 4 Moloid counters on it (max once per phase). If you
  // cannot, discard this card and dig 4."
  // Modeled on the Psi-Katana flip (`flipCard` among cards that `canFlip`, Psylocke 41025) and Body Swapped's
  // `cannotFlip` rule, held to the end of the phase (`applyRuleUntil`, Defend Our City 61029) to express "max once
  // per phase" across every copy; "the Exit with the most counters" as Baron Zemo's (`withMostCounters`). The
  // fallback as Sound the Alarms' "If you cannot" (`ifThen` … otherwise).
  "x.ff-mole-man-dh.13.when-revealed": whenRevealed(
    ifThen(
      valueAtLeast(
        countersOn(
          withMostCounters(FLIPPABLE_EXITS, MOLOID, { ties: "first" }),
          MOLOID,
        ),
        4,
      ),
      [
        bindTargets(
          "fullExits",
          withMostCounters(FLIPPABLE_EXITS, MOLOID, { ties: "all" }),
        ),
        chooseTarget("fullExit", query("environment", { inSlot: "fullExits" }), { chooser: DIGGER }),
        flipCard(chosen("fullExit")),
        applyRuleUntil({ kind: "cannotFlip", target: EXITS }, "endOfPhase"),
      ],
      [discard(self), dig(4)],
    ),
  ),
  // "[star] Boost: Reveal this minion." Modeled on Sound the Alarms (16140): `boost(revealCard(self, firstPlayer))`.
  "x.ff-mole-man-dh.13.boost": boost(revealCard(self, firstPlayer)),

  // =========================================================================
  // 14 Moloid Diggers (minion x5)
  // =========================================================================

  // "When Revealed: Dig X, where X is the number of Subterranean minions in play." Modeled on From Every Direction
  // (27146, `countOf(query(...))`).
  "x.ff-mole-man-dh.14.when-revealed": whenRevealed(dig(countOf(SUBTERRANEAN_MINION))),
  // "When Defeated: Dig 2." Modeled on Crossbones' Assault's `whenDefeated` (04070).
  "x.ff-mole-man-dh.14.when-defeated": whenDefeated(dig(2)),
  // "[star] Boost: Reveal this card." As Giganto's boost (Sound the Alarms 16140).
  "x.ff-mole-man-dh.14.boost": boost(revealCard(self, firstPlayer)),

  // =========================================================================
  // 15 Moloid Gargantuan (minion)
  // =========================================================================

  // "Forced Response: After Moloid Gargantuan enters play, dig 1. If a Subterranean minion was discarded this way,
  // Mole Man attacks you." Modeled on Falcon's "for each treachery looked at this way" (`countAmong(chosen(...))`) and
  // "Fight Me, Coward!" (19003, "The villain attacks you", `enemyAttack(theVillain)`).
  "x.ff-mole-man-dh.15.forced-response": forcedResponse(
    after.entersPlay("self"),
    dig(1, "gargantuan"),
    ifThen(valueAtLeast(countAmong(chosen("gargantuan"), SUBTERRANEAN_MINION), 1), enemyAttack(theVillain)),
  ),

  // =========================================================================
  // 16 Moloid Sentry (minion x4)
  // =========================================================================

  // "When Defeated: Dig 2." As Moloid Diggers.
  "x.ff-mole-man-dh.16.when-defeated": whenDefeated(dig(2)),
  // "[star] Boost: Dig 2." As Cover of Darkness's boost.
  "x.ff-mole-man-dh.16.boost": boost(dig(2)),

  // 17 Subterranean Packbeast: "[star] When Revealed: Dig 3. Put each Moloid Digger minion discarded this way into play
  // engaged with you. If no minions were put into play this way, Subterranean Packbeast gets +1 ATK and +1 SCH."
  // The dig as everywhere here (`dig`, bound); "each ... discarded this way into play engaged with you" as Overrun
  // (`gob` 02028: `selectCards` of the bound discards, then `putIntoPlay` for that player); "if no minions were put into
  // play" from `putIntoPlay`'s `<bind>.count`; the lasting +1 ATK / +1 SCH as `modifyStat(..., "whileInPlay")`, the
  // SDK's own example of this card (game #1213).
  "x.ff-mole-man-dh.17.when-revealed": whenRevealed(
    dig(3, "packbeastDig"),
    selectCards("packbeastDiggers", cards(chosen("packbeastDig"), query("minion", { name: "Moloid Diggers" }))),
    putIntoPlay(chosen("packbeastDiggers"), DIGGER, { bind: "packbeastEntered" }),
    ifThen(not(varAtLeast("packbeastEntered.count")), [
      modifyStat("atk", 1, self, "whileInPlay"),
      modifyStat("sch", 1, self, "whileInPlay"),
    ]),
  ),

  // =========================================================================
  // 18 Tricephalous (minion)
  // =========================================================================

  // "Forced Response: After Tricephalous is attacked, place 1 head counter here (to a maximum of 3)."
  // Modeled on Whiplash (60081, `after.thisIsAttacked()`) and Growth Spurt's "(to a maximum of 10)" (`addCounters` `upTo`).
  "x.ff-mole-man-dh.18.forced-response": forcedResponse(after.thisIsAttacked(), addCounters("head", 1, self, { upTo: 3 })),
  // "Tricephalous cannot be defeated while it has fewer than 3 head counters on it." Modeled on Proxima Midnight
  // (21092): `rule({ kind: "cannotBeDefeated", target: { self: true }, while })`.
  "x.ff-mole-man-dh.18.constant": constant(
    rule({ kind: "cannotBeDefeated", target: { self: true }, while: not(valueAtLeast(countersOn(self, "head"), 3)) }),
  ),

  // =========================================================================
  // 19 Critical Mass (side scheme)
  // =========================================================================

  // "Forced Interrupt: When Mole Man activates, if each Subterranean Exit environment has 1 or more Moloid counters on
  // it, give him 1 additional boost card." Modeled on Songbird (50143): `when.enemyActivates(...)` +
  // `modifyAttack({ extraBoostCards: 1 })`; "each … has 1 or more" as no Exit without a counter.
  "x.ff-mole-man-dh.19.forced-interrupt": forcedInterrupt(
    when.enemyActivates(query("villain")),
    { while: not(exists(query("environment", { name: EXIT, not: { hasCounter: MOLOID } }))) },
    modifyAttack({ extraBoostCards: 1 }),
  ),
  // "[star] Boost: Give Mole Man 1 additional boost card for this activation." Modeled on Under Pressure (40202).
  "x.ff-mole-man-dh.19.boost": boost(extraBoostCardsForVillain(1)),

  // =========================================================================
  // 20 Overrun with Moloids! (side scheme, hazard)
  // =========================================================================

  // "When Revealed: Place 1[per_hero] additional threat here for each Subterranean Exit environment in play."
  // Modeled on From Every Direction (27146): `placeThreat(countOf(...), ...)`, times the player count.
  "x.ff-mole-man-dh.20.when-revealed": whenRevealed(placeThreat(product(perHero(1), countOf(EXITS)), self)),
  // "[star] Boost: Place 1 threat on the main scheme for each Subterranean Exit in play." Same shape.
  "x.ff-mole-man-dh.20.boost": boost(placeThreat(countOf(EXITS), theMainScheme)),

  // =========================================================================
  // 21 Surfacing Moloids (side scheme)
  // =========================================================================

  // "When Revealed: Dig 2."
  "x.ff-mole-man-dh.21.when-revealed": whenRevealed(dig(2)),
  // "Forced Interrupt: When resolving the dig keyword, reveal the first Moloid Digger or Moloid Sentry minion you
  // discard each turn." Answers the dig moment (see the header); once per turn for each player (`limit` per
  // `eventPlayer`, Med Lab's per-player limit shape); the reveal as Black Mountain's boost (65028, `revealCard`).
  "x.ff-mole-man-dh.21.forced-interrupt": forcedResponse(
    on.moment(DIG_MOMENT, { anyPlayer: true }),
    {
      limit: { count: 1, period: "turn", per: "eventPlayer" },
      while: refMatches(
        chosen("moment.dugCard"),
        query("minion", { anyOf: [{ name: "Moloid Diggers" }, { name: "Moloid Sentry" }] }),
        { anywhere: true },
      ),
    },
    revealCard(chosen("moment.dugCard"), you),
  ),
  // "[star] Boost: Dig 2."
  "x.ff-mole-man-dh.21.boost": boost(dig(2)),

  // =========================================================================
  // 22 Dark Dealings (treachery x2, peril)
  // =========================================================================

  // "When Revealed: Choose one: • Dig 3. Dig 2. Dig 1. • Mole Man schemes. • Confuse your identity."
  // Modeled on Dark Dealings (24050, "the villain schemes", `enemyScheme(theVillain)`) and Telekinetic Dragon
  // (41029, "confuse your identity").
  "x.ff-mole-man-dh.22.when-revealed": whenRevealed(
    chooseOne(
      option("Dig 3. Dig 2. Dig 1.", dig(3, "dig3"), dig(2, "dig2"), dig(1, "dig1")),
      option("Mole Man schemes", enemyScheme(theVillain)),
      option("Confuse your identity", confuse(yourIdentity)),
    ),
  ),

  // =========================================================================
  // 23 More Moloids! (treachery x2)
  // =========================================================================

  // "When Revealed: Place a total of 4 Moloid counters on copies of the Subterranean Exit environment divided as you
  // choose. Then, place X[per_hero] threat on the main scheme, where X is the number of Subterranean Exit
  // environments you placed a counter on this way."
  // Divided as All-Points Bulletin (50003): first the Exits that get counters (at least 1 each, `chooseTarget` with
  // `count`/`upTo`), then the rest one at a time among them (`repeatTimes`); X read from the chosen Exits
  // (`countAmong`, Falcon). The threat as From Every Direction (27146).
  "x.ff-mole-man-dh.23.when-revealed": whenRevealed(
    chooseTarget("moreExits", EXITS, { count: min(4, countOf(EXITS)), upTo: true }),
    addCounters(MOLOID, 1, chosen("moreExits")),
    repeatTimes(
      sum(4, scaled(countAmong(chosen("moreExits"), {}), { times: -1 })),
      chooseTarget("moreOne", query("environment", { name: EXIT, inSlot: "moreExits" })),
      addCounters(MOLOID, 1, chosen("moreOne")),
    ),
    placeThreat(product(perHero(1), countAmong(chosen("moreExits"), {})), theMainScheme),
  ),
});
