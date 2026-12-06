/**
 * FF Campaign 5: Doctor Doom (by DesignHacker): every ability of the scenario pack, each modeled on the base-game card
 * named in its comment. The printed text is the authority, then the RRG (v1.8), the approved scenario rulings
 * (project owner, 2026-12-04: "Scenario rulings APPROVED", #7 Vibranium Vault and #8 City icons), the Mole Man readings
 * (2026-12-05) and the owner rulings of 2026-12-05.
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Guard, Toughness, Patrol, Retaliate, Hinder, Victory, Incite on the
 * printed cards) and printed icons ([crisis], [hazard], [acceleration], [amplify]) are card data. Approved ruling #8:
 * a City environment's printed icon counts while it is in play, which is what an icon on a card in play does.
 *
 * Mystic Portals is one main scheme record of ten named stages (game issue #1192): 1A/1B Mystic Portals, then the nine
 * schemes a Portal environment advances to ("Advance to the set-aside scheme Latverian Industriousness A"), each
 * `advanceMainScheme({ to: { stageNumber: 1, name } })`. Their stages are completed to card text
 * (`completionToCardText`): completing one is no loss, and Leyline Network reveals the next Portal. The players lose
 * when 4 Portal environments are in play (Leyline Network) and win by defeating Doctor Doom.
 *
 * The Portal deck is the scenario's `separateDecks` entry, built at setup from the nine set-aside Portal locations
 * (`setAsideCardIds`; game issue #1191). The nine modular sets are bound to their main schemes
 * (`mainSchemeModularSets`, game issue #1193): four always (Doombot Factory, Vibranium Heist, Possession, Nuclear
 * Threat) and one chosen set for each of the five others; each scheme's When Revealed shuffles its set in
 * (`shuffleInBoundModularSet`).
 */
import {
  action,
  addCounters,
  allOf,
  attachCard,
  advanceMainScheme,
  attacksGainKeywords,
  attacksLoseKeywords,
  bindTargets,
  boost,
  buildScenarioDeck,
  cards,
  chooseCards,
  chosen,
  completeMainScheme,
  confuse,
  constant,
  controllerOf,
  costModifier,
  countersOn,
  countOf,
  damageOn,
  dealDamage,
  dealIndirectDamage,
  definePackAbilities,
  defeatingPlayer,
  defendingCharacter,
  discard,
  discardEncounterCards,
  discardEncounterUntil,
  duringTurnOf,
  each,
  eachPlayer,
  encounterSetAside,
  endGame,
  enemyActivates,
  enemyAttack,
  enemyAttacksCard,
  eventAmount,
  eventSource,
  eventTarget,
  exists,
  hasStatus,
  findCard,
  firstPlayer,
  flipCard,
  forcedInterrupt,
  forcedResponse,
  forEachPlayer,
  FRIENDLY_CHARACTER,
  gainsIcon,
  gainsKeyword,
  increaseDamageTaken,
  gets,
  giveTough,
  grantOwnedCards,
  heal,
  heroAction,
  host,
  ifElse,
  ifThen,
  instead,
  moveCards,
  named,
  not,
  on,
  oncePerRound,
  perHero,
  placeThreat,
  playerOrElse,
  preventDamage,
  putIntoPlay,
  product,
  query,
  refMatches,
  removeStatus,
  removeThreat,
  resource,
  revealCard,
  revealTopOfScenarioDeck,
  rule,
  scaled,
  self,
  setup,
  shuffleInBoundModularSet,
  spend,
  stateCheck,
  stun,
  superlative,
  takeDamage,
  takesConsequentialDamage,
  thatPlayer,
  theMainScheme,
  theVillain,
  topOfDeck,
  tuckCards,
  tuckedUnder,
  valueAtLeast,
  varAtLeast,
  varOf,
  whenCompleted,
  whenDefeated,
  whenRevealed,
  you,
  yourIdentity,
  zone,
  zoneCountOf,
  highestBy,
} from "@champions-digital-game/mod-sdk";

type EffectSpec = ReturnType<typeof discard>;
type Trait = NonNullable<NonNullable<Parameters<typeof query>[1]>["trait"]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;

const ROBOT = trait("Robot");
const DEMON = trait("Demon");
const HYDRA = trait("Hydra");
const MASTERS_OF_EVIL = trait("Masters of Evil");
const BRUTE = trait("Brute");
const PORTAL = trait("Portal");
const CITY = trait("City");
const DISARM_CODE = trait("Disarm Code");
/** The Franklin Richards ally, card 40 of the FF campaign cards pack this pack requires. */
const FRANKLIN = "Franklin Richards";
const THWART = trait("Thwart");

const PORTAL_DECK = "Portal";
/** The player an encounter effect resolves for, else the first player (RRG 1.8 "First Player", p. 19). */
const RESOLVER = playerOrElse(you, firstPlayer);
const PORTAL_ENVIRONMENTS = query("environment", { trait: PORTAL });
const CITY_ENVIRONMENTS = query("environment", { trait: CITY });
const DOOMBOT = query("minion", { name: "Doombot" });
const VAULT = "Vibranium Vault";
const STORES = "Vibranium Stores";
/** The enemy this attachment is attached to (Doctor Doom: "Attach to Doctor Doom" is card data). */
const HOST_VILLAIN = query("villain", { hostOfSelf: true });

/**
 * "Advance to the set-aside scheme <name> A." (the nine Portal environments). Modeled on Kang's stage cards
 * (`advanceMainScheme`, docs/phase7-wave2.md §1.6) to a named stage of the one main scheme record (game issue #1192):
 * the A side's When Revealed resolves (it shuffles that scheme's bound modular set in), then the B side is turned up
 * with its starting threat.
 */
const advanceTo = (name: string): EffectSpec => advanceMainScheme({ to: { stageNumber: 1, name } });

