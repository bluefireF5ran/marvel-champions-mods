/**
 * FF Campaign 4: Super-Skrull (by DesignHacker): every ability of the scenario pack, each modeled on the base-game card
 * named in its comment. The printed text is the authority, then the RRG (v1.8), the booklet's Q&A (scenario 4, p. 9)
 * and the approved scenario rulings (project owner, 2026-12-04: "Scenario rulings APPROVED"), plus our erratum C1
 * (Scorching Skin) from `_handoff/RULINGS_REVIEW.md`.
 *
 * Ability ids are `<card code>.<slug>`. Keywords (Incite, the side schemes' acceleration icon) are card data.
 *
 * The Stabilized Powers deck (Enraged Escapee 1A) is the scenario's `separateDecks` entry, built in play from the four
 * set-aside Stabilized environments (`setAsideCardIds`; game issue #1191). Approved ruling #6: it is shuffled
 * (`buildScenarioDeck` shuffles). "Reveal the top card of the Stabilized Powers deck" is `revealTopOfScenarioDeck`.
 */
import {
  bindTargets,
  boost,
  buildScenarioDeck,
  chooseOne,
  chooseOptions,
  chosen,
  constant,
  countersOn,
  addCounters,
  definePackAbilities,
  discard,
  discardEncounterCards,
  discardEncounterUntil,
  discardFromHand,
  dealDamage,
  each,
  enemyAttack,
  exhaust,
  exists,
  firstPlayer,
  forcedInterrupt,
  forcedResponse,
  gainsKeyword,
  giveTough,
  handCountOf,
  hasStatus,
  heal,
  heroAction,
  ifElse,
  ifThen,
  inCampaign,
  instead,
  modifyAttack,
  on,
  option,
  placeThreat,
  playerOrElse,
  preventDamage,
  query,
  refMatches,
  repeatTimes,
  revealCard,
  revealTopOfScenarioDeck,
  rule,
  self,
  setup,
  spend,
  superlative,
  takeDamage,
  theMainScheme,
  theVillain,
  valueAtLeast,
  attacksGainKeywords,
  defeatingPlayer,
  whenCompleted,
  whenDefeated,
  whenRevealed,
  you,
  yourIdentity,
  anyOf,
  not,
} from "@champions-digital-game/mod-sdk";

type EffectSpec = ReturnType<typeof discard>;
type Trait = NonNullable<NonNullable<Parameters<typeof query>[1]>["trait"]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;

const FIRE = trait("Fire");
const STONE = trait("Stone");
const INVISIBILITY = trait("Invisibility");
const SHAPESHIFTING = trait("Shapeshifting");

const STABILIZED_POWERS = "Stabilized Powers";
/** The player an encounter effect resolves for, else the first player (RRG 1.8 "First Player", p. 19). */
const RESOLVER = playerOrElse(you, firstPlayer);
/** "Reveal the top card of the Stabilized Powers deck" (an empty deck reveals nothing). */
const revealStabilizedPower = (): readonly EffectSpec[] => revealTopOfScenarioDeck(STABILIZED_POWERS, RESOLVER);

/** The enemy this attachment is attached to (always Super-Skrull: "Attach to Super-Skrull" is card data). */
const HOST_VILLAIN = query("villain", { hostOfSelf: true });
/** Super-Skrull has an attachment with one of these traits. */
const hasPowerAttachment = (...traits: Trait[]) => exists(query("attachment", { anyTrait: traits, host: self }));

/**
 * "Discard N cards from the encounter deck. If a [filter] card is discarded this way, reveal it." The discarded cards
 * are bound in discard order and the first match is revealed (rules reading: "reveal it" names one card; with two
 * matches the first one discarded). Modeled on Mob Mentality (`hood` 24051): `discardEncounterCards(7, { bind })`,
 * then `superlative(... { ties: "first" })` to pick the first match, guarded by `refMatches`.
 */
