/**
 * The Thing (by DesignHacker, Sealed; Hitch template): every ability of the pack, each modeled on the base-game card
 * named in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text
 * does not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (G1-G5, cited below).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * Every ability is scripted. Four of them use primitives added by game PR #1204 (mod SDK 1.4.0), so the pack needs that
 * SDK: Take That! (`attacksDealAdditionalDamageUntil`, #1182), Ever-Lovin' Blue-Eyed Thing (`on.healed`, #1165), Yancy
 * Street Gang (`dealDamage` `piercing` and its `toughDiscarded` result, #1167) and Pulling The Strings (`lowestBy`,
 * #1181; a tie is the first player's pick, RRG 1.8 "First Player", p. 19, settled for this pack and built by #1183).
 * The Guardian printing of the identity (`01c`/`01d`, #1186) keeps the main printing's abilities.
 */
import {
  aScheme,
  action,
  after,
  allowUnlabeledAttack,
  alterEgoAction,
  anAttackableEnemy,
  attack,
  attackAnEnemy,
  andThen,
  attacksDealAdditionalDamageUntil,
  attacksGainKeywords,
  canTakeStatus,
  cards,
  changeForm,
  chooseOne,
  chooseTarget,
  chosen,
  confuse,
  constant,
  dealDamage,
  dealDamageToChosenCost,
  definePackAbilities,
  draw,
  each,
  encounterCards,
  exhaustThis,
  exists,
  forcedResponse,
  FRIENDLY_CHARACTER,
  gets,
  giveTough,
  hasStatus,
  heroAction,
  heroResponse,
  highestStatAmong,
  ifThen,
  lowestBy,
  isHero,
  moveCards,
  not,
  on,
  oncePerRound,
  option,
  query,
  ready,
  removeStatus,
  response,
  revealCard,
  rule,
  selectCards,
  self,
  shuffleEncounterDeck,
  stun,
  surge,
  takeDamage,
  theVillain,
  thwart,
  varAtLeast,
  whenRevealed,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
} from "@mc/mod-sdk";

/** The nemesis minion Hulk (`x.the-thing-dh.13`), not the Hulk hero: an identity "Hulk" does not match it (G1). */
const HULK = query("minion", { name: "Hulk" });

/** "Discard a status card from him": one status card of the player's choice among those he has. */
const discardAStatusFromYourHero = chooseOne(
  option("Discard his stunned status card", { when: hasStatus(yourIdentity, "stunned") }, removeStatus(yourIdentity, "stunned", { count: 1 })),
  option("Discard his confused status card", { when: hasStatus(yourIdentity, "confused") }, removeStatus(yourIdentity, "confused", { count: 1 })),
  option("Discard a tough status card", { when: hasStatus(yourIdentity, "tough") }, removeStatus(yourIdentity, "tough", { count: 1 })),
);

/**
 * "Give The Thing a tough status card" / "confuse the villain" as one option of a "choose one": offered only if that
 * card can be placed (`canTakeStatus`: one of each type, RRG 1.8 "Status Cards", p. 41; none of confused for a
 * stalwart villain, "Stalwart", p. 40), because a player card's option that cannot be at least partially resolved
 * cannot be chosen (RRG 1.8 "Choose (Option)", p. 12). The check is the Scarlet Twins' (Synthezoid modular:
 * `exists(query("identity", { controller: "you", ...canTakeStatus(status) }))`), here as an option's `when`.
 */
const theThingCanTakeTough = exists(query("identity", { controller: "you", ...canTakeStatus("tough") }));
const theVillainCanBeConfused = exists(query("villain", canTakeStatus("confused")));
const giveTheThingToughOption = option(
  "Give The Thing a tough status card",
  { when: theThingCanTakeTough },
  giveTough(yourIdentity),
);

/** "Discard this obligation." (to the encounter discard pile; the shared obligation helper's own step) */
const discardThisObligation = moveCards(cards(self), "discard");

