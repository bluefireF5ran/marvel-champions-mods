/**
 * Powerhouse (by DesignHacker, 3.0 Beta; Hitch template): every ability of the pack, each modeled on the base-game card
 * named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text
 * does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (P1-P6, cited below).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * Every ability is scripted. Nine of them use primitives added by game PR #1204 (mod SDK 1.4.0), so the pack needs that
 * SDK and the app release that ships it (tracked on quincarter/marvel-champions-mods#86):
 *   - Empowerment (01a): `increaseAmount` heard through `fromPlayOf` (#1171). "You play" means events and play-time
 *     effects only; player side schemes don't count (Quin, 2026-12-04, mods #86).
 *   - Franklin Richards (01b), deck-building: card data `deckbuilding.offAspectAllowance.maxCardsPerAspect` (#1164).
 *   - Franklin Richards (01b), "reduce your REC by X →": `reduceStatCost` (#1172).
 *   - Matter / Quantum / Reality Manipulation (03-05, errata P1): `playFromHandReducingCost` with `bind` (#1173).
 *   - Twice the Genius (09): `chooseXCost` bound to the facedown count, `damageCardsCost` (#1172) and `bindDamaged` (#1204).
 *   - The Maker (12), first Forced Interrupt: `preventsAttackDamageAtMost` (#1170).
 *   - Restrained Wild Side (15b), "You cannot spend cards with a printed [wild] resource": `cannotSpendCards` (#1174).
 */
