/**
 * Human Torch (by DesignHacker; Hitch template): every ability of the pack, each modeled on the base-game card named in
 * its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text does not
 * override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (T1-T6, cited below).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * Flame counters: a counter type on enemies, at most 3 on each (the identity's own text, `counterLimit`). The engine
 * places only what fits and announces that capped number to "would be placed" interrupts, so Flame On! deals damage
 * only for counters actually placed (T5, the author: no damage past the cap). The cap counts in target validity (RRG
 * 1.8 "Target", p. 42; PR #1204 `resolve/target-validity.ts`, `addCountersCanAffect`): an ability whose only effect on a
 * target is placing flame counters (Spark, Radiate's attack) does not offer an enemy at 3 or Hydro-Man; Nova Flame
 * still does, as its 7 damage can affect it.
 *
 * Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR #1204): Radiate's Action half uses its
 * `chooseTargetCost` count and `removeAllCounters` over the chosen cards (#1172).
 */
import {
  action,
  addCounters,
  alterEgoAction,
  anAttackableEnemy,
  andThen,
  anyOf,
  aScheme,
  attack,
  boost,
  cards,
  changeForm,
  chooseCards,
  chooseOne,
  chooseOneBy,
  chooseTarget,
  chooseTargetCost,
  chosen,
  constant,
  counterLimit,
  countersOn,
  dealDamage,
  dealIndirectDamage,
  definePackAbilities,
  discardThis,
  draw,
  each,
  eachPlayer,
  eventAmount,
  eventSource,
  eventTarget,
  exhaust,
  exhaustThis,
  exhaustYourHero,
  exists,
  forEachPlayer,
  gainTraitUntil,
  gets,
  heal,
  heroAction,
  heroResource,
  heroResponse,
  identityOf,
  ifThen,
  interrupt,
  moveCards,
  not,
  on,
  oncePerPhase,
  oncePerRound,
  option,
  putIntoPlay,
  query,
  ready,
  refMatches,
  removeAllCounters,
  removeCounter,
  removeEachCounterFrom,
  removeThreat,
  repeatTimes,
  scaled,
  response,
  self,
  shuffleDeck,
  stun,
  thatPlayer,
  thwart,
  valueAtLeast,
  varAtLeast,
  varOf,
  whenRevealed,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
  zone,
  placeThreat,
  theVillain,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const FIRE = trait("Fire");

const FLAME = "flame";
const FIRE_CARD = query([], { trait: FIRE });
const HYDRO_MAN = query("minion", { name: "Hydro-Man" });
/** Enemies with at least one flame counter: what "remove all flame counters from enemies in play" reaches. */
const ENEMIES_WITH_FLAME = each(query("enemy", { hasCounter: FLAME }));

/** "Change to [form]" heard by a card in play (Ice Slide 46006: the identity's form change, filtered by its new form). */
const youChangeTo = (to: "hero" | "alterEgo") => ({
  ...on.youChangeIdentityForm(),
  eventIs: { change: "identity", to },
});

export default definePackAbilities({
  // =========================================================================
  // 01a Human Torch (hero) / Johnny Storm (alter-ego)
  // =========================================================================

  // Flame On!: "Interrupt: When you place a flame counter on an enemy, deal 1 damage to that enemy." One trigger per
  // counter (T1, the owner, 2026-11-25): placing 3 at once deals 1 damage three times, each its own instance (a tough
  // card stops only the first). `on.countersWouldBePlaced` hears `addCounters` with the number that fits under the cap
  // (Prime Real Estate 1B, 55058: per counter), so no damage past the cap (T5). "When *you* place": the event names
  // the placing player, and `playerIs: "controller"` keeps it to Torch's player: the filter `on.countersPlaced(..., {
  // by: "you" })` adds, spread onto an interrupt pattern as Lucky Break (40048) does. Another seat's flame counters
  // (any pack's) do not trigger it (PR #101 review 4806041134).
  "x.human-torch-dh.01a.flame-on": interrupt(
    { ...on.countersWouldBePlaced(FLAME, query("enemy")), playerIs: "controller" },
    repeatTimes(eventAmount, dealDamage(1, eventTarget)),
  ),
  // "An enemy cannot have more than 3 flame counters on them." The second sentence of Flame On!, a constant of the
  // identity (Synergy environments' `counterLimit`, 55052), written here as its own ability on the hero face.
  "x.human-torch-dh.01a.flame-limit": constant(counterLimit(FLAME, 3, query("enemy"))),

  // Ignition: "Action: Exhaust Johnny Storm -> search the top 4 cards of your deck for a Fire card and add it to your
  // hand. If no cards were added to your hand this way, ready Johnny Storm. (Limit once per round.)" Jessica Drew's
  // Apartment (04034): pick among the top 4 (none if there is no Fire card), shuffle (RRG 1.8 "Search", p. 39).
  "x.human-torch-dh.01b.ignition": alterEgoAction(
    { cost: exhaustThis, limit: oncePerRound },
    chooseCards("found", zone("deck", you, { top: 4, filter: FIRE_CARD }), { min: 0, max: 1 }),
    moveCards(cards(chosen("found")), "hand", "added"),
    shuffleDeck(),
    ifThen(not(varAtLeast("added.count")), ready(yourIdentity)),
  ),

  // =========================================================================
  // 02 The Thing (ally)
  // =========================================================================

  // Toughness is data. "Response: After The Thing defends, ready him. (Limit once per phase.)"
  "x.human-torch-dh.02.the-thing-response": response(
    on.defends({ self: true }),
    { limit: oncePerPhase },
    ready(self),
  ),

  // =========================================================================
  // 03 Johnny's Workshop (support)
  // =========================================================================

  // "Response: After you change to Johnny Storm, draw 1 card."
  "x.human-torch-dh.03.johnnys-workshop-response": response(youChangeTo("alterEgo"), draw(1)),
  // "Response: After you change to Human Torch, ready a Fire card." Human Torch himself has the Fire trait, so he can be
  // the card readied (T6, the author). Any Fire card in play.
  "x.human-torch-dh.03.johnnys-workshop-response-2": response(
    youChangeTo("hero"),
    chooseTarget("fire", FIRE_CARD),
    ready(chosen("fire")),
  ),

  // =========================================================================
  // 04 Unstable Uniform (upgrade)
  // =========================================================================

  // "Human Torch gets +1 DEF." (Armored Vest, 01064.)
  "x.human-torch-dh.04.unstable-uniform-constant": constant(gets("def", 1, YOUR_HERO)),
  // "Hero Response: After you take damage from an attack, place a flame counter on the attacker." Damage your identity
  // took from an attack, its source the attacker; flame counters go on enemies only.
  "x.human-torch-dh.04.unstable-uniform-response": heroResponse(
    on.damage(YOUR_IDENTITY, { fromAttack: true, taken: true }),
    { while: refMatches(eventSource, query("enemy")) },
    addCounters(FLAME, 1, eventSource),
  ),

  // =========================================================================
  // 05 Internal Combustion (upgrade)
  // =========================================================================

  // "Hero Action: Remove 3 flame counters from an enemy and discard Internal Combustion -> draw 3 cards." 4K Digital
  // Camcorder (61009): the enemy picked as part of the cost, then the counters removed from it.
  "x.human-torch-dh.05.internal-combustion-action": heroAction(
    {
      cost: [
        chooseTargetCost(query("enemy", { hasCounter: FLAME }), "burning"),
        removeCounter(FLAME, 3, { from: chosen("burning") }),
        discardThis,
      ],
    },
    draw(3),
  ),

  // =========================================================================
  // 06 Spark (upgrade)
  // =========================================================================

  // "Hero Resource: Exhaust Spark -> generate a [energy] resource for a Fire card." (Finesse, 04033.)
  "x.human-torch-dh.06.spark-resource": heroResource({ energy: 1 }, { cost: exhaustThis, generatesFor: FIRE_CARD }),
  // "Hero Action: Exhaust Spark -> place a flame counter on an enemy." Its only effect is the counter, so an enemy at
  // 3 flame counters and Hydro-Man are no valid targets (RRG 1.8 "Target", p. 42; PR #1204 `addCountersCanAffect`).
  "x.human-torch-dh.06.spark-action": heroAction(
    { cost: exhaustThis },
    chooseTarget("enemy", query("enemy")),
    addCounters(FLAME, 1, chosen("enemy")),
  ),

  // =========================================================================
  // 07 Fly-By (event)
  // =========================================================================

  // "Hero Action (thwart): Remove 2 threat from a scheme, then remove 1 threat from a scheme for each flame counter on
  // the villain." Each further threat is its own "a scheme" (RRG 1.8 "For Each", p. 20), the same ability's thwart.
  // The "then" is `andThen` (RRG 1.8 "Then", p. 44), as core Crisis Interdiction (01012) scripts its "Remove 2 threat
  // from a scheme. Then, ...". A scheme with less than 2 threat loses what it has and the further threat still comes
  // off: the thwart does as much as it can (FFG ruling, September 10, 2026 - Ruling 1, The King's Gambit). A scheme
  // whose threat cannot be removed (a crisis icon) is no target (RRG 1.8 "Target", p. 43).
  "x.human-torch-dh.07.fly-by-action": heroAction(
    { label: "thwart" },
    aScheme("scheme"),
    thwart(2, chosen("scheme")),
    andThen(repeatTimes(countersOn(theVillain, FLAME), aScheme("next"), removeThreat(1, chosen("next")))),
  ),

  // =========================================================================
  // 08 Blaze and Daze (event)
  // =========================================================================

  // "Hero Action (attack): Deal 4 damage to an enemy. Then, if they have 3 flame counters on them, remove all those
  // counters and stun that enemy." (Electrical Discharge, 54006, for the stun after the attack.) "Then, if" is
  // `andThen(ifThen(...))` (RRG 1.8 "Then", p. 44; docs/then-sweep.md, Armored Rhino Suit 01098). Damage a tough card
  // prevents is still dealt (RRG 1.8 "Prevent", p. 35; `the-thing-dh`'s Human Torch ally), so the attack resolved and
  // the counters and stun follow; an attack not made (a stunned Human Torch) resolves nothing.
  "x.human-torch-dh.08.blaze-and-daze-action": heroAction(
    { label: "attack" },
    anAttackableEnemy("enemy"),
    attack(4, chosen("enemy")),
    andThen(
      ifThen(valueAtLeast(countersOn(chosen("enemy"), FLAME), 3), [
        removeEachCounterFrom(chosen("enemy"), FLAME),
        stun(chosen("enemy")),
      ]),
    ),
  ),

  // =========================================================================
  // 09 Radiate (event, cost X)
  // =========================================================================

  // "Choose one:" between its two abilities: the player plays the card for one of them (T2; RRG 1.8 "Event", p. 18).
  // "Hero Action (attack): Place 2 flame counters on X enemies." X is the cost paid (`specialCost: "X"`, var `x`).
  // Shield Toss (03006) for "X enemies" of an attack: enemies your identity may attack (Guard), X of them or as many as
  // there are (the engine's `chooseTarget.count`). A stunned Human Torch loses the stun instead (the engine's attack
  // label). Hydro-Man and an enemy at 3 flame counters are no valid targets: the counters are the attack's only effect
  // on them (RRG 1.8 "Target", p. 42; PR #1204 `addCountersCanAffect` judges `addCounters` against a `counterLimit`).
  "x.human-torch-dh.09.radiate-action": heroAction(
    { label: "attack" },
    chooseTarget("enemies", query("enemy", { attackableBy: yourIdentity }), { count: varOf("x") }),
    addCounters(FLAME, 2, chosen("enemies")),
  ),
  // "Action: Remove all flame counters from X enemies -> change your form, then heal 1 damage for each flame counter
  // removed this way (to a maximum of 5)." The engine-only example `engine-only.choose-targets-count-x` of PR #1204
  // (#1172): X enemies with a flame counter picked as the cost (`chooseTargetCost` with `count: varOf("x")`, exactly X,
  // `minX: 1` since X = 0 picks none), every flame counter taken off each (`removeAllCounters`, summed into
  // `removed`). Not a Hero Action: either form. "Change your form" is a card effect (Spectral Shift's `bind`,
  // `invisible-woman-dh`), and "then" heals only if the form changed (RRG 1.8 "Then", p. 44). The heal goes to your
  // identity, capped with `scaled(..., { max: 5 })` (Band Together's "to a maximum of").
  "x.human-torch-dh.09.radiate-action-2": action(
    {
      minX: 1,
      cost: {
        ...chooseTargetCost(query("enemy", { hasCounter: FLAME }), "radiated", { count: varOf("x") }),
        ...removeAllCounters(FLAME, { from: chosen("radiated"), bind: "removed" }),
      },
    },
    changeForm(you, undefined, { bind: "form" }),
    ifThen(varAtLeast("form.changed"), heal(scaled(varOf("removed"), { max: 5 }), yourIdentity)),
  ),

  // =========================================================================
  // 10 Nova Flame (event)
  // =========================================================================

  // "Hero Action (attack): Exhaust Human Torch -> place up to 3 flame counters on an enemy, then deal 7 damage to that
  // enemy. This attack gains overkill." Up to 3 is the player's number; the cap holds it lower on an enemy that
  // already has some (T5). An effect's "up to N" places at least one when it can (owner decision Q16,
  // docs/phase7-wave3.md §4; Agile Flight): none only on an enemy that cannot take one, Hydro-Man (cap 0) or an enemy
  // at the cap of 3. The 7 damage follows whatever was placed. Metal Punch (54005) for the overkill attack. A minion
  // Flame On! defeats before the damage has left play, and the attack deals nothing to it (or past it).
  // The "then" is `andThen` (RRG 1.8 "Then", p. 44). "Up to 3" with none that can be placed is fully resolved by placing
  // none (do as much as you can: FFG ruling, September 10, 2026 - Ruling 1), so the 7 damage follows. That is also
  // why such an enemy is a valid target at all (RRG 1.8 "Target", p. 42; FFG rulings March 19, 2026 - Ruling 2 and
  // April 30, 2026 - Ruling 1: valid while any part of the ability can affect it; SDK thread verdict, PR #1204).
  "x.human-torch-dh.10.nova-flame-action": heroAction(
    { label: "attack", cost: exhaustYourHero },
    anAttackableEnemy("enemy"),
    chooseOne(
      option("Place 3 flame counters", addCounters(FLAME, 3, chosen("enemy"))),
      option("Place 2 flame counters", addCounters(FLAME, 2, chosen("enemy"))),
      option("Place 1 flame counter", addCounters(FLAME, 1, chosen("enemy"))),
      option("Place no flame counters", {
        when: anyOf(refMatches(chosen("enemy"), HYDRO_MAN), valueAtLeast(countersOn(chosen("enemy"), FLAME), 3)),
      }),
    ),
    andThen(attack(7, chosen("enemy"), { overkill: true })),
  ),

  // =========================================================================
  // 11 Hydro-Man (minion, nemesis)
  // =========================================================================

  // "Hydro-Man cannot have flame counters placed on him." A cap of 0 (`counterLimit`).
  "x.human-torch-dh.11.hydro-man-constant": constant(counterLimit(FLAME, 0, { self: true })),
  // "[star] Boost: Put Hydro-Man into play engaged with you." (Klaw, 01121.)
  "x.human-torch-dh.11.boost": boost(putIntoPlay(self, you)),

  // =========================================================================
  // 12 Dam It (side scheme, nemesis)
  // =========================================================================

  // "When Revealed: Remove all flame counters from enemies in play. Then, place 1 additional threat here for each flame
  // counter removed this way." (Boom Boom, 32090: `removeEachCounterFrom` with the total bound.)
  "x.human-torch-dh.12.when-revealed": whenRevealed(
    removeEachCounterFrom(ENEMIES_WITH_FLAME, FLAME, { bind: "removed" }),
    placeThreat(varOf("removed.amount"), self),
  ),

  // =========================================================================
  // 13 Tidal Surge (treachery, nemesis)
  // =========================================================================

  // Surge is data. "When Revealed: If Hydro-Man is in play, each player must choose to either exhaust their identity or
  // take 3 indirect damage." Avalanche (14026), the same two options.
  "x.human-torch-dh.13.when-revealed": whenRevealed(
    ifThen(
      exists(HYDRO_MAN),
      forEachPlayer(
        eachPlayer,
        chooseOneBy(
          thatPlayer,
          // Only a ready identity: a player must choose an option they can fulfill (Sonic Boom 01123, Klaw, FFG
          // ruling: "you must choose an option that you can fulfill").
          option(
            "Exhaust your identity",
            { when: refMatches(identityOf(thatPlayer), query("identity", { exhausted: false })) },
            exhaust(identityOf(thatPlayer)),
          ),
          option("Take 3 indirect damage", dealIndirectDamage(thatPlayer, 3)),
        ),
      ),
    ),
  ),

  // =========================================================================
  // 14b Flame Off (obligation)
  // =========================================================================

  // "Give to the Johnny Storm player. Flip to alter-ego form and remove all flame counters from enemies in play. Then:
  // If up to 3 counters were removed this way, discard this obligation. If 4 or more flame counters were removed this
  // way, remove Flame Off from the game." 4 or more is possible across several enemies (T3).
  "x.human-torch-dh.14b.obligation": whenRevealed(
    changeForm(you, "alterEgo"),
    removeEachCounterFrom(ENEMIES_WITH_FLAME, FLAME, { bind: "removed" }),
    ifThen(
      valueAtLeast(varOf("removed.amount"), 4),
      moveCards(cards(self), "removedFromGame"),
      moveCards(cards(self), "discard"),
    ),
  ),
});
