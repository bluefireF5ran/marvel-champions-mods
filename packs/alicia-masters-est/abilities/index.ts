/**
 * Alicia Masters (by Estwald; Triskelion Spanish original, our English translation): every ability of the pack, each
 * modeled on the base-game card named in its comment. The pack's printed text is the authority, then the RRG (v1.8)
 * and FFG rulings for what the text does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md`
 * (A1-A8, cited below; A1-A3 errata approved by the maintainer and confirmed by the author, 2026-11-27).
 *
 * Ability ids are `<card code>.<slug>`. Card data, not scripts: Alicia's Figurine "Attach to a minion. Max 1 per
 * player." (`attachesTo` + `playRestrictions`) and Bound "Attach to your identity." (`attachesTo`); their ability ids
 * were removed from the cards' `abilities`, as Counterspell (09030) does.
 *
 * Needs SDK 1.4.0 (game PR #1204), which added the four primitives the first pass lacked (game issues, tracked on
 * quincarter/marvel-champions-mods#89):
 *   1. Family Clay (01b), "During deck-building, all non-identity-specific allies in your deck must share a trait":
 *      card data, not a script: `deckbuilding.alliesShareTrait` on the identity (#1164), so its ability id was removed
 *      from the card's `abilities`.
 *   2. Change of Plans (06): `retargetAttack` onto any character, an enemy included (#1179), and `cancelIt`.
 *   3. Clay (08): `basicPowerBy` with `terms: { character, noConsequentialDamage }` (#1178).
 *   4. Bound (12): `cannotMakeBasicThwarts`, the basic-only `cannotThwart` (#1174), with the other basic powers.
 */