/** "[star] Boost: Reveal this card." Modeled on Slammed (`mut_gen` 32029): `boost(revealCard(self, you))`. */
const revealThisBoost = () => boost(revealCard(self, RESOLVER));

/**
 * "Hero Action: Spend [..] resources → discard this card." Modeled on Laser Rifle (`trors` 04072): `heroAction({ cost:
 * spend(...) }, discard(self))`. The engine pays a [wild] slot only with a wild resource (RRG 1.8 p. 48).
 */
const discardForResources = (resources: Parameters<typeof spend>[0]) => heroAction({ cost: spend(resources) }, discard(self));

/**
 * Doctor Doom I-IV: "Forced Response: After Doctor Doom takes N or more damage from an attack (IV: takes damage),
 * discard the top card of the encounter deck. If that card is a: • Attachment, ... • Minion, reveal that minion.
 * • Side Scheme, ... • Treachery, ...". The trigger as Violent Tendencies (`sm` 27165, `on.damage(..., { fromAttack,
 * taken })` with `ifThen(valueAtLeast(eventAmount, 3), ...)`); the discard and the branch on its type as Warstar
 * (`aoa` 45144, `discardEncounterCards(1, { forEachDiscarded })` with `refMatches(..., { anywhere: true })`). "You" on
 * the villain is the player whose card dealt the damage (Mole Man's Visor, `controllerOf(eventSource)`), else the first
 * player: the minion is revealed for that player, and "your hero" is that player's identity in hero form.
 */
const isDiscarded = (type: Parameters<typeof query>[0]) => refMatches(chosen("doomDiscard"), query(type), { anywhere: true });
const DOOM_PLAYER = playerOrElse(controllerOf(eventSource), firstPlayer);
const YOUR_HERO = query("hero", { controlledBy: DOOM_PLAYER });
const doomDiscard = (iv: boolean): EffectSpec =>
  discardEncounterCards(1, {
    forEachDiscarded: {
      slot: "doomDiscard",
      effects: [
        ifThen(isDiscarded("attachment"), iv ? [giveTough(theVillain), dealDamage(1, each(YOUR_HERO))] : giveTough(theVillain)),
        ifThen(isDiscarded("minion"), revealCard(chosen("doomDiscard"), DOOM_PLAYER)),
        ifThen(isDiscarded("sideScheme"), placeThreat(iv ? 3 : 1, theMainScheme)),
        ifThen(isDiscarded("treachery"), iv ? dealDamage(1, each(YOUR_HERO)) : heal(2, theVillain)),
      ],
    },
  });
const doomResponse = (atLeast: number) =>
  forcedResponse(
    on.damage("self", { fromAttack: true, taken: true }),
    ifThen(valueAtLeast(eventAmount, atLeast), doomDiscard(false)),
  );

/**
 * "When Revealed: Reveal the set-aside <scheme>." Modeled on Self-Experimentation's search-and-reveal (`hood` 24033) as
 * a find (`findCard(q, "reveal")`, Defeat the Hydra 59002): the card is set aside with its main scheme (#1193).
 */
const revealSetAside = (type: Parameters<typeof query>[0], name: string): EffectSpec =>
  findCard(query(type, { name }), "reveal", { outOfPlay: true });
/** "Put the set-aside <card> into play." As Protect Humanity (`hercules` 59004): `findCard(q, "play")`. */
const putSetAsideIntoPlay = (type: Parameters<typeof query>[0], name: string): EffectSpec =>
  findCard(query(type, { name }), "play", { outOfPlay: true });

/**
 * "Summon the <name> card and put it into play" (the booklet's Summon keyword: search everywhere in or out of play).
 * As FF Annihilus (`SUMMON = { anywhere: true }`, `findCard` with `anywhere`), `outOfPlay` so a card already in play
 * stays put.
 */
const SUMMON = { anywhere: true, outOfPlay: true } as const;

/** "Discard ... until a <filter> is discarded, then reveal it." Modeled on Masterplan (`core` 01192). */
const discardUntilAndReveal = (filter: ReturnType<typeof query>, slot: string): EffectSpec[] => [
  discardEncounterUntil(filter, slot),
  revealCard(chosen(slot), RESOLVER),
];

/** Disarm: <City>'s When Revealed: summon the City, put it into play, and attach this card to it. */
const disarmRevealed = (city: string): EffectSpec[] => [
  findCard(query("environment", { name: city }), "play", SUMMON),
  ifThen(exists(query("environment", { name: city })), attachCard(self, named(city))),
];
/** "Action: Attach a card from your hand here." */
const disarmAction = () =>
  action(
    { while: valueAtLeast(zoneCountOf("hand", you), 1) },
    chooseCards("disarmCard", zone("hand", you), { min: 1, max: 1 }),
    attachCard(chosen("disarmCard"), self),
  );
/** "When 4 cards are attached here with printed costs of a, b, c and d, remove <City> (this card's host) from the game." */
const disarmed = (costs: readonly number[]) => {
  const withCost = (c: number) => countOf(query([], { host: self, minPrintedCost: c, maxPrintedCost: c }));
  const need = [...new Set(costs)].map((c) => valueAtLeast(withCost(c), costs.filter((x) => x === c).length));
  return stateCheck(
    allOf(valueAtLeast(countOf(query([], { host: self })), 4), not(valueAtLeast(countOf(query([], { host: self })), 5)), ...need),
    moveCards(cards(host), "removedFromGame"),
  );
};

