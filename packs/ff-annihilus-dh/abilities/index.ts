/**
 * FF Campaign 3: Annihilus (by DesignHacker) and his Baxter Building modular set: every ability of the scenario pack,
 * each modeled on the base-game card named in its comment. The printed text is the authority, then the RRG (v1.8), the
 * booklet's Q&A (p. 7) and the approved scenario rulings (vault "Scenario rulings APPROVED", 2026-12-04).
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Permanent, Setup, Retaliate, Incite, Toughness, Guard, Patrol) are
 * card data; the printed stat boxes of the attachments (+1 ATK, +8 hit points, +1 SCH) are `statModifiers`.
 *
 * "Special" (Cosmic Control, 08): almost every card of the Annihilus set says "Resolve the Cosmic Control environment's
 * 'Special' ability". That is `resolveSpecialsOf` on Cosmic Control (Doctor Strange's invocation deck, `drs`), one
 * helper, `cosmicControl`. Its Special:
 *   "Summon the Cosmic Control Rod attachment and attach it to Annihilus. If it is already attached to him, deal each
 *   player in hero form a facedown encounter card."
 * Summon is the booklet's keyword ("search everywhere in or out of play"), `findCard(..., { anywhere: true })` as in
 * DesignHacker's `yondu-dh`; the booklet's Q&A (p. 7): it takes the Rod from Blastaar too.
 *
 * The Cosmic Control Rod (07) takes every damage dealt to its host (Mark V Armor 56069) and is set aside at 2 damage
 * (review C5: break the Rod first).
 */
import {
  addCounters,
  adjustBoostCount,
  after,
  allOf,
  andThen,
  anyOf,
  attacksGainKeywords,
  boost,
  cards,
  chooseCards,
  chooseCardType,
  chooseOne,
  chooseOneBy,
  chosen,
  constant,
  controllerOf,
  countAmong,
  countersOn,
  countOf,
  damagedAtLeast,
  dealDamage,
  dealEncounterCard,
  dealIndirectDamage,
  dealtEncounterCards,
  dealtEncounterCount,
  definePackAbilities,
  discard,
  discardEncounterCards,
  discardEncounterUntil,
  each,
  eachPlayer,
  eventAmount,
  eventSource,
  exists,
  findCard,
  firstPlayer,
  forcedInterrupt,
  forcedResponse,
  forEachPlayer,
  FRIENDLY_CHARACTER,
  gainsKeyword,
  gets,
  giveBoostCard,
  giveTough,
  heal,
  heroAction,
  heroInterrupt,
  ifElse,
  ifThen,
  inCampaign,
  inForm,
  inMode,
  instead,
  isConfused,
  isStunned,
  interrupt,
  moveCards,
  not,
  ofChosenCardType,
  notOfChosenCardType,
  on,
  option,
  perHero,
  placeDamage,
  placeThreat,
  playersWhere,
  product,
  query,
  reducesAttackDamageTaken,
  repeatTimes,
  resolveSpecialsOf,
  response,
  revealCard,
  rule,
  self,
  setup,
  special,
  spendResources,
  sum,
  scaled,
  selectCards,
  takeControl,
  takeDamage,
  thatPlayer,
  theMainScheme,
  theVillain,
  topOfDeck,
  treatSelfAsAlly,
  useAtkInsteadOfThw,
  valueAtLeast,
  varAtLeast,
  villainStageNumberOf,
  when,
  whenDefeated,
  whenRevealed,
  you,
  discardFacedownBoostCards,
  giveStatusesCost,
  yourIdentity,
} from "@champions-digital-game/mod-sdk";

const ROD_NAME = "Cosmic Control Rod";
const ROD = query("attachment", { name: ROD_NAME });
/** The Cosmic Control Rod attached to Annihilus (the villain; Blastaar is a minion). */
const ROD_ON_ANNIHILUS = exists(query("attachment", { name: ROD_NAME, host: theVillain }));
const COSMIC_CONTROL = query("environment", { name: "Cosmic Control" });
const CURR = query("minion", { name: "Curr" });
const SUMMON = { anywhere: true } as const;
/** "Annihilus' stage number": the villain's stage (X on Admiral Salo, Ravenous, the side schemes, the treacheries). */
const STAGE = villainStageNumberOf();
/** The player whose card dealt the damage (Annihilus V): an encounter card has no "you" of its own. */
const DAMAGE_DEALER = controllerOf(eventSource);

