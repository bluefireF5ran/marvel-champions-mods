/**
 * FF Campaign 1: Namor (by DesignHacker): every ability of the scenario pack, each modeled on the base-game card named
 * in its comment. The printed text is the authority, then the RRG (v1.8), the campaign booklet (p. 2: scenario 1 and
 * its keywords) and the approved scenario rulings (vault "Scenario rulings APPROVED", project owner, 2026-12-04).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Patrol, Guard, Quickstrike, Setup, Permanent) are card data.
 *
 * Deep (booklet p. 2; The Briny Deep 1B; review C3): "While there are 15 or fewer cards remaining in the encounter deck,
 * Namor is Deep, and 'Deep' abilities on Namor and encounter cards must be resolved." Every Deep ability here reads the
 * same predicate, `DEEP`: the encounter deck holds 15 cards or fewer (`encounterDeckCount`, game #1199; its engine-only
 * example is Atlantean Wilds' quickstrike). The Deep reminder card of the printed game (1A setup) is not needed: the
 * game counts the deck, also after a shuffle. On a treachery or side scheme, a Deep line resolves as the card is
 * revealed, once, if Namor is Deep then (approved ruling #1, Atlantean Skin: "resolves once when revealed while Deep,
 * not persistent"); on a card in play it is a constant that holds while Namor is Deep.
 */
import {
  attacksGainKeywords,
  boost,
  boostCardsOf,
  chooseOne,
  constant,
  coveredByEngineRule,
  dealEncounterCardsCost,
  dealIndirectDamage,
  definePackAbilities,
  discard,
  discardEncounterCards,
  discardFromHand,
  discardThis,
  each,
  eachPlayerCost,
  eachPlayer,
  encounterCards,
  encounterDeckCount,
  findCard,
  firstPlayer,
  forcedInterrupt,
  forcedResponse,
  forEachPlayer,
  gainsIcon,
  gainsKeyword,
  gainsKeywordX,
  gets,
  giveBoostCard,
  giveBoostCardsCost,
  giveTough,
  heal,
  heroAction,
  ifElse,
  ifThen,
  inCampaign,
  inMode,
  modifyAttack,
  not,
  on,
  option,
  perHero,
  placeThreat,
  putIntoPlay,
  query,
  repeatTimes,
  revealCard,
  selectCards,
  self,
  setup,
  chosen,
  sum,
  surge,
  thatPlayer,
  theMainScheme,
  theVillain,
  valueAtLeast,
  valueAtMost,
  varOf,
  when,
  whenRevealed,
  you,
} from "@champions-digital-game/mod-sdk";

/** Namor is Deep: 15 or fewer cards remain in the encounter deck (1B; booklet p. 2; game #1199). */
const DEEP = valueAtMost(encounterDeckCount(), 15);
const NOT_DEEP = not(DEEP);
/** Namor, the villain (every Namor in this scenario is the villain). */
const NAMOR = query("villain", { name: "Namor" });
const SELF = { self: true } as const;
const PIRANHA_GUARDS = query("minion", { name: "Piranha Guards" });

/**
 * "Deep: Namor gets +N SCH and +M ATK." Modeled on Establish Trust (60113a, `fne`), a constant held under a condition
 * (`while`), and the villain's own "gets" of Collector (16080a, `gets("atk", …, { self: true })`).
 */
const deepGets = (sch: number, atk: number) =>
  constant(gets("sch", sch, SELF, { while: DEEP }), gets("atk", atk, SELF, { while: DEEP }));

/**
 * "Forced Interrupt: When a minion activates, discard the top card of the encounter deck unless Namor is Deep."
 * Modeled on Hysteria (02020, a forced interrupt to an enemy's activation, `when.enemyActivates` as Critical Mass in
 * `ff-mole-man-dh` and Songbird 50143) and Taskmaster's "discard the top card of the encounter deck"
 * (`discardEncounterCards`). "Unless Namor is Deep" keeps it from triggering while Deep (`while`, as Octopus Warrior).
 */
const minionActivates = () =>
  forcedInterrupt(when.enemyActivates(query("minion")), { while: NOT_DEEP }, discardEncounterCards(1));