export default definePackAbilities({
  // =========================================================================
  // 01a The Thing (hero) / Ben Grimm (alter-ego)
  // =========================================================================

  // Give 'Er: "Action: Discard a tough status card from The Thing." Offered only while he has one (an ability that
  // would change nothing is not initiated, RRG 1.8 "Initiating Abilities", p. 24). The removal half of Regenerative
  // Healing (35012), `removeStatus` with a count of 1.
  "x.the-thing-dh.01a.give-er": action(
    { while: hasStatus(yourIdentity, "tough") },
    removeStatus(yourIdentity, "tough", { count: 1 }),
  ),

  // Take That!: "Response: After you discard a tough status card from The Thing, your attacks deal 1 additional damage
  // until the end of the phase." Also after a tough card is discarded to prevent damage, and it stacks (G3, RRG 1.8
  // "Tough"): `on.statusDiscarded` hears every route (Iron Will, Colossus 32004). The lasting bonus is the engine-only
  // example of game PR #1204 for this card (`engine-only.attacks-deal-additional-damage-until`, #1182): attacks by your
  // identity ("your attacks", not your allies') against an enemy, until the end of the phase; each response adds its
  // own rule, and they add up.
  "x.the-thing-dh.01a.take-that": response(
    on.statusDiscarded("tough", YOUR_IDENTITY),
    attacksDealAdditionalDamageUntil(1, { target: query("enemy"), attacker: YOUR_IDENTITY }, "endOfPhase"),
  ),

  // Ever-Lovin' Blue-Eyed Thing (01b side): "Response: After Ben Grimm heals 4 or more damage, give him a tough status
  // card." `on.healed` with `atLeast` (#1165, engine-only example `engine-only.healed`): the damage actually healed,
  // by a card's heal effect or a basic recovery. Not `byYou`: the printed text hears any healing on Ben Grimm.
  "x.the-thing-dh.01b.ever-lovin-blue-eyed-thing": response(
    after.healed(YOUR_IDENTITY, { atLeast: 4 }),
    giveTough(yourIdentity),
  ),

  // =========================================================================
  // 02 Human Torch (ally)
  // =========================================================================

  // "Response: After Human Torch enters play, choose one: Deal 1 damage to The Thing, then give The Thing a tough
  // status card. / Deal 3 damage to the villain." The first option needs The Thing in play: in alter-ego form there is
  // no The Thing (RRG 1.8 "Form", p. 21). Enters-play choice: Nick Fury (01085). The printed "then" is `andThen` (RRG
  // 1.8 "Then", p. 44): the tough card follows only once the damage has resolved. Damage a tough card prevents is still
  // dealt (RRG 1.8 "Prevent", p. 35), so with a tough card already there he swaps it for a new one; at 1 hit point the
  // damage defeats him and nothing follows.
  "x.the-thing-dh.02.human-torch-response": response(
    after.entersPlay("self"),
    chooseOne(
      option(
        "Deal 1 damage to The Thing, then give him a tough status card",
        { when: isHero() },
        dealDamage(1, yourIdentity),
        andThen(giveTough(yourIdentity)),
      ),
      option("Deal 3 damage to the villain", dealDamage(3, theVillain)),
    ),
  ),

  // =========================================================================
  // 03 Alicia Masters (support)
  // =========================================================================

  // "Alter-Ego Action: Exhaust Alicia Masters -> draw 2 cards." (Aunt May's shape, 01036, as an exhaust cost.)
  "x.the-thing-dh.03.alicia-masters-action": alterEgoAction({ cost: exhaustThis }, draw(2)),

  // =========================================================================
  // 04 Yancy Street Gang (support)
  // =========================================================================

  // "Action: Exhaust Yancy Street Gang -> deal 1 damage to a character. This damage gains piercing. If a tough status
  // card was discarded this way, ready Yancy Street Gang." The engine-only example of game PR #1204 for this card
  // (`engine-only.piercing-damage`, #1167): `dealDamage` `piercing` and its `<bind>.toughDiscarded` result. "A
  // character" is any character in play, friendly or enemy (RRG 1.8 "Character", p. 10).
  "x.the-thing-dh.04.yancy-street-gang-action": action(
    { cost: exhaustThis },
    chooseTarget("character", query("character")),
    dealDamage(1, chosen("character"), { piercing: true, bind: "hit" }),
    ifThen(varAtLeast("hit.toughDiscarded"), ready(self)),
  ),

  // =========================================================================
  // 05 Unstable Uniform (upgrade)
  // =========================================================================

  // "The Thing gets +1 DEF." (Armored Vest, 01064, on your hero.)
  "x.the-thing-dh.05.unstable-uniform-constant": constant(gets("def", 1, YOUR_HERO)),
  // "Hero Response: After you defend against an attack, draw a card." (`after.defends`, your hero as the defender.)
  "x.the-thing-dh.05.unstable-uniform-response": heroResponse(after.defends(YOUR_HERO), draw(1)),

  // =========================================================================
  // 06 Rock 'Em (event)
  // =========================================================================

  // "Hero Action (thwart): Remove 4 threat from a scheme. If this removes the last threat on that scheme, give The
  // Thing a tough status card or confuse the villain." Clear the Area (04049): judged by the removal itself
  // (`removedLastThreat`), so a scheme already at 0, a partial removal or a confused hero gives nothing, while a side
  // scheme the thwart defeats, or one that gets threat back before this reads it, still counts (ruling October 10,
  // 2025, The Search for Spiral). Each option is offered only if its status card can be placed
  // (`giveTheThingToughOption`, `theVillainCanBeConfused`); with neither, the threat is still removed and the choice is
  // skipped.
  "x.the-thing-dh.06.rock-em-action": heroAction(
    { label: "thwart" },
    aScheme("scheme"),
    thwart(4, chosen("scheme"), { bind: "cleared" }),
    ifThen(
      varAtLeast("cleared.removedLastThreat"),
      chooseOne(
        giveTheThingToughOption,
        option("Confuse the villain", { when: theVillainCanBeConfused }, confuse(theVillain)),
      ),
    ),
  ),

  // =========================================================================
  // 07 True Grit (upgrade)
  // =========================================================================

  // "Hero Action: Deal 2 damage to The Thing -> ready your hero and discard a status card from him. (Max once per
  // round.)" "(Max once per round.)" is the official "(Limit once per round.)" (G4). The damage is a cost dealt by
  // this card (Rogue's `dealDamageToChosenCost`, 48012), your hero the only card it can name.
  "x.the-thing-dh.07.true-grit-action": heroAction(
    { cost: dealDamageToChosenCost(YOUR_HERO, 2), limit: oncePerRound },
    ready(yourIdentity),
    discardAStatusFromYourHero,
  ),

  // =========================================================================
  // 08 Toughen Up (event)
  // =========================================================================

  // "Response: After you take any amount of damage, give your identity a tough status card." Damage your identity
  // took, after it was dealt (`after.damage` with `taken`, Sword-Gun-Arm's shape in yondu-dh).
  "x.the-thing-dh.08.toughen-up-response": response(
    after.damage(YOUR_IDENTITY, { taken: true }),
    giveTough(yourIdentity),
  ),

  // =========================================================================
  // 09 Sock 'Em (event)
  // =========================================================================

  // "Hero Action (attack): Deal 4 damage to an enemy. If that enemy is defeated by this attack, give The Thing a tough
  // status card or draw a card." Berserker Barrage (35008): the attack's `defeated` result. The tough card is offered
  // only if The Thing can take one (`giveTheThingToughOption`); drawing is always offered.
  "x.the-thing-dh.09.sock-em-action": heroAction(
    { label: "attack" },
    anAttackableEnemy("enemy"),
    attack(4, chosen("enemy"), { bind: "hit" }),
    ifThen(
      varAtLeast("hit.defeated"),
      chooseOne(
        giveTheThingToughOption,
        option("Draw a card", draw(1)),
      ),
    ),
  ),

  // =========================================================================
  // 10 It's Clobberin' Time! (event)
  // =========================================================================

  // "Hero Action: Make the following 2 attacks: Deal 4 damage to an enemy. / Deal 4 damage to an enemy." Slice and
  // Dice (35009): two attacks in order, each choosing its own enemy.
  "x.the-thing-dh.10.its-clobberin-time-action": allowUnlabeledAttack(
    heroAction(attackAnEnemy(4, { slot: "enemy1" }), attackAnEnemy(4, { slot: "enemy2" })),
    {
      citation:
        'Printed "Make the following 2 attacks"; FAQ "Dance of Death (#4)" (RRG 1.8 p. 59): each damage-dealing effect is an individual attack.',
    },
  ),

  // =========================================================================
  // 11 Puppet Master (minion, nemesis)
  // =========================================================================

  // "Puppet Master cannot be attacked while Hulk is in play." A.I.M. Scientist (50083): the `cannotAttack` rule on
  // itself with a `while`. "Hulk" is his nemesis minion (G1).
  "x.the-thing-dh.11.puppet-master-constant": constant(
    rule({ kind: "cannotAttack", target: { self: true }, while: exists(HULK) }),
  ),
  // "Forced Response: After Puppet Master is revealed, search the encounter deck for Hulk and reveal him." (G2: put
  // into play rather than revealed, he does not search.) The search and reveal is A.I.M. Soldier's (50084), then the
  // deck is shuffled (RRG 1.8 "Search", p. 39). Heard after every step of his reveal (`on.youRevealEncounterCard`,
  // Venom 27190; RRG 1.8 "Reveal", p. 38): `after.encounterCardRevealed` is the reveal's interrupt event, which has
  // no response window, so it never fired.
  "x.the-thing-dh.11.puppet-master-forced-response": forcedResponse(
    on.youRevealEncounterCard({ self: true }),
    selectCards("hulk", encounterCards(["deck"], HULK)),
    revealCard(chosen("hulk")),
    shuffleEncounterDeck(),
  ),

  // =========================================================================
  // 12 Pulling The Strings (side scheme, nemesis)
  // =========================================================================

  // "The minion in play with the lowest SCH gets +1 ATK and +1 SCH." The engine-only example of game PR #1204 for this
  // card (`engine-only.ranked-by`, #1181): `lowestBy`, ranked without this card's own bonus, both modifiers on the same
  // minion. Ties: the first player picks one, and it may stay picked while still tied (RRG 1.8 "First Player", p. 19;
  // rules expert, 2026-12-04; FFG ruling March 16, 2025; engine #1183).
  "x.the-thing-dh.12.pulling-the-strings-constant": constant(
    gets("atk", 1, lowestBy(query("minion"), "sch")),
    gets("sch", 1, lowestBy(query("minion"), "sch")),
  ),

  // =========================================================================
  // 13 Hulk (minion, nemesis)
  // =========================================================================

  // Guard is data. "[star] Hulk's attacks gain piercing and overkill." The star marks his 3-star ATK, not a boost
  // (G5): a constant. Stolen Sai (60035) shape with the attacker himself.
  "x.the-thing-dh.13.hulk-constant": constant(attacksGainKeywords(["piercing", "overkill"], { attacker: { self: true } })),

  // =========================================================================
  // 14 Friendly Fire (treachery, nemesis)
  // =========================================================================

  // "When Revealed: You take X damage, where X is the ATK of the friendly character with the highest ATK. If your
  // identity is the only friendly character in play, this card gains surge." (`highestStatAmong`, Purple Man 61031.)
  // Friendly characters are every player's identity and ally (RRG 1.8 "Friendly", p. 21).
  "x.the-thing-dh.14.when-revealed": whenRevealed(
    takeDamage(highestStatAmong(["atk"], each(FRIENDLY_CHARACTER))),
    ifThen(not(exists({ ...FRIENDLY_CHARACTER, excluding: yourIdentity })), surge()),
  ),

  // =========================================================================
  // 15b Annual Shedding (obligation)
  // =========================================================================

  // "Give to the Ben Grimm player. Flip to alter-ego form. Choose one: Discard a tough status card from Ben Grimm ->
  // discard this obligation. / Stun or confuse Ben Grimm -> discard this obligation." Not the shared obligation shape
  // (the flip is forced and there is no remove-from-game option): Struggle for Control (20023) builds its own choice.
  // After the flip he is Ben Grimm, so the tough card is his own.
  "x.the-thing-dh.15b.obligation": whenRevealed(
    changeForm(you, "alterEgo"),
    chooseOne(
      option(
        "Discard a tough status card from Ben Grimm",
        { when: hasStatus(yourIdentity, "tough") },
        removeStatus(yourIdentity, "tough", { count: 1 }),
        discardThisObligation,
      ),
      option("Stun Ben Grimm", stun(yourIdentity), discardThisObligation),
      option("Confuse Ben Grimm", confuse(yourIdentity), discardThisObligation),
    ),
  ),
});