/** "Resolve the Cosmic Control environment's 'Special' ability." Modeled on the invocation deck (`drs` kit):
 * `resolveSpecialsOf` on the card that holds the Special. */
const cosmicControl = () => resolveSpecialsOf(each(COSMIC_CONTROL), firstPlayer);

/** "When Revealed: Resolve the Cosmic Control environment's 'Special' ability." (every villain stage but II) */
const specialWhenRevealed = () => whenRevealed(cosmicControl());

/** "Summon a Curr minion and put it into play engaged with you." Summon (the booklet's keyword) as `yondu-dh`'s
 * (`findCard` with `anywhere`), for a Curr that is not in play yet (`outOfPlay`: putting into play takes a card from out
 * of play); `findCard`'s "play" puts a minion into play engaged with the player resolving it (Protect Humanity,
 * `hercules` 59004). It is put into play, not revealed, so its incite 1 does not resolve. */
const summonCurr = () => findCard(CURR, "play", { outOfPlay: true, ...SUMMON });

/** "This card gains boost icons equal to Annihilus' stage number." Modeled on Batroc's Brigade's "this card gains 3
 * boost icons" (`aos`, `adjustBoostCount`); booklet Q&A p. 7: up to 5 icons at stage V. */
const stageBoostIcons = () => boost(adjustBoostCount(STAGE));

/** "[star] Boost: Reveal this card." Modeled on Sound the Alarms (16140): `boost(revealCard(self, firstPlayer))`. */
const revealBoost = () => boost(revealCard(self, firstPlayer));