const discardThenReveal = (n: number, filter: ReturnType<typeof query>, bind: string): EffectSpec[] => [
  discardEncounterCards(n, { bind }),
  bindTargets(
    `${bind}.first`,
    superlative(
      "highest",
      chosen(bind),
      ifElse(refMatches(chosen("candidate"), filter, { anywhere: true }), 1, 0),
      { ties: "first" },
    ),
  ),
  ifThen(refMatches(chosen(`${bind}.first`), filter, { anywhere: true }), revealCard(chosen(`${bind}.first`), RESOLVER)),
];

/**
 * Super-Skrull I-III: "[star] Forced Interrupt: When Super-Skrull activates, if he has an attachment with the: • Fire or
 * Stone trait, he gets +1 ATK for that activation. • Invisibility or Shapeshifting trait, he gets +1 SCH for that
 * activation." Modeled on Dragoness (`next_evol` 40185): `forcedInterrupt(on.enemyActivates("self"), ...)` with
 * `modifyAttack({ atkBonus, threatBonus })` for that activation; the condition as Loki the Wretch (`tt` 55032a),
 * `ifThen` inside the interrupt. Each bullet is checked on its own (both can apply).
 */
const powerSurge = () =>
  forcedInterrupt(
    on.enemyActivates("self"),
    ifThen(hasPowerAttachment(FIRE, STONE), modifyAttack({ atkBonus: 1 })),
    ifThen(hasPowerAttachment(INVISIBILITY, SHAPESHIFTING), modifyAttack({ threatBonus: 1 })),
  );

/**
 * "Hero Action: Spend [..] resources → discard this card." Modeled on Laser Rifle (`trors` 04072): `heroAction({ cost:
 * spend(...) }, discard)`. The booklet's Q&A (p. 9) asks for an actual [wild] where one is printed: the engine's `spend`
 * already pays a `wild` slot only with a wild resource (RRG 1.8 p. 48). A typed slot may still be paid with a wild, as
 * the text does not say "printed". A power that cannot be discarded (its Stabilizing side scheme or its Stabilized
 * environment is in play) does not offer the action (the project owner, 2026-12-05, replacing review C8: RRG 1.8
 * "Target" and "Cost", an ability with no valid target cannot be initiated, and the attachment is no target for its
 * own discard). The engine has no "can be discarded" check, so the action is held by a `while` on those two cards
 * being out of play, as the Stabilizing schemes (15-18) and the Stabilized environments (28-31) are the only cards
 * that stop a power's discard.
 */
const stabilizedPower = (label: string) =>
  anyOf(
    exists(query("sideScheme", { name: `${label} Stabilizing` })),
    exists(query("environment", { name: `Stabilized: ${label}` })),
  );
const discardForResources = (resources: Parameters<typeof spend>[0], label: string) =>
  heroAction({ cost: spend(resources), while: not(stabilizedPower(label)) }, discard(self));

/** "[star] Boost: Reveal this card." Modeled on Slammed (`mut_gen` 32029): `boost(revealCard(self, you))`. */
const revealThisBoost = () => boost(revealCard(self, RESOLVER));

/**
 * "[Trait] attachments cannot be discarded." Modeled on The Getaway B (`fne` 60206b): `RuleSpec cannotLeavePlay` with
 * `by: "discard"` on the attachments, here as a constant rule (Venomous Whispers 62030's `constant(rule(...))`).
 */
const cannotBeDiscarded = (t: Trait) =>
  constant(rule({ kind: "cannotLeavePlay", target: query("attachment", { trait: t }), by: "discard" }));

/**
 * The four Stabilizing side schemes: "[Trait] attachments cannot be discarded. When Revealed: Discard 5 cards from the
 * encounter deck. If a [Trait] attachment was discarded in this way, reveal it."
 */
const stabilizing = (t: Trait, slug: string) => ({
  constant: cannotBeDiscarded(t),
  whenRevealed: whenRevealed(...discardThenReveal(5, query("attachment", { trait: t }), slug)),
});
const INVISIBILITY_STABILIZING = stabilizing(INVISIBILITY, "invisibility");
const STONE_STABILIZING = stabilizing(STONE, "stone");
const SHAPESHIFTING_STABILIZING = stabilizing(SHAPESHIFTING, "shapeshifting");
const FIRE_STABILIZING = stabilizing(FIRE, "fire");

