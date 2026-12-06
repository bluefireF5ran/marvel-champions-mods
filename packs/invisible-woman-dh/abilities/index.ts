/**
 * Invisible Woman (by DesignHacker; Hitch template): every ability of the pack, each modeled on the base-game card named
 * in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text does
 * not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (W1-W6, cited below).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * Two hero forms (W2): the identity is three-sided like Ant-Man (12001a/b/c): `01a` Invisible hero form (trait
 * Invisible), `01b` Sue Storm (alter-ego), `01c` Psionic hero form (trait Psionic), as `additionalHeroForms`. "If you are
 * in Invisible/Psionic hero form" reads the identity's current traits (`youHaveTrait`), as Ant-Man's kit does. "Play
 * only if you are in [X] hero form" is card data (`playRestrictions`), as Giant Stomp (12003).
 *
 * Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR #1204): Forceful (10) uses its chosen-size status
 * cost (`discardStatusesCost`, #1172) and Spectral Shift (12) its "if you changed form" bind (`changeForm` `bind`, #1173).
 * Tests: `tests/abilities.test.mjs` (one `abilityTest` or more for each ability).
 */
import {
  action,
  after,
  allOf,
  ANY_NUMBER,
  canTakeStatus,
  discardStatusesCost,
  FRIENDLY_CHARACTER,
  scaled,
  theVillain,
  varAtLeast,
  atEndOfActivation,
  blankTextBoxUntil,
  eventSource,
  playersWhere,
  rule,
  selectCards,
  thatPlayer,
  alterEgoAction,
  anAttackableEnemy,
  attack,
  attacksGainKeywords,
  boost,
  cards,
  changeForm,
  changeToOtherHeroForm,
  chooseOne,
  chooseOptions,
  chooseTarget,
  chosen,
  confuse,
  constant,
  dealDamage,
  dealIndirectDamage,
  definePackAbilities,
  discardEncounterCards,
  discardFromHand,
  discardFromHandCost,
  discardThis,
  draw,
  each,
  encounterCards,
  exhaust,
  exhaustThis,
  exists,
  forcedResponse,
  gainsTrait,
  gainTraitUntil,
  generatesAmount,
  gets,
  giveTough,
  handCountOf,
  heroAction,
  heroResponse,
  ifElse,
  ifThen,
  inForm,
  interrupt,
  lookAt,
  modifyStat,
  moveCards,
  not,
  on,
  oncePerRound,
  option,
  payingFor,
  placeThreat,
  query,
  ready,
  removeThreat,
  resource,
  response,
  revealCard,
  self,
  spend,
  starIconsOn,
  statOf,
  stun,
  surge,
  theMainScheme,
  titled,
  valueAtLeast,
  varOf,
  when,
  whenRevealed,
  you,
  YOUR_HERO,
  youHaveTrait,
  yourIdentity,
  zone,
  zoneCountOf,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const INVISIBLE = trait("Invisible");
const PSIONIC = trait("Psionic");
const AERIAL = trait("Aerial");
const TECH = trait("Tech");

/** The Psycho-Man nemesis set: "Invisible Woman Nemesis cards". */
const NEMESIS_SET = "invisible-woman-dh-nemesis";

/** "If you cannot, this card gains surge" (Goblin Glider, 02033): the engine's `isAttached`, no SDK wrapper yet. */
type Predicate = Parameters<typeof ifThen>[0];
const isAttached = (of: typeof self): Predicate => ({ kind: "isAttached", of }) as Predicate;
const attachOrSurge = () => whenRevealed(ifThen(not(isAttached(self)), surge()));

export default definePackAbilities({
  // =========================================================================
  // 01a Invisible Woman (Invisible hero) / 01b Sue Storm / 01c Invisible Woman (Psionic hero)
  // =========================================================================

  // Boo!: "Forced Response: After you attack an enemy, change to your other hero form." Jarnbjorn (06019) for "after
  // your hero attacks an enemy"; Resize (12005) for the hero-to-hero change, which is a card ability and so does not use
  // her one voluntary form change (W2; Ant-Man insert).
  "x.invisible-woman-dh.01a.boo": forcedResponse(
    after.attacks(YOUR_HERO, { target: query("enemy") }),
    changeToOtherHeroForm(),
  ),

  // Great Minds: "Resource: Exhaust Sue Storm → generate a [mental] resource ([mental] [mental] resources instead if
  // Reed Richards is in play). If you paid for a Tech card using resources from this ability, ready Sue Storm. (Limit
  // once per round.)" Scientist (01001b) for the limit; the amount as Hulkling's (`ifElse` in `generatesAmount`).
  // "Reed Richards" is read as Mister Fantastic's pack reads its reciprocal "Sue Storm" (`x.mister-fantastic-dh.01b`,
  // M1): `titled`, the character showing that title, whoever controls it: the Mister Fantastic ally (subtitle Reed
  // Richards; RRG 1.8 "Subtitle", p. 41: an alias the character uses) or a Mister Fantastic identity in alter-ego form.
  // Not that identity in hero form: a card that names an alter-ego by title names only that side (RRG 1.8 "Identity",
  // p. 23), and the facedown side is out of play. The ally's subtitle is stored in title case, as titles match exactly.
  // (abilityTest "01b Great Minds: p2's Mister Fantastic identity ... (fixture pack)" seats that identity in each form.)
  "x.invisible-woman-dh.01b.great-minds": resource(
    generatesAmount("mental", ifElse(exists(titled("Reed Richards")), 2, 1)),
    { cost: exhaustThis, limit: oncePerRound },
    ifThen(payingFor(query([], { trait: TECH })), ready(yourIdentity)),
  ),

  // Invisible Barrier: "Interrupt: When an enemy with 2 ATK or more initiates an attack against you, deal 1 damage to
  // that enemy." Nova (05012): the attacking enemy is the event's source.
  "x.invisible-woman-dh.01c.invisible-barrier": interrupt(
    when.enemyAttacks(query("enemy"), { againstYou: true }),
    { while: valueAtLeast(statOf(eventSource, "atk"), 2) },
    dealDamage(1, eventSource),
  ),

  // =========================================================================
  // 02 Mister Fantastic (ally)
  // =========================================================================

  // "Response: After Mister Fantastic enters play, remove 1 threat from each scheme or add the top card of your discard
  // pile to your hand." Quasar (21047) for the threat; Domino (next_evol) for the top of the discard pile. The discard
  // option needs a card in the discard pile (RRG 1.8 "Choose (Option)", p. 12: an option that cannot be at least
  // partially resolved cannot be chosen), read as Wonder Fans (`wonder_man` 58007) does, `zoneCountOf("discard")`.
  "x.invisible-woman-dh.02.mister-fantastic-response": response(
    on.entersPlay("self"),
    chooseOne(
      option("Remove 1 threat from each scheme", removeThreat(1, each(query("scheme")))),
      option(
        "Add the top card of your discard pile to your hand",
        { when: valueAtLeast(zoneCountOf("discard", you), 1) },
        moveCards(zone("discard", you, { top: 1 }), "hand"),
      ),
    ),
  ),

  // =========================================================================
  // 03 Central City Estate (support)
  // =========================================================================

  // "You get +1 REC." (Avengers Mansion-style stat line on your identity.)
  "x.invisible-woman-dh.03.central-city-estate-constant": constant(gets("rec", 1, { controller: "you", categories: ["identity"] })),
  // "Alter-Ego Action: Exhaust Central City Estate → ready Sue Storm."
  "x.invisible-woman-dh.03.central-city-estate-action": alterEgoAction({ cost: exhaustThis }, ready(yourIdentity)),

  // =========================================================================
  // 04 Unstable Uniform (upgrade)
  // =========================================================================

  // "Invisible Woman gets +1 DEF." (Armored Vest, 01064.)
  "x.invisible-woman-dh.04.unstable-uniform-constant": constant(gets("def", 1, YOUR_HERO)),
  // "Hero Response: After you change to Invisible hero form, you get +1 THW until the end of this turn." / "... Psionic
  // hero form, ... +1 ATK ...". Giant Strength (12009): the new form is the trigger's `while`.
  "x.invisible-woman-dh.04.unstable-uniform-response": heroResponse(
    on.youChangeForm(),
    { while: youHaveTrait(INVISIBLE) },
    modifyStat("thw", 1, yourIdentity, "endOfTurn"),
  ),
  "x.invisible-woman-dh.04.unstable-uniform-response-2": heroResponse(
    on.youChangeForm(),
    { while: youHaveTrait(PSIONIC) },
    modifyStat("atk", 1, yourIdentity, "endOfTurn"),
  ),

  // =========================================================================
  // 05 Flying Disk (upgrade)
  // =========================================================================

  // "If you are in Psionic hero form, you gain the Aerial trait and your attacks gain ranged." Cosmic Flight (01017)
  // and Fukiya Ninja (65031), each under the form condition.
  "x.invisible-woman-dh.05.flying-disk-constant": constant(
    gainsTrait(AERIAL, YOUR_HERO, { while: youHaveTrait(PSIONIC) }),
    attacksGainKeywords(["ranged"], { attacker: YOUR_HERO, while: youHaveTrait(PSIONIC) }),
  ),
  // "Hero Action: Discard Flying Disk → deal 4 damage to an enemy." Not an attack (no label).
  "x.invisible-woman-dh.05.flying-disk-action": heroAction(
    { cost: discardThis },
    chooseTarget("enemy", query("enemy")),
    dealDamage(4, chosen("enemy")),
  ),

  // =========================================================================
  // 06 Vanishing Act (upgrade)
  // =========================================================================

  // "Hero Action: If you are in Invisible hero form, exhaust Vanishing Act and spend [mental] [energy] resources →
  // confuse an enemy." Wrist Gauntlets (12010): the form check before the cost.
  "x.invisible-woman-dh.06.vanishing-act-action": heroAction(
    { cost: [exhaustThis, spend({ mental: 1, energy: 1 })], while: youHaveTrait(INVISIBLE) },
    chooseTarget("enemy", query("enemy")),
    confuse(chosen("enemy")),
  ),

  // =========================================================================
  // 07 Force Shields (upgrade)
  // =========================================================================

  // "Hero Action: If you are in Psionic hero form, exhaust Force Shields and discard X cards with a printed [physical]
  // resource → give X friendly characters a tough status card." Shield Toss (03006): the hand discard is the cost and
  // binds X (`discardFromHandCost` with a max, 1 to any number; RRG 1.8 "Cost", p. 14, X at least 1). The characters
  // are X different friendly characters, any player's identity or ally (`FRIENDLY_CHARACTER`; Quin's ruling,
  // 2026-12-04), each one that can still take a tough card (RRG 1.8 "Target", p. 42: a target must be one the ability
  // can affect; `canTakeStatus`, Deadly Contraptions, shadowland). With fewer such characters than X, every one of them
  // gets one (the rest of X is lost).
  "x.invisible-woman-dh.07.force-shields-action": heroAction(
    {
      cost: [exhaustThis, discardFromHandCost(1, ANY_NUMBER, "shields", query([], { printedResource: "physical" }))],
      while: youHaveTrait(PSIONIC),
    },
    chooseTarget("friends", { ...FRIENDLY_CHARACTER, ...canTakeStatus("tough") }, { count: varOf("shields") }),
    giveTough(chosen("friends")),
  ),

  // =========================================================================
  // 08 Incognito (event; play only in Invisible hero form: data)
  // =========================================================================

  // "Hero Action: Look at the top 4 cards of the encounter deck. For each star icon looked at this way, draw 1 card."
  // The ★ of a boost ability (W4, the author 2026-11-25), `starIconsOn`; nothing moves (RRG 1.8 "Look", p. 27).
  "x.invisible-woman-dh.08.incognito-action": heroAction(
    lookAt(encounterCards(["deck"], undefined, 4), { bind: "seen" }),
    draw(starIconsOn(chosen("seen"))),
  ),

  // =========================================================================
  // 09 Infiltrate (event; play only in Invisible hero form: data)
  // =========================================================================

  // "Hero Action (thwart): Remove up to 4 threat from a scheme or remove up to 2 threat from each scheme." Hive Mind
  // (12004) for the thwart event.
  "x.invisible-woman-dh.09.infiltrate-action": heroAction(
    { label: "thwart" },
    chooseOne(
      option(
        "Remove up to 4 threat from a scheme",
        chooseTarget("scheme", query("scheme")),
        removeThreat(4, chosen("scheme")),
      ),
      option("Remove up to 2 threat from each scheme", removeThreat(2, each(query("scheme")))),
    ),
  ),

  // =========================================================================
  // 10 Forceful (event; play only in Psionic hero form: data)
  // =========================================================================

  // "Hero Action (attack): Discard any number of tough status cards from characters you control → deal 3 damage to the
  // villain for each tough status card discarded this way." `discardStatusesCost` (game PR #1204, #1172; its
  // engine-only example `engine-only.discard-statuses` is this card): at least one (RRG 1.8 "Cost", p. 14), one card
  // from each chosen identity or ally of yours. One attack of 3 per card, as Repulsor Blast (01031).
  "x.invisible-woman-dh.10.forceful-action": heroAction(
    { label: "attack", cost: discardStatusesCost("tough", query(["identity", "ally"], { controller: "you" }), { bind: "n" }) },
    attack(scaled(varOf("n"), { times: 3 }), theVillain),
  ),

  // =========================================================================
  // 11 Psionic Fields (event; play only in Psionic hero form: data)
  // =========================================================================

  // "Hero Action (attack): Choose 2 of the following (you may choose the same option twice): Deal 4 damage to an enemy.
  // / Stun an enemy." Choosing two options is `chooseOptions(2, ..., { allowRepeat: true })`, as See No Evil, Hear No
  // Evil (60055, the same "Choose 2 of the following (you may choose the same option twice)" on an "(attack)" event)
  // and Double Time (14004): the player picks both options together, in order, and they resolve in the order picked
  // (engine `executeChooseSeveral`), so a stun may come before the damage or after it (PR #93 review, 4805049868). The
  // whole card is one attack, as Fists of Fury (64004): an "(attack)" ability with no `attack` instruction is a
  // label-only attack, and every `dealDamage` it makes to an enemy is that attack's damage (#1204
  // `resolve/attack-ability.ts`; RRG 1.8 "Attack (Player Ability Type)", p. 10; owner ruling Q47): each enemy hit is
  // attacked once, retaliates once after the ability's last instruction, and the attack's keywords (Flying Disk's
  // ranged) reach every instance. Each damage enemy is picked as an attack's target is (`anAttackableEnemy`, guard
  // checked each time, owner ruling Q49). Each stun enemy is one that can take a stunned card (RRG 1.8 "Target",
  // p. 42, and "Status Cards", p. 40: one of each type at a time; `canTakeStatus("stunned")` as Siryn, 42012, and
  // Force Shields above): an enemy already stunned is no target, nor is the first stun's enemy for the second (PR #93
  // review, 4802299535). (Before: `repeatTimes(2, chooseOne(...))` made two attacks, then three fixed combinations
  // resolved damage first.)
  "x.invisible-woman-dh.11.psionic-fields-action": heroAction(
    { label: "attack" },
    chooseOptions(
      2,
      [
        option("Deal 4 damage to an enemy", anAttackableEnemy("enemy"), dealDamage(4, chosen("enemy"))),
        option(
          "Stun an enemy",
          chooseTarget("stunned", query("enemy", canTakeStatus("stunned"))),
          stun(chosen("stunned")),
        ),
      ],
      { allowRepeat: true },
    ),
  ),

  // =========================================================================
  // 12 Spectral Shift (event)
  // =========================================================================

  // "Action: Change your form. Then, if you changed to: Invisible hero form - Draw 2 cards. Psionic hero form - Draw 1
  // card." `changeForm` with `bind` (game PR #1204, #1173; engine-only example `engine-only.change-form-if-changed`):
  // the player picks any other face (a three-sided identity, as Ant-Man 12001), `shift.changed` is 0 when nothing
  // changed (Emotional Masterplan, 14), and the face is read after the change. A card ability's change does not use the
  // voluntary one (W2).
  "x.invisible-woman-dh.12.spectral-shift-action": action(
    changeForm(you, undefined, { bind: "shift" }),
    ifThen(allOf(varAtLeast("shift.changed"), youHaveTrait(INVISIBLE)), draw(2)),
    ifThen(allOf(varAtLeast("shift.changed"), youHaveTrait(PSIONIC)), draw(1)),
  ),

  // =========================================================================
  // 13 Psycho-Man (minion, nemesis)
  // =========================================================================

  // "Forced Response: After Psycho-Man activates, discard 4 cards from the encounter deck. If any Invisible Woman
  // Nemesis cards were discarded this way, reveal them instead." Bo Staff Ninja (65030): discard, then reveal the
  // matching cards discarded this way. His stats come from the attachments (W6).
  "x.invisible-woman-dh.13.psycho-man-forced-response": forcedResponse(
    after.enemyActivates("self"),
    discardEncounterCards(4, { bind: "milled" }),
    selectCards("nemesis", cards(chosen("milled"), query([], { inEncounterSet: NEMESIS_SET }))),
    revealCard(chosen("nemesis")),
  ),

  // =========================================================================
  // 14 Emotional Masterplan (side scheme, nemesis)
  // =========================================================================

  // "Heroes cannot change form." All Tied Up (02048)'s `cannotChangeForm`, for each player in hero form: a player in
  // alter-ego form may still flip to hero form, and is then locked (rules expert, 2026-12-04: RRG 1.8 "Identity",
  // p. 24, a "hero" is an identity with its hero side faceup, as Shocker's "each hero"). The players are read live
  // (`playersWhere`, X-Mansion 32049).
  "x.invisible-woman-dh.14.emotional-masterplan-constant": constant(
    rule({ kind: "cannotChangeForm", player: playersWhere(inForm("hero", thatPlayer)) }),
  ),
  // "Action: Discard 2 cards from your hand → treat the printed text box of this card as if it were blank until the end
  // of your turn." `blankTextBoxUntil` (Pestilence, 45083): blank for every player, the card names none (rules expert,
  // 2026-12-04; FFG ruling Aug 2023 on Technovirus Purge).
  "x.invisible-woman-dh.14.emotional-masterplan-action": action(
    { cost: discardFromHandCost(2) },
    blankTextBoxUntil(self, "endOfTurn"),
  ),

  // =========================================================================
  // 15 Microversal Maneuvers / 16 Titanic Terror (attachments, nemesis)
  // =========================================================================

  // "Attach to Psycho-Man (data). If you cannot, this card gains surge." Goblin Glider (02033).
  "x.invisible-woman-dh.15.microversal-maneuvers-constant": attachOrSurge(),
  // "Forced Response: After Psycho-Man schemes against you, take 1 indirect damage." Wrecker (twc) for the host's
  // scheme; "against you" as Black Widow (`aos` 50148, `playerIs: "controller"`): a minion's scheme is always against
  // the player it is engaged with, and "you" is that player (Asp, 62032).
  "x.invisible-woman-dh.15.microversal-maneuvers-forced-response": forcedResponse(
    { ...after.enemySchemes("host"), playerIs: "controller" },
    dealIndirectDamage(you, 1),
  ),
  // "[star] Boost: Reveal this card." (Ninja Swarm 65035.)
  "x.invisible-woman-dh.15.boost": boost(atEndOfActivation(revealCard(self))),

  "x.invisible-woman-dh.16.titanic-terror-constant": attachOrSurge(),
  // "Forced Response: After Psycho-Man attacks, place 1 threat on the main scheme."
  "x.invisible-woman-dh.16.titanic-terror-forced-response": forcedResponse(
    after.enemyAttacks("host"),
    placeThreat(1, theMainScheme),
  ),
  "x.invisible-woman-dh.16.boost": boost(atEndOfActivation(revealCard(self))),

  // =========================================================================
  // 17 End Of The Line (treachery, nemesis)
  // =========================================================================

  // "When Revealed: Discard the top 8 cards from the encounter deck. If Microversal Maneuvers or Titanic Terror are
  // discarded this way, reveal them." Bo Staff Ninja (65030).
  "x.invisible-woman-dh.17.when-revealed": whenRevealed(
    discardEncounterCards(8, { bind: "milled" }),
    selectCards("tiny", cards(chosen("milled"), query([], { name: "Microversal Maneuvers" }))),
    revealCard(chosen("tiny")),
    selectCards("giant", cards(chosen("milled"), query([], { name: "Titanic Terror" }))),
    revealCard(chosen("giant")),
  ),

  // =========================================================================
  // 18b Family Time (obligation)
  // =========================================================================

  // "Give to the Sue Storm player. You may flip to alter-ego form. Choose: • Exhaust Sue Storm → remove Family Time from
  // the game. • Discard a card from your hand → discard this obligation." The base game's obligation shape (core
  // `obligation`), with the second option's discard as its cost (only with a card in hand).
  "x.invisible-woman-dh.18b.obligation": whenRevealed(
    chooseOne(
      option("Flip to alter-ego form", { when: inForm("hero") }, changeForm(you, "alterEgo")),
      option("Stay in hero form", { when: inForm("hero") }),
    ),
    chooseOne(
      option(
        "Exhaust Sue Storm → remove Family Time from the game",
        { when: exists(query("alterEgo", { controller: "you", exhausted: false })) },
        exhaust(yourIdentity),
        moveCards(cards(self), "removedFromGame"),
      ),
      option(
        "Discard a card from your hand → discard this obligation",
        { when: valueAtLeast(handCountOf(you), 1) },
        discardFromHand(1, you),
        moveCards(cards(self), "discard"),
      ),
    ),
  ),
});