export default definePackAbilities({
  // =========================================================================
  // 01 Annihilus (villain, stages I-V; Standard II-IV, Expert I-V)
  // =========================================================================

  "x.ff-annihilus-dh.01.special-when-revealed-i": specialWhenRevealed(),
  // I "Forced Interrupt: When the player phase begins, if Annihilus has the Cosmic Control Rod attached, place
  // 2[per_hero] threat on the main scheme." Modeled on Museum Ship's "When the player phase begins" (`stld`,
  // `on.phaseBeginning("player")`) with the condition as a `while`, the threat as Ionic Boots (27148).
  "x.ff-annihilus-dh.01.forced-interrupt-i": forcedInterrupt(
    when.phaseBeginning("player"),
    { while: ROD_ON_ANNIHILUS },
    placeThreat(perHero(2), theMainScheme),
  ),
  // II "When Revealed: Deal 1 damage to each friendly character. Then, resolve the Cosmic Control environment's
  // 'Special' ability." Modeled on Electromagnetic Shield's "each friendly character" (`FRIENDLY_CHARACTER`) with
  // `dealDamage(1, each(...))`. Review C2: at setup it hits every identity (players start in alter-ego).
  "x.ff-annihilus-dh.01.when-revealed-ii": whenRevealed(dealDamage(1, each(FRIENDLY_CHARACTER)), cosmicControl()),
  // II "When Defeated: Deal each player a facedown encounter card." Modeled on Crossbones' Assault's `whenDefeated`
  // (04070) and Hydra Bombshell's "deal each player an encounter card" (`forEachPlayer` + `dealEncounterCard`).
  "x.ff-annihilus-dh.01.when-defeated-ii": whenDefeated(forEachPlayer(eachPlayer, dealEncounterCard(thatPlayer))),
  "x.ff-annihilus-dh.01.special-when-revealed-iii": specialWhenRevealed(),
  // III "[star] Forced Response: After Annihilus deals any amount of damage to a hero, he heals for that amount."
  // Modeled on Hydra Flame-Soldier (04145, an encounter card's own damage as `sourceIs: { self: true }`) on the dealt
  // reading of `on.damage` (RRG 1.8 "Prevent"), and Klaw's Sound Manipulation heal (01124, `heal(n, theVillain)`).
  "x.ff-annihilus-dh.01.forced-response-iii": forcedResponse(
    { ...after.damage(query("hero"), { dealt: true }), sourceIs: { self: true } },
    heal(eventAmount, self),
  ),
  "x.ff-annihilus-dh.01.special-when-revealed-iv": specialWhenRevealed(),
  "x.ff-annihilus-dh.01.special-when-revealed-v": specialWhenRevealed(),
  // V "Forced Response: After you deal damage to Annihilus, choose to either place 1 threat on the main scheme or take
  // 2 damage." The shape of Mole Man's Visor (ff-mole-man-dh 12): damage dealt to him by a player's identity, event,
  // resource or upgrade (Schadenfreude 16032's "you deal damage"), the choice as Hunting Down Heroes (04096b), made by
  // the player whose card dealt it (`chooseOneBy(controllerOf(eventSource))`). While the Rod is attached the damage
  // is placed on the Rod, so he is not dealt any (review C5).
  "x.ff-annihilus-dh.01.forced-response-v": forcedResponse(
    { ...after.damage("self", { dealt: true }), sourceIs: { categories: ["identity", "event", "resource", "upgrade"] } },
    chooseOneBy(
      DAMAGE_DEALER,
      option("Place 1 threat on the main scheme", placeThreat(1, theMainScheme)),
      option("Take 2 damage", takeDamage(2, DAMAGE_DEALER)),
    ),
  ),

  // =========================================================================
  // 06 Insectoid Ambush! (main scheme)
  // =========================================================================

  // 1A "Setup: Attach the Cosmic Control Rod attachment to Annihilus. Advance to stage 1B." Modeled on Mark V Helmet's
  // host and The Break-In! 1A (01097a, `setup()`), the Rod found and attached (`findCard` with `attachTo`, Rogue).
  // In campaign mode the booklet's campaign setup (p. 6) adds: "Put Eradica into play engaged with the first player."
  // (review C17) — under `inCampaign` (Zemo's Manipulations 50167a), as Klaw 1B puts a minion into play engaged with
  // the first player (01116b). The rest of the campaign setup (the Namor ally, the Moloids, expert hit points) belongs
  // to the campaign box, a later pack.
  "x.ff-annihilus-dh.06a.setup": setup(
    findCard(ROD, { attachTo: theVillain }),
    ifThen(inCampaign, findCard(query("minion", { name: "Eradica" }), "play")),
  ),
  // 1B "[star] X is equal to the number of villain stages remaining (including the current stage)." The acceleration
  // printed as X (`printedX`), defined as Mutagen Cloud 2B's (02018b, `gets("acceleration", …, { setBase: true })`).
  // The stages are II-IV in Standard and I-V in Expert (booklet Q&A p. 7), so X is 5 - stage in Standard and 6 - stage
  // in Expert (`ifElse(inMode("expert"))`).
  "x.ff-annihilus-dh.06b.acceleration-x": constant(
    gets("acceleration", sum(ifElse(inMode("expert"), 6, 5), scaled(STAGE, { times: -1 })), { self: true }, { setBase: true }),
  ),
  // 1B "Hero Interrupt: When a hero uses a basic power to thwart this scheme, they may use their ATK instead of their
  // THW." The SDK's own example for #1200 (`useAtkInsteadOfThw`, `on.thwarts` with `target`), the mirror of Befuddle
  // (33033, `useThwInsteadOfAtk`).
  "x.ff-annihilus-dh.06b.hero-interrupt": heroInterrupt(
    on.thwarts(query("hero"), { basic: true, target: { self: true } }),
    useAtkInsteadOfThw(),
  ),

  // =========================================================================
  // 07 Cosmic Control Rod (attachment, +1 ATK)
  // =========================================================================

  // "Attached enemy gains stalwart." Modeled on Mark V Helmet (56067): `gainsKeyword({ name: "stalwart" }, host)`.
  "x.ff-annihilus-dh.07.stalwart-constant": constant(gainsKeyword({ name: "stalwart" }, query("enemy", { hostOfSelf: true }))),
  // "Forced Interrupt: When any amount of damage would be dealt to the attached enemy, place it here instead. Then, if
  // there is at least 2 damage here, set this card aside, out of play." Modeled on Mark V Armor (56069):
  // `instead(placeDamage(eventAmount, self), andThen(ifThen(damagedAtLeast(self, n), …)))`; set aside as Whisper's
  // "set this card aside" (65040, `moveCards(cards(self), "encounterSetAside")`), its damage gone with it (RRG 1.8 "Leaves
  // Play").
  "x.ff-annihilus-dh.07.forced-interrupt": forcedInterrupt(
    on.damage("host"),
    instead(
      placeDamage(eventAmount, self),
      andThen(ifThen(damagedAtLeast(self, 2), moveCards(cards(self), "encounterSetAside"))),
    ),
  ),

  // =========================================================================
  // 08 Cosmic Control (environment)
  // =========================================================================

  // "Special: Summon The Cosmic Control Rod attachment and attach it to Annihilus. If it is already attached to him,
  // deal each player in hero form a facedown encounter card." Modeled on Wakanda Forever!'s `special(...)`; the summon
  // as `yondu-dh`'s Sword-Gun-Arm (`findCard(q, { attachTo }, { anywhere })`); "each player in hero form" as X-Mansion's
  // `playersWhere` (32049) with `inForm`. Review C2: at setup nobody is in hero form.
  "x.ff-annihilus-dh.08.special": special(
    ifThen(
      ROD_ON_ANNIHILUS,
      forEachPlayer(playersWhere(inForm("hero", thatPlayer)), dealEncounterCard(thatPlayer)),
      findCard(ROD, { attachTo: theVillain }, SUMMON),
    ),
  ),

  // =========================================================================
  // 09 Evolved Carapace (attachment, +1 ATK, +8 hit points)
  // =========================================================================

  // "Annihilus gets +8 hit points and gains steady." The hit points are the stat box; steady as Mark V Helmet's
  // stalwart (56067).
  "x.ff-annihilus-dh.09.constant": constant(gainsKeyword({ name: "steady" }, query("villain", { hostOfSelf: true }))),
  // "Hero Response: After Annihilus is stunned or confused, discard this card." Modeled on Thanos's Helmet (21118, an
  // encounter attachment's "Hero Response: … discard this card" as `response(...)`), the trigger as Mister Sinister's
  // "After a status card is placed on" (40136, `on.statusPlaced`). With steady he is stunned (or confused) only once he
  // holds two of those cards (RRG 1.8 "Steady"; `isStunned` / `isConfused` read that).
  "x.ff-annihilus-dh.09.hero-response": response(
    on.either(on.statusPlaced("host", { status: "stunned" }), on.statusPlaced("host", { status: "confused" })),
    { while: anyOf(isStunned(theVillain), isConfused(theVillain)) },
    discard(self),
  ),

  // =========================================================================
  // 10 Evolved Cognition (attachment, +1 SCH)
  // =========================================================================

  // "Forced Response: After Annihilus schemes, resolve the Cosmic Control environment's 'Special' ability." Modeled on
  // a villain attachment's "After [the villain] schemes" (`after.enemySchemes("host")`).
  "x.ff-annihilus-dh.10.forced-response": forcedResponse(after.enemySchemes("host"), cosmicControl()),
  // "Hero Response: After Annihilus takes 5 or more damage from an attack, discard this card." As the Carapace's
  // response, on the taken damage of an attack (`on.damage(…, { fromAttack, taken })`) of 5 or more.
  "x.ff-annihilus-dh.10.hero-response": response(
    after.damage("host", { fromAttack: true, taken: true }),
    { while: valueAtLeast(eventAmount, 5) },
    discard(self),
  ),

  // =========================================================================
  // 11 Admiral Salo (minion)
  // =========================================================================

  // "[star] Admiral Salo's starting hit points are equal to Annihilus' stage number." The printed star in the hit point
  // box defined by the card (Collector's star stats, 16080a; review C9), as a base value
  // (`gets("hp", …, { setBase: true })`, Mutagen Cloud 2B's shape). Reading: it follows the stage while he is in play.
  "x.ff-annihilus-dh.11.constant": constant(gets("hp", STAGE, { self: true }, { setBase: true })),

  // =========================================================================
  // 12 Blastaar (minion)
  // =========================================================================

  // "Forced Response: After Blastaar enters play, summon the Cosmic Control Rod attachment and attach it to him."
  // `after.entersPlay("self")` (Spot 60171) and the summon as Cosmic Control's.
  "x.ff-annihilus-dh.12.forced-response": forcedResponse(after.entersPlay("self"), findCard(ROD, { attachTo: self }, SUMMON)),
  "x.ff-annihilus-dh.12.boost": revealBoost(),

  // =========================================================================
  // 13 Curr (minion x4; Incite 1, Toughness)
  // =========================================================================

  // "[star] Boost: Give Annihilus a tough status card." Modeled on Mark V Helmet's "give him a tough status card"
  // (56067, `giveTough(theVillain)`) in a boost (Black Cat's boost shape, 01002).
  "x.ff-annihilus-dh.13.boost": boost(giveTough(theVillain)),

  // =========================================================================
  // 14 Eradica (minion; Guard, Patrol)
  // =========================================================================

  // "When Defeated: Resolve the Cosmic Control environment's 'Special' ability." (`whenDefeated`, 04070.)
  "x.ff-annihilus-dh.14.when-defeated": whenDefeated(cosmicControl()),
  "x.ff-annihilus-dh.14.boost": revealBoost(),

  // =========================================================================
  // 15 Ravenous (minion)
  // =========================================================================

  // "[star] Ravenous' ATK is equal to Annihilus' stage number." ATK printed as a star (`"X"`), defined as Titania's
  // ATK X (`gets("atk", …, { setBase: true })`).
  "x.ff-annihilus-dh.15.constant": constant(gets("atk", STAGE, { self: true }, { setBase: true })),
  // "When Revealed: Summon a Curr minion and put it into play engaged with you."
  "x.ff-annihilus-dh.15.when-revealed": whenRevealed(summonCurr()),

  // =========================================================================
  // 16 Seeker (minion x2)
  // =========================================================================

  // "Seeker cannot be defeated while a Curr minion is in play." Modeled on Proxima Midnight (21092) / Death (45084,
  // review C8): `rule({ kind: "cannotBeDefeated", target: { self: true }, while })`.
  "x.ff-annihilus-dh.16.constant": constant(rule({ kind: "cannotBeDefeated", target: { self: true }, while: exists(CURR) })),
  "x.ff-annihilus-dh.16.when-revealed": whenRevealed(summonCurr()),

  // =========================================================================
  // 17 Evolved Blasting (side scheme, amplify)
  // =========================================================================

  // "While the Cosmic Control Rod is attached to Annihilus, his attacks gain piercing and ranged." Modeled on Powered
  // Gauntlets (56065, `attacksGainKeywords([...], { attacker })`) with a `while`.
  "x.ff-annihilus-dh.17.constant": constant(
    attacksGainKeywords(["piercing", "ranged"], { attacker: query("villain"), while: ROD_ON_ANNIHILUS }),
  ),
  "x.ff-annihilus-dh.17.boost": stageBoostIcons(),

  // =========================================================================
  // 18 Evolved Tactics (side scheme)
  // =========================================================================

  // "While the Cosmic Control Rod is attached to Annihilus, he gets +1 SCH." Modeled on Hela's "+1 SCH" (`gets`) with a
  // `while`.
  "x.ff-annihilus-dh.18.constant": constant(gets("sch", 1, query("villain"), { while: ROD_ON_ANNIHILUS })),
  // "When Revealed: Place X[per_hero] additional threat here, where X is Annihilus' stage number." Modeled on Defense
  // Network (01125, "Place an additional 1[per_hero] threat here").
  "x.ff-annihilus-dh.18.when-revealed": whenRevealed(placeThreat(product(perHero(1), STAGE), self)),
  "x.ff-annihilus-dh.18.boost": stageBoostIcons(),

  // =========================================================================
  // 19 Self-Preservation (side scheme, hazard)
  // =========================================================================

  "x.ff-annihilus-dh.19.when-revealed": whenRevealed(cosmicControl()),
  "x.ff-annihilus-dh.19.when-defeated": whenDefeated(cosmicControl()),

  // =========================================================================
  // 20 Desperate Regeneration (treachery x3)
  // =========================================================================

  // "When Revealed: Heal X damage from Annihilus, where X is his stage number. If 2 or less damage was healed this way,
  // resolve the Cosmic Control environment's 'Special' ability." Modeled on Sound Manipulation (01124, `heal(…, {
  // bind })` and `<bind>.amount`).
  "x.ff-annihilus-dh.20.when-revealed": whenRevealed(
    heal(STAGE, theVillain, { bind: "regen" }),
    ifThen(not(varAtLeast("regen.amount", 3)), cosmicControl()),
  ),

  // =========================================================================
  // 21 Muster Forces (treachery x2)
  // =========================================================================

  // "When Revealed: Resolve the Cosmic Control environment's 'Special' ability. Then, place 1 threat on the main scheme
  // for each facedown encounter card in play." The facedown encounter cards in front of the players
  // (`dealtEncounterCards`, Intelligence 50051, every player's), counted after the Special dealt its own; this card,
  // faceup while it resolves, is not one of them (`not: { self: true }`).
  "x.ff-annihilus-dh.21.when-revealed": whenRevealed(
    cosmicControl(),
    selectCards("facedownDealt", dealtEncounterCards(eachPlayer)),
    placeThreat(countAmong(chosen("facedownDealt"), { not: { self: true } }), theMainScheme),
  ),
  "x.ff-annihilus-dh.21.boost": boost(cosmicControl()),

  // =========================================================================
  // 22 Opposing Force (treachery x3)
  // =========================================================================

  // "When Revealed: Choose X of the following, where X is Annihilus' stage number (you may choose the same option more
  // than once): • Take 2 indirect damage. • Place 1[per_hero] threat on the main scheme. • Spend 1 resource."
  // X choices as All-Points Bulletin (50003, `repeatTimes` of a `chooseOne`); the options as Hunting Down Heroes, The
  // Wastes of Niffleheim (`dealIndirectDamage`) and Batroc's Brigade's "spend 1 resource" (`spendResources`).
  "x.ff-annihilus-dh.22.when-revealed": whenRevealed(
    repeatTimes(
      STAGE,
      chooseOne(
        option("Take 2 indirect damage", dealIndirectDamage(you, 2)),
        option("Place 1[per_hero] threat on the main scheme", placeThreat(perHero(1), theMainScheme)),
        option("Spend 1 resource", spendResources({ generic: 1 }, "opposing")),
      ),
    ),
  ),

  // =========================================================================
  // 23 The Omega Room (environment)
  // =========================================================================

  // "Interrupt: When Annihilus initiates an activation against you, choose any number of facedown encounter cards in
  // front of you to keep or give to him as facedown boost cards." Modeled on Intelligence (50051, `dealtEncounterCards`)
  // and Master of Magnetism's "give it to Magneto as a facedown boost card" (32151, `giveBoostCard(theVillain, { card
  // })`), at Songbird's activation timing (50143, `when.enemyActivates`). Review C10: optional, the player picks.
  // Offered only while you have a facedown encounter card in front of you (the project owner, 2026-12-05: with none,
  // it cannot change the game state); the count is Star-Lord's "each facedown encounter card in front of you"
  // (`dealtEncounterCount`).
  "x.ff-annihilus-dh.23.interrupt": interrupt(
    when.enemyActivates(query("villain"), { againstYou: true }),
    { while: valueAtLeast(dealtEncounterCount(you), 1) },
    chooseCards("omega", dealtEncounterCards(you), { min: 0, max: 99 }),
    // The engine gives a named boost card only from an out-of-play zone (BOOST_SOURCE_ZONES, which does not hold the
    // dealt-encounter area), so the chosen cards step through the encounter set-aside area first (as the Rod's
    // `moveCards(…, "encounterSetAside")`), then are given from there, still facedown.
    moveCards(cards(chosen("omega")), "encounterSetAside"),
    giveBoostCard(theVillain, { card: chosen("omega") }),
  ),

  // =========================================================================
  // Baxter Building (modular set) 1 Stolen Displacer Unit (attachment)
  // =========================================================================

  // "Forced Response: After attached villain activates, discard X cards from the top of the encounter deck, where X is
  // the number of attachments in play." Modeled on Taskmaster's discard (`discardEncounterCards`) with From Every
  // Direction's count (27146, `countOf(query(...))`); "after … activates" as `after.enemyActivates("host")`.
  "x.ff-annihilus-dh.24.forced-response": forcedResponse(
    after.enemyActivates("host"),
    discardEncounterCards(countOf(query("attachment"))),
  ),
  // "Interrupt: When an acceleration token is placed on the main scheme, discard this card." Hapless Pedestrians 1B's
  // trigger (27064b, `on.accelerationTokenPlaced`) on the main scheme. The engine announces a placed token only once it
  // is placed (`addAccelerationToken` pushes no "would be placed" event), so an interrupt never hears it: the player's
  // optional trigger is a `response` in that same window, and the token and the discard come out the same (README).
  "x.ff-annihilus-dh.24.interrupt": response(on.accelerationTokenPlaced(query("mainScheme")), discard(self)),

  // =========================================================================
  // 2 Stolen Proto Spectrolyzer (attachment)
  // =========================================================================

  // "Forced Interrupt: When the villain activates, give it 1 additional boost card. Then, look at each of the
  // villain's facedown boost cards and discard the card with the fewest boost icons." The SDK's own example for this
  // card (engine-only-features.ts, `discard-fewest-boost-icons`, game #1216): `giveBoostCard`, then
  // `discardFacedownBoostCards` with `pick: "fewestBoostIcons"`, unturned; the first player breaks a tie, seeing the
  // tied cards face up (review C14).
  "x.ff-annihilus-dh.25.forced-interrupt": forcedInterrupt(
    on.enemyActivating({ categories: ["villain"] }),
    giveBoostCard(eventSource),
    discardFacedownBoostCards(eventSource, 1, { pick: "fewestBoostIcons" }),
  ),
  // "Hero Interrupt: When attached villain would take 4 or more damage from a single attack, discard this card
  // instead." Modeled on Mark V Armor's "instead" on the host's damage (56069), the attack's damage (`fromAttack`)
  // of 4 or more.
  "x.ff-annihilus-dh.25.hero-interrupt": heroInterrupt(
    on.damage("host", { fromAttack: true }),
    { while: valueAtLeast(eventAmount, 4) },
    instead(discard(self)),
  ),

  // =========================================================================
  // 3 Stolen Unstable Molecules (attachment)
  // =========================================================================

  // "Reduce the amount of damage attached character takes from each attack by 2." Modeled on Thumbelina
  // (`reducesAttackDamageTaken`).
  "x.ff-annihilus-dh.26.constant": constant(reducesAttackDamageTaken({ hostOfSelf: true }, 2)),
  // "Hero Action: Give your hero a tough status card. Then, stun and confuse your hero → discard this card." The SDK's
  // own example for this card (engine-only-features.ts, `give-statuses-cost`, game #1217): all of it is cost (review
  // C12), the three status cards given in order, offered only while the hero can take all three.
  "x.ff-annihilus-dh.26.hero-action": heroAction(
    { cost: [giveStatusesCost(yourIdentity, ["tough", "stunned", "confused"])] },
    discard(self),
  ),

  // =========================================================================
  // 4 Compromised Baxter Building (environment)
  // =========================================================================

  // "Forced Response: After an attachment is revealed, choose one: • Place 1 threat on the main scheme. • Place 3
  // threat on the main scheme and discard this card." Modeled on Tracksuit Mafia's "After a player reveals a [Tracksuit]
  // minion" (60204, the `cardRevealed` pattern heard once the reveal has completed), here without its "from the
  // encounter deck" filter (an attachment revealed from anywhere: Takin' & Breakin' reveals one from the discard pile),
  // and Dark Dealings' choice (24050); the first player chooses (RRG 1.8 "First Player").
  "x.ff-annihilus-dh.27.forced-response": forcedResponse(
    { on: "cardRevealed", targetIs: query("attachment") },
    chooseOneBy(
      firstPlayer,
      option("Place 1 threat on the main scheme", placeThreat(1, theMainScheme)),
      option("Place 3 threat on the main scheme and discard this card", placeThreat(3, theMainScheme), discard(self)),
    ),
  ),

  // =========================================================================
  // 5-6 Hacked Security Drone (minion x2)
  // =========================================================================

  // "Hacked Security Drone cannot defend." Modeled on Vision's "cannot defend" (`rule({ kind: "cannotDefend" })`), on
  // itself: it matters once it is an ally (review C15).
  "x.ff-annihilus-dh.28.constant": constant(
    rule({ kind: "cannotDefend", target: { self: true } }),
    treatSelfAsAlly(valueAtLeast(countersOn(self, "hacked"), 1), 0),
  ),
  // "When Revealed: Name 2 card types, then discard the top 4 cards of your deck. If each of the named types are
  // discarded this way, put Hacked Security Drone into play as an ally under your control."
  // Modeled on Psychic Override (40178, `chooseCardType` + `ofChosenCardType`), Iron Man's mill (01029,
  // `moveCards(topOfDeck(n), "discard", bind)`), and Black Cat (60169, `constant(treatSelfAsAlly(…))` +
  // `takeControl(self)`). Black Cat's condition is threat on itself; the Drone's ("the named types were discarded")
  // lasts only while the ability resolves, so it is kept as a "hacked" counter on the Drone (README).
  // The two named types must differ (the project owner, 2026-12-05, a custom clarification: naming one type twice would
  // skip the second requirement). `chooseCardType` cannot leave out a type already named, so each check asks for a
  // discarded card of one named type and not of the other: a card has one type, so with two different types this is
  // the printed check, and with one type named twice no card matches and the Drone stays an enemy.
  "x.ff-annihilus-dh.28.when-revealed": whenRevealed(
    chooseCardType("named1"),
    chooseCardType("named2"),
    moveCards(topOfDeck(4), "discard", "hackMill"),
    ifThen(
      allOf(
        valueAtLeast(
          countAmong(chosen("hackMill"), { ...ofChosenCardType("named1"), ...notOfChosenCardType("named2") }),
          1,
        ),
        valueAtLeast(
          countAmong(chosen("hackMill"), { ...ofChosenCardType("named2"), ...notOfChosenCardType("named1") }),
          1,
        ),
      ),
      [addCounters("hacked", 1, self), takeControl(self)],
    ),
  ),
  // "[star] Forced Response: After Hacked Security Drone attacks, discard it." Modeled on Whiplash's own-attack trigger
  // (`after.attacks("self")`); as an ally it attacks as a player's character.
  "x.ff-annihilus-dh.28.forced-response": forcedResponse(
    on.either(after.attacks("self"), after.enemyAttacks("self")),
    discard(self),
  ),

  // =========================================================================
  // 7 Takin' & Breakin' (side scheme)
  // =========================================================================

  // "Forced Response: After step 1 of the villain phase, discard cards from the top of the encounter deck until an
  // attachment is discarded and reveal that attachment." Modeled on Masterplan (01192, `discardEncounterUntil` +
  // `revealCard`) after step one (`on.villainStepResolved`, docs/phase7-wave3.md §3.2); the first player reveals it.
  "x.ff-annihilus-dh.29.forced-response": forcedResponse(
    after.villainStepResolved("placeThreat"),
    discardEncounterUntil(query("attachment"), "takin"),
    revealCard(chosen("takin"), firstPlayer),
  ),
  "x.ff-annihilus-dh.29.boost": revealBoost(),
});
