/**
 * Silver Surfer (by DesignHacker; Hitch template): every ability of the pack, each modeled on the base-game card named
 * in its comment. The pack's printed text is the authority, then the RRG (v1.8) and FFG rulings for what the text does
 * not override. Our rules review is the handoff's `_handoff/RULINGS_REVIEW.md` (S1-S4, cited below).
 *
 * Ability ids are `<card code>.<slug>`.
 *
 * "Silver Surfer" on a card is the hero face of the identity (`01a`), so a constant that names him applies only in hero
 * form (`isHero()`), as Drax's Other Knife (19009) does.
 *
 * Every ability is scripted. The pack needs mod SDK 1.4.0 (game PR quincarter/marvel-champions-digital-game#1204): The
 * Silver Surfboard's discard interrupt uses `on.playerCardDiscardedFromPlay({ by: "you" })` (#1176) and Silver Up reads
 * whether its flip happened through `changeForm`'s `bind` (#1173).
 */
import {
  after,
  chooseTarget,
  chosen,
  gainTraitUntil,
  attackAnEnemy,
  attacksGainKeywords,
  cards,
  changeForm,
  chooseCards,
  chooseOne,
  chooseOptions,
  constant,
  countOf,
  damageAnEnemy,
  dealDamageCost,
  definePackAbilities,
  discard,
  discardThis,
  divide,
  draw,
  each,
  engage,
  exhaust,
  exhaustThis,
  exists,
  find,
  findCard,
  forcedResponse,
  FRIENDLY_CHARACTER,
  gainsKeyword,
  gets,
  heroAction,
  heroInterrupt,
  ifThen,
  inForm,
  instead,
  interrupt,
  isHero,
  modifyAttack,
  modifyStat,
  moveCards,
  on,
  option,
  partOf,
  placeThreat,
  query,
  ready,
  refMatches,
  removeThreat,
  response,
  rule,
  scaled,
  self,
  shuffleDeck,
  spendX,
  takeDamageCost,
  varOf,
  when,
  whenDefeated,
  whenRevealed,
  you,
  YOUR_HERO,
  YOUR_IDENTITY,
  yourIdentity,
  zone,
  action,
  addCounters,
  alterEgoAction,
  varAtLeast,
} from "@mc/mod-sdk";

// The content package's `trait()` is not part of the SDK; a trait is its upper-cased name (night-thrasher-dh).
type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
const trait = (name: string): Trait => name.toUpperCase() as Trait;
const COSMIC = trait("Cosmic");

/** "The Silver Surfboard" (03), the upgrade you control. */
const SURFBOARD = query("upgrade", { name: "The Silver Surfboard", controller: "you" });
/** "Discard The Silver Surfboard →" inside a "choose one": offered only while you control it. */
const discardSurfboard = discard(each(SURFBOARD));

/**
 * "Galactus" on the nemesis cards is Silver Surfer's nemesis minion (11): RRG 1.8 "Referential Ability" (p. 36), as
 * Echo's nemesis set reads "Kingpin" (`fne` 60062, any character with that title). The Galactus villain (Doomsday) and
 * this minion are never in play together: the unique minion is discarded when revealed there (RULINGS_REVIEW batch
 * note), so its When Revealed never brings The World Eater in.
 */
const GALACTUS = query("character", { name: "Galactus" });
const WORLD_EATER = query("minion", { name: "The World Eater" });
/** "Dawn Greenwood" (02), your ally, wherever a find reaches. */
const DAWN = query("ally", { name: "Dawn Greenwood" });