import {
  action,
  alterEgoAction,
  alterEgoInterrupt,
  andThen,
  attachCard,
  attackAnEnemy,
  cancelIt,
  cancelRevealedCard,
  canPlayFromHand,
  cannotSpendCards,
  cards,
  chooseCards,
  chooseOne,
  chooseOneBy,
  choosePlayer,
  chooseTarget,
  chooseXCost,
  chosen,
  chosenPlayer,
  constant,
  costModifier,
  countOf,
  coveredByEngineRule,
  dealAsEncounterCard,
  damageCardsCost,
  dealDamage,
  dealEncounterCard,
  dealEncounterCardsCost,
  dealtEncounterCards,
  dealtEncounterCount,
  definePackAbilities,
  discard,
  discardFromHand,
  discardFromHandCost,
  draw,
  each,
  eachPlayer,
  encounterCards,
  eventAmount,
  exhaustThis,
  forcedInterrupt,
  forEachPlayer,
  gainTraitUntil,
  gets,
  giveTough,
  handCountOf,
  hasStatus,
  heroAction,
  heroInterrupt,
  ifElse,
  ifThen,
  increaseAmount,
  instead,
  interrupt,
  isAlterEgo,
  min,
  moveCards,
  on,
  option,
  placeThreat,
  playableAttachments,
  playFromHandReducingCost,
  preventsAttackDamageAtMost,
  query,
  ready,
  reduceStatCost,
  refMatches,
  repeatTimes,
  self,
  statOf,
  thatPlayer,
  valueAtLeast,
  varAtLeast,
  varOf,
  when,
  whenRevealed,
  you,
  YOUR_IDENTITY,
  yourIdentity,
  zone,
  zoneCountOf,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const PSIONIC = trait("Psionic");
const TACTIC = trait("Tactic");
const GENIUS = trait("Genius");

/** "The Pocket Dimension support": the one you control (Pocket Dimension is Permanent and starts in play, Setup). */
const POCKET_DIMENSION = query("support", { name: "Pocket Dimension", controller: "you" });

/** "A basic or aspect card" (RRG 1.8 "Classification"): `classification` names one, so the two are an `anyOf`. */
const BASIC_OR_ASPECT_CARD = query([], { anyOf: [{ classification: "basic" }, { classification: "aspect" }] });

/** "A Powerhouse card": a card of your identity's set (`identitySetOf`, as in Restrained Wild Side below). */
const POWERHOUSE_CARD = query([], { identitySetOf: you });

/**
 * Empowerment's "an aspect or basic card you play": one you are playing, as `fromPlayOf` reads it (its effects while it
 * is being played), not a player side scheme (Quin, 2026-12-04, mods #86; the PR #1204 example
 * `engine-only.increase-amount-from-play`).
 */
const ASPECT_OR_BASIC_YOU_PLAY = query([], {
  anyOf: [{ classification: "aspect" }, { classification: "basic" }],
  not: { playerSideScheme: true },
  controller: "you",
});

/**
 * Matter, Quantum and Reality Manipulation (errata P1): "When a [card type] is revealed, play an aspect or basic
 * [type] from your hand, reducing its resource cost by 1. If you do, cancel all of that card's effects and discard it."
 * The play is the PR #1204 example `engine-only.play-if-you-do` (`playFromHandReducingCost` with `bind`, #1173), with
 * no "may" so the play is not declined once the event is played (Alluring Call 55012, owner decision 63B: `mustPay`).
 * The cancel is Protective Ward's (09007) and Warp Reality's (15006) `cancelRevealedCard()`, here only "if you do".
 * "If you do" is the card being played: `played.count` is 1 once its cost is paid and it is played, whatever then
 * happens to it (an ally discarded at once over the ally limit, an event whose effects are canceled: RRG 1.8 "Cancel",
 * a canceled card is still played and its costs stay paid), and 0 when none is. `cancelRevealedCard()` cancels the
 * reveal the interrupt heard (its triggering event's card), so a card revealed by another card's When Revealed is the
 * one cancelled, not the card that revealed it.
 * "Is revealed" names any reveal (`on.encounterCardRevealed`), not only one from the encounter deck. The card is played
 * during the reveal, outside your turn, as Warpath (42013) plays an event (`ignoreActionTiming`). The event is only
 * offered while you have such a card you could play with the 1-resource reduction (Quin, 2026-12-04; RRG 1.8 "Playing
 * Cards": "If you do" governs the cancel, not whether the event may be played): `while: canPlayFromHand(..., 1)`, the
 * PR #1204 example `engine-only.play-if-playable-reduced`.
 */
const manipulation = (revealed: Parameters<typeof query>[0], played: ReturnType<typeof query>) =>
  heroInterrupt(
    on.encounterCardRevealed(query(revealed)),
    { while: canPlayFromHand(played, you, { kind: "const", value: 1 }, { ignoreActionTiming: true }) },
    playFromHandReducingCost(1, you, { filter: played, mustPay: true, ignoreActionTiming: true, bind: "played" }),
    ifThen(varAtLeast("played.count"), cancelRevealedCard()),
  );
const basicOrAspect = (types: Parameters<typeof query>[0]) =>
  query(types, { anyOf: [{ classification: "basic" }, { classification: "aspect" }] });

export default definePackAbilities({
  // =========================================================================
  // 01a Powerhouse (hero) / Franklin Richards (alter-ego)
  // =========================================================================

  // "Empowerment — Interrupt: When an ability on an aspect or basic card you play would remove any amount of threat
  // from a scheme, deal any amount of damage to a character, or heal any amount of damage from a character, increase
  // that amount by 1."
  // The PR #1204 example `engine-only.increase-amount-from-play` (#1171): one interrupt hearing the three pending events
  // through `fromPlayOf`, raised by `increaseAmount` (the damage half is Beast Mode's, hood 24014, `increaseDamage`,
  // with `wouldBeDealt` so it resolves before a tough status card). Printed "Interrupt", not "Forced": optional.
  "x.powerhouse-dh.01a.empowerment": interrupt(
    on.either(
      on.threatRemoved(undefined, { fromPlayOf: ASPECT_OR_BASIC_YOU_PLAY }),
      on.damage(query("character"), { fromPlayOf: ASPECT_OR_BASIC_YOU_PLAY }),
      on.wouldHeal(query("character"), { fromPlayOf: ASPECT_OR_BASIC_YOU_PLAY }),
    ),
    { wouldBeDealt: true },
    increaseAmount(1),
  ),
  // "During deck-building you may include up to 2 cards from each aspect other than your chosen aspect."
  // Card data, `deckbuilding.offAspectAllowance.maxCardsPerAspect: 2` on the identity (#1164; Gamora 18001b's
  // `offAspectAllowance` with the per-aspect cap), which the deck check applies.
  "x.powerhouse-dh.01b.franklin-richards-constant": coveredByEngineRule(),
  // "[star] Interrupt: When you recover, reduce your REC by X → shuffle X Powerhouse cards from your discard pile back
  // into your deck." The [star] is the "REC 5[star]" marker, not a boost (P4).
  // The PR #1204 example `engine-only.reduce-stat` (#1172): `reduceStatCost` on `on.basicRecovery` (Death Factor,
  // 35030), the REC lowered for this recovery only. X is capped at the Powerhouse cards in your discard pile, so it is
  // not offered with none there (`min`, Flora Colossus 16001a). The X cards are chosen one at a time, as All-Points
  // Bulletin (50003) repeats a choice (`repeatTimes`), and shuffled in (Sanctum Sanctorum 09008, "deckShuffle").
  "x.powerhouse-dh.01b.franklin-richards-interrupt": alterEgoInterrupt(
    on.basicRecovery(YOUR_IDENTITY),
    {
      cost: reduceStatCost("rec", "x", {
        max: min(statOf(yourIdentity, "rec"), zoneCountOf("discard", you, POWERHOUSE_CARD)),
      }),
    },
    repeatTimes(
      varOf("x"),
      chooseCards("shuffled", zone("discard", you, { filter: POWERHOUSE_CARD }), { min: 1, max: 1 }),
      moveCards(cards(chosen("shuffled")), "deckShuffle"),
    ),
  ),

  // =========================================================================
  // 02 Brainstorm (ally)
  // =========================================================================

  // "Hero Interrupt: When Brainstorm would take damage, deal that damage to Powerhouse instead."
  // Modeled on Elektra (60007): "When Elektra would take consequential damage, Daredevil takes that damage instead",
  // `when.damage("self")` replaced by `instead(dealDamage(eventAmount, ...))`; any damage here, not only
  // consequential (Scarlet Spider 52013 for "any amount"). "Powerhouse" is your hero: the Hero Interrupt only exists in
  // hero form, where your identity is Powerhouse.
  "x.powerhouse-dh.02.brainstorm-interrupt": heroInterrupt(
    when.damage("self"),
    instead(dealDamage(eventAmount, yourIdentity, { sourceFromEvent: true })),
  ),
  // "Franklin Richards gets +1 hand size (+2 hand size instead while you have a facedown encounter card)."
  // Modeled on Helpful Bystander (64013): "Your hero gets +1 hand size", `gets("handSize", ...)`. "Franklin Richards"
  // names the alter-ego by title, so the bonus holds only in alter-ego form (P2, RRG 1.8 "Identity"). "N (M instead
  // if ...)" is `ifElse`; facedown encounter cards in front of you are `dealtEncounterCount` (Gutsy Move 17004).
  "x.powerhouse-dh.02.brainstorm-constant": constant(
    gets("handSize", ifElse(valueAtLeast(dealtEncounterCount(you), 1), 2, 1), YOUR_IDENTITY, { while: isAlterEgo() }),
  ),

  // =========================================================================
  // 03 Matter Manipulation, 04 Quantum Manipulation, 05 Reality Manipulation (events; errata P1, approved by Quin
  // 2026-11-26). The shared shape and its precedents are on `manipulation` above.
  // =========================================================================

  // "Hero Interrupt: When a minion is revealed, play an aspect or basic ally from your hand, reducing its resource
  // cost by 1. If you do, cancel all of that minion's effects and discard it."
  "x.powerhouse-dh.03.matter-manipulation-interrupt": manipulation("minion", basicOrAspect("ally")),
  // "Hero Interrupt: When a treachery is revealed, play an aspect or basic event from your hand, reducing its resource
  // cost by 1. If you do, cancel all of that treachery's effects and discard it."
  "x.powerhouse-dh.04.quantum-manipulation-interrupt": manipulation("treachery", basicOrAspect("event")),
  // "Hero Interrupt: When an attachment or side scheme is revealed, play an aspect or basic support or upgrade from
  // your hand, reducing its resource cost by 1. If you do, cancel all of that card's effects and discard it."
  "x.powerhouse-dh.05.reality-manipulation-interrupt": manipulation(
    ["attachment", "sideScheme"],
    basicOrAspect(["support", "upgrade"]),
  ),

  // =========================================================================
  // 06 "What's in my Pocket?" (event)
  // =========================================================================

  // Two abilities on one event: the player plays it for one of them (P3; Radiate in human-torch-dh, RRG 1.8 "Event").
  // "Action: Choose a player → ready a support or upgrade that player controls."
  // Modeled on Avengers Mansion (01091): "choose a player" is `choosePlayer()` / `chosenPlayer()`; the ready of a chosen
  // upgrade is Spider-Man's (31022, "ready an upgrade you control"), here among the chosen player's supports and
  // upgrades (`controlledBy`).
  "x.powerhouse-dh.06.whats-in-my-pocket-action": action(
    choosePlayer(),
    chooseTarget("card", query(["support", "upgrade"], { controlledBy: chosenPlayer() })),
    ready(chosen("card")),
  ),
  // "Hero Action (attack): Deal X damage to an enemy, where X is the number of events attached to Pocket Dimension."
  // Modeled on Swinging Web Kick (01005): `heroAction({ label: "attack" }, attackAnEnemy(n))`, with X counted as
  // Gutsy Move (17004) counts: `countOf` the events whose host is your Pocket Dimension.
  "x.powerhouse-dh.06.whats-in-my-pocket-action-2": heroAction(
    { label: "attack" },
    attackAnEnemy(countOf(query("event", { host: each(POCKET_DIMENSION) }))),
  ),

  // =========================================================================
  // 07 Status Quo (upgrade)
  // =========================================================================

  // "Hero Interrupt: When Powerhouse is stunned or confused, choose to either deal yourself a facedown encounter card
  // or discard Status Quo → give him a tough status card instead."
  // Modeled on Contaminant Immunity (56175): "When Spider-Woman would be stunned or confused, discard this card
  // instead. Give her a tough status card." (`on.wouldGainStatus` with `{ would: true }` and `instead(...)`). "Instead"
  // makes it a replacement of the status card being given (RRG 1.8 "Replacement Effects"). The either-or choice is
  // Corrupted Timestream's (11022) `chooseOne`, made as the ability resolves: an `eitherCost` (Appeal to Athena 59035)
  // on a triggered ability always pays its first payable branch, since a trigger window never asks for the branch
  // (engine `resolve/window.ts` `costSelectionFor` carries no `branch`), so "discard Status Quo" could never be
  // chosen. Both branches can always be paid, so nothing else changes. The encounter card is Hydra Soldier's (01182)
  // `dealEncounterCard(you)`.
  "x.powerhouse-dh.07.status-quo-interrupt": heroInterrupt(
    on.wouldGainStatus(YOUR_IDENTITY, ["stunned", "confused"]),
    { would: true },
    chooseOne(
      option("Deal yourself a facedown encounter card", dealEncounterCard(you)),
      option("Discard Status Quo", discard(self)),
    ),
    instead(giveTough(yourIdentity)),
  ),

  // =========================================================================
  // 08 Twice the Energy (upgrade)
  // =========================================================================

  // "Hero Action: Exhaust Twice the Energy and deal yourself a facedown encounter card → you may ready both Powerhouse
  // and the Pocket Dimension support."
  // Modeled on Daring Escape (17003): "Deal yourself 1 facedown encounter card → ready your hero", with this card's
  // exhaust added to the cost. "You may ... both" is one choice: both or neither (`chooseOne`).
  "x.powerhouse-dh.08.twice-the-energy-action": heroAction(
    { cost: [exhaustThis, dealEncounterCardsCost(1)] },
    chooseOne(
      option("Ready Powerhouse and Pocket Dimension", ready(yourIdentity), ready(each(POCKET_DIMENSION))),
      option("Do not ready them"),
    ),
  ),

  // =========================================================================
  // 09 Twice the Genius (upgrade)
  // =========================================================================

  // "Hero Action: Deal X damage to a character you control, where X is equal to your number of facedown encounter
  // cards → choose to either discard 1 facedown encounter card or draw 1 card (draw X cards instead if a Genius was
  // damaged this way)."
  // The cost is Thwip Thwip!'s (31017) `damageCardsCost` on a character you control, sized by a value (#1172, the PR
  // #1204 example `engine-only.choose-x-damage`); X is Gutsy Move's (17004) `dealtEncounterCount`. "Choose to either"
  // is `chooseOne` (Corrupted Timestream 11022); an option that cannot happen is not offered (RRG 1.8 "Choose"). The
  // facedown card is one of `dealtEncounterCards(you)` (Intelligence 50051) put in the encounter discard pile.
  // "A Genius was damaged this way" is read literally (review 4801845680): a Genius took at least 1 of the cost's
  // damage. `damageCardsCost`'s `bindDamaged: "hit"` binds the characters that took the cost's damage after
  // prevention (`hit.amount` the damage taken), read with `refMatches(chosen("hit"), …, { anywhere: true })`, since a
  // Genius the damage defeats has left play: the PR #1204 example `engine-only.damage-cost-bind-damaged`
  // (packages/cards/src/dsl/engine-only-features.ts; `DamageCostPick.bindDamaged`). The cost is paid even if its
  // damage is prevented (RRG 1.8 "Cost", p. 14), so the ability resolves either way; a Genius whose damage is all
  // prevented (a tough status card) or redirected to Powerhouse (Brainstorm's interrupt, a replacement: RRG 1.8
  // "Replacement Effect", p. 37) is not in `hit`, so the player draws 1.
  // X is bound once, as the cost is determined (RRG 1.8 "Initiating Abilities", p. 24; "Non-Numerical Variable", p. 30:
  // X "is defined by card ability"), and the Genius draw uses that X (review 4806039511): an interrupt or response
  // inside the cost's damage that changes the facedown count changes neither. `chooseXCost` with `min` = `max` = the
  // count is that binding (a range of one number is not asked; `AbilityCost.chooseX`), and `varOf("x")` sizes both the
  // damage and the draw, as in the PR #1204 example `engine-only.choose-x-damage`. Not `hit.amount` (the damage
  // actually taken, after prevention).
  // Custom erratum (Quin, 2026-12-04): "If you have at least 1 facedown encounter card, deal X damage …". The ability
  // has no exhaust or limit, so at X = 0 it would be free, repeatable card draw. The condition before the cost is
  // `while` (Head Intact, `sentinel-tw` 02a; AbilityOptions.while: "a condition printed before the cost").
  "x.powerhouse-dh.09.twice-the-genius-action": heroAction(
    {
      cost: [
        chooseXCost({ min: dealtEncounterCount(you), max: dealtEncounterCount(you) }),
        damageCardsCost(query(["identity", "ally"], { controller: "you" }), varOf("x"), { bindDamaged: "hit" }),
      ],
      while: valueAtLeast(dealtEncounterCount(you), 1),
    },
    chooseOne(
      option(
        "Discard 1 facedown encounter card",
        { when: valueAtLeast(dealtEncounterCount(you), 1) },
        chooseCards("facedown", dealtEncounterCards(you), { min: 1, max: 1 }),
        moveCards(cards(chosen("facedown")), "discard"),
      ),
      option(
        "Draw cards",
        ifThen(
          refMatches(chosen("hit"), query([], { trait: GENIUS }), { anywhere: true }),
          draw(varOf("x")),
          draw(1),
        ),
      ),
    ),
  ),

  // =========================================================================
  // 10 Twice the Power (upgrade)
  // =========================================================================

  // "Hero Action: Exhaust Twice the Power → look at the top 2 cards of the encounter deck and choose one to deal to
  // yourself as a facedown encounter card. Draw 2 cards."
  // Modeled on Blindfold (33014): "look at the top 5 cards of the encounter deck ... discard 1 of them" is
  // `chooseCards(..., encounterCards(["deck"], undefined, 5), { min: 1, max: 1 })`; the chosen card is dealt as You Dare
  // Oppose Me? (90005) deals one, `dealAsEncounterCard`. The other card stays on top of the deck (the text moves only
  // the chosen one).
  "x.powerhouse-dh.10.twice-the-power-action": heroAction(
    { cost: exhaustThis },
    chooseCards("dealt", encounterCards(["deck"], undefined, 2), { min: 1, max: 1 }),
    dealAsEncounterCard(chosen("dealt"), you),
    draw(2),
  ),

  // =========================================================================
  // 11 Pocket Dimension (support)
  // =========================================================================

  // "Permanent. Setup." are keywords (data). "Events attached to Pocket Dimension may be played as if they were in your
  // hand." Modeled on Hawkeye's Quiver (04003): `playableAttachments(query("event", { host: self }))`.
  "x.powerhouse-dh.11.pocket-dimension-constant": constant(playableAttachments(query("event", { host: self }))),
  // "Action: Exhaust Pocket Dimension → attach 1 Powerhouse event from your hand faceup here."
  // Modeled on George Stacy (27007): "Exhaust George Stacy → attach 1 event from your hand facedown here", faceup and
  // with no maximum here; "Powerhouse event" is an event of your identity's set (`identitySetOf`).
  "x.powerhouse-dh.11.pocket-dimension-action": action(
    { cost: exhaustThis },
    chooseCards("event", zone("hand", you, { filter: query("event", { identitySetOf: you }) }), { min: 1, max: 1 }),
    attachCard(chosen("event"), self),
  ),

  // =========================================================================
  // 12 The Maker (minion, nemesis)
  // =========================================================================

  // Toughness is data.
  // "Forced Interrupt: When The Maker would take 3 or less damage from an attack, if he has a tough status card, prevent
  // all of that damage. (He does not discard the tough status card.)"
  // The PR #1204 example `engine-only.prevents-attack-damage-at-most` (#1170): a constant the engine reads before a tough
  // status card is used, so the tough card stays.
  "x.powerhouse-dh.12.the-maker-forced-interrupt": constant(
    preventsAttackDamageAtMost(3, { while: hasStatus(self, "tough") }),
  ),
  //
  // Second Forced Interrupt, "When The Maker would enter the encounter discard pile, shuffle him into the encounter
  // deck instead": it applies while he is in play, when he is defeated or discarded from play (Quin, 2026-12-04: a card's
  // abilities are active in play, RRG 1.8 "In Play and Out of Play"), not when he is milled, boosted or discarded after
  // a cancelled reveal. Modeled on Across the Mojoverse 1B (39015b, "When a SHOW environment would be discarded, place
  // it on the bottom of the show deck instead") and Machete (50098, "Shuffle Machete into the encounter deck").
  "x.powerhouse-dh.12.the-maker-forced-interrupt-2": forcedInterrupt(
    on.encounterCardDiscardedFromPlay("self"),
    instead(moveCards(cards(self), "encounterDeckShuffle")),
  ),

  // =========================================================================
  // 13 Mind Games (side scheme, nemesis)
  // =========================================================================

  // "Psionic and Tactic cards cost 1 additional resource to play."
  // Modeled on Disavowed (50180): "Increase the resource cost to play each S.H.I.E.L.D. card by 1",
  // `costModifier({ delta: 1, appliesTo })`, here for a card with either trait.
  "x.powerhouse-dh.13.mind-games-constant": constant(
    costModifier({ delta: 1, appliesTo: query([], { anyTrait: [PSIONIC, TACTIC] }) }),
  ),
  // "When Revealed: Each player must choose to either discard a basic or aspect card from their hand or place 2 threat
  // here." Modeled on Corrupted Timestream (11022): "Each player must either discard 1 random card from hand, or place
  // 2 threat here", each player's own `chooseOneBy`. The discard is chosen, not random, and needs a basic or aspect
  // card in hand (an option that cannot happen is not offered, RRG 1.8 "Choose").
  "x.powerhouse-dh.13.when-revealed": whenRevealed(
    forEachPlayer(
      eachPlayer,
      chooseOneBy(
        thatPlayer,
        option(
          "Discard a basic or aspect card from your hand",
          { when: valueAtLeast(handCountOf(thatPlayer, BASIC_OR_ASPECT_CARD), 1) },
          discardFromHand(1, thatPlayer, { filter: BASIC_OR_ASPECT_CARD }),
        ),
        option("Place 2 threat here", placeThreat(2, self)),
      ),
    ),
  ),

  // =========================================================================
  // 14 Mind Manipulation (attachment, nemesis)
  // =========================================================================

  // "Attach to your identity." is card data (`attachesTo: yourIdentity`), which the engine applies.
  "x.powerhouse-dh.14.mind-manipulation-constant": coveredByEngineRule(),
  // "Forced Interrupt: When you would resolve the effects of an event you just played, choose:
  //  • Cancel those effects → discard this card.
  //  • Cancel those effects and discard 2 cards from your hand → remove this card from the game."
  // Modeled on Counterspell (09030): "When you play an event, cancel its effects and discard it. Then, discard this
  // card" (its `cardBeingPlayed` trigger is `when.youPlay`; `cancelIt()`, then `andThen(...)` so nothing follows a
  // cancel that did not happen). Each bullet's text before the arrow is its cost, so the card leaves only once the
  // cancel (and the discard) is paid. The second bullet needs 2 cards in hand (a cost that cannot be paid is not
  // chosen, RRG 1.8 "Cost").
  "x.powerhouse-dh.14.mind-manipulation-forced-interrupt": forcedInterrupt(
    when.youPlay(query("event")),
    chooseOne(
      option("Cancel those effects, then discard Mind Manipulation", cancelIt(), andThen(discard(self))),
      option(
        "Cancel those effects and discard 2 cards from your hand, then remove Mind Manipulation from the game",
        { when: valueAtLeast(handCountOf(you), 2) },
        cancelIt(),
        discardFromHand(2),
        andThen(moveCards(cards(self), "removedFromGame")),
      ),
    ),
  ),

  // =========================================================================
  // 15b Restrained Wild Side (obligation)
  // =========================================================================

  // "Give to the Franklin Richards player." is how an obligation is dealt (engine).
  // "You cannot spend cards with a printed [wild] resource."
  // The PR #1204 example `engine-only.cannot-spend-cards` (#1174): `cannotSpendCards`, printed icons only (a wild icon is
  // wild, RRG 1.8 "Printed").
  "x.powerhouse-dh.15b.restrained-wild-side-constant": constant(cannotSpendCards(you, { printedResource: "wild" })),
  // "Alter-Ego Action: Discard 2 Powerhouse cards from your hand → remove Restrained Wild Side from the game."
  // Modeled on Appeal to Athena (59035): "Alter-Ego Action: [cost] → remove this card from the game", with a discard
  // cost of 2 cards of your identity's set (`discardFromHandCost` with a filter, Gwenpool's That's Not Fair shape).
  "x.powerhouse-dh.15b.restrained-wild-side-action": alterEgoAction(
    { cost: discardFromHandCost(2, 2, undefined, query([], { identitySetOf: you })) },
    moveCards(cards(self), "removedFromGame"),
  ),
});