export default definePackAbilities({
  // =========================================================================
  // 01-04 Doctor Doom (villain, stages I-IV)
  // =========================================================================
  "x.ff-doctor-doom-dh.01.forced-response-i": doomResponse(6),
  "x.ff-doctor-doom-dh.01.forced-response-ii": doomResponse(5),
  "x.ff-doctor-doom-dh.01.forced-response-iii": doomResponse(4),
  // IV: "After Doctor Doom takes damage" (any damage, from an attack or not).
  "x.ff-doctor-doom-dh.01.forced-response-iv": forcedResponse(on.damage("self", { taken: true }), doomDiscard(true)),

  // =========================================================================
  // 05 Mystic Portals (1A/1B) and the nine Portal schemes (one main scheme record)
  // =========================================================================

  // 1A "Setup: Put the Leyline Network environment into play. Set the Demoralized environment and each of the 9 modular
  // sets with their associated main schemes aside. Shuffle each remaining Portal environment together to create the
  // Portal Deck." Leyline Network as Protect Humanity's find-and-put-into-play (`hercules` 59004); the deck as the
  // Super-Skrull pack's Stabilized Powers deck (Crossbones' Experimental Weapons deck, `trors` 04061a,
  // `buildScenarioDeck(name, { from: ["setAside"] })`; its `contents` are the nine Portal locations). Demoralized and
  // the modular sets are set aside by the scenario's data (`setAsideCardIds`, `mainSchemeModularSets`).
  "x.ff-doctor-doom-dh.05a.setup": setup(
    putSetAsideIntoPlay("environment", "Leyline Network"),
    buildScenarioDeck(PORTAL_DECK, { from: ["setAside"] }),
  ),
  // 1B "Forced Interrupt: When the villain phase ends, place a portal counter here. If there are two or more portal
  // counters here, complete this scheme." The trigger as Rogue Vessel (`on.phaseEnding("villain")`, docs/phase7-wave3.md
  // §3.2); the counter as Growth Spurt (16001b, `addCounters`); the completion as Kang's stage 3 (`completeMainScheme`).
  "x.ff-doctor-doom-dh.05b.forced-interrupt": forcedInterrupt(
    on.phaseEnding("villain"),
    addCounters("portal", 1, theMainScheme),
    ifThen(valueAtLeast(countersOn(theMainScheme, "portal"), 2), completeMainScheme()),
  ),

  // Latverian Industriousness A "When Revealed: Reveal the set-aside Doombot Multiplication side scheme. Then, shuffle
  // the rest of the Doombot Factory modular set into the encounter deck and advance to side B."
  "x.ff-doctor-doom-dh.05c.when-revealed": whenRevealed(
    revealSetAside("sideScheme", "Doombot Multiplication"),
    shuffleInBoundModularSet(),
  ),
  // B "Forced Interrupt: When a Robot minion enters play, place 1[per_hero] threat here." Modeled on Absorbing Man's
  // interrupt to a card entering play (`trors` 04048, `forcedInterrupt(on.entersPlay(query))`).
  "x.ff-doctor-doom-dh.05d.forced-interrupt": forcedInterrupt(
    on.entersPlay(query("minion", { trait: ROBOT })),
    placeThreat(perHero(1), theMainScheme),
  ),

  // Wakanda Infiltration A "When Revealed: Reveal the set-aside Vibranium Vault environment. Shuffle the Vibranium
  // Heist modular set into the encounter deck and advance to side B." The Vault's own When Revealed puts the set-aside
  // Vibranium Stores into play first.
  "x.ff-doctor-doom-dh.05e.when-revealed": whenRevealed(
    revealSetAside("environment", VAULT),
    shuffleInBoundModularSet(),
  ),
  // B "When Completed: If the Vibranium Vault environment is still in play, remove it from the game and flip the
  // Vibranium Stores environment." Modeled on Bulking Up 1B (`wolv` 40141b, `whenCompleted`), the removal as Gwenpool's
  // `moveCards(cards(...), "removedFromGame")` and the flip as `flipCard` (RRG 1.8 "Flip"; Stores' other face is the
  // Vibranium-Infused Armor attachment, which attaches to the villain).
  "x.ff-doctor-doom-dh.05f.when-completed": whenCompleted(
    ifThen(exists(query("environment", { name: VAULT })), [
      moveCards(cards(named(VAULT)), "removedFromGame"),
      ifThen(exists(query("environment", { name: STORES })), flipCard(named(STORES))),
    ]),
  ),

  // Go To Hell A "When Revealed: Reveal the set-aside Rescue Franklin! side scheme. Shuffle the Possession modular set
  // into the encounter deck. Advance to side B."
  "x.ff-doctor-doom-dh.05g.when-revealed": whenRevealed(
    revealSetAside("sideScheme", "Rescue Franklin!"),
    shuffleInBoundModularSet(),
  ),
  // B "When Completed: If the Rescue Franklin! side scheme is still in play, remove it and the Franklin Richards ally
  // from the game. Then, put the set-aside Demoralized environment into play." The Franklin Richards ally is a card of
  // the FF campaign cards pack (`requires.packs`, #1222), tucked under Rescue Franklin! (45): it is removed first, then
  // the scheme, so it never goes to a discard pile when its host leaves play.
  "x.ff-doctor-doom-dh.05h.when-completed": whenCompleted(
    ifThen(exists(query("sideScheme", { name: "Rescue Franklin!" })), [
      moveCards(tuckedUnder(named("Rescue Franklin!")), "removedFromGame"),
      moveCards(cards(named("Rescue Franklin!")), "removedFromGame"),
    ]),
    putSetAsideIntoPlay("environment", "Demoralized"),
  ),

  // Nuclear Launch A "When Revealed: Shuffle the Nuclear Threat modular set into the encounter deck. Then, discard the
  // top card of the encounter deck until a City environment or Disarm Code attachment is discarded, then reveal it."
  "x.ff-doctor-doom-dh.05i.when-revealed": whenRevealed(
    shuffleInBoundModularSet(),
    ...discardUntilAndReveal(
      query([], { anyOf: [{ categories: ["environment"], trait: CITY }, { categories: ["attachment"], trait: DISARM_CODE }] }),
      "nuclear",
    ),
  ),
  // B "When Completed: If any City environments are in play, remove them from the game. Each player removes the top 2
  // cards of their deck and top 2 cards of their discard pile from the game for each City environment removed this way."
  // The removal as Gwenpool's `moveCards(..., "removedFromGame", bind)` (`<bind>.count`); "each player" as Mysterio II
  // (`forEachPlayer(eachPlayer, ...)`), their deck's top as `topOfDeck(n, thatPlayer)` and their discard pile's top as
  // `zone("discard", thatPlayer, { top })` (the last cards put there).
  "x.ff-doctor-doom-dh.05j.when-completed": whenCompleted(
    moveCards(cards(each(CITY_ENVIRONMENTS)), "removedFromGame", "cities"),
    forEachPlayer(
      eachPlayer,
      moveCards(topOfDeck(scaled(varOf("cities.count"), { times: 2 }), thatPlayer), "removedFromGame"),
      moveCards(zone("discard", thatPlayer, { top: scaled(varOf("cities.count"), { times: 2 }) }), "removedFromGame"),
    ),
  ),

  // New York Villainy, Unleash Hydra, Space Invaders, Big House Breakout!, Limitless Arsenal A: "Setup: Choose 1 of the
  // following modular sets and set it aside with this main scheme" is the scenario's `mainSchemeModularSets` choice
  // (#1193); "When Revealed: Shuffle the selected modular set into the encounter deck. Advance to side B." is
  // `shuffleInBoundModularSet()` (the SDK's own example, #1193).
  "x.ff-doctor-doom-dh.05k.when-revealed": whenRevealed(shuffleInBoundModularSet()),
  "x.ff-doctor-doom-dh.05m.when-revealed": whenRevealed(shuffleInBoundModularSet()),
  "x.ff-doctor-doom-dh.05o.when-revealed": whenRevealed(shuffleInBoundModularSet()),
  "x.ff-doctor-doom-dh.05q.when-revealed": whenRevealed(shuffleInBoundModularSet()),
  "x.ff-doctor-doom-dh.05s.when-revealed": whenRevealed(shuffleInBoundModularSet()),
  // New York Villainy B "The minion with the most remaining hit points engaged with each player gains villainous." The
  // SDK's own example for this card (engine-only-features.ts, `ranked-by-remaining-hp-per-player`, game #1223):
  // `highestBy` by remaining hit points, one minion for each engaged player.
  "x.ff-doctor-doom-dh.05l.constant": constant(
    gainsKeyword({ name: "villainous" }, highestBy(query("minion"), "remainingHp", { per: "engagedPlayer" })),
  ),

  // Unleash Hydra B "Forced Interrupt: When a side scheme is revealed, place 2[per_hero] threat here." Modeled on
  // Superhero Registration Act (`cw` 56063b, `forcedInterrupt(on.encounterCardRevealed(query(...)))`).
  "x.ff-doctor-doom-dh.05n.forced-interrupt": forcedInterrupt(
    on.encounterCardRevealed(query("sideScheme")),
    placeThreat(perHero(2), theMainScheme),
  ),
  // Space Invaders B "Forced Interrupt: When a defending ally is defeated, place 1[per_hero] threat here." Modeled on
  // Regroup (`trors` 19032, `on.defeated(query("ally"), { byAttackFrom })`) for an ally defeated by an enemy's attack,
  // gated on the attack having an ally as its defending character (Energy Projectiles' boost, 07027,
  // `defendingCharacter`): a defended attack's damage goes to its defender, so that ally is the one defeated. An
  // undefended attack made directly against an ally does not count (owner ruling 2026-12-05, RRG 1.8 "Defend").
  "x.ff-doctor-doom-dh.05p.forced-interrupt": forcedInterrupt(
    on.defeated(query("ally"), { byAttackFrom: query("enemy") }),
    { while: refMatches(defendingCharacter, query("ally")) },
    placeThreat(perHero(1), theMainScheme),
  ),
  // Big House Breakout! B "Forced Interrupt: When a Masters of Evil or Brute minion enters play, place 1[per_hero]
  // threat here." (as Latverian Industriousness B)
  "x.ff-doctor-doom-dh.05r.forced-interrupt": forcedInterrupt(
    on.entersPlay(query("minion", { anyTrait: [MASTERS_OF_EVIL, BRUTE] })),
    placeThreat(perHero(1), theMainScheme),
  ),
  // Limitless Arsenal B "Forced Response: After you discard an attachment from Doctor Doom, place 2[per_hero] threat
  // here." The SDK's own example for this card (engine-only-features.ts, `encounter-card-discarded-by-you`, game
  // #1228): `on.cardDiscardedFromPlay` `by: "you"`, `from` the villain (the host recorded as it left). Any attachment, a
  // player's or an encounter card. "You discard" is a player's doing (owner ruling 2026-12-05): a player card's effect,
  // or Doom's attachments' own "Hero Action: Spend ... → discard this card", which a player uses (RRG v1.8 "You, Your",
  // p. 49); an encounter card's own effect discarding it is not heard.
  "x.ff-doctor-doom-dh.05t.forced-response": forcedResponse(
    on.cardDiscardedFromPlay({ who: query("attachment"), by: "you", from: query("villain") }),
    placeThreat(perHero(2), self),
  ),
  // =========================================================================
  // 15-23 Portal environments, 24 Leyline Network, 25 Demoralized
  // =========================================================================

  // Latveria: "Minions with the Robot trait get +1 SCH." Modeled on Hydra Patrol's stat constants (`gets`).
  "x.ff-doctor-doom-dh.15.constant": constant(gets("sch", 1, query("minion", { trait: ROBOT }))),
  "x.ff-doctor-doom-dh.15.when-revealed": whenRevealed(advanceTo("Latverian Industriousness")),
  // Wakanda: "Minions with the Robot trait gain Incite 1." Modeled on Biomorphing (`aoa` 45107, `gainsKeyword`).
  "x.ff-doctor-doom-dh.16.constant": constant(gainsKeyword({ name: "incite", value: 1 }, query("minion", { trait: ROBOT }))),
  "x.ff-doctor-doom-dh.16.when-revealed": whenRevealed(advanceTo("Wakanda Infiltration")),
  // Hell: "Minions with the Demon trait gain villainous." (as Wakanda)
  "x.ff-doctor-doom-dh.17.constant": constant(gainsKeyword({ name: "villainous" }, query("minion", { trait: DEMON }))),
  "x.ff-doctor-doom-dh.17.when-revealed": whenRevealed(advanceTo("Go To Hell")),
  // Nuclear Facility: "This card gains 1 acceleration icon for each City environment in play." Modeled on Secret Lair
  // (`hood` 24061, `gainsIcon`): one icon for each of the first, second and third City in play (there are three).
  "x.ff-doctor-doom-dh.18.constant": constant(
    gainsIcon("acceleration", { self: true }, { while: valueAtLeast(countOf(CITY_ENVIRONMENTS), 1) }),
    gainsIcon("acceleration", { self: true }, { while: valueAtLeast(countOf(CITY_ENVIRONMENTS), 2) }),
    gainsIcon("acceleration", { self: true }, { while: valueAtLeast(countOf(CITY_ENVIRONMENTS), 3) }),
  ),
  "x.ff-doctor-doom-dh.18.when-revealed": whenRevealed(advanceTo("Nuclear Launch")),
  // New York: "When Revealed: Advance to the set-aside scheme New York Villainy A. Then, heal 2[per_hero] damage from
  // Doctor Doom for each Portal environment in play." The amount as Hela (`mts` 21136a, `product(perHero(n), count)`).
  "x.ff-doctor-doom-dh.19.when-revealed": whenRevealed(
    advanceTo("New York Villainy"),
    heal(product(perHero(2), countOf(PORTAL_ENVIRONMENTS)), theVillain),
  ),
  "x.ff-doctor-doom-dh.19.hero-action": discardForResources({ mental: 1, wild: 1 }),
  // Hydra Base: "Forced Response: After you defeat a Hydra minion, discard 5 cards from the top of the encounter deck.
  // If any Hydra minions were discarded this way, put the first minion discarded into play engaged with you." The
  // trigger as Interrogation Room (`core` 01063, `after.defeated(query("minion"), { byYou: true })`), on an encounter
  // card "you" being the player who defeated it (`defeatingPlayer`, as R'kin in the Super-Skrull pack); the first match as Mob Mentality (`hood` 24051,
  // `discardEncounterCards(n, { bind })` + `superlative(... { ties: "first" })`), as the Super-Skrull pack does. Reading
  // (README): "the first minion discarded" is the first Hydra minion discarded.
  "x.ff-doctor-doom-dh.20.when-revealed": whenRevealed(advanceTo("Unleash Hydra")),
  "x.ff-doctor-doom-dh.20.forced-response": forcedResponse(
    on.defeated(query("minion", { trait: HYDRA })),
    discardEncounterCards(5, { bind: "hydraBase" }),
    bindTargets(
      "hydraBase.first",
      superlative(
        "highest",
        chosen("hydraBase"),
        ifElse(refMatches(chosen("candidate"), query("minion", { trait: HYDRA }), { anywhere: true }), 1, 0),
        { ties: "first" },
      ),
    ),
    ifThen(
      refMatches(chosen("hydraBase.first"), query("minion", { trait: HYDRA }), { anywhere: true }),
      putIntoPlay(chosen("hydraBase.first"), defeatingPlayer),
    ),
  ),
  // Space Portal: "Minion attacks deal 1 additional damage to allies." Modeled on Bell Tower's Ringing side (`sm`
  // 27076b, `increaseDamageTaken(target, n, ...)`), here only for damage from a minion's attack (`fromAttack`,
  // `fromSource`): the engine's "attacks deal additional damage" rule has no attacker filter in this game version.
  "x.ff-doctor-doom-dh.21.constant": constant(
    increaseDamageTaken(query("ally"), 1, { fromAttack: true, fromSource: query("minion") }),
  ),
  "x.ff-doctor-doom-dh.21.when-revealed": whenRevealed(advanceTo("Space Invaders")),
  // Big House: "Minions with the Masters of Evil or Brute trait gain retaliate 1." (as Wakanda)
  "x.ff-doctor-doom-dh.22.constant": constant(
    gainsKeyword({ name: "retaliate", value: 1 }, query("minion", { anyTrait: [MASTERS_OF_EVIL, BRUTE] })),
  ),
  "x.ff-doctor-doom-dh.22.when-revealed": whenRevealed(advanceTo("Big House Breakout!")),
  // Limitless Library: "Forced Interrupt: When an attachment is attached to an enemy, give them a tough status card."
  // Modeled on Fixer (`falcon` 53038, `on.cardWouldBeAttached(q, { to })`, the host as `eventTarget`).
  "x.ff-doctor-doom-dh.23.when-revealed": whenRevealed(advanceTo("Limitless Arsenal")),
  "x.ff-doctor-doom-dh.23.forced-interrupt": forcedInterrupt(
    on.cardWouldBeAttached(query("attachment"), { to: query("enemy") }),
    giveTough(eventTarget),
  ),
  // Leyline Network: "When 4 or more Portal environments are in play, the players lose the game." Modeled on Kang's
  // stage 3 (`stateCheck(pred, endGame(...))`, docs/phase7-wave2.md §3.4). Leyline Network is a Portal itself.
  "x.ff-doctor-doom-dh.24.constant": stateCheck(valueAtLeast(countOf(PORTAL_ENVIRONMENTS), 4), endGame("loss", "cardAbility")),
  // "Forced Response: After a main scheme is completed, reveal the top card of the Portal deck." The trigger as Kang's
  // stage 3 cards (`on.mainSchemeCompleted`); the reveal as the Shadowland trap deck (`MC65` 65038a,
  // `revealTopOfScenarioDeck`). An empty Portal deck reveals nothing.
  "x.ff-doctor-doom-dh.24.forced-response": forcedResponse(
    on.mainSchemeCompleted(query("mainScheme")),
    ...revealTopOfScenarioDeck(PORTAL_DECK, RESOLVER),
  ),
  // Demoralized: "Increase the resource cost of Thwart events by 1." Modeled on Disavowed (`aos` 50180,
  // `costModifier({ delta: 1, appliesTo })`).
  "x.ff-doctor-doom-dh.25.constant": constant(costModifier({ delta: 1, appliesTo: query("event", { trait: THWART }) })),

  // =========================================================================
  // 26-32 Doctor Doom encounter set
  // =========================================================================

  // Protection Spell: "Forced Interrupt: When Doctor Doom would take any amount of damage, remove that much threat from
  // here instead." Modeled on Sonic Bubble (`aos` 50146): `forcedInterrupt(on.damage(...), { wouldBeDealt },
  // instead(removeThreat(eventAmount, self)))`, all of the damage even with less threat here.
  "x.ff-doctor-doom-dh.26.forced-interrupt": forcedInterrupt(
    on.damage(query("villain", { name: "Doctor Doom" })),
    { wouldBeDealt: true },
    instead(removeThreat(eventAmount, self)),
  ),
  // "Forced Response: After the villain phase begins, complete the main scheme. Then, discard this card." The trigger as
  // Museum Ship (`on.phaseBeginning("villain")`); the completion as Kang's stage 3 (`completeMainScheme`).
  "x.ff-doctor-doom-dh.26.forced-response": forcedResponse(on.phaseBeginning("villain"), completeMainScheme(), discard(self)),
  "x.ff-doctor-doom-dh.26.boost": revealThisBoost(),
  // Reflection Spell: "Forced Interrupt: When a tough status card would be given to Doctor Doom while he already has a
  // tough status card, deal 1 damage to each friendly character in play instead." The SDK's own example for this card
  // (engine-only-features.ts, `would-gain-status-already-has`, game #1224): `on.wouldGainStatus` with `alreadyHas`,
  // heard though no second card would be placed. "Each friendly character" as Eldritch Shield below (`FRIENDLY_CHARACTER`).
  "x.ff-doctor-doom-dh.27.forced-interrupt": forcedInterrupt(
    on.wouldGainStatus(query("villain"), "tough", { alreadyHas: true }),
    instead(dealDamage(1, each(FRIENDLY_CHARACTER))),
  ),
  "x.ff-doctor-doom-dh.27.boost": revealThisBoost(),

  // Spiked Armor: "Doctor Doom gains retaliate 1." Modeled on Energy Shield (`trors` 04073, `gainsKeyword` on the host).
  "x.ff-doctor-doom-dh.28.constant": constant(gainsKeyword({ name: "retaliate", value: 1 }, HOST_VILLAIN)),
  "x.ff-doctor-doom-dh.28.hero-action": discardForResources({ mental: 1, wild: 1 }),
  // Doom's Other Mask: [amplify] is card data.
  "x.ff-doctor-doom-dh.29.hero-action": discardForResources({ physical: 1, wild: 1 }),

  // Eldritch Shield: "When Revealed: Give Doctor Doom a tough status card. If he is already tough, deal 1 damage to each
  // friendly character instead." Modeled on Hard Hide (Super-Skrull pack) and Slammed (`mut_gen` 32029, the "already"
  // check first, `ifThen(hasStatus...)` with an else).
  "x.ff-doctor-doom-dh.30.when-revealed": whenRevealed(
    ifThen(
      hasStatus(theVillain, "tough"),
      dealDamage(1, each(FRIENDLY_CHARACTER)),
      giveTough(theVillain),
    ),
  ),
  // Energy Inversion Spell: "When Revealed: Discard all tough status cards from friendly characters in play. If 1 or more
  // tough status cards were discarded this way, give Doctor Doom a tough status card. If no tough status cards were
  // discarded this way, Doctor Doom attacks you." Modeled on Vapors of Valtorr (`removeStatus(..., { bind })`,
  // `<bind>.amount`) and Mob Mentality (`enemyAttack(theVillain, { against: you })`).
  "x.ff-doctor-doom-dh.31.when-revealed": whenRevealed(
    removeStatus(each(FRIENDLY_CHARACTER), "tough", { bind: "inversion" }),
    ifThen(varAtLeast("inversion.amount"), giveTough(theVillain), enemyAttack(theVillain, { against: you })),
  ),
  // Eldritch Bolts: "When Revealed: Take 2 indirect damage. If your identity takes any amount of damage, you are
  // stunned." Modeled on Spell Shards (`tt` 55026, `dealIndirectDamage(you, n, { bind })` then `refMatches` on
  // `<bind>.damaged`).
  "x.ff-doctor-doom-dh.32.when-revealed": whenRevealed(
    dealIndirectDamage(you, 2, { bind: "bolts" }),
    ifThen(refMatches(chosen("bolts.damaged"), query("identity", { controller: "you" })), stun(yourIdentity)),
  ),

  // Doombot (both sets): "Doombot ignores the piercing keyword." Modeled on Vibranium armor's "attacks against them lose
  // piercing" (`attacksLoseKeywords(["piercing"], { target })`). "[star] Doombot's ATK is equal to the number of Doombot
  // minions in play." Modeled on Ravenous (`gets("atk", count, { self }, { setBase: true })`).
  "x.ff-doctor-doom-dh.33.constant": constant(attacksLoseKeywords(["piercing"], { target: { self: true } })),
  "x.ff-doctor-doom-dh.33.atk-constant": constant(gets("atk", countOf(DOOMBOT), { self: true }, { setBase: true })),
  "x.ff-doctor-doom-dh.33.boost": revealThisBoost(),
  "x.ff-doctor-doom-dh.37.constant": constant(attacksLoseKeywords(["piercing"], { target: { self: true } })),
  "x.ff-doctor-doom-dh.37.atk-constant": constant(gets("atk", countOf(DOOMBOT), { self: true }, { setBase: true })),
  "x.ff-doctor-doom-dh.37.boost": revealThisBoost(),

  // Welcome Your Doom (Doom Mode): "Allies take 1 additional consequential damage." Modeled on the consequential damage
  // rules (`takesConsequentialDamage(query, +1)`, docs/phase7-wave6.md §3.31). "Forced Response: After your hero readies
  // on your turn, take 1 damage." The trigger as Friction Resistance (`qsv` 14009, `on.cardReadied`), on your turn as
  // The Merc with the Mouth (`deadpool` 44032, `duringTurnOf`). "Your" is the readied hero's player
  // (`controllerOf(eventTarget)`, Mole Man's Visor), as the environment is no player's.
  "x.ff-doctor-doom-dh.34.constant": constant(rule(takesConsequentialDamage(query("ally"), 1))),
  "x.ff-doctor-doom-dh.34.forced-response": forcedResponse(
    on.cardReadied(query("hero")),
    { while: duringTurnOf(controllerOf(eventTarget)) },
    takeDamage(1, controllerOf(eventTarget)),
  ),

  // =========================================================================
  // 35-36 Doombot Factory
  // =========================================================================
  // Doombot Multiplication: "Forced Response: After step 1 of the villain phase, discard the top card of the encounter
  // deck until a Doombot minion is discarded. Reveal that minion." The trigger as En Sabah Nur's Pyramid (`aoa` 45147b,
  // `on.villainStepResolved()`); the discard as Masterplan.
  "x.ff-doctor-doom-dh.35.forced-response": forcedResponse(
    on.villainStepResolved(),
    ...discardUntilAndReveal(DOOMBOT, "multiplication"),
  ),
  "x.ff-doctor-doom-dh.35.boost": revealThisBoost(),
  // Deadlines: "... until a Doombot minion is discarded and reveal it. Then, if the Doombot Multiplication side scheme is
  // in play, place 2[per_hero] threat on it."
  "x.ff-doctor-doom-dh.36.when-revealed": whenRevealed(
    ...discardUntilAndReveal(DOOMBOT, "deadlines"),
    placeThreat(perHero(2), each(query("sideScheme", { name: "Doombot Multiplication" }))),
  ),

  // =========================================================================
  // 38-44 Nuclear Threat
  // =========================================================================
  // City: "When Revealed: Summon the Disarm: <City> attachment and put it into play." The Disarm attachment attaches to
  // its City (card data). As FF Annihilus's Rod (`findCard(q, { attachTo }, SUMMON)`).
  "x.ff-doctor-doom-dh.38.when-revealed": whenRevealed(
    findCard(query("attachment", { name: "Disarm: Moscow" }), { attachTo: self }, SUMMON),
  ),
  "x.ff-doctor-doom-dh.40.when-revealed": whenRevealed(
    findCard(query("attachment", { name: "Disarm: London" }), { attachTo: self }, SUMMON),
  ),
  "x.ff-doctor-doom-dh.42.when-revealed": whenRevealed(
    findCard(query("attachment", { name: "Disarm: Washington" }), { attachTo: self }, SUMMON),
  ),
  // Disarm: <City>: "When Revealed: Summon the <City> environment and put it into play." (as the City's When Revealed);
  // the Disarm attachment then attaches to it (its "Attach to <City>" is card data), as Rogue's find-and-attach.
  "x.ff-doctor-doom-dh.39.when-revealed": whenRevealed(...disarmRevealed("Moscow")),
  "x.ff-doctor-doom-dh.41.when-revealed": whenRevealed(...disarmRevealed("London")),
  "x.ff-doctor-doom-dh.43.when-revealed": whenRevealed(...disarmRevealed("Washington")),
  // "Action: Attach a card from your hand here." Modeled on Wolverine's Claws' hand pick (`chooseCards(slot,
  // zone("hand", you), { min: 1, max: 1 })`) and `attachCard(chosen(slot), self)`.
  "x.ff-doctor-doom-dh.39.action": disarmAction(),
  "x.ff-doctor-doom-dh.41.action": disarmAction(),
  "x.ff-doctor-doom-dh.43.action": disarmAction(),
  // "Forced Interrupt: When 4 cards are attached here with printed costs of 1,1,2, and 3, remove <City> from the game."
  // As Leyline Network (`stateCheck`), the costs as Practiced Maneuvers' printed-cost bounds (`minPrintedCost`,
  // `maxPrintedCost`).
  "x.ff-doctor-doom-dh.39.forced-interrupt": disarmed([1, 1, 2, 3]),
  "x.ff-doctor-doom-dh.41.forced-interrupt": disarmed([1, 2, 2, 3]),
  "x.ff-doctor-doom-dh.43.forced-interrupt": disarmed([2, 2, 3, 3]),

  // Global Attack: "When Revealed: Discard the top card of the encounter deck until an environment or attachment is
  // discarded and reveal it." (as Masterplan)
  "x.ff-doctor-doom-dh.44.when-revealed": whenRevealed(...discardUntilAndReveal(query(["environment", "attachment"]), "global")),

  // =========================================================================
  // 45-48 Possession
  // =========================================================================
  // Rescue Franklin!: "When Revealed: Tuck the set-aside Franklin Richards ally under this scheme." The ally is card 40
  // of the FF campaign cards pack (`requires.packs`, game issue #1222), set aside by the scenario (`setAsideCardIds`).
  // The tuck is modeled on Marked for Death (`trors` 04028: `tuckCards(..., self)`), the set-aside card on Kang's
  // Wrath's `encounterSetAside` (11013b). Revealed as a boost, or in another scenario, with no Franklin set aside, it
  // tucks nothing.
  "x.ff-doctor-doom-dh.45.when-revealed": whenRevealed(tuckCards(encounterSetAside(query("ally", { name: FRANKLIN })), self)),
  // "When Defeated: The defeating player adds the tucked Franklin Richards ally to their hand." The set-aside ally has
  // no owner, so it goes to that player as theirs, as Save the Shawarma Place gives its unowned copies (`mts` 21182a:
  // `grantOwnedCards`); the tucked card is read as Marked for Death's When Defeated reads it (`tuckedUnder(self)`).
  "x.ff-doctor-doom-dh.45.when-defeated": whenDefeated(
    grantOwnedCards(tuckedUnder(self, { filter: query("ally", { name: FRANKLIN }) }), "hand", defeatingPlayer),
  ),
  "x.ff-doctor-doom-dh.45.boost": revealThisBoost(),
  // Demon Enforcer: "[star] Demon Enforcer's attacks gain piercing." Modeled on Powered Gauntlets (`cw` 56065).
  "x.ff-doctor-doom-dh.47.constant": constant(attacksGainKeywords(["piercing"], { attacker: { self: true } })),
  // Haazareth Three: "Forced Interrupt: When Haazareth Three would be defeated, heal all damage from them and place a
  // defeat counter here instead." Modeled on Biomechanical Upgrades (`core` 01185): `forcedInterrupt(on.defeated(...),
  // { would: true }, instead(heal(damageOn(...), ...), ...))`.
  "x.ff-doctor-doom-dh.48.forced-interrupt": forcedInterrupt(
    on.defeated("self"),
    { would: true },
    instead(heal(damageOn(self), self), addCounters("defeat", 1, self)),
  ),
  // "When there are 3 defeat counters here, remove Haazareth Three from the game." (as Leyline Network, `stateCheck`)
  "x.ff-doctor-doom-dh.48.constant": stateCheck(
    valueAtLeast(countersOn(self, "defeat"), 3),
    moveCards(cards(self), "removedFromGame"),
  ),

  // =========================================================================
  // 49-52 Vibranium Heist
  // =========================================================================
  // Vibranium Vault (approved ruling #7: an environment, never a minion). "When Revealed: Put the set-aside Vibranium
  // Stores environment into play."
  "x.ff-doctor-doom-dh.49.when-revealed": whenRevealed(putSetAsideIntoPlay("environment", STORES)),
  // "Forced Response: After step 1 of the villain phase, the villain attacks Vibranium Vault. (This attack can be
  // defended against.)" The SDK's own example (game issue #1201, `enemyAttacksCard`).
  "x.ff-doctor-doom-dh.49.forced-response": forcedResponse(on.villainStepResolved(), enemyAttacksCard(theVillain, self)),
  // "This environment can take damage and be defeated. It cannot be healed. ... When Defeated: Remove this card from the
  // game and flip Vibranium Stores." The card holds the attack's damage (#1201); its 10 printed hit points are read here
  // as a state check (as Kang's stage 3). "It cannot be healed" has no ability of its own: no effect heals an environment.
  "x.ff-doctor-doom-dh.49.when-defeated": stateCheck(
    valueAtLeast(damageOn(self), 10),
    moveCards(cards(self), "removedFromGame"),
    ifThen(exists(query("environment", { name: STORES })), flipCard(named(STORES))),
  ),
  // Vibranium Stores: "First Player Resource: Generate a [wild] resource. (Limit once per round.)" Modeled on Spider-Man's
  // Scientist (`core` 01001b, `resource(..., { limit: oncePerRound })`) with the Milano's first-player restriction
  // (`firstPlayerOnly`, docs/phase7-wave3.md §3.13). The card is no player's, so its resource is offered past "cards you
  // control" as the Milano's is (`forAnyPlayer`), the first player alone using it.
  "x.ff-doctor-doom-dh.50a.first-player-resource": resource(
    { wild: 1 },
    { firstPlayerOnly: true, forAnyPlayer: true, limit: oncePerRound },
  ),
  // Vibranium-Infused Armor: "Attach to the villain. This card cannot be removed from play. The villain gains stalwart."
  // Modeled on Psionic Force Field (`aos` 50117, stalwart on the host) and The Getaway B (`fne` 60206b, `cannotLeavePlay`).
  "x.ff-doctor-doom-dh.50b.constant": constant(
    gainsKeyword({ name: "stalwart" }, HOST_VILLAIN),
    rule({ kind: "cannotLeavePlay", target: { self: true } }),
  ),
  // Break In: "When Revealed: The villain attacks the Vibranium Vault. If no attack was made this way, they activate
  // instead." The SDK's own example (game issue #1201).
  "x.ff-doctor-doom-dh.51.when-revealed": whenRevealed(
    enemyAttacksCard(theVillain, named(VAULT), { bind: "vault" }),
    ifThen(not(varAtLeast("vault.made")), enemyActivates(theVillain, { against: RESOLVER })),
  ),
  // Vaultbreaker: "[star] Forced Response: After Vaultbreaker activates against you, deal 1 damage to the Vibranium Vault
  // environment. If no damage was dealt this way, you and Vaultbreaker are confused." The trigger as Doctor Octopus
  // (`sm` 27158, `on.enemyActivates("self", { againstYou })`). "No damage was dealt": prevented damage is still dealt
  // (RRG 1.8 "Prevent", p. 35; owner ruling 2026-12-05), so 1 damage to a Vault in play is always dealt and the
  // confusion comes only with no Vault. Checked before the damage, so a Vault the damage defeats does not count as
  // missing.
  "x.ff-doctor-doom-dh.52.forced-response": forcedResponse(
    on.enemyActivates("self", { againstYou: true }),
    ifThen(
      exists(query("environment", { name: VAULT })),
      dealDamage(1, each(query("environment", { name: VAULT }))),
      [confuse(yourIdentity), confuse(self)],
    ),
  ),
});
