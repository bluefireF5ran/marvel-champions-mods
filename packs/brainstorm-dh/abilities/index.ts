/**
 * Brainstorm (by DesignHacker, 3.0 Beta; Hitch template): every ability of the pack, each modeled on the base-game card
 * named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text
 * does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (B1-B5, cited below).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Toughness, Victory 0) and "Attach to your identity" are card data.
 *
 * Every ability is scripted. Six of them use builders added in mod SDK 1.4.0 (game PR #1204), so the pack needs that
 * SDK: Obviate (`after.exhausted`, #1166), Broad Theory and Dangerous Theory (`onlyAbilityRemovesThreat`, #1168),
 * Brainstorming (`gainsKeyword` Focus, #1169), The Maker's first Forced Interrupt (`preventsAttackDamageAtMost`, #1170)
 * and Strained Relationships (`spendWithKeyword`, #1169).
 */
import {
  action,
  after,
  allOf,
  alterEgoAction,
  anAttackableEnemy,
  andThen,
  attack,
  attackInProgress,
  cancelIt,
  canTakeStatus,
  cannotEnterPlay,
  cards,
  changeForm,
  chooseCards,
  chooseOne,
  chooseOneBy,
  choosePlayer,
  chooseTarget,
  chosen,
  chosenPlayer,
  confuse,
  constant,
  costModifier,
  coveredByEngineRule,
  dealDamage,
  definePackAbilities,
  discard,
  discardFromHand,
  draw,
  each,
  eachPlayer,
  encounterCards,
  excludedFromPlayerSideSchemeLimit,
  exhaustThis,
  exists,
  findCard,
  forcedInterrupt,
  forcedResponse,
  forEachPlayer,
  FRIENDLY_CHARACTER,
  fromAnyAspect,
  gainsKeyword,
  gainTraitUntil,
  giveTough,
  handCountOf,
  hasStatus,
  heroAction,
  ifElse,
  ifThen,
  instead,
  isAlterEgo,
  isHero,
  modifyStat,
  moveCards,
  not,
  on,
  onlyAbilityRemovesThreat,
  option,
  partOf,
  placeThreat,
  preventsAttackDamageAtMost,
  putIntoPlay,
  query,
  ready,
  refMatches,
  removeThreat,
  response,
  revealCard,
  rule,
  self,
  shuffleDeck,
  shuffleEncounterDeck,
  spendWithKeyword,
  statOf,
  stun,
  sum,
  thatPlayer,
  valueAtLeast,
  varAtLeast,
  victoryDisplayCount,
  whenRevealed,
  you,
  yourIdentity,
  zone,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const TACTIC = trait("Tactic");
const PSIONIC = trait("Psionic");

/** Brainstorm in hero form: "Brainstorm" names the hero side only (RRG 1.8 "Identity", p. 24). */
const BRAINSTORM = query("hero", { name: "Brainstorm" });

/** "While [this Theory] is in the Victory display" (Hela 21139's `victoryDisplayCount`, by title). */
const inVictoryDisplayNamed = (name: string) => valueAtLeast(victoryDisplayCount(query([], { name })), 1);

/** "A basic or aspect card": the five aspects plus basic (Mind Games). */
const BASIC_OR_ASPECT_CARD = { anyAspect: [...fromAnyAspect, "basic"] };

/** "A character" a tough status card can be given to (`canTakeStatus`, RRG 1.8 "Status Cards", p. 41). */
const TOUGH_TARGET = query("character", canTakeStatus("tough"));

/** "A character" that can be given at least one status card (Status Quotient: "Give a status card to a character"). */
const STATUS_TARGET = query("character", {
  anyOf: [canTakeStatus("stunned"), canTakeStatus("confused"), canTakeStatus("tough")],
});

/** Whether Status Quotient's chosen character can take this status card now (`canTakeStatus`). */
const canTakeStatusNow = (status: "stunned" | "confused" | "tough") =>
  refMatches(chosen("character"), query("character", canTakeStatus(status)));

/**
 * "Give a character a tough status card. If it was given to a friendly character, …. If it was given to an enemy, …"
 * (Bolster, Inspire). Power Man and Iron Fist (64024) gives the tough card to any character. A target is valid only if
 * the ability can affect it (RRG 1.8 "Target", p. 42; owner decision 2026-10-20), so a character already at its tough
 * limit is not offered: `TOUGH_TARGET`, as Deadly Contraptions' Disarm and the Archpriestess (both MC65) filter theirs.
 * `giveTough`'s `bind` still reports whether one was actually given (Magic Muscle, 24070), so a give that is prevented
 * triggers neither follow-up.
 */
const giveToughThen = (ifFriendly: Parameters<typeof ifThen>[1], ifEnemy: Parameters<typeof ifThen>[1]) => [
  chooseTarget("character", TOUGH_TARGET),
  giveTough(chosen("character"), { bind: "tough" }),
  ifThen(allOf(varAtLeast("tough.amount"), refMatches(chosen("character"), FRIENDLY_CHARACTER)), ifFriendly),
  ifThen(allOf(varAtLeast("tough.amount"), refMatches(chosen("character"), query("enemy"))), ifEnemy),
];

export default definePackAbilities({
  // =========================================================================
  // 01a Brainstorm (hero) / 01b Valeria Richards (alter-ego)
  // =========================================================================

  // String Theory: "Response: After you discard a tough status card from an enemy or character you control, deal 2
  // damage to an enemy. If that enemy is defeated this way, remove 2 threat from a scheme. If that scheme is defeated
  // this way, draw 2 cards." Modeled on Power Man (62011) for the trigger (`on.statusDiscarded`, which hears every
  // route: a tough card an enemy loses to damage counts, B3) and Stealth Strike (08013) for the "defeated this way"
  // chain, with `dealDamage`'s `bind` as Wrecker's Dead Meat (twc). A scheme is defeated this way when the removal
  // took it out of play: a main scheme never leaves, and Universal Constant's replacement keeps it in play.
  // The Theory schemes' Victory display bonuses (08/09, "removes 1 additional threat" / "deals 1 additional damage")
  // are read here.
  "x.brainstorm-dh.01a.string-theory": response(
    on.either(
      after.statusDiscarded("tough", query("enemy")),
      after.statusDiscarded("tough", query("character", { controlledBy: you })),
    ),
    chooseTarget("enemy", query("enemy")),
    dealDamage(ifElse(inVictoryDisplayNamed("Dangerous Theory"), 3, 2), chosen("enemy"), { bind: "hit" }),
    ifThen(varAtLeast("hit.defeated"), [
      chooseTarget("scheme", query("scheme")),
      removeThreat(ifElse(inVictoryDisplayNamed("Broad Theory"), 3, 2), chosen("scheme")),
      ifThen(not(refMatches(chosen("scheme"), query("scheme"))), draw(2)),
    ]),
  ),

  // Obviate (01b side): "Response: After you exhaust Valeria Richards, give a character a tough status card." The
  // exhaust trigger of PR #1204 (`after.exhausted("self", { byYou: true })`, engine-only example
  // `engine-only.exhausted`, #1166): heard after an exhaust cost, a basic power (her recovery) or an effect of yours. It
  // is printed on the alter-ego face, so it is active only while Valeria Richards is face up. The tough card is Power
  // Man and Iron Fist's (64024), on any character that can take one (`TOUGH_TARGET`, RRG 1.8 "Target", p. 42).
  "x.brainstorm-dh.01b.obviate": response(
    after.exhausted("self", { byYou: true }),
    chooseTarget("character", TOUGH_TARGET),
    giveTough(chosen("character")),
  ),

  // =========================================================================
  // 02 Doctor Doom (ally)
  // =========================================================================

  // Toughness is data. "Doctor Doom cannot defend unless Brainstorm is the initial target of the attack." Modeled on
  // Rollin' Rollin' (28030): the `cannotDefend` rule with a `while`, here on himself and lifted while the attack in
  // progress targets Brainstorm. Defenders are declared before the attack is redirected, so its target then is the
  // initial one; Valeria Richards (alter-ego) is not Brainstorm.
  "x.brainstorm-dh.02.doctor-doom-constant": constant(
    rule({ kind: "cannotDefend", target: { self: true }, while: not(attackInProgress({ target: BRAINSTORM })) }),
  ),
  // "Forced Response: After the villain phase ends, discard Doctor Doom." Lucia von Bardas (29030): `on.phaseEnding`.
  "x.brainstorm-dh.02.doctor-doom-forced-response": forcedResponse(on.phaseEnding("villain"), discard(self)),

  // =========================================================================
  // 03 Bolster (event)
  // =========================================================================

  // "Hero Action: Give a character a tough status card. If it was given to a friendly character, search the top 10
  // cards of the encounter deck for a minion and reveal it. If it was given to an enemy, find the Doctor Doom ally and
  // put him into play." The search is Hugin & Munin's (53017, top 10, no shuffle) with Puppet Master's reveal (the
  // Thing pack); "find … and put him into play" is Protect Humanity's `findCard(…, "play", { owner: you })` (59004,
  // RRG 1.8 "Find", p. 19), so a Doctor Doom already in play stays put.
  "x.brainstorm-dh.03.bolster-action": heroAction(
    ...giveToughThen(
      [
        chooseCards("minion", encounterCards(["deck"], query("minion"), 10), { min: 1, max: 1 }),
        revealCard(chosen("minion")),
      ],
      findCard(query("ally", { name: "Doctor Doom" }), "play", { owner: you }),
    ),
  ),

  // =========================================================================
  // 04 Inspire (event)
  // =========================================================================

  // "Hero Action: Give a character a tough status card. If it was given to a friendly character, search a deck for a
  // side scheme and put it into play. If it was given to an enemy, Brainstorm gets +1 THW, +1 ATK, and +1 DEF until
  // the end of the round." Ruling (Quin and the rules expert, 2026-12-04): any deck, the encounter deck included
  // (RRG 1.8 "Deck", p. 15); the scheme is put into play, not revealed (no When Revealed); the player side scheme
  // limit applies; the searched deck is shuffled. The search is Safe House #30's (54007), on the deck the player
  // picks; a player side scheme from a player's deck enters play under that player's control. The bonus is Moxie's
  // (12016).
  "x.brainstorm-dh.04.inspire-action": heroAction(
    ...giveToughThen(
      chooseOne(
        option(
          "Search the encounter deck for a side scheme",
          chooseCards("scheme", encounterCards(["deck"], query("sideScheme")), { min: 1, max: 1 }),
          shuffleEncounterDeck(),
          putIntoPlay(chosen("scheme")),
        ),
        option(
          "Search a player's deck for a side scheme",
          choosePlayer("deckOwner"),
          chooseCards("scheme", zone("deck", chosenPlayer("deckOwner"), { filter: query("sideScheme") }), {
            min: 1,
            max: 1,
          }),
          shuffleDeck(chosenPlayer("deckOwner")),
          putIntoPlay(chosen("scheme"), chosenPlayer("deckOwner")),
        ),
      ),
      [
        modifyStat("thw", 1, yourIdentity, "endOfRound"),
        modifyStat("atk", 1, yourIdentity, "endOfRound"),
        modifyStat("def", 1, yourIdentity, "endOfRound"),
      ],
    ),
  ),

  // =========================================================================
  // 05 Leveraged Statistics (event)
  // =========================================================================

  // "Hero Action (attack): Deal X damage to an enemy, where X is the combined total of your THW, ATK, and DEF. This
  // attack gains piercing, overkill, and ranged." Crushing Blow (10002) for a stat-sized attack, `sum` of the three;
  // Charged Card (37006) for the attack's own keywords.
  "x.brainstorm-dh.05.leveraged-statistics-action": heroAction(
    { label: "attack" },
    anAttackableEnemy("enemy"),
    attack(
      sum(statOf(yourIdentity, "thw"), statOf(yourIdentity, "atk"), statOf(yourIdentity, "def")),
      chosen("enemy"),
      { keywords: ["piercing", "overkill", "ranged"] },
    ),
  ),

  // =========================================================================
  // 06 Status Quotient (event)
  // =========================================================================

  // "Action: Give a status card to a character. If a tough status card was given to an enemy this way, ready a
  // friendly character." The Pericles (50020): a character, then a status card of your choice; the tough card's `bind`
  // as Magic Muscle (24070). Only exhausted friendly characters are offered to ready (Hugin & Munin, 53017, #1135).
  // As Bolster and Inspire (`TOUGH_TARGET`), the character must be able to take at least one of the three cards (RRG
  // 1.8 "Target", p. 43: valid if any part of the ability can affect it; "Status Cards", p. 41: one of each type;
  // "Stalwart", p. 40: no stunned or confused), so a Stalwart enemy that already has a tough card is not offered. Each
  // status is offered only if that character can take it (RRG 1.8 "Choose (Option)", p. 12: a player card's option must
  // be at least partially resolvable), as Battle Tactics gates its options.
  "x.brainstorm-dh.06.status-quotient-action": action(
    chooseTarget("character", STATUS_TARGET),
    chooseOne(
      option("Stunned", { when: canTakeStatusNow("stunned") }, stun(chosen("character"))),
      option("Confused", { when: canTakeStatusNow("confused") }, confuse(chosen("character"))),
      option(
        "Tough",
        { when: canTakeStatusNow("tough") },
        giveTough(chosen("character"), { bind: "tough" }),
        ifThen(allOf(varAtLeast("tough.amount"), refMatches(chosen("character"), query("enemy"))), [
          chooseTarget("friend", { ...FRIENDLY_CHARACTER, exhausted: true }),
          ready(chosen("friend")),
        ]),
      ),
    ),
  ),

  // =========================================================================
  // 07 Universal Constant (player side scheme)
  // =========================================================================

  // "This scheme does not count against the player side scheme limit." Piecing It All Together (61007).
  "x.brainstorm-dh.07.universal-constant-constant": constant(excludedFromPlayerSideSchemeLimit({ self: true })),
  // "Forced Interrupt: When this card would be defeated, place 4 threat here instead → ready Brainstorm." Loki the
  // Miscreant (55030a): a "would be defeated" forced interrupt whose `instead` replaces the defeat, here on the
  // scheme's own defeat (`on.schemeDefeated`). Brainstorm is the hero: in alter-ego form there is no Brainstorm to
  // ready (RRG 1.8 "Form", p. 21).
  "x.brainstorm-dh.07.universal-constant-forced-interrupt": forcedInterrupt(
    on.schemeDefeated("self"),
    { would: true },
    instead(placeThreat(4, self)),
    ifThen(isHero(), ready(yourIdentity)),
  ),

  // =========================================================================
  // 08 Broad Theory / 09 Dangerous Theory (player side schemes)
  // =========================================================================

  // Victory 0 is data. "Threat can only be removed from this scheme by Brainstorm's 'String Theory' ability.": the
  // `onlyAbilityRemovesThreat` constant of PR #1204 (engine-only example `engine-only.only-ability-removes-threat`,
  // #1168), naming String Theory's ability id, so Brainstorm's basic thwart and her other cards cannot remove it. Modeled
  // on Focus the Senses (60012, `onlySourceRemovesThreat`).
  "x.brainstorm-dh.08.broad-theory-constant": constant(
    onlyAbilityRemovesThreat({ self: true }, "x.brainstorm-dh.01a.string-theory"),
  ),
  "x.brainstorm-dh.09.dangerous-theory-constant": constant(
    onlyAbilityRemovesThreat({ self: true }, "x.brainstorm-dh.01a.string-theory"),
  ),
  // "While this card is in the Victory display, Brainstorm's 'String Theory' ability removes 1 additional threat" /
  // "deals 1 additional damage": the bonus changes String Theory's own amounts, so it lives in that script (above),
  // the way Baron Mordo's bullet lines live in his forced interrupt (09028, `partOf`).
  "x.brainstorm-dh.08.broad-theory-constant-2": partOf("x.brainstorm-dh.01a.string-theory"),
  "x.brainstorm-dh.09.dangerous-theory-constant-2": partOf("x.brainstorm-dh.01a.string-theory"),

  // =========================================================================
  // 10 Battle Tactics (upgrade)
  // =========================================================================

  // "Action: Exhaust Battle Tactics → draw 1 card. If that card has the Tactic trait, choose one: • Give a minion a
  // tough status card. • Change to hero form. • Ready your hero." Cryokinetic Perception (46005): the drawn card's
  // trait read with `refMatches(…, { anywhere: true })`. An option that would change nothing is not offered (RRG 1.8
  // "Initiating Abilities", p. 24): no minion that can take a tough card (RRG 1.8 "Target", p. 42), already in hero
  // form, or no hero to ready in alter-ego form.
  "x.brainstorm-dh.10.battle-tactics-action": action(
    { cost: exhaustThis },
    draw(1, you, { bind: "drawn" }),
    ifThen(
      refMatches(chosen("drawn"), { trait: TACTIC }, { anywhere: true }),
      chooseOne(
        option(
          "Give a minion a tough status card",
          { when: exists(query("minion", canTakeStatus("tough"))) },
          chooseTarget("minion", query("minion", canTakeStatus("tough"))),
          giveTough(chosen("minion")),
        ),
        option("Change to hero form", { when: isAlterEgo() }, changeForm(you, "hero")),
        option("Ready your hero", { when: isHero() }, ready(yourIdentity)),
      ),
    ),
  ),

  // =========================================================================
  // 11 Brainstorming (upgrade)
  // =========================================================================

  // "Cards in your hand with the Tactic trait gain Focus. (If you pay for a card using only Focus resources, reduce its
  // resource cost by 1.)" The Focus keyword of PR #1204 granted to hand cards (`gainsKeyword` with `inHandOf`, engine-only
  // example `engine-only.focus-in-hand`, #1169); the reminder's cost reduction is the engine's keyword rule.
  "x.brainstorm-dh.11.brainstorming-constant": constant(gainsKeyword({ name: "focus" }, { trait: TACTIC, inHandOf: you })),

  // =========================================================================
  // 12 The Maker (minion, nemesis)
  // =========================================================================

  // First Forced Interrupt, our erratum B1 (Quin, 2026-11-26): "When The Maker would take 3 or less damage from an
  // attack, if he has a tough status card, prevent all of that damage. (He does not discard the tough status card.)"
  // The `preventsAttackDamageAtMost` constant of PR #1204 (engine-only example
  // `engine-only.prevents-attack-damage-at-most`, #1170), read before his tough card would be used, while he has one;
  // modeled on Abjuration's damage prevention (21082, `preventAllDamageTo`). Damage that is not from an attack, and an
  // attack of 4 or more, are untouched (the tough card then works as usual).
  "x.brainstorm-dh.12.the-maker-forced-interrupt": constant(
    preventsAttackDamageAtMost(3, { while: hasStatus(self, "tough") }),
  ),
  // Second Forced Interrupt, "When The Maker would enter the encounter discard pile, shuffle him into the encounter
  // deck instead": it applies while he is in play, when he is defeated or discarded from play (Quin, 2026-12-04: a card's
  // abilities are active in play, RRG 1.8 "In Play and Out of Play"), not when he is milled, boosted or discarded after
  // a cancelled reveal. Modeled on Across the Mojoverse 1B (39015b, "When a SHOW environment would be discarded, place
  // it on the bottom of the show deck instead") and Machete (50098, "Shuffle Machete into the encounter deck").
  "x.brainstorm-dh.12.the-maker-forced-interrupt-2": forcedInterrupt(
    on.encounterCardDiscardedFromPlay("self"),
    instead(moveCards(cards(self), "encounterDeckShuffle")),
  ),

  // =========================================================================
  // 13 Mind Games (side scheme, nemesis)
  // =========================================================================

  // "Psionic and Tactic cards cost 1 additional resource to play." Disavowed (50180): `costModifier` on a trait, for
  // every player; `anyTrait` for "Psionic and Tactic".
  "x.brainstorm-dh.13.mind-games-constant": constant(
    costModifier({ delta: 1, appliesTo: { anyTrait: [PSIONIC, TACTIC] } }),
  ),
  // "When Revealed: Each player must choose to either discard a basic or aspect card from their hand or place 2 threat
  // here." No Place for the Living (21154): each player chooses with `chooseOneBy(thatPlayer, …)`; the discard is
  // offered only to a player holding such a card.
  "x.brainstorm-dh.13.when-revealed": whenRevealed(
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

  // "Attach to your identity" is data (attachesTo). "Forced Interrupt: When you would resolve the effects of an event
  // you just played, choose: • Cancel those effects → discard this card. • Cancel those effects and discard 2 cards
  // from your hand → remove this card from the game." Counterspell (09030): `on.youPlay(event)` is the point before
  // the event resolves, and `cancelIt()` cancels its effects (the event is still played and discarded). The second
  // option is offered only with 2 cards in hand to discard.
  "x.brainstorm-dh.14.mind-manipulation-forced-interrupt": forcedInterrupt(
    on.youPlay(query("event")),
    chooseOne(
      option("Cancel those effects, then discard this card", cancelIt(), andThen(discard(self))),
      option(
        "Cancel those effects and discard 2 cards from your hand, then remove this card from the game",
        { when: valueAtLeast(handCountOf(you), 2) },
        cancelIt(),
        discardFromHand(2, you),
        andThen(moveCards(cards(self), "removedFromGame")),
      ),
    ),
  ),

  // =========================================================================
  // 15b Strained Relationships (obligation)
  // =========================================================================

  // "Give to the Valeria Richards player." is card data (the identity's `obligationCardId`); the obligation then stays
  // in that player's play area (RRG 1.8 "Obligation", p. 30), as Revealed Identity (spider-punisher-tw 17) does.
  "x.brainstorm-dh.15b.obligation": coveredByEngineRule(),
  // "The Doctor Doom ally cannot enter play." Teddy Altman (56029b): `constant(rule(cannotEnterPlay(…)))`, by title so
  // every printing is covered (MC45's Professor X rule, the same `cannotEnterPlay`).
  "x.brainstorm-dh.15b.strained-relationships-constant": constant(
    rule(cannotEnterPlay(query("ally", { name: "Doctor Doom" }))),
  ),
  // "If he is already in play, discard him.": once, as the obligation enters play, with Sentry's
  // `forcedResponse(after.entersPlay("self"), …)` (10012) and Doctor Doom as `each` ally of that title (the constant
  // above keeps him out afterwards).
  "x.brainstorm-dh.15b.strained-relationships-forced-response": forcedResponse(
    after.entersPlay("self"),
    discard(each(query("ally", { name: "Doctor Doom" }))),
  ),
  // "Alter-Ego Action: Spend 3 Focus resources → discard this obligation." The `spendWithKeyword` cost of PR #1204
  // (engine-only example `engine-only.spend-with-keyword`, #1169) on an alter-ego action, as The Golden City (01045)
  // and Legal Practice (01023), discarding itself as Revealed Identity's action does (spider-punisher-tw 17).
  "x.brainstorm-dh.15b.strained-relationships-action": alterEgoAction(
    { cost: spendWithKeyword(3, "focus") },
    discard(self),
  ),
});