/**
 * "Discarding 1 at a time, discard a total of N cards from the top of the encounter deck and your hand divided as you
 * choose" (Wrath of the Sea): one choice per card, so each is chosen after seeing the last. Pick `i`'s encounter discard
 * binds `wrath<i>`, handed back to the ability by its "choose one" option (an option's binds return to the ability that
 * chose it), and X is the sum of `wrath<i>.boostIcons` over the picks (an unpicked or hand pick adds 0). A player card
 * prints no boost icons (RRG 1.8 "Boost, Boost Icon": boost icons are on encounter cards; the card data has none), so a
 * hand discard adds 0 to X. Modeled on Hunting Down Heroes (04096b, "choose to either …" as `chooseOne`), Taskmaster's
 * discard with its `<bind>.boostIcons` total (`discardEncounterCards`) and a hand discard of the player's choice (Hydra
 * Soldier's "discard 1 card from your hand", `discardFromHand`). Unrolled, not `repeatTimes`: a repeat's passes do not
 * hand their binds back, and one bind name reused by several picks keeps only the last pick's total.
 */
const wrathPick = (i: number) =>
  chooseOne(
    option("Discard the top card of the encounter deck", discardEncounterCards(1, { bind: `wrath${i}` })),
    option("Discard 1 card from your hand", discardFromHand(1, you)),
  );
const WRATH_X = sum(...[1, 2, 3, 4].map((i) => varOf(`wrath${i}.boostIcons`)));

