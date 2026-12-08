/**
 * Odysseus: aspect cards for the Namor precon (by Odysseus / Juri Krasko; Hitch template): every ability of the pack,
 * each modeled on the base-game card named in its comment. The pack's printed text is the authority, then the RRG
 * (v1.8) and FFG rulings for what the text does not override. Our rules review is the handoff's
 * `_handoff/RULINGS_REVIEW.md` (A1-A4; errata A1 approved by Quin, already in the card text of The Long Game).
 *
 * Ability ids are `<card code>.<slug>`. Retaliate 1 (Captain America) is card data.
 */
import {
  after,
  chooseTarget,
  chosen,
  definePackAbilities,
  discardThis,
  draw,
  eventAmount,
  exists,
  FRIENDLY_CHARACTER,
  giveTough,
  heal,
  ifElse,
  ifThen,
  interrupt,
  on,
  paidWith,
  query,
  reduceDamageTo,
  response,
  scaled,
  gainTraitUntil,
  when,
} from "@mc/mod-sdk";

type Trait = NonNullable<Parameters<typeof gainTraitUntil>[0]>;
/** A trait by its printed name (the card JSON stores traits upper-case), as the Namor pack (`namor-ody`) writes it. */
const trait = (name: string): Trait => name.toUpperCase() as Trait;

/** "An Atlantis or King character" you control: your identity (its faceup side) or one of your allies. */
const ATLANTIS_OR_KING_CHARACTER_YOU_CONTROL = query("character", {
  controller: "you",
  anyTrait: [trait("Atlantis"), trait("King")],
});

export default definePackAbilities({
  // Captain America (01) — Retaliate 1 (data). Interrupt: When Captain America would take damage from a villain
  // attack, halve the damage taken (rounded up).
  // Modeled on Cosmic Flight (56100): "When Captain Marvel would take more than 3 damage from an attack, reduce that
  // amount to 3" — an interrupt to damage from an attack that lowers the amount still pending (`reduceDamageTo`: the
  // damage taken goes down, the damage dealt is unchanged, which is "the damage taken"). The new amount is half the
  // pending damage, rounded up (`scaled(eventAmount, { divide: { by: 2, round: "up" } })`, as Man Out of Time's
  // "half ..., rounded down"). "A villain attack": the damage's source is the villain, a raw `sourceIs` on the damage
  // pattern, as Preemptive Strike (05014) and Swordsman (58022) scope "the villain attacks" (`categories:
  // ["villain"]`); a minion's attack is not heard. Bad Boy (17006, "damage from the villain's attack") was the other
  // candidate, but its script listens to any attack, so it was not copied. Not forced: the player may decline.
  "x.ody-aspect-cards.01.captain-america-interrupt": interrupt(
    { ...when.damage("self", { fromAttack: true }), sourceIs: { categories: ["villain"] } },
    reduceDamageTo(scaled(eventAmount, { divide: { by: 2, round: "up" } })),
  ),

  // Invisible Woman (02) — Response: After Invisible Woman enters play, give a tough status card to a friendly
  // character.
  // Modeled on Polaris (32012): "Response: After Polaris enters play, give an X-MEN character a tough status card."
  // Any friendly character (every player's identity or ally, RRG "Friendly") instead of an X-Men one.
  "x.ody-aspect-cards.02.invisible-woman-response": response(
    after.entersPlay("self"),
    chooseTarget("friend", FRIENDLY_CHARACTER),
    giveTough(chosen("friend")),
  ),

  // Namora (03) — Response: After Namora enters play, heal 2 damage from a friendly character (3 damage instead if you
  // paid for this card using a [energy] resource.)
  // Modeled on Valkyrie (06012): "Response: After Valkyrie enters play, deal 2 damage to a minion (3 damage instead if
  // you paid for this card using a [energy] resource)", with Triage's (45048) heal to a chosen character ("After Triage
  // enters play, heal 2 damage from an X-Men character"). The engine seeds the response with the play's payment, so
  // `paidWith("energy")` reads it (Valkyrie's comment).
  "x.ody-aspect-cards.03.namora-response": response(
    after.entersPlay("self"),
    chooseTarget("friend", FRIENDLY_CHARACTER),
    heal(ifElse(paidWith("energy"), 3, 2), chosen("friend")),
  ),

  // The Long Game (04) — Response: After you play The Long Game, if you control an Atlantis or King character, draw a
  // card.
  // Modeled on Silk (27010): "Response: After you play Silk from your hand, if you control another Web-Warrior card,
  // search ..." — the "if" is read as the response resolves (`ifThen(exists(...))`). Any play of it, not only from
  // the hand (`on.youPlayThis`, the printed "After you play").
  "x.ody-aspect-cards.04.the-long-game-response": response(
    on.youPlayThis(),
    ifThen(exists(ATLANTIS_OR_KING_CHARACTER_YOU_CONTROL), [draw(1)]),
  ),

  // The Long Game (04) — Response: After your player deck empties and you reshuffle it, discard The Long Game → draw 3
  // cards. (Errata A1: printed "Interrupt", corrected to "Response".)
  // Modeled on Soul World (21033): "Response: After your deck runs out of cards, ..." (`on.yourDeckRunsOut()`: your
  // deck emptied and was reset, RRG 1.8 "Player Deck", p. 33), with the discard-itself cost of Bad Boy (17006,
  // "discard this card →").
  "x.ody-aspect-cards.04.the-long-game-response-2": response(
    on.yourDeckRunsOut(),
    { cost: discardThis },
    draw(3),
  ),
});