import {
  action,
  alterEgoAction,
  ANOTHER_CHARACTER_FOR_ENEMY_ATTACK,
  attachCard,
  basicPowerBy,
  attacksGainKeywords,
  boost,
  cancelIt,
  cannotMakeBasicAttacks,
  cannotMakeBasicDefenses,
  cannotMakeBasicThwarts,
  cannotRecover,
  canUseBasicPower,
  cards,
  chooseCards,
  chooseOne,
  chooseOneBy,
  chooseTarget,
  chosen,
  constant,
  controllerOf,
  dealDamage,
  declareDefender,
  definePackAbilities,
  discard,
  discardCardsCost,
  discardDeckUntil,
  each,
  eachPlayer,
  eventKindIs,
  engage,
  exhaustCardsCost,
  exhaustThis,
  exists,
  forEachPlayer,
  gainTraitUntil,
  heal,
  heroAction,
  heroResponse,
  host,
  ifThen,
  interrupt,
  moveCards,
  oncePerRound,
  option,
  packObligation,
  placeThreat,
  putIntoPlay,
  query,
  ready,
  removeThreat,
  retargetAttack,
  rule,
  self,
  surge,
  thatPlayer,
  totalStatOf,
  treatAttachedAllyAsMinion,
  treatAttachedMinionAsAlly,
  when,
  whenRevealed,
  you,
  yourIdentity,
  zone,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (invisible-woman-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const ATTACK = trait("Attack");
const DEFENSE = trait("Defense");
const CLAY = trait("Clay");

/** "If you cannot ..." (Goblin Glider, 02033): the engine's `isAttached`, no SDK wrapper yet (invisible-woman-dh). */
type Predicate = Parameters<typeof ifThen>[0];
const isAttached = (of: typeof self): Predicate => ({ kind: "isAttached", of }) as Predicate;

const YOUR_ALLIES = query("ally", { controller: "you" });

/**
 * Phillip's Clay: "Discard cards from the top of your deck until you discard an ally. Put that ally into play and
 * attach this card to it." Its When Revealed and its Boost ("Resolve this card's When Revealed ability") share it.
 * Modeled on Summoning Spell (21055) for the discard-until and put into play, Old Grudge (27172) for an attachment
 * with no "attach to" text that attaches itself (so the card carries no `attachesTo`; the converter's guess
 * `{ kind: "ally" }` was removed), and Manipulated Mind (27171) / Possessed (36038) for the engage: FFG's errata to
 * that same template (RRG 1.8 pp. 67-68) adds "Attached ally engages its controller", which is how a minion made from
 * an ally is engaged; with no ally found nothing is attached and nothing engages. Confirmed by Quin (2026-12-04): RRG
 * v1.8 "Card Types" says an ally changed to a minion engages its controller and takes no consequential damage.
 */
const PHILLIPS_CLAY_EFFECTS = [
  discardDeckUntil(query("ally"), "found"),
  putIntoPlay(chosen("found"), you),
  attachCard(self, chosen("found")),
  ifThen(isAttached(self), engage(host, controllerOf(host))),
] as const;

export default definePackAbilities({
  // =========================================================================
  // 01a Alicia Masters (hero) / 01b Alicia Masters (alter-ego)
  // =========================================================================

  // "Alicia cannot play Attack or Defense events." Modeled on Seduced (25032): `rule({ kind: "cannotPlay" })` on an
  // event query, with Azazel's set (48026) `anyTrait` for "Attack and Defense events". Printed on the hero face, so
  // it applies only in hero form.
  "x.alicia-masters-est.01a.alicia-masters-constant": constant(
    rule({ kind: "cannotPlay", player: you, cards: query("event", { anyTrait: [ATTACK, DEFENSE] }) }),
  ),

  // "Interrupt: When an enemy attacks Alicia Masters, discard cards from the top of your deck until you discard an
  // ally. Put that ally into play under your control and declare it the defender without exhausting it. (Limit once
  // per round.)" Modeled on Colossus (45031): an interrupt to an enemy attack against you that puts an ally into play
  // and `declareDefender(..., { exhaust: false })`; the discard-until and put into play from Summoning Spell (21055).
  // Over the ally limit the player discards one (A5, RRG 1.8 "Ally Limit").
  "x.alicia-masters-est.01a.alicia-masters-interrupt": interrupt(
    when.enemyAttacks(query("enemy"), { againstYou: true }),
    { limit: oncePerRound },
    discardDeckUntil(query("ally"), "found"),
    putIntoPlay(chosen("found"), you),
    declareDefender(chosen("found"), { exhaust: false }),
  ),

  // "Action: Choose an Alicia Masters card in your discard pile and shuffle it into your deck. (Limit once per
  // round.)" Modeled on James Rhodes (23001b): "an Alicia Masters card" is your identity-specific set
  // (`identitySetOf`, RRG 1.8 "Identity-Specific Card"); the limit is once per round instead of once per phase.
  "x.alicia-masters-est.01b.alicia-masters-action": action(
    { limit: oncePerRound },
    chooseCards("found", zone("discard", you, { filter: query([], { identitySetOf: you }) }), { min: 1, max: 1 }),
    moveCards(cards(chosen("found")), "deckShuffle"),
  ),

  // =========================================================================
  // Hero cards
  // =========================================================================

  // Jo-Venn: "Fragile. (Attacks against this character gain overkill.)" DesignHacker's Fragile keyword (A6), which
  // the engine has no keyword for: its reminder text is scripted. Modeled on Cruisin' for a Bruisin' (62009)
  // `attacksGainKeywords(["overkill"], { target })`, as Ravage in yondu-dh.
  "x.alicia-masters-est.02.jo-venn-constant": constant(attacksGainKeywords(["overkill"], { target: { self: true } })),

  // N'Kalla: "Fragile. (Attacks against this character gain overkill.)" As Jo-Venn above (Cruisin' for a Bruisin',
  // 62009).
  "x.alicia-masters-est.03.nkalla-constant": constant(attacksGainKeywords(["overkill"], { target: { self: true } })),

  // Sculpture Studio: "Alter-Ego Action: Exhaust Sculpture Studio → choose a Clay card in your discard pile and
  // shuffle it into your deck." Modeled on Assault Training (26033): an exhausting support's Alter-Ego Action that
  // shuffles a chosen card from the discard pile into the deck.
  "x.alicia-masters-est.04.sculpture-studio-action": alterEgoAction(
    { cost: exhaustThis },
    chooseCards("found", zone("discard", you, { filter: query([], { trait: CLAY }) }), { min: 0, max: 1 }),
    moveCards(cards(chosen("found")), "deckShuffle"),
  ),

  // Sculpture Studio: "Hero Action: Exhaust Sculpture Studio → ready an ally you control." Modeled on Flight Squadron's
  // granted response (53020): "exhaust this card → ready an ally you control".
  "x.alicia-masters-est.04.sculpture-studio-action-2": heroAction(
    { cost: exhaustThis },
    chooseTarget("ally", YOUR_ALLIES),
    ready(chosen("ally")),
  ),

  // Reed's Care: "Action: Heal 2 damage from Alicia Masters or an ally you control." Modeled on Innovation (21058)
  // `chooseTarget` + `heal`, with your identity added to the choice. Both faces are named Alicia Masters, so either
  // form may be healed.
  "x.alicia-masters-est.05.reeds-care-action": action(
    chooseTarget("healed", query(["identity", "ally"], { controller: "you" })),
    heal(2, chosen("healed")),
  ),

  // Change of Plans: "Choose one: • Interrupt: When a minion attacks, choose another character in play to be the target
  // of that attack. • Interrupt: When a minion would scheme, cancel that activation." The two options answer two
  // different events, so one interrupt hears either (`when.either`, as Stealth Mastery 63014) and the event it heard
  // picks the option (`eventKindIs`, Stealth Mastery's own branch): only one option can apply to a given event.
  // Option 1 is PR #1204's engine-only example for #1179 (`retargetAttack(chosen(...))` over
  // `ANOTHER_CHARACTER_FOR_ENEMY_ATTACK`): any character in play, the villain and other minions included (A1); the moved
  // attack stays an enemy attack its player may defend (FFG ruling July 25, 2025, answer 2; PR #1204's reading).
  // Option 2 is Tempus (45042) / Investigative Journalism (52024): an interrupt to a scheme that `cancelIt()`s it. Any minion, not only one engaged
  // with you: the text says "a minion".
  "x.alicia-masters-est.06.change-of-plans-constant": interrupt(
    when.either(when.enemyAttacks(query("minion")), when.enemySchemes(query("minion"))),
    ifThen(
      eventKindIs("enemyAttack"),
      [chooseTarget("newTarget", ANOTHER_CHARACTER_FOR_ENEMY_ATTACK), retargetAttack(chosen("newTarget"))],
      cancelIt(),
    ),
  ),

  // Call in the Cavalry: "Choose one: • Action: Exhaust any number of allies you control → deal X damage to an enemy,
  // where X is the total ATK of those allies. • Action: Exhaust any number of allies you control → remove X threat
  // from a scheme, where X is the total THW of those allies." Both options share the cost. Modeled on Strength in
  // Numbers (03017) `exhaustCardsCost(query("ally"), { max: "any" })` ("any number" is at least one, RRG 1.8 "Cost")
  // and Mass Attack (21016) `totalStatOf` over the exhausted allies. Not "(attack)"/"(thwart)": plain damage and
  // threat removal.
  "x.alicia-masters-est.07.call-in-the-cavalry-constant": action(
    { cost: exhaustCardsCost(YOUR_ALLIES, { max: "any", slot: "allies" }) },
    chooseOne(
      option(
        "Deal damage equal to their total ATK to an enemy",
        chooseTarget("enemy", query("enemy")),
        dealDamage(totalStatOf(chosen("allies"), "atk"), chosen("enemy")),
      ),
      option(
        "Remove threat equal to their total THW from a scheme",
        chooseTarget("scheme", query("scheme")),
        removeThreat(totalStatOf(chosen("allies"), "thw"), chosen("scheme")),
      ),
    ),
  ),

  // Clay: "Hero Response: After you spend this card, an ally you control uses a basic power. That ally does not take
  // consequential damage for this use." The trigger is Audacity's (21046) `heroResponse(on.youSpendThis(), ...)`; the
  // effect is PR #1204's engine-only example for #1178: `basicPowerBy` with `terms: { character: <your allies>,
  // noConsequentialDamage: true }`, gated by `canUseBasicPower` with the same terms so it is not offered with no ally
  // able to attack or thwart. An ally's basic powers outside an enemy attack are attack and thwart (defense is used
  // only when an enemy attacks, RRG 1.8 "Defense").
  "x.alicia-masters-est.08.clay-response": heroResponse(
    when.youSpendThis(),
    { while: canUseBasicPower(["attack", "thwart"], you, { character: YOUR_ALLIES, noConsequentialDamage: true }) },
    basicPowerBy(you, ["attack", "thwart"], { terms: { character: YOUR_ALLIES, noConsequentialDamage: true } }),
  ),

  // Alicia's Figurine: "Take control of attached minion and treat it as a Clay ally with a blank text box. Its THW is
  // equal to its printed SCH and it takes 1 consequential damage after it thwarts or attacks." A3: Mind Control's
  // wording without its non-Elite limit. Modeled on Mind Control (34009) `treatAttachedMinionAsAlly([CONTROLLED], 1)`.
  // Its rulings follow (A3): it counts toward the ally limit; defeated, it goes to the encounter discard pile; when the
  // Figurine leaves play the minion goes back to the villain's side (RRG 1.8 "Ownership and Control").
  "x.alicia-masters-est.09.alicias-figurine-constant-2": constant(treatAttachedMinionAsAlly([CLAY], 1)),

  // =========================================================================
  // Nemesis set and obligation
  // =========================================================================

  // Family Distraction: "When Revealed: Each player chooses to either discard each event in their hand or place 2
  // threat here." Modeled on Under Attack (01151) / Corrupted Timestream (11022): `forEachPlayer` + `chooseOneBy`,
  // each player choosing. The discard is Kurt Wagner's obligation (48026)
  // `moveCards(zone("hand", ..., { filter }), "discard")`; as there, it may be chosen with no event in hand.
  "x.alicia-masters-est.10.when-revealed": whenRevealed(
    forEachPlayer(
      eachPlayer,
      chooseOneBy(
        thatPlayer,
        option(
          "Discard each event in your hand",
          moveCards(zone("hand", thatPlayer, { filter: query("event") }), "discard"),
        ),
        option("Place 2 threat here", placeThreat(2, self)),
      ),
    ),
  ),

  // Puppet Master: "Puppet Master cannot take damage while another minion is in play." Modeled on Mister Sinister
  // (45179a): `cannotTakeDamage` on itself while another minion (`self: false`) exists.
  "x.alicia-masters-est.11.puppet-master-constant": constant(
    rule({
      kind: "cannotTakeDamage",
      target: query("minion", { self: true }),
      while: exists(query("minion", { self: false })),
    }),
  ),

  // Puppet Master: "Minions cannot have upgrades attached." Modeled on Azazel (48027)
  // `rule({ kind: "cannotHaveAttachments", from: "upgrade" })`, over every minion. It counters Alicia's Figurine (A7).
  "x.alicia-masters-est.11.puppet-master-constant-2": constant(
    rule({ kind: "cannotHaveAttachments", target: query("minion"), from: "upgrade" }),
  ),

  // Puppet Master: "[star] Boost: Put this minion into play." Modeled on Life-Size Decoy (27142)
  // `boost(putIntoPlay(self, you))`: "you" in a Boost is the player the activation is against, whom it engages.
  "x.alicia-masters-est.11.boost": boost(putIntoPlay(self, you)),

  // Bound: "Attached character cannot use basic powers or play events." Attached to your identity, whose basic powers
  // are thwart, attack and defense (hero) and recovery (alter-ego) (RRG 1.8 "Basic Powers"). Modeled on Wrapped in
  // Metal (32150), "Attached identity cannot thwart, attack, defend, or recover", made basic-only: the thwart half is
  // PR #1204's `cannotMakeBasicThwarts()` (#1174), the attack half Seduced's (25032) `cannotMakeBasicAttacks()`, the
  // defense half `cannotMakeBasicDefenses()` (PR #1204: the engine's `cannotDefend` with `basicOnly`) and the recovery
  // Wrapped in Metal's `cannotRecover(controllerOf(host))`. "(thwart)"/"(attack)"/"(defense)" abilities stay usable:
  // RRG 1.8 "Defend, Defense" (p. 15), "Resolving a defense-labeled ability is not a basic defense" (PR #99 review
  // 4799717066 / 4805092669). "Cannot play events" is Seduced's (25032) `cannotPlay` rule for the attached identity's
  // player, who plays its cards.
  "x.alicia-masters-est.12.bound-constant-2": constant(
    cannotMakeBasicThwarts(),
    cannotMakeBasicAttacks(),
    cannotMakeBasicDefenses(),
    cannotRecover(controllerOf(host)),
    rule({ kind: "cannotPlay", player: controllerOf(host), cards: query("event") }),
  ),

  // Bound: "Alter-Ego Action: Discard an ally you control → discard this card." Modeled on Delusion of Collusion
  // (27170): `discardCardsCost` of an ally you control, then `discard(self)`.
  "x.alicia-masters-est.12.bound-action": alterEgoAction({ cost: discardCardsCost(YOUR_ALLIES) }, discard(self)),

  // Phillip's Clay: "Treat attached ally as a minion with a blank text box (except for traits). Attached minion's SCH
  // is equal to its printed THW and it does not take consequential damage." Word for word Manipulated Mind (27171):
  // `treatAttachedAllyAsMinion([], { keepPrintedTraits: true })` (SCH from printed THW is its default).
  "x.alicia-masters-est.13.phillips-clay-constant": constant(treatAttachedAllyAsMinion([], { keepPrintedTraits: true })),

  // Phillip's Clay: "When Revealed: Discard cards from the top of your deck until you discard an ally. Put that ally
  // into play and attach this card to it." See PHILLIPS_CLAY_EFFECTS (Summoning Spell 21055, Old Grudge 27172,
  // Manipulated Mind 27171).
  "x.alicia-masters-est.13.when-revealed": whenRevealed(...PHILLIPS_CLAY_EFFECTS),

  // Phillip's Clay: "[star] Boost: Resolve this card's 'When Revealed' ability." Modeled on Double Trouble (24017),
  // whose Boost repeats its When Revealed's effects, and Loki's Crown (21171) `boost(attachCard(self, ...))` for an
  // attachment that attaches itself from a Boost.
  "x.alicia-masters-est.13.boost": boost(...PHILLIPS_CLAY_EFFECTS),

  // Controlled: "Give to the Alicia Masters player. You may flip to alter-ego form. Choose: • Exhaust Alicia Masters →
  // remove Controlled from the game. • Discard each ally you control. If no ally was discarded this way, this card
  // gains surge. Discard this obligation." Modeled on Home by Dawn (05025): the shared obligation shape
  // (`packObligation`, which adds "Discard this obligation"), and its "if none was discarded, surge" as
  // `ifThen(exists(...), discard, surge())`; "each ally" is Sowing Discord's (40161) `each(YOUR_ALLIES)`.
  "x.alicia-masters-est.14b.obligation": packObligation("Alicia Masters", {
    label: "Discard each ally you control",
    effects: [ifThen(exists(YOUR_ALLIES), discard(each(YOUR_ALLIES)), surge())],
  }),
});