export default definePackAbilities({
  // =========================================================================
  // 01 Namor (villain, stages I-III)
  // =========================================================================
  "x.ff-namor-dh.01.deep-constant-i": deepGets(1, 1),
  "x.ff-namor-dh.01.forced-interrupt-i": minionActivates(),
  // II "When Revealed: Summon the Neptune's Trident attachment and reveal it." Summon is the booklet's keyword ("Search
  // anywhere in or out of play for a specific card and shuffle any decks searched this way", review C1): `findCard`
  // with `anywhere`, written for DesignHacker's `yondu-dh` and used by `ff-annihilus-dh`'s Cosmic Control Rod; "reveal
  // it" as Embody Pathos (59003, `findCard(…, "reveal")`). Its "Attach to Namor" attaches it as it is revealed.
  "x.ff-namor-dh.01.when-revealed-ii": whenRevealed(
    findCard(query("attachment", { name: "Neptune's Trident" }), "reveal", { anywhere: true }),
  ),
  "x.ff-namor-dh.01.deep-constant-ii": deepGets(1, 1),
  "x.ff-namor-dh.01.forced-interrupt-ii": minionActivates(),
  "x.ff-namor-dh.01.deep-constant-iii": deepGets(1, 2),
  "x.ff-namor-dh.01.forced-interrupt-iii": minionActivates(),

  // =========================================================================
  // 04 The Briny Deep (main scheme)
  // =========================================================================

  // 1A "Setup: Count from the bottom of the encounter deck and place the Deep reminder card above the fifteenth card
  // … Advance to 1B." The reminder has no game effect (its own text says so): the game counts the deck. Modeled on The
  // Break-In! 1A (01097a): `setup()` (the engine always continues onto the B side).
  // In campaign mode the booklet's campaign setup (p. 2) adds: "Put the 'Atlantis' environment into play. Discard the
  // top 4 cards of the encounter deck (discard 8 cards instead for expert). Distribute all copies of 'Piranha Guards'
  // discarded this way evenly among players, in player order." Under `inCampaign` (Zemo's Manipulations 50167a, as
  // `ff-mole-man-dh`'s campaign setup; approved Mole Man reading: campaign-only setup runs only in campaign mode).
  // Atlantis as Protect Humanity's "find … and put … into play" (59004, `findCard(…, "play")`); the discard as
  // Taskmaster's; the expert 8 as Annihilus' `ifElse(inMode("expert"))`. Approved ruling #4: the Piranha Guards are put
  // into play engaged with the players, as evenly as possible, starting with the first player: up to 3 rounds (there
  // are 3 copies) of one each in player order (`forEachPlayer`), each the topmost Guard left in the discard pile, which
  // is empty before this setup discard (The Sentinel Factory 32112b, `putIntoPlay(chosen(…), thatPlayer)` engages it;
  // the topmost match as Zola's Experiments, `encounterCards(["discard"], …, { topmostOnly })`).
  "x.ff-namor-dh.04a.setup": setup(
    ifThen(inCampaign, [
      findCard(query("environment", { name: "Atlantis" }), "play"),
      discardEncounterCards(ifElse(inMode("expert"), 8, 4)),
      repeatTimes(
        3,
        forEachPlayer(
          eachPlayer,
          selectCards("guard", encounterCards(["discard"], PIRANHA_GUARDS, { topmostOnly: true })),
          putIntoPlay(chosen("guard"), thatPlayer),
        ),
      ),
    ]),
  ),
  // 1B "While there are 15 or fewer cards remaining in the encounter deck, Namor is Deep, and 'Deep' abilities on Namor
  // and encounter cards must be resolved." The definition every Deep ability reads (`DEEP`, see the header): kept as an
  // engine-rule id so coverage stays exact (Nathan Summers 40001b shape, as `ff-mole-man-dh`'s Cover of Darkness).
  "x.ff-namor-dh.04b.deep-rule": coveredByEngineRule(),

  // =========================================================================
  // 05 Atlantean Skin (treachery x2)
  // =========================================================================

  // "Deep: Give Namor a tough status card. When Revealed: Heal 3 damage from Namor. If 3 damage was not healed this way,
  // this card gains surge." One ability, so the Deep line resolves first, as printed (approved ruling #1: an extra
  // effect when revealed while Deep). Tough as Tough Hide's "give … a tough status card" (`giveTough`); the heal and
  // its check as Goblin Glider's "this card gains surge" if it could not (02019, `surge()`), the heal's own result
  // `<bind>.amount` (Magic Muscle's bound result shape, `hood` 24070).
  "x.ff-namor-dh.05.when-revealed": whenRevealed(
    ifThen(DEEP, giveTough(theVillain)),
    heal(3, theVillain, { bind: "skin" }),
    ifThen(not(valueAtLeast(varOf("skin.amount"), 3)), surge()),
  ),
  // "[star] Boost: Heal 3 damage from Namor." Modeled on Black Cat's boost (`boost`, 01002) with a heal.
  "x.ff-namor-dh.05.boost": boost(heal(3, theVillain)),

  // =========================================================================
  // 06 Furious Strike (treachery x2)
  // =========================================================================

  // "Deep: Surge. When Revealed: Choose to either take 2 indirect damage or discard 2 cards from your hand and 2 cards
  // from the top of the encounter deck." One ability, the Deep line first (ruling #1): surge if Namor is Deep as the
  // card is revealed (Goblin Glider 02019, `surge()`). The choice as Hunting Down Heroes (04096b): indirect damage as
  // Pumpkin Bombs (02021, `dealIndirectDamage(you, …)`); the hand discard as Hydra Soldier's (the player chooses,
  // `discardFromHand`); the encounter discard as Taskmaster's.
  "x.ff-namor-dh.06.when-revealed": whenRevealed(
    ifThen(DEEP, surge()),
    chooseOne(
      option("Take 2 indirect damage", dealIndirectDamage(you, 2)),
      option(
        "Discard 2 cards from your hand and 2 from the encounter deck",
        discardFromHand(2, you),
        discardEncounterCards(2),
      ),
    ),
  ),

  // =========================================================================
  // 07 Imperius Rex! (side scheme x4)
  // =========================================================================

  // "[star] Deep: Hinder 1[per_hero]." Modeled on Establish Trust (60113a): `gainsKeywordX("hinder", perHero(3), {
  // self: true }, { while: inMode("expert") })`, a hinder that holds only under a condition, read as the scheme enters
  // play (RRG 1.8 "Hinder X"; booklet p. 2 "When a card with the hinder X keyword is revealed, place X threat on that
  // card").
  "x.ff-namor-dh.07.deep-hinder": constant(gainsKeywordX("hinder", perHero(1), SELF, { while: DEEP })),
  // "Forced Interrupt: When Namor activates, give him 1 additional boost card. Then, unless Namor is Deep, discard the
  // top 2 cards of the encounter deck." The printed "Then" orders it (the project owner, 2026-12-05): the additional
  // boost card is dealt first, then (unless Deep) the top 2 are discarded, then the activation deals its own boost
  // card. So the additional card is given now, as Hired Gun's "give the villain 1 facedown boost card" (02007,
  // `giveBoostCard`), which the activation flips before and in addition to its own (RRG 1.8 "Boost, Boost Icon"), not
  // Hysteria's `modifyAttack({ extraBoostCards: 1 })`, which is dealt with the activation's own card. At Critical
  // Mass's `when.enemyActivates` (`ff-mole-man-dh` 19); the "Then" as Taskmaster's discard under `ifThen`.
  "x.ff-namor-dh.07.forced-interrupt": forcedInterrupt(
    when.enemyActivates(NAMOR),
    giveBoostCard(theVillain), // Namor, the villain (`when.enemyActivates(NAMOR)`): the builder takes a card, not a query
    ifThen(NOT_DEEP, discardEncounterCards(2)),
  ),
  // "[star] Boost: Reveal this card." Modeled on Sound the Alarms (16140): `boost(revealCard(self, firstPlayer))`.
  "x.ff-namor-dh.07.boost": boost(revealCard(self, firstPlayer)),

  // =========================================================================
  // 08 Royal Authority (treachery x2)
  // =========================================================================

  // "When Revealed: Place 2 threat on the main scheme (on each scheme instead if Namor is Deep.)" Modeled on Captain
  // Marvel's "place 2 threat on each scheme" (56102, `placeThreat(2, each(query("scheme")))`) and a main scheme's
  // "place 2 threat on the main scheme" (`theMainScheme`), chosen by `ifThen`'s otherwise.
  "x.ff-namor-dh.08.when-revealed": whenRevealed(
    ifThen(DEEP, placeThreat(2, each(query("scheme"))), placeThreat(2, theMainScheme)),
  ),

  // =========================================================================
  // 09 Wrath of the Sea (treachery)
  // =========================================================================

  // "When Revealed: Discarding 1 at a time, discard a total of 2 cards (4 cards instead if Namor is Deep) from the top
  // of the encounter deck and your hand divided as you choose. Then, your hero takes X indirect damage, where X is equal
  // to the number of boost icons on cards discarded this way." See `wrathPick`. The indirect damage as Pumpkin Bombs
  // (02021); "your hero takes X indirect damage" is indirect damage to you (RRG 1.8 "Indirect Damage": you assign it).
  "x.ff-namor-dh.09.when-revealed": whenRevealed(
    ifThen(DEEP, [wrathPick(1), wrathPick(2), wrathPick(3), wrathPick(4)], [wrathPick(1), wrathPick(2)]),
    dealIndirectDamage(you, WRATH_X),
  ),

  // =========================================================================
  // 10 Atlantis (environment)
  // =========================================================================

  // "Deep: This card gains [hazard]." Modeled on Rule by Force (29029): `gainsIcon(icon, { self: true }, { while })`.
  "x.ff-namor-dh.10.deep-constant": constant(gainsIcon("hazard", SELF, { while: DEEP })),
  // "Forced Interrupt: When Namor attacks, give him 1 additional boost card." Modeled on Hysteria (02020):
  // `forcedInterrupt(when.enemySchemesOrAttacks(…), modifyAttack({ extraBoostCards: 1 }))`, the attack only.
  "x.ff-namor-dh.10.forced-interrupt": forcedInterrupt(when.enemyAttacks(NAMOR), modifyAttack({ extraBoostCards: 1 })),
  // "Hero Action: Each hero discards 2 cards from hand → discard this card." The SDK's own example for this card
  // (engine-only-features.ts, `each-player-discard-cost`, game #1218): each player in hero form picks 2 cards from their
  // own hand, offered only while every one of them can (alter-ego players neither pay nor block it), and Hysteria's
  // "→ discard this card" (02020).
  "x.ff-namor-dh.10.hero-action": heroAction(
    { cost: [eachPlayerCost({ discardFromHand: 2, heroesOnly: true })] },
    discard(self),
  ),

  // =========================================================================
  // 11 Ankle Wings (attachment x2; the printed [acceleration] icon is card data, `schemeIcons`)
  // =========================================================================

  // "Deep: This card gains [amplify]." As Atlantis's icon (Rule by Force 29029).
  "x.ff-namor-dh.11.deep-constant": constant(gainsIcon("amplify", SELF, { while: DEEP })),
  // "Hero Action: Give Namor a facedown boost card and deal yourself 1 facedown encounter card → discard this card."
  // Modeled on Neocarbon Scales (27150, `giveBoostCardsCost`) and J. Jonah Jameson's "deal yourself 1 facedown
  // encounter card →" (60155, `dealEncounterCardsCost(1)`), both in one cost, and Hysteria's "→ discard this card"
  // (02020).
  "x.ff-namor-dh.11.hero-action": heroAction(
    { cost: [giveBoostCardsCost(theVillain, 1), dealEncounterCardsCost(1)] },
    discard(self),
  ),

  // =========================================================================
  // 12 Neptune's Trident (attachment)
  // =========================================================================

  // "Namor gains retaliate 1 (retaliate 2 instead if Namor is Deep)." Modeled on Mandrill's "gains retaliate X"
  // (`hood` 24016, `gainsKeywordX`), the X read live as 2 while Deep, else 1 (`ifElse`).
  "x.ff-namor-dh.12.constant": constant(gainsKeywordX("retaliate", ifElse(DEEP, 2, 1), NAMOR)),
  // "Forced Interrupt: When Namor attacks with 3 or more boost cards, discard Neptune's Trident → that attack gains
  // ranged." The SDK's own example for this card (engine-only-features.ts, `boost-cards-of`, game #1219): `boostCardsOf`
  // counts the boost cards on Namor plus those the attack is about to give him, read in the interrupt to the attack.
  // Namor is the villain here, so `on.villainAttacks()` is his attack.
  "x.ff-namor-dh.12.forced-interrupt": forcedInterrupt(
    on.villainAttacks(),
    { cost: discardThis, while: valueAtLeast(boostCardsOf(theVillain), 3) },
    modifyAttack({ keywords: ["ranged"] }),
  ),

  // =========================================================================
  // 13 War Sharks, 14 Piranha Guards (minions, Atlantean Wilds)
  // =========================================================================

  // "While there are 15 or fewer cards remaining in the encounter deck, this card gains quickstrike." The engine-only
  // example of game #1199 itself: `gainsKeyword({ name: "quickstrike" }, { self: true }, { while })`.
  "x.ff-namor-dh.13.deep-constant": constant(gainsKeyword({ name: "quickstrike" }, SELF, { while: DEEP })),
  // "[star] War Sharks' attacks gain piercing." Modeled on Hawkeye's Bow (`attacksGainKeywords` with `attacker`), as
  // `ff-mole-man-dh`'s Enraged!.
  "x.ff-namor-dh.13.constant": constant(attacksGainKeywords(["piercing"], { attacker: SELF })),
  "x.ff-namor-dh.14.deep-constant": constant(gainsKeyword({ name: "quickstrike" }, SELF, { while: DEEP })),
  // "[star] Piranha Guards' attacks gain piercing." As War Sharks.
  "x.ff-namor-dh.14.constant": constant(attacksGainKeywords(["piercing"], { attacker: SELF })),

  // =========================================================================
  // 15 Octopus Warrior (minion)
  // =========================================================================

  // "Forced Response: After Octopus Warrior defeats an ally, discard the top 8 cards of the encounter deck unless there
  // are 15 or fewer cards remaining in the encounter deck." Any ally Octopus Warrior defeats counts, not only by an
  // attack (the project owner, 2026-12-05: unlike Crossbones, 54028, "After Crossbones attacks and defeats an ally",
  // its text names no attack). So Crossbones's `on.defeated(query("ally"), { byAttackFrom })` without its
  // `fromAttack`: the defeat's source is Octopus Warrior (`sourceIs`, the pattern Regroup's defeat reads). The discard
  // as Taskmaster's. "Unless …" keeps it from triggering (`while`).
  "x.ff-namor-dh.15.forced-response": forcedResponse(
    { on: "characterDefeated", targetIs: query("ally"), sourceIs: SELF },
    { while: NOT_DEEP },
    discardEncounterCards(8),
  ),

  // =========================================================================
  // 16 Giganto (minion)
  // =========================================================================

  // "While there are 15 or fewer cards remaining in the encounter deck, Giganto's attacks gain overkill." As War
  // Sharks' piercing (Hawkeye's Bow), held under the Deep condition (`while`).
  "x.ff-namor-dh.16.deep-constant": constant(attacksGainKeywords(["overkill"], { attacker: SELF, while: DEEP })),

  // =========================================================================
  // 17 The Deep (environment; Setup, Permanent)
  // =========================================================================

  // "While there are 15 or fewer cards in the encounter deck, Namor is Deep and Deep abilities on Namor and on encounter
  // cards are active." A reminder of 1B's rule (review C4: the hand-off's digital stand-in for the Deep marker card),
  // read by every Deep ability (`DEEP`): an engine-rule id, as 1B's.
  "x.ff-namor-dh.17.deep-rule": coveredByEngineRule(),
});