export default definePackAbilities({
  // =========================================================================
  // 01a Silver Surfer (hero) / 01b Norrin Radd (alter-ego)
  // =========================================================================

  // Compunction: "Forced Response: After Silver Surfer makes a basic attack, change your form." Modeled on DWI Theet
  // Mastery (19010): "After Drax makes a basic attack" is `after.attacks(YOUR_IDENTITY, { basic: true })`; the change
  // is a card ability's, as Spider-Man (Miles Morales)'s Double Life (27032) `changeForm()`, so it does not use the
  // once-per-turn voluntary change. Rage of Retribution (05) can replace it (S4).
  "x.silver-surfer-dh.01a.compunction": forcedResponse(after.attacks(YOUR_IDENTITY, { basic: true }), changeForm()),

  // Toomie!: "Action: Exhaust Norrin Radd → search your deck and discard pile for The Silver Surfboard upgrade and add
  // it to your hand. Shuffle your deck." Modeled on 616 Hickory Branch Lane (26004): exhaust → search deck and discard,
  // up to one found, to hand, shuffle. Exhausting the identity itself is `exhaustThis` on its face, as Invisible Woman's
  // Great Minds (Sue Storm).
  "x.silver-surfer-dh.01b.toomie": action(
    { cost: exhaustThis },
    chooseCards("found", zone(["deck", "discard"], you, { filter: query("upgrade", { name: "The Silver Surfboard" }) }), {
      min: 0,
      max: 1,
    }),
    moveCards(cards(chosen("found")), "hand"),
    shuffleDeck(),
  ),

  // =========================================================================
  // 02 Dawn Greenwood (ally)
  // =========================================================================

  // "Interrupt: When Dawn Greenwood is defeated, deal 2 damage to your identity → return Dawn Greenwood to your hand."
  // Modeled on Red Dagger (05002): "When Red Dagger is defeated, [cost] → … return Red Dagger to your hand", a
  // replacement of the defeat (`instead`), so she goes to hand, not the discard pile. The cost is Energy Transfer's
  // (`dealDamageCost`) on your identity.
  "x.silver-surfer-dh.02.dawn-greenwood-interrupt": interrupt(
    when.defeated("self"),
    { cost: dealDamageCost(yourIdentity, 2) },
    instead(moveCards(cards(self), "hand")),
  ),

  // =========================================================================
  // 03 The Silver Surfboard (upgrade)
  // =========================================================================

  // "Hero Action: Exhaust The Silver Surfboard → ready Silver Surfer." Modeled on Stick-To-Itiveness (44030): "exhaust
  // this card → ready your hero".
  "x.silver-surfer-dh.03.the-silver-surfboard-action": heroAction({ cost: exhaustThis }, ready(yourIdentity)),

  // "Interrupt: When you discard The Silver Surfboard, deal 1 damage to Silver Surfer → draw a card." Precedent: the
  // engine-only example `engine-only.discarded-by-you` of game PR #1204 (#1176): `on.playerCardDiscardedFromPlay({ who:
  // "self", by: "you" })` hears it discarded by you, as a cost you pay (Cosmic Speed, Cosmic Strength, Silver Up), by a
  // player card effect you resolve, or by an encounter card's effect that has you discard an upgrade you control
  // (Caught Off Guard, Laser Strike, "I'll Take That", Jester's Yo-Yo: however it picks the card; RRG 1.8 "You, Your",
  // p. 49; #1204 `resolve/you-perform.ts`), never by another player's effect; heard while the card is still in
  // play. The cost is Energy Transfer's `dealDamageCost` (Dawn Greenwood above). "Silver Surfer" is the hero face
  // (header), so the cost can be paid only in hero form (`while: isHero()`); see the README's open question on Silver Up.
  "x.silver-surfer-dh.03.the-silver-surfboard-interrupt": interrupt(
    on.playerCardDiscardedFromPlay({ who: "self", by: "you" }),
    { cost: dealDamageCost(yourIdentity, 1), while: isHero() },
    draw(1),
  ),

  // =========================================================================
  // 04 Energy Manipulation (upgrade)
  // =========================================================================

  // "Action: Spend X [energy] resources → put X energy counters here." Modeled on Energy Channel (01018), same text.
  "x.silver-surfer-dh.04.energy-manipulation-action": action(
    { cost: spendX("energy", "x") },
    addCounters("energy", varOf("x")),
  ),
  // "Hero Action: Discard Energy Manipulation → draw 1 card (to a maximum of 5) for each energy counter here." Modeled
  // on Energy Channel (01018): the counters are read as the cost is paid (`self.counters.energy`), with its maximum.
  "x.silver-surfer-dh.04.energy-manipulation-action-2": heroAction(
    { cost: discardThis },
    draw(scaled(varOf("self.counters.energy"), { times: 1, max: 5 })),
  ),

  // =========================================================================
  // 05 Rage of Retribution (upgrade)
  // =========================================================================

  // "Silver Surfer gains retaliate 1." Modeled on Drax's Other Knife (19009): retaliate on your identity in hero form.
  "x.silver-surfer-dh.05.rage-of-retribution-constant": constant(
    gainsKeyword({ name: "retaliate", value: 1 }, YOUR_HERO, { while: isHero() }),
  ),
  // "Interrupt: When Silver Surfer would change form, discard Rage of Retribution → ready Silver Surfer instead."
  // Modeled on Magik (45030b, `on.youWouldChangeIdentityForm`, heard before the identity turns) and Red Dagger (05002,
  // `instead`). Only Silver Surfer changing form, so only a change to alter-ego form (rules expert, 2026-12-04: RRG 1.8
  // "Form", p. 21; S4): Norrin Radd flipping to hero form is not "Silver Surfer would change form". The change is
  // replaced and does not happen; Compunction's forced change is replaced this way (S4).
  "x.silver-surfer-dh.05.rage-of-retribution-interrupt": interrupt(
    on.youWouldChangeIdentityForm("alterEgo"),
    { cost: discardThis },
    instead(ready(yourIdentity)),
  ),

  // =========================================================================
  // 06 Cosmic Speed (event)
  // =========================================================================

  // "Hero Action (thwart): Choose one: • Remove 4 threat from a scheme. • Discard The Silver Surfboard → remove up to 3
  // threat from each scheme in play." Modeled on Infiltrate (invisible-woman-dh 09, after Hive Mind 12004) for the
  // thwart choice; the second option's cost is offered only while you control the Surfboard, as the base obligations'
  // "Exhaust [alter-ego] → …" options (Family Emergency 01175's `obligation` shape).
  "x.silver-surfer-dh.06.cosmic-speed-action": heroAction(
    { label: "thwart" },
    chooseOne(
      option("Remove 4 threat from a scheme", chooseTarget("scheme", query("scheme")), removeThreat(4, chosen("scheme"))),
      option(
        "Discard The Silver Surfboard → remove up to 3 threat from each scheme in play",
        { when: exists(SURFBOARD) },
        discardSurfboard,
        removeThreat(3, each(query("scheme"))),
      ),
    ),
  ),

  // =========================================================================
  // 07 Cosmic Strength (event)
  // =========================================================================

  // "Hero Interrupt: When you make a basic attack, choose one: • You get +7 ATK for that attack. • Discard The Silver
  // Surfboard → You get +9 ATK for that attack and it gains overkill." Modeled on Knife Leap (19005, "+5 ATK for that
  // attack. That attack gains overkill") and Sharp Claws (56005) for the choice inside the interrupt.
  "x.silver-surfer-dh.07.cosmic-strength-interrupt": heroInterrupt(
    when.attacks(YOUR_IDENTITY, { basic: true }),
    chooseOne(
      option("You get +7 ATK for that attack", modifyStat("atk", 7, yourIdentity, "endOfAttack")),
      option(
        "Discard The Silver Surfboard → +9 ATK for that attack and it gains overkill",
        { when: exists(SURFBOARD) },
        discardSurfboard,
        modifyStat("atk", 9, yourIdentity, "endOfAttack"),
        modifyAttack({ keywords: ["overkill"] }),
      ),
    ),
  ),

  // =========================================================================
  // 08 Cosmic Energy (event, cost X)
  // =========================================================================

  // "Hero Action (attack): Remove X threat divided among schemes as you choose and deal X damage to an enemy, where X
  // is the number of [energy] resources you paid for Cosmic Energy's cost." X is `paid.as.energy`, the [energy]
  // resources paid for this card (a wild counts when its player declares it [energy], RRG 1.8 "Wild Resource", p. 48;
  // overpaid resources do not count, "Cost", p. 13), as Sunspot (40016) reads "for each [energy] used to pay for him"
  // with `readsPaidTypes: { amountOf: "energy" }`. The division is Giant Help's (13003, `divide("threat", …)`); the
  // damage is the attack, Pot Shot's `attackAnEnemy` (28005).
  "x.silver-surfer-dh.08.cosmic-energy-action": heroAction(
    { label: "attack", readsPaidTypes: { amountOf: "energy" } },
    divide("threat", varOf("paid.as.energy"), query("scheme"), { chooser: you }),
    attackAnEnemy(varOf("paid.as.energy")),
  ),

  // =========================================================================
  // 09 Silver Up (event)
  // =========================================================================

  // "When you play this card, you may discard The Silver Surfboard, then choose two instead." The second paragraph
  // changes how the Alter-Ego Action below resolves, so it is scripted there.
  "x.silver-surfer-dh.09.silver-up-constant": partOf("x.silver-surfer-dh.09.silver-up-action"),
  // "Alter-Ego Action: Flip to Silver Surfer, then choose one: draw 2 cards, deal 4 damage to an enemy, or ready Silver
  // Surfer." Modeled on Armor Up (32010, `changeForm(you, "hero")`) and Double Time (14004, `chooseOptions` for "choose
  // two"; two different options, since an official card says so when the same option may be chosen twice). The
  // Surfboard is discarded as the card is played, before the flip, and only while you control it. "Then" (RRG 1.8
  // "Then", p. 44): the choice resolves only if the flip happened, read with `changeForm`'s `bind` and `<bind>.changed`
  // (game PR #1204, #1173, the engine-only example `engine-only.change-form-if-changed`, Spectral Shift).
  // The optional discard is part of the effect, not a cost or a play-time election in the `cardBeingPlayed` window
  // (review 4806039845): the sentence has no "→" and is not "As an additional cost to play" (RRG 1.8 "Cost", p. 13), so
  // it is the card's ability, which an effect that cancels the event (Counterspell 09030, `cancelIt()`) stops before
  // anything resolves: the Surfboard stays in play (RRG 1.8 "Cancel", p. 11). No scripted base card in the game's pool
  // (packages/cards/src) has this wording, and no FFG ruling in the game's rulings docs addresses it.
  "x.silver-surfer-dh.09.silver-up-action": alterEgoAction(
    chooseOne(
      option(
        "Discard The Silver Surfboard, then choose two",
        { when: exists(SURFBOARD) },
        discardSurfboard,
        changeForm(you, "hero", { bind: "flip" }),
        ifThen(
          varAtLeast("flip.changed"),
          chooseOptions(2, [
            option("Draw 2 cards", draw(2)),
            option("Deal 4 damage to an enemy", damageAnEnemy(4)),
            option("Ready Silver Surfer", ready(yourIdentity)),
          ]),
        ),
      ),
      option(
        "Choose one",
        changeForm(you, "hero", { bind: "flip" }),
        ifThen(
          varAtLeast("flip.changed"),
          chooseOne(
            option("Draw 2 cards", draw(2)),
            option("Deal 4 damage to an enemy", damageAnEnemy(4)),
            option("Ready Silver Surfer", ready(yourIdentity)),
          ),
        ),
      ),
    ),
  ),

  // =========================================================================
  // 10 The Power Cosmic (resource)
  // =========================================================================

  // "Response: After you spend this card to play a Cosmic event, deal 2 damage to an enemy." Modeled on Audacity
  // (21046, "After you spend this card") with Aggressive Energy's (32047) `toPlay` for the event it pays for.
  "x.silver-surfer-dh.10.the-power-cosmic-response": response(
    on.youSpendThis({ toPlay: query("event", { trait: COSMIC }) }),
    damageAnEnemy(2),
  ),

  // =========================================================================
  // 11 Galactus (nemesis minion)
  // =========================================================================

  // "When Revealed: Find The World Eater and put it into play engaged with you." (S1, our errata.) Modeled on Master
  // Manipulator (60062, "Find Kingpin and put him into play engaged with you"): already in play, it engages you;
  // otherwise it is found and put into play engaged with you.
  "x.silver-surfer-dh.11.when-revealed": whenRevealed(
    ifThen(exists(WORLD_EATER), engage(each(WORLD_EATER), you), findCard(WORLD_EATER, "play")),
  ),
  // "When Defeated: Remove Galactus from the game." Modeled on The Sleeper (04130).
  "x.silver-surfer-dh.11.when-defeated": whenDefeated(moveCards(cards(self), "removedFromGame")),

  // =========================================================================
  // 12 The World Eater (nemesis minion)
  // =========================================================================

  // "Galactus cannot take damage and his attacks gain overkill." Modeled on Master Manipulator (60062, "Kingpin cannot
  // take damage") and Hawkeye's Bow (`attacksGainKeywords`) for his attacks.
  "x.silver-surfer-dh.12.the-world-eater-constant": constant(
    rule({ kind: "cannotTakeDamage", target: GALACTUS }),
    attacksGainKeywords(["overkill"], { attacker: GALACTUS }),
  ),
  // "When Defeated: Remove The World Eater from the game." Modeled on The Sleeper (04130).
  "x.silver-surfer-dh.12.when-defeated": whenDefeated(moveCards(cards(self), "removedFromGame")),

  // =========================================================================
  // 13 The Life Stealer (side scheme, nemesis)
  // =========================================================================

  // "All friendly characters get -1 ATK." Modeled on Law & Order (39038, "Each friendly character gets -2 ATK").
  "x.silver-surfer-dh.13.the-life-stealer-constant": constant(gets("atk", -1, FRIENDLY_CHARACTER)),
  // "When Revealed: Place 1 additional threat here for each friendly character in play." Modeled on A Mess of Things
  // (02037, "Place 2 additional threat here for each stunned friendly character").
  "x.silver-surfer-dh.13.when-revealed": whenRevealed(placeThreat(countOf(FRIENDLY_CHARACTER), self)),

  // =========================================================================
  // 14 Cosmic Power (attachment, nemesis)
  // =========================================================================

  // "Attach to Galactus. If you cannot, attach to the villain." is card data (`attachesTo` ifAble); its ability id was
  // removed from the card. "[star] Attached enemy's attacks gain overkill.": the star is the template's mark beside
  // the ATK box, not a Boost ability (S3), so this is a constant. Modeled on Hawkeye's Bow (`attacksGainKeywords`) with
  // the host as the attacker, as Fukiya Ninja's attachment grants (65031).
  "x.silver-surfer-dh.14.cosmic-power-constant-2": constant(attacksGainKeywords(["overkill"], { attacker: { hostOfSelf: true } })),
  // "Hero Action: Take 3 damage → remove Cosmic Power from the game." Modeled on Focused Rage (`takeDamageCost`) for
  // the cost and The Poison (16125, "Hero Action: … → discard this card") for an encounter attachment's own action.
  "x.silver-surfer-dh.14.cosmic-power-action": heroAction(
    { cost: takeDamageCost(3) },
    moveCards(cards(self), "removedFromGame"),
  ),

  // =========================================================================
  // 15b Silver Down (obligation)
  // =========================================================================

  // "Give to the Norrin Radd player. You may flip to alter-ego form. Choose: • Exhaust Norrin Radd → remove Silver Down
  // from the game. • Summon Dawn Greenwood and remove her from the game → remove Silver Down from the game." Modeled on
  // Family Time (invisible-woman-dh 18b, after the base `obligation` shape of Family Emergency 01175). "Summon" finds
  // Dawn Greenwood anywhere a find reaches (rules expert, 2026-12-04: the booklet V4 p. 2 defines Summon; RRG 1.8
  // "Find", p. 19; decks searched are shuffled), so `findCard`; the option is not offered when she was already removed
  // from the game (RRG 1.8 "Removed from the Game", p. 36), read as Genosha's (aoa) `refMatches(find(…), …)`.
  "x.silver-surfer-dh.15b.obligation": whenRevealed(
    chooseOne(
      option("Flip to alter-ego form", { when: inForm("hero") }, changeForm(you, "alterEgo")),
      option("Stay in hero form", { when: inForm("hero") }),
    ),
    chooseOne(
      option(
        "Exhaust Norrin Radd → remove Silver Down from the game",
        { when: exists(query("alterEgo", { controller: "you", exhausted: false })) },
        exhaust(yourIdentity),
        moveCards(cards(self), "removedFromGame"),
      ),
      option(
        "Summon Dawn Greenwood and remove her from the game → remove Silver Down from the game",
        { when: refMatches(find(DAWN, { owner: you }), {}, { anywhere: true }) },
        findCard(DAWN, "removedFromGame", { owner: you }),
        moveCards(cards(self), "removedFromGame"),
      ),
    ),
  ),
});