export default definePackAbilities({
  // =========================================================================
  // 01 Super-Skrull (villain, stages I-III)
  // =========================================================================
  "x.ff-super-skrull-dh.01.forced-interrupt-i": powerSurge(),
  "x.ff-super-skrull-dh.01.forced-interrupt-ii": powerSurge(),
  "x.ff-super-skrull-dh.01.forced-interrupt-iii": powerSurge(),
  // III "When Revealed: Reveal the top card of the Stabilized Powers deck." Modeled on the Shadowland trap deck (`MC65`
  // 65038a and its scheme cards): `revealTopOfScenarioDeck(name, player)`.
  "x.ff-super-skrull-dh.01.when-revealed-iii": whenRevealed(...revealStabilizedPower()),

  // =========================================================================
  // 04-06 Enraged Escapee / Partial Powers / Now or Never (one main scheme record, stages 1-3)
  // =========================================================================

  // 1A "Setup: Set aside the four environment cards from the Super-Skrull encounter set to create the Stabilized Powers
  // deck and put it next to the main scheme. Advance to stage 1B." The four cards are the scenario's `setAsideCardIds`;
  // the deck is built from them as Crossbones' Experimental Weapons deck is (`trors` 04061a, `buildScenarioDeck`), here
  // `{ from: ["setAside"] }` (the Future Past deck, `mut_gen` campaign). Shuffled: approved ruling #6.
  // Campaign mode adds the booklet's scenario 4 setup line "Discard cards from the encounter deck until an attachment
  // is discarded. Reveal that attachment." Modeled on Venomous Whispers (`luke_cage` 62030): `discardEncounterUntil`
  // then `revealCard`, under `inCampaign` (Zemo's Manipulations 50167a), as approved for Mole Man ("campaign-only setup
  // runs only in campaign mode"). The booklet's other setup lines (a Moloid ally per player, the Cosmic Control Rod
  // upgrade) put cards of the later campaign packs into play: they belong to the campaign box.
  "x.ff-super-skrull-dh.04a.setup": setup(
    buildScenarioDeck(STABILIZED_POWERS, { from: ["setAside"] }),
    ifThen(inCampaign, [discardEncounterUntil(query("attachment"), "campaignAttachment"), revealCard(chosen("campaignAttachment"), firstPlayer)]),
  ),
  // 1B "When Revealed: Reveal the top card of the Stabilized Powers deck." (see 01 III)
  "x.ff-super-skrull-dh.04b.when-revealed": whenRevealed(...revealStabilizedPower()),
  // 1B "When Completed: Reveal the top card of the Stabilized Powers deck." Modeled on Bulking Up 1B (`wolv` 40141b,
  // review C5): `whenCompleted(...)`, resolved before the next stage is revealed.
  "x.ff-super-skrull-dh.04b.when-completed": whenCompleted(...revealStabilizedPower()),
  // 2B "When Completed: Reveal the top card of the Stabilized Powers deck." (as 1B)
  "x.ff-super-skrull-dh.04d.when-completed": whenCompleted(...revealStabilizedPower()),

  // =========================================================================
  // 07-14 Superpower attachments (Attach to Super-Skrull; stat boxes are card data)
  // =========================================================================

  // Force Fields: "[star] Forced Interrupt: When Super-Skrull attacks you, only your hero can defend against that
  // attack." Modeled on Taunt (`angel` 42016): `RuleSpec cannotDefend` on every character but your identity until the end
  // of the attack, here for the attack in progress (`attack: "current"`), from an interrupt to the host's attack.
  "x.ff-super-skrull-dh.07.forced-interrupt": forcedInterrupt(
    on.enemyAttacks("host", { againstYou: true }),
    {
      kind: "applyRuleUntil",
      rule: { kind: "cannotDefend", target: query("character", { excluding: yourIdentity }) },
      until: "endOfAttack",
      attack: "current",
    },
  ),
  "x.ff-super-skrull-dh.07.hero-action": discardForResources({ mental: 1, physical: 1 }, "Invisibility"),

  // Built to Clobber: "[star] Forced Interrupt: When Super-Skrull attacks, that attack gains overkill." Modeled on
  // Laser Rifle (`trors` 04072, "When attached villain attacks, the attack gains ranged" as a constant keyword on the
  // host) and Biomorphing (`aoa` 45107, "Apocalypse's attacks gain overkill").
  "x.ff-super-skrull-dh.08.forced-interrupt": constant(gainsKeyword({ name: "overkill" }, HOST_VILLAIN)),
  "x.ff-super-skrull-dh.08.hero-action": discardForResources({ energy: 1, physical: 1 }, "Stone"),
  "x.ff-super-skrull-dh.08.boost": revealThisBoost(),

  // Fantastic Flexibility: "[star] Forced Interrupt: When Super-Skrull schemes, place 1 additional threat on each side
  // scheme." Modeled on Cyberpathy (`aoa` 45106, "After Apocalypse schemes, place 1 threat on each side scheme"), here
  // as the interrupt the card prints.
  "x.ff-super-skrull-dh.09.forced-interrupt": forcedInterrupt(
    on.enemySchemes("host"),
    placeThreat(1, each(query("sideScheme"))),
  ),
  "x.ff-super-skrull-dh.09.hero-action": discardForResources({ energy: 1, mental: 1 }, "Shapeshifting"),
  "x.ff-super-skrull-dh.09.boost": revealThisBoost(),

  // Flame Thrower: "[star] Forced Response: After Super-Skrull damages your hero, discard a card from your hand or take
  // 1 additional damage." The trigger as Power Gauntlets (`trors` 04074, "After the attached villain attacks and damages
  // you": `on.enemyAttacks(..., { damagesYou })`); the choice as Overburdened (`next_evol` 40203), the discard offered
  // only with a card in hand.
  "x.ff-super-skrull-dh.10.forced-response": forcedResponse(
    on.enemyAttacks("host", { damagesYou: true }),
    chooseOne(
      option("Discard a card from your hand", { when: valueAtLeast(handCountOf(you), 1) }, discardFromHand(1, you)),
      option("Take 1 additional damage", takeDamage(1)),
    ),
  ),
  "x.ff-super-skrull-dh.10.hero-action": discardForResources({ mental: 2 }, "Fire"),

  // Vanishing Veneer: "Treat each minion as if they have the guard keyword." Modeled on Biomorphing (`aoa` 45107):
  // `constant(gainsKeyword(...))`, here guard on each minion.
  "x.ff-super-skrull-dh.11.constant": constant(gainsKeyword({ name: "guard" }, query("minion"))),
  "x.ff-super-skrull-dh.11.hero-action": discardForResources({ energy: 2 }, "Invisibility"),
  "x.ff-super-skrull-dh.11.boost": revealThisBoost(),

  // Hard Hide: "Forced Response: After your turn ends, give Super-Skrull a tough status card. If Super-Skrull is already
  // tough, heal 1 damage from him instead." The trigger as Mojo's "After your turn ends" (`mojo` 39001-39003,
  // `{ on: "turnEnding" }`, each player's turn); the effect as Slammed (`mut_gen` 32029, "If you are already stunned,
  // take 2 damage" with a three-way `ifThen`) and Lucia von Bardas (`ironheart` 29030, `giveTough`).
  "x.ff-super-skrull-dh.12.forced-response": forcedResponse(
    { on: "turnEnding" },
    ifThen(hasStatus(theVillain, "tough"), heal(1, theVillain), giveTough(theVillain)),
  ),
  "x.ff-super-skrull-dh.12.hero-action": discardForResources({ energy: 1, wild: 1 }, "Stone"),
  "x.ff-super-skrull-dh.12.boost": revealThisBoost(),

  // Adaptive Agility: "Forced Interrupt: When Super-Skrull would take damage, reduce that damage by 1." Modeled on
  // Intangible (`synthezoid` 57046b): `forcedInterrupt(when.damage("host"), preventDamage(1))`.
  "x.ff-super-skrull-dh.13.forced-interrupt": forcedInterrupt(on.damage("host"), preventDamage(1)),
  "x.ff-super-skrull-dh.13.hero-action": discardForResources({ physical: 1, wild: 1 }, "Shapeshifting"),
  "x.ff-super-skrull-dh.13.boost": revealThisBoost(),

  // Scorching Skin: "Super-Skrull gains retaliate 1." (our erratum C1, approved 2026-12-02: a constant, the printed
  // "Forced Interrupt" had no trigger). Modeled on Energy Shield (`trors` 04073): `gainsKeyword(retaliate 1)` on the
  // host.
  "x.ff-super-skrull-dh.14.constant": constant(gainsKeyword({ name: "retaliate", value: 1 }, HOST_VILLAIN)),
  "x.ff-super-skrull-dh.14.hero-action": discardForResources({ mental: 1, wild: 1 }, "Fire"),
  "x.ff-super-skrull-dh.14.boost": revealThisBoost(),

  // =========================================================================
  // 15-18 Stabilizing side schemes
  // =========================================================================
  // When Revealed: modeled on Mob Mentality (`hood` 24051), see `discardThenReveal`.
  "x.ff-super-skrull-dh.15.constant": INVISIBILITY_STABILIZING.constant,
  "x.ff-super-skrull-dh.15.when-revealed": INVISIBILITY_STABILIZING.whenRevealed,
  "x.ff-super-skrull-dh.16.constant": STONE_STABILIZING.constant,
  "x.ff-super-skrull-dh.16.when-revealed": STONE_STABILIZING.whenRevealed,
  "x.ff-super-skrull-dh.17.constant": SHAPESHIFTING_STABILIZING.constant,
  "x.ff-super-skrull-dh.17.when-revealed": SHAPESHIFTING_STABILIZING.whenRevealed,
  "x.ff-super-skrull-dh.18.constant": FIRE_STABILIZING.constant,
  "x.ff-super-skrull-dh.18.when-revealed": FIRE_STABILIZING.whenRevealed,

  // =========================================================================
  // 19-23 Minions
  // =========================================================================

  // R'kin: "When Defeated: Super-Skrull attacks the player who defeated R'kin." Modeled on Captured by Hydra's
  // `defeatingPlayer` (`trors`) and Mob Mentality's `enemyAttack(theVillain, { against })` (`hood` 24051).
  "x.ff-super-skrull-dh.19.when-defeated": whenDefeated(enemyAttack(theVillain, { against: defeatingPlayer })),

  // Praxagora: "Forced Response: After Praxagora activates, discard 3 cards from the encounter deck. If an attachment is
  // discarded this way, reveal it." The trigger as Doctor Octopus (`sm` 27158, `after.enemyActivates("self")`).
  "x.ff-super-skrull-dh.20.forced-response": forcedResponse(
    on.enemyActivates("self"),
    ...discardThenReveal(3, query("attachment"), "praxagora"),
  ),

  // Preak: "[star] Preak attacks once for each clone counter here." Approved ruling #5: no counters, no attack.
  // Modeled on Spiral's "When Spiral would attack, she schemes instead" (`mojo`, `forcedInterrupt(on.enemyAttacks
  // ("self"), { would: true }, instead(...))`) and Cottonmouth's repeated attacks (`luke_cage` 62029, `repeatTimes(n,
  // enemyAttack(self, ...))`): each attack Preak would make is replaced by one attack per clone counter against the same
  // player. `notWhileResolving` keeps the replacing attacks from being replaced again.
  "x.ff-super-skrull-dh.21.constant": forcedInterrupt(
    on.enemyAttacks("self"),
    { would: true, notWhileResolving: true },
    instead(repeatTimes(countersOn(self, "clone"), enemyAttack(self, { against: RESOLVER }))),
  ),
  // Preak: "Forced Response: After Preak takes damage, place a clone counter here." Modeled on Wrecking Ball's "After
  // this takes damage" (`on.damage("self", { taken: true })`) with `addCounters` (Growth Spurt 16001b).
  "x.ff-super-skrull-dh.21.forced-response": forcedResponse(
    on.damage("self", { taken: true }),
    addCounters("clone", 1, self),
  ),

  // Skrull Aerialist: "Forced Response: After Skrull Aerialist schemes, discard a card from the encounter deck. If an
  // attachment is discarded this way, reveal it." The trigger as Cyberpathy (`aoa` 45106, `on.enemySchemes`).
  "x.ff-super-skrull-dh.22.forced-response": forcedResponse(
    on.enemySchemes("self"),
    ...discardThenReveal(1, query("attachment"), "aerialist"),
  ),

  // Skrull Soldier: "[star] Skrull Soldier's attacks gain piercing and ranged." Modeled on Powered Gauntlets (`cw`
  // 56065): `attacksGainKeywords([...], { attacker })`.
  "x.ff-super-skrull-dh.23.constant": constant(attacksGainKeywords(["piercing", "ranged"], { attacker: { self: true } })),

  // =========================================================================
  // 24-27 Treacheries
  // =========================================================================

  // Invisible Suckerpunch: "When Revealed: Deal 3 damage to your identity. If you would be defeated this way, you may
  // discard your hand and exhaust your identity instead." The SDK's own example for this card (engine-only-features.ts,
  // `if-would-defeat-instead`, game #1221): `dealDamage`'s `ifWouldDefeat`. The damage is placed; if it would defeat
  // you, you may replace the defeat (left at 1 hit point) by discarding your hand and exhausting your identity.
  "x.ff-super-skrull-dh.24.when-revealed": whenRevealed(
    dealDamage(3, yourIdentity, {
      ifWouldDefeat: { instead: [discardFromHand(handCountOf(you), you), exhaust(yourIdentity)], optional: true },
    }),
  ),
  // Stone Strength: "When Revealed: Super-Skrull attacks you. This attack gains overkill." Modeled on Total Annihilation
  // ("The villain attacks you. That attack gains overkill": `enemyAttack(theVillain, { against: you, keywords })`).
  // In alter-ego form he still attacks (booklet Q&A, review C9): `enemyAttack` attacks the player in either form.
  "x.ff-super-skrull-dh.25.when-revealed": whenRevealed(
    enemyAttack(theVillain, { against: you, keywords: ["overkill"] }),
  ),

  // Stretchy Strike: "When Revealed: Deal 1 damage to each identity. Then, place 1 threat on each scheme in play. If
  // there are no side schemes in play, place 2 threat on the main scheme instead." Modeled on Risky Business 1B (`gob`
  // 02003b, damage to `each(query("identity"))`) and Doctor Octopus (`sm` 27158, 1 threat on `each(query("scheme"))`),
  // the "instead" as an if/else on side schemes in play.
  "x.ff-super-skrull-dh.26.when-revealed": whenRevealed(
    dealDamage(1, each(query("identity"))),
    ifThen(exists(query("sideScheme")), placeThreat(1, each(query("scheme"))), placeThreat(2, theMainScheme)),
  ),

  // Fiery Fists: "When Revealed: Choose 3 of the following (you may choose the same option multiple times): • Deal 1
  // damage to your identity. • Discard 1 card from your hand." Modeled on Double Time (`qsv` 14004): `chooseOptions(n,
  // [...], { allowRepeat: true })`.
  "x.ff-super-skrull-dh.27.when-revealed": whenRevealed(
    chooseOptions(
      3,
      [
        option("Deal 1 damage to your identity", dealDamage(1, yourIdentity)),
        option("Discard 1 card from your hand", { when: valueAtLeast(handCountOf(you), 1) }, discardFromHand(1, you)),
      ],
      { allowRepeat: true },
    ),
  ),

  // =========================================================================
  // 28-31 Stabilized environments
  // =========================================================================
  // "Attachments with the [Trait] trait cannot be discarded." (see `cannotBeDiscarded`)
  "x.ff-super-skrull-dh.28.constant": cannotBeDiscarded(INVISIBILITY),
  "x.ff-super-skrull-dh.29.constant": cannotBeDiscarded(SHAPESHIFTING),
  "x.ff-super-skrull-dh.30.constant": cannotBeDiscarded(STONE),
  "x.ff-super-skrull-dh.31.constant": cannotBeDiscarded(FIRE),
});
