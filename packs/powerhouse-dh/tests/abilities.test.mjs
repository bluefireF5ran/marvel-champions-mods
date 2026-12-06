import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import * as sdk from "@champions-digital-game/mod-sdk";
import { loadPackSource, assemblePack } from "@champions-digital-game/mod-sdk/build";
import { abilityTest } from "@champions-digital-game/mod-sdk/testing";

const importModule = (p) =>
  createJiti(p, {
    virtualModules: { "@mc/mod-sdk": sdk, "@champions-digital-game/mod-sdk": sdk },
    fsCache: false,
    moduleCache: false,
    interopDefault: false,
  }).import(p);
const pack = assemblePack(await loadPackSource(fileURLToPath(new URL("../", import.meta.url)), { importModule }));

// Targeted tests of every scripted ability of the pack (mod SDK `abilityTest`, game PR #1204). Each test stages a
// situation, runs the real commands and checks what the printed text says; negative cases check the conditions.
// The seat is the pack's Aggression precon (Powerhouse; Pocket Dimension starts in play, Setup), at Rhino.

const ID = (code) => `x.powerhouse-dh.${code}`;
const kindOf = (t) => t.prompt?.prompt?.kind;

/**
 * Answers prompts until none is left: an option whose label matches one of `wants` is taken (never on the optional
 * end-of-turn discard), else an optional prompt is declined and a required one gets its first option. Returns the
 * labels of every trigger prompt seen, so a test can say an ability was not offered.
 */
function drive(t, ...wants) {
  const offered = [];
  for (let i = 0; i < 80 && t.prompt && !t.state.outcome; i++) {
    const options = t.prompt.options;
    if (kindOf(t) === "chooseTriggers") offered.push(...options.map((o) => o.label));
    const hit =
      kindOf(t) !== "discardDownToHandSize" &&
      options.find((o) => wants.some((w) => (typeof w === "string" ? o.label === w : w.test(o.label))));
    if (hit) t.answer(hit.optionId);
    else if (t.prompt.minSelections === 0) t.decline();
    else t.answer(options[0].optionId);
  }
  return offered;
}

/** Steps through prompts until a trigger prompt offers an option matching `want` (left open), or none is left. */
function until(t, want) {
  for (let i = 0; i < 80 && t.prompt && !t.state.outcome; i++) {
    if (kindOf(t) === "chooseTriggers" && t.prompt.options.some((o) => want.test(o.label))) return true;
    if (t.prompt.minSelections === 0) t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  return false;
}

const player = (t) => t.state.players.find((p) => p.playerId === t.player);
const withPlayer = (t, f) =>
  t.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === t.player ? f(p) : p)) }));
/** The deck replaced by copies of one card, so the end-of-turn draw is known. */
function deckOf(t, code, n = 12) {
  withPlayer(t, (p) => ({ ...p, deck: [] }));
  for (let i = 0; i < n; i++) t.deckTop(code);
}
const encounterPile = (t) => {
  const id = Object.keys(t.state.encounterDecks)[0];
  return { id, ...t.state.encounterDecks[id] };
};
/** An encounter card dealt to the player facedown (state surgery: off the encounter deck into `dealtEncounter`). */
function dealFacedown(t, code) {
  const id = t.encounterTop(code);
  t.update((s) => {
    const deckId = Object.keys(s.encounterDecks).find((k) => s.encounterDecks[k].deck.includes(id));
    const pile = s.encounterDecks[deckId];
    return {
      ...s,
      encounterDecks: { ...s.encounterDecks, [deckId]: { ...pile, deck: pile.deck.filter((c) => c !== id) } },
      players: s.players.map((p) =>
        p.playerId === t.player ? { ...p, dealtEncounter: [...p.dealtEncounter, id] } : p,
      ),
    };
  });
  return id;
}
const dealtCount = (t) => player(t).dealtEncounter.length;
/**
 * A minion engaged with the player, as a reveal leaves it (in their play area, `engagedWith`). `encounterInPlay` puts
 * it in the villain area, where the engine's defeat sweep does not look, so it would never be defeated there.
 */
function engagedMinion(t, code) {
  return t.encounterInPlay(code); // SDK 1.4.0-pr1204.1: engaged with the player, as a reveal does
}
/** The Pocket Dimension the precon starts with in play (Permanent, Setup). */
const pocketDimension = (t) => t.instancesOf("11").find((id) => t.zoneKind(id) === "playArea");
const playForCommand = (t, card, ability) => ({
  type: "playCard",
  playerId: t.player,
  cardInstanceId: card,
  payment: [],
  attachToInstanceId: null,
  abilityId: ID(ability),
});
/** Uses an ability with its in-play / hand cost picks named up front (`costChoices`, slot → cards). */
const useWith = (t, card, ability, costChoices) =>
  t.do({ type: "useAbility", playerId: t.player, cardInstanceId: card, abilityId: ID(ability), payment: [], costChoices });
/** Plays an event for one of its abilities (an event with two, "What's in my Pocket?"). */
const playFor = (t, card, ability) => t.do(playForCommand(t, card, ability));

// ---------------------------------------------------------------------------------------------------------------
// 01a Powerhouse: Empowerment
// ---------------------------------------------------------------------------------------------------------------

test("01a Empowerment: +1 damage from an attack event you play (Haymaker)", () => {
  const t = abilityTest(pack);
  t.giveResources(1);
  t.play(t.hand("01087"));
  const offered = drive(t, "Rhino", "Powerhouse");
  assert.ok(offered.includes("Powerhouse"));
  assert.equal(t.damage(t.villain), 4);
});

test("01a Empowerment: optional (Interrupt), declined leaves the 3 damage", () => {
  const t = abilityTest(pack);
  t.giveResources(1);
  t.play(t.hand("01087"));
  drive(t, "Rhino");
  assert.equal(t.damage(t.villain), 3);
});

test("01a Empowerment: +1 threat removed by a thwart event you play (For Justice!)", () => {
  const t = abilityTest(pack);
  t.setThreat(t.mainScheme, 8);
  t.giveResources(1);
  t.play(t.hand("01060"));
  drive(t, "Powerhouse");
  assert.equal(t.threat(t.mainScheme), 4);
});

test("01a Empowerment: +1 damage healed by a heal event you play (First Aid)", () => {
  const t = abilityTest(pack);
  t.setDamage(t.identity, 5);
  t.giveResources(1);
  t.play(t.hand("01086"));
  drive(t, "Powerhouse");
  assert.equal(t.damage(t.identity), 2);
});

test("01a Empowerment: not a basic attack (no card played) nor an ally's later attack", () => {
  const t = abilityTest(pack);
  t.basicAttack(t.identity, t.villain);
  assert.ok(!drive(t).includes("Powerhouse"));
  assert.equal(t.damage(t.villain), 3);
  const hulk = t.inPlay("01050");
  t.basicAttack(hulk, t.villain);
  assert.ok(!drive(t).includes("Powerhouse"));
});

test("01a Empowerment: not an identity-specific card you play (What's in my Pocket?)", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  t.inPlay("04", { attachTo: pd });
  t.inPlay("05", { attachTo: pd });
  playFor(t, t.hand("06"), "06.whats-in-my-pocket-action-2");
  assert.ok(!drive(t, "Rhino").includes("Powerhouse"));
  assert.equal(t.damage(t.villain), 2);
});

test("01a Empowerment: not in alter-ego form (a hero-face ability)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.setDamage(t.identity, 5);
  t.giveResources(1);
  t.play(t.hand("01086"));
  assert.ok(!drive(t, "Franklin Richards", "Powerhouse").some((l) => /Powerhouse|Franklin/.test(l)));
  assert.equal(t.damage(t.identity), 3);
});

// ---------------------------------------------------------------------------------------------------------------
// 01b Franklin Richards
// ---------------------------------------------------------------------------------------------------------------

test("01b Franklin Richards deck-building: up to 2 cards from each other aspect, as identity data", () => {
  // The engine's deck check (`validateDeck`, per aspect) is not reachable from the SDK; this pins the data it reads.
  const identity = pack.cards.find((c) => c.id === ID("01a"));
  assert.deepEqual(identity.deckbuilding, { offAspectAllowance: { maxCardsPerAspect: 2 } });
  assert.ok(pack.abilities[ID("01b.franklin-richards-constant")]);
  assert.ok(sdk.dslFeatures(pack.abilities, [], { cards: pack.cards }).includes("identity:offAspectAllowance.maxCardsPerAspect"));
});

test("01b Franklin Richards: recover with REC reduced by X, shuffle X Powerhouse cards back", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const a = t.discard("06");
  const b = t.discard("07");
  const basic = t.discard("01088");
  t.setDamage(t.identity, 6);
  t.basicRecover();
  assert.ok(until(t, /Franklin Richards/));
  t.answer("Franklin Richards");
  assert.deepEqual(t.options(), ["X = 1", "X = 2"]); // capped at the 2 Powerhouse cards in the discard pile
  t.answer("X = 2");
  drive(t);
  assert.equal(t.damage(t.identity), 3); // healed REC 5 - 2
  assert.equal(t.zoneKind(a), "deck");
  assert.equal(t.zoneKind(b), "deck");
  assert.equal(t.zoneKind(basic), "discard");
});

test("01b Franklin Richards: X = 1 shuffles one card, the recovery heals REC 4", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const a = t.discard("06");
  const b = t.discard("07");
  t.setDamage(t.identity, 6);
  t.basicRecover();
  assert.ok(until(t, /Franklin Richards/));
  t.answer("Franklin Richards");
  t.answer("X = 1");
  drive(t, /What's in my Pocket/);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.zoneKind(a), "deck");
  assert.equal(t.zoneKind(b), "discard");
});

test("01b Franklin Richards: not offered with no Powerhouse card in the discard pile, nor in hero form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.discard("01088");
  t.setDamage(t.identity, 6);
  t.basicRecover();
  assert.ok(!drive(t).includes("Franklin Richards"));
  assert.equal(t.damage(t.identity), 1);
  const h = abilityTest(pack);
  h.discard("06");
  assert.notEqual(h.rejection({ type: "basicRecover", playerId: h.player }), null); // no recovery in hero form
});

// ---------------------------------------------------------------------------------------------------------------
// 02 Brainstorm
// ---------------------------------------------------------------------------------------------------------------

test("02 Brainstorm: damage she would take is dealt to Powerhouse instead", () => {
  const t = abilityTest(pack);
  const bs = t.inPlay("02");
  t.basicAttack(bs, t.villain); // 1 consequential damage
  assert.ok(until(t, /Brainstorm/));
  t.answer(/Brainstorm/);
  drive(t);
  assert.equal(t.damage(bs), 0);
  assert.equal(t.damage(t.identity), 1);
});

test("02 Brainstorm: Hero Interrupt, not in alter-ego form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const bs = t.inPlay("02");
  t.basicAttack(bs, t.villain);
  assert.ok(!drive(t).includes("Brainstorm"));
  assert.equal(t.damage(bs), 1);
});

/** The hand after the end-of-turn draw up to hand size, from an empty hand. */
function handAfterDraw(t) {
  t.emptyHand();
  deckOf(t, "01088", 15);
  t.endTurn();
  if (kindOf(t) === "discardDownToHandSize") t.decline();
  return t.hands.hand.length;
}

test("02 Brainstorm: Franklin Richards gets +1 hand size", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.inPlay("02");
  assert.equal(handAfterDraw(t), 7);
});

test("02 Brainstorm: +2 hand size instead while you have a facedown encounter card", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.inPlay("02");
  dealFacedown(t, "01186");
  assert.equal(handAfterDraw(t), 8);
});

test("02 Brainstorm: no bonus for Powerhouse (the text names Franklin Richards, P2)", () => {
  const t = abilityTest(pack);
  t.inPlay("02");
  assert.equal(handAfterDraw(t), 5);
  const base = abilityTest(pack, { form: "alterEgo" });
  assert.equal(handAfterDraw(base), 6);
});

// ---------------------------------------------------------------------------------------------------------------
// 03-05 Matter, Quantum and Reality Manipulation
// ---------------------------------------------------------------------------------------------------------------

/** Ends the turn with `revealed` as the card dealt in the villain phase (a filler on top is Rhino's boost card). */
function revealInVillainPhase(t, revealed, deck = "01088") {
  deckOf(t, deck);
  const card = t.encounterTop(revealed);
  t.encounterTop("01186");
  t.endTurn();
  return card;
}

test("03 Matter Manipulation: play an ally at 1 less; if you do, cancel the minion and discard it", () => {
  const t = abilityTest(pack);
  const event = t.hand("03");
  const ally = t.hand("01059"); // Jessica Jones, cost 3: paid with 2 single-icon cards
  const pay = [t.hand("04"), t.hand("04")];
  const shocker = revealInVillainPhase(t, "01103", "02"); // Shocker: "deal 1 damage to each hero"
  assert.ok(until(t, /Matter Manipulation/));
  const before = t.damage(t.identity);
  t.answer(/Matter Manipulation/);
  t.answer("Jessica Jones");
  assert.equal(kindOf(t), "spendResources");
  t.answer(...pay.map((id) => `hand:${id}`)); // 2 resources pay for the 3-cost ally
  drive(t);
  assert.equal(t.zoneKind(ally), "playArea");
  assert.equal(t.zoneKind(shocker), "encounterDiscard");
  assert.equal(t.damage(t.identity), before);
  assert.equal(t.zoneKind(event), "discard");
});

test("03 Matter Manipulation (Quin's ruling): not offered without an aspect or basic ally to play", () => {
  const t = abilityTest(pack);
  t.hand("03");
  t.hand("02"); // Brainstorm: identity-specific, not aspect or basic
  revealInVillainPhase(t, "01103", "02");
  if (t.prompt?.prompt.kind === "discardDownToHandSize") t.decline(); // its options are hand cards, not abilities
  assert.ok(!drive(t).includes("Matter Manipulation"));
});

test("03 Matter Manipulation (Quin's ruling): not offered when the ally is unaffordable even at 1 less", () => {
  const t = abilityTest(pack);
  const event = t.hand("03");
  const ally = t.hand("01059"); // Jessica Jones, cost 3: needs 2 resources after the reduction
  revealInVillainPhase(t, "01103", "02");
  t.decline(); // the end-of-turn discard step (its options are hand cards); the refill draw follows
  // Leave only the event and the ally in hand, so nothing else can pay for the ally.
  withPlayer(t, (p) => ({ ...p, hand: [event, ally] }));
  const seen = drive(t);
  assert.ok(!seen.includes("Matter Manipulation"));
});

test("03 Matter Manipulation: only for a minion (not offered for a treachery)", () => {
  const t = abilityTest(pack);
  t.hand("03");
  t.hand("01059");
  t.giveResources(2);
  revealInVillainPhase(t, "01186");
  assert.ok(!drive(t).includes("Matter Manipulation"));
});

test("04 Quantum Manipulation: play an event at 1 less; if you do, cancel the treachery and discard it", () => {
  const t = abilityTest(pack);
  t.hand("04");
  const haymaker = t.hand("01087"); // cost 2, paid with 1 single-icon card
  const pay = t.hand("06");
  const advance = revealInVillainPhase(t, "01186", "02"); // Advance: "The villain schemes."
  assert.ok(until(t, /Quantum Manipulation/));
  const threat = t.threat(t.mainScheme);
  t.answer(/Quantum Manipulation/);
  t.answer("Haymaker");
  if (kindOf(t) === "spendResources") t.answer(`hand:${pay}`);
  drive(t, "Rhino");
  assert.equal(t.zoneKind(haymaker), "discard");
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.zoneKind(advance), "encounterDiscard");
  assert.equal(t.threat(t.mainScheme), threat);
});

test("04 Quantum Manipulation: only for a treachery (not offered for a minion)", () => {
  const t = abilityTest(pack);
  t.hand("04");
  t.hand("01087");
  t.giveResources(2);
  revealInVillainPhase(t, "01103");
  assert.ok(!drive(t).includes("Quantum Manipulation"));
});

test("05 Reality Manipulation: play a support or upgrade at 1 less; if you do, cancel the attachment", () => {
  const t = abilityTest(pack);
  t.hand("05");
  const tenacity = t.hand("01093"); // cost 2, paid with 1 single-icon card
  const pay = t.hand("06");
  const suit = revealInVillainPhase(t, "01098", "02"); // Armored Rhino Suit
  assert.ok(until(t, /Reality Manipulation/));
  t.answer(/Reality Manipulation/);
  t.answer("Tenacity");
  if (kindOf(t) === "spendResources") t.answer(`hand:${pay}`);
  drive(t);
  assert.notEqual(t.zoneKind(tenacity), "hand");
  assert.equal(t.zoneKind(suit), "encounterDiscard");
});

test("05 Reality Manipulation: also a side scheme", () => {
  const t = abilityTest(pack);
  t.hand("05");
  const tenacity = t.hand("01093");
  t.hand("06");
  const scheme = revealInVillainPhase(t, "01107", "02"); // Breakin' & Takin'
  assert.ok(until(t, /Reality Manipulation/));
  t.answer(/Reality Manipulation/);
  drive(t, "Tenacity");
  assert.notEqual(t.zoneKind(tenacity), "hand");
  assert.equal(t.zoneKind(scheme), "encounterDiscard");
});

test("05 Reality Manipulation: only for an attachment or side scheme (not offered for a minion)", () => {
  const t = abilityTest(pack);
  t.hand("05");
  t.hand("01093");
  t.giveResources(2);
  revealInVillainPhase(t, "01103");
  assert.ok(!drive(t).includes("Reality Manipulation"));
});

// Review 4801845661: "If you do" is the card being played (`played.count` is 1 once its cost is paid and it is played),
// whatever then happens to it: a card discarded at once, or an event whose effects are canceled, was still played (RRG
// 1.8 "Cancel": a canceled card is still played and its costs stay paid). The cancel is of the card the interrupt heard.

/** The villain phase with `cards` dealt from the encounter deck in order after Rhino's boost card (filler on top). */
function villainPhaseRevealing(t, ...cards) {
  deckOf(t, "02");
  const ids = [...cards].reverse().map((code) => t.encounterTop(code)).reverse();
  t.encounterTop("01186");
  t.endTurn();
  return ids;
}
const cancelled = (t) => t.eventsOf("revealCancelled").map((e) => e.instanceId);

test("03 Matter Manipulation: an ally discarded at once over the ally limit was still played, so the minion is cancelled", () => {
  const t = abilityTest(pack);
  const allies = ["64021", "63016", "63015"].map((code) => t.inPlay(code)); // Colleen Wing, Black Cat, Shang-Chi
  const event = t.hand("03");
  const ally = t.hand("01059"); // Jessica Jones
  const pay = [t.hand("04"), t.hand("04")];
  const shocker = revealInVillainPhase(t, "01103", "02");
  assert.ok(until(t, /Matter Manipulation/));
  const before = t.damage(t.identity);
  t.answer(/Matter Manipulation/).answer("Jessica Jones");
  t.answer(...pay.map((id) => `hand:${id}`));
  assert.equal(kindOf(t), "discardOverAllyLimit");
  assert.deepEqual(t.options(), ["Colleen Wing", "Black Cat", "Shang-Chi", "Jessica Jones"]);
  t.answer("Jessica Jones");
  drive(t);
  assert.equal(t.zoneKind(ally), "discard");
  assert.deepEqual(
    allies.map((id) => t.zoneKind(id)),
    ["playArea", "playArea", "playArea"],
  );
  assert.deepEqual(
    pay.map((id) => t.zoneKind(id)),
    ["discard", "discard"],
  );
  assert.equal(t.zoneKind(event), "discard");
  assert.deepEqual(cancelled(t), [shocker]);
  assert.equal(t.zoneKind(shocker), "encounterDiscard");
  assert.equal(t.damage(t.identity), before); // Shocker's "deal 1 damage to each hero" did not resolve
});

test("04 Quantum Manipulation cancelled by Mind Manipulation: no card is played, so the treachery resolves", () => {
  const t = abilityTest(pack);
  const mm = t.inPlay("14", { attachTo: t.identity });
  const qm = t.hand("04");
  const haymaker = t.hand("01087");
  const pay = t.hand("06");
  const advance = revealInVillainPhase(t, "01186", "02"); // Advance: "The villain schemes."
  assert.ok(until(t, /Quantum Manipulation/));
  const threat = t.threat(t.mainScheme);
  t.answer(/Quantum Manipulation/);
  // Mind Manipulation: "When you would resolve the effects of an event you just played": Quantum Manipulation itself.
  assert.equal(kindOf(t), "chooseOption");
  t.answer("Cancel those effects, then discard Mind Manipulation");
  drive(t);
  assert.equal(t.zoneKind(qm), "discard");
  assert.notEqual(t.hostOf(mm), t.identity);
  assert.equal(t.zoneKind(haymaker), "hand");
  assert.equal(t.zoneKind(pay), "hand");
  assert.deepEqual(cancelled(t), []);
  assert.equal(t.zoneKind(advance), "encounterDiscard");
  assert.equal(t.threat(t.mainScheme), threat + 1); // Rhino schemes (SCH 1)
});

test("04 Quantum Manipulation on a nested reveal: it cancels the card it heard (Advance revealed by Under Fire), not Under Fire", () => {
  const t = abilityTest(pack);
  const qm = t.hand("04");
  t.hand("04");
  const haymaker = t.hand("01087");
  const pay = t.hand("06");
  const [underFire, advance] = villainPhaseRevealing(t, "01193", "01186"); // Under Fire: "Reveal the top card …"
  t.decline(); // end-of-turn discard
  t.answer("No defense");
  // Under Fire is revealed: Quantum Manipulation is offered for it, and declined.
  assert.equal(kindOf(t), "chooseTriggers");
  assert.equal(t.prompt.prompt.event.instanceId, underFire);
  t.decline();
  t.answer(...t.prompt.options.map((o) => o.optionId)); // order Under Fire's When Revealed and surge
  // Its When Revealed reveals Advance: Quantum Manipulation is offered for that reveal.
  assert.equal(t.prompt.prompt.event.instanceId, advance);
  t.answer(/Quantum Manipulation/).answer("Haymaker").answer(`hand:${pay}`).answer("Rhino");
  drive(t);
  assert.deepEqual(cancelled(t), [advance]);
  assert.equal(t.zoneKind(advance), "encounterDiscard");
  assert.equal(t.zoneKind(underFire), "encounterDiscard");
  assert.equal(t.zoneKind(haymaker), "discard");
  assert.equal(t.zoneKind(pay), "discard");
  assert.equal(t.zoneKind(qm), "discard");
  assert.equal(t.damage(t.villain), 3);
});

test("04 Quantum Manipulation on Under Fire itself: Under Fire is cancelled, so it reveals nothing", () => {
  const t = abilityTest(pack);
  t.hand("04");
  const haymaker = t.hand("01087");
  const pay = t.hand("06");
  const [underFire, advance] = villainPhaseRevealing(t, "01193", "01186");
  t.decline();
  t.answer("No defense");
  assert.equal(t.prompt.prompt.event.instanceId, underFire);
  t.answer(/Quantum Manipulation/).answer("Haymaker").answer(`hand:${pay}`).answer("Rhino");
  drive(t);
  assert.deepEqual(cancelled(t), [underFire]);
  assert.equal(t.zoneKind(underFire), "encounterDiscard");
  assert.equal(t.zoneKind(advance), "encounterDeck"); // neither its reveal nor its surge resolved
  assert.equal(t.zoneKind(haymaker), "discard");
  assert.equal(t.zoneKind(pay), "discard");
});

// ---------------------------------------------------------------------------------------------------------------
// 06 "What's in my Pocket?"
// ---------------------------------------------------------------------------------------------------------------

test("06 What's in my Pocket? (Action): ready a support or upgrade the chosen player controls", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  t.setExhausted(pd);
  playFor(t, t.hand("06"), "06.whats-in-my-pocket-action");
  drive(t, "Pocket Dimension");
  assert.equal(t.exhausted(pd), false);
});

test("06 What's in my Pocket? (Hero Action, attack): X damage, X the events attached to Pocket Dimension", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  t.inPlay("04", { attachTo: pd });
  t.inPlay("05", { attachTo: pd });
  playFor(t, t.hand("06"), "06.whats-in-my-pocket-action-2");
  drive(t, "Rhino");
  assert.equal(t.damage(t.villain), 2);
});

test("06 What's in my Pocket? (Hero Action): not in alter-ego form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const e = t.hand("06");
  assert.notEqual(t.rejection(playForCommand(t, e, "06.whats-in-my-pocket-action-2")), null);
});

// ---------------------------------------------------------------------------------------------------------------
// 07 Status Quo
// ---------------------------------------------------------------------------------------------------------------

/** Stampede ("Rhino attacks you. If a character is damaged by this attack, that character is stunned"). */
function stampede(t) {
  deckOf(t, "02");
  t.encounterTop("01186"); // boost of Stampede's attack
  t.encounterTop("01106");
  t.encounterTop("01186"); // boost of the villain's attack
  t.endTurn();
}

test("07 Status Quo: stunned → deal yourself a facedown encounter card, a tough status card instead", () => {
  const t = abilityTest(pack);
  const sq = t.inPlay("07", { attachTo: t.identity });
  stampede(t);
  assert.ok(until(t, /Status Quo/));
  t.answer(/Status Quo/);
  assert.deepEqual(t.options(), ["Deal yourself a facedown encounter card", "Discard Status Quo"]);
  const n = t.events.length;
  t.answer("Deal yourself a facedown encounter card");
  // The card is dealt (and, in this villain phase's reveal step, revealed in turn).
  assert.ok(t.events.slice(n).some((e) => e.type === "cardMoved" && e.to?.kind === "dealtEncounter"));
  assert.ok(!t.statuses(t.identity).stunned);
  assert.ok(t.statuses(t.identity).tough);
  assert.equal(t.hostOf(sq), t.identity);
});

test("07 Status Quo: or discard Status Quo as the cost", () => {
  const t = abilityTest(pack);
  const sq = t.inPlay("07", { attachTo: t.identity });
  stampede(t);
  assert.ok(until(t, /Status Quo/));
  t.answer(/Status Quo/);
  t.answer("Discard Status Quo");
  assert.ok(!t.statuses(t.identity).stunned);
  assert.ok(t.statuses(t.identity).tough);
  assert.equal(t.zoneKind(sq), "discard");
});

test("07 Status Quo: declined, Powerhouse is stunned", () => {
  const t = abilityTest(pack);
  t.inPlay("07", { attachTo: t.identity });
  stampede(t);
  assert.ok(until(t, /Status Quo/));
  t.decline();
  drive(t);
  assert.ok(t.statuses(t.identity).stunned);
});

// ---------------------------------------------------------------------------------------------------------------
// 08 Twice the Energy
// ---------------------------------------------------------------------------------------------------------------

test("08 Twice the Energy: exhaust it and deal yourself a facedown card → ready Powerhouse and Pocket Dimension", () => {
  const t = abilityTest(pack);
  const te = t.inPlay("08", { attachTo: t.identity });
  const pd = pocketDimension(t);
  t.setExhausted(t.identity);
  t.setExhausted(pd);
  t.useAbility(te, "08.twice-the-energy-action");
  drive(t, /^Ready/);
  assert.equal(t.exhausted(te), true);
  assert.equal(dealtCount(t), 1);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.exhausted(pd), false);
});

test("08 Twice the Energy: \"you may\": declined, both stay exhausted; not usable exhausted or in alter-ego", () => {
  const t = abilityTest(pack);
  const te = t.inPlay("08", { attachTo: t.identity });
  const pd = pocketDimension(t);
  t.setExhausted(t.identity);
  t.setExhausted(pd);
  t.useAbility(te, "08.twice-the-energy-action");
  drive(t, "Do not ready them");
  assert.equal(t.exhausted(t.identity), true);
  assert.equal(t.exhausted(pd), true);
  assert.equal(t.canUse(te, "08.twice-the-energy-action"), false);
  const a = abilityTest(pack, { form: "alterEgo" });
  const te2 = a.inPlay("08", { attachTo: a.identity });
  assert.equal(a.canUse(te2, "08.twice-the-energy-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------
// 09 Twice the Genius
// ---------------------------------------------------------------------------------------------------------------

test("09 Twice the Genius: X damage to a Genius you control → draw X", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("09", { attachTo: t.identity });
  const bs = t.inPlay("02"); // Brainstorm, Genius, 2 hit points
  dealFacedown(t, "01186");
  dealFacedown(t, "01186");
  deckOf(t, "01088");
  useWith(t, g, "09.twice-the-genius-action", { damaged: [bs] });
  if (kindOf(t) === "chooseTriggers") t.decline(); // Brainstorm's own interrupt, not used
  drive(t, "Draw cards");
  assert.equal(t.zoneKind(bs), "discard"); // 2 damage defeats her
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.hands.hand.length, 2);
});

test("09 Twice the Genius: damage to a non-Genius → draw 1; or discard a facedown encounter card", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("09", { attachTo: t.identity });
  dealFacedown(t, "01186");
  dealFacedown(t, "01186");
  deckOf(t, "01088");
  t.useAbility(g, "09.twice-the-genius-action");
  drive(t, "Powerhouse", "Draw cards");
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.hands.hand.length, 1);
  const u = abilityTest(pack);
  const g2 = u.inPlay("09", { attachTo: u.identity });
  const fd = dealFacedown(u, "01186");
  u.useAbility(g2, "09.twice-the-genius-action");
  drive(u, "Powerhouse", "Discard 1 facedown encounter card", "Advance");
  assert.equal(dealtCount(u), 0);
  assert.equal(u.zoneKind(fd), "encounterDiscard");
  assert.equal(u.damage(u.identity), 1);
});

// Review 4801845680: "if a Genius was damaged this way". The cost is paid even when its damage is prevented (RRG 1.8
// "Cost", p. 14), so the ability resolves. Read literally, a Genius whose damage was all prevented (a tough status
// card) or redirected (Brainstorm's own interrupt) was not damaged this way, so draw 1: the script reads who took the
// cost's damage (`damageCardsCost`'s `bindDamaged`, PR #1204), not the pick.

test("09 Twice the Genius: a Genius with a tough status card can pay; the tough card prevents the damage", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("09", { attachTo: t.identity });
  const bs = t.inPlay("02");
  t.setStatus(bs, "tough");
  dealFacedown(t, "01186");
  dealFacedown(t, "01186");
  deckOf(t, "01088");
  useWith(t, g, "09.twice-the-genius-action", { damaged: [bs] });
  assert.deepEqual(t.options(), ["Discard 1 facedown encounter card", "Draw cards"]);
  assert.equal(t.statuses(bs).tough, 0);
  assert.equal(t.damage(bs), 0);
  assert.equal(t.zoneKind(bs), "playArea");
});

test(
  "09 Twice the Genius: a Genius whose damage a tough status card prevents was not damaged this way: draw 1",
  () => {
    const t = abilityTest(pack);
    const g = t.inPlay("09", { attachTo: t.identity });
    const bs = t.inPlay("02");
    t.setStatus(bs, "tough");
    dealFacedown(t, "01186");
    dealFacedown(t, "01186");
    deckOf(t, "01088");
    useWith(t, g, "09.twice-the-genius-action", { damaged: [bs] });
    drive(t, "Draw cards");
    assert.equal(t.damage(bs), 0);
    assert.equal(t.hands.hand.length, 1);
  },
);

test(
  "09 Twice the Genius: damage Brainstorm redirects to Powerhouse did not damage a Genius: draw 1",
  () => {
    const t = abilityTest(pack);
    const g = t.inPlay("09", { attachTo: t.identity });
    const bs = t.inPlay("02");
    dealFacedown(t, "01186");
    dealFacedown(t, "01186");
    deckOf(t, "01088");
    useWith(t, g, "09.twice-the-genius-action", { damaged: [bs] });
    t.answer("Brainstorm"); // her Hero Interrupt: Powerhouse takes the damage instead
    drive(t, "Draw cards");
    assert.equal(t.damage(bs), 0);
    assert.equal(t.damage(t.identity), 2);
    assert.equal(t.hands.hand.length, 1);
  },
);

// Review 4806039511: X is "your number of facedown encounter cards" when the cost is determined (RRG 1.8 "Initiating
// Abilities", p. 24: the cost is determined before it is paid; "Non-Numerical Variable", p. 30: X "is defined by card
// ability"). The Genius draw is that same X, even if an interrupt or response inside the cost's damage changes the
// count. No player card in the pool deals a facedown card from a damage window of your own character, so the nested
// change is staged with state surgery in Brainstorm's interrupt window, which opens inside the cost's damage.

test("09 Twice the Genius: draw X is the X the cost was paid with, not a count changed during the damage", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("09", { attachTo: t.identity });
  const bs = t.inPlay("02"); // Brainstorm, Genius, 2 hit points
  dealFacedown(t, "01186");
  dealFacedown(t, "01186");
  deckOf(t, "01088");
  useWith(t, g, "09.twice-the-genius-action", { damaged: [bs] });
  assert.equal(kindOf(t), "chooseTriggers"); // Brainstorm's interrupt: the cost's damage has not been dealt yet
  dealFacedown(t, "01186"); // a nested effect deals a third facedown card
  t.decline();
  drive(t, "Draw cards");
  assert.equal(t.zoneKind(bs), "discard"); // the cost dealt 2 (X = 2), defeating her
  assert.equal(dealtCount(t), 3);
  assert.equal(t.hands.hand.length, 2); // draw X = 2, not the 3 facedown cards now in front of you
});

test("09 Twice the Genius (custom erratum): with no facedown encounter card it cannot be used", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("09", { attachTo: t.identity });
  t.inPlay("02");
  deckOf(t, "01088");
  assert.equal(t.canUse(g, "09.twice-the-genius-action"), false);
  dealFacedown(t, "01186");
  assert.equal(t.canUse(g, "09.twice-the-genius-action"), true);
});

test("09 Twice the Genius: Hero Action, not in alter-ego form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const g = t.inPlay("09", { attachTo: t.identity });
  dealFacedown(t, "01186");
  assert.equal(t.canUse(g, "09.twice-the-genius-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------
// 10 Twice the Power
// ---------------------------------------------------------------------------------------------------------------

test("10 Twice the Power: look at the top 2 encounter cards, deal yourself one facedown, draw 2", () => {
  const t = abilityTest(pack);
  const tp = t.inPlay("10", { attachTo: t.identity });
  deckOf(t, "01088");
  const second = t.encounterTop("01104");
  const first = t.encounterTop("01186");
  t.useAbility(tp, "10.twice-the-power-action");
  drive(t, "Hard to Keep Down");
  assert.deepEqual(player(t).dealtEncounter, [second]);
  assert.equal(encounterPile(t).deck[0], first); // the other stays on top
  assert.equal(t.hands.hand.length, 2);
  assert.equal(t.exhausted(tp), true);
  assert.equal(t.canUse(tp, "10.twice-the-power-action"), false);
});

test("10 Twice the Power: one encounter card left (review): it is dealt, nothing is lost, draw 2", () => {
  const t = abilityTest(pack);
  const tp = t.inPlay("10", { attachTo: t.identity });
  deckOf(t, "01088");
  // The encounter deck holds 1 card; the rest of it is in the encounter discard pile.
  const pile = encounterPile(t);
  const last = pile.deck[0];
  const rest = pile.deck.slice(1);
  t.update((s) => ({
    ...s,
    encounterDecks: { ...s.encounterDecks, [pile.id]: { ...pile, deck: [last], discard: [...rest, ...pile.discard] } },
  }));
  const before = new Set([...encounterPile(t).deck, ...encounterPile(t).discard]);
  t.useAbility(tp, "10.twice-the-power-action");
  drive(t);
  const after = encounterPile(t);
  const dealt = player(t).dealtEncounter;
  assert.equal(dealt.length, 1);
  assert.equal(t.hands.hand.length, 2);
  // Every encounter card is still in the deck, the discard pile or dealt: none lost, none doubled.
  const now = [...after.deck, ...after.discard, ...dealt];
  assert.equal(new Set(now).size, now.length);
  assert.deepEqual(new Set(now), before);
});

// ---------------------------------------------------------------------------------------------------------------
// 11 Pocket Dimension
// ---------------------------------------------------------------------------------------------------------------

test("11 Pocket Dimension: an event attached here may be played as if in your hand", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  const e = t.inPlay("06", { attachTo: pd });
  t.setExhausted(pd);
  assert.equal(t.canPlay(e), true);
  playFor(t, e, "06.whats-in-my-pocket-action");
  drive(t, "Pocket Dimension");
  assert.equal(t.zoneKind(e), "discard");
  assert.equal(t.exhausted(pd), false);
  const d = t.discard("06");
  assert.equal(t.canPlay(d), false); // a card elsewhere is not
});

test("11 Pocket Dimension: exhaust → attach 1 Powerhouse event from your hand faceup here", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  const e = t.hand("04");
  const basic = t.hand("01087");
  t.useAbility(pd, "11.pocket-dimension-action");
  drive(t, "Quantum Manipulation");
  assert.equal(t.hostOf(e), pd);
  assert.equal(t.zoneKind(basic), "hand");
  assert.equal(t.exhausted(pd), true);
  assert.equal(t.canUse(pd, "11.pocket-dimension-action"), false);
});

test("11 Pocket Dimension: not offered with no Powerhouse event in hand", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  t.hand("01087");
  t.hand("02");
  assert.equal(t.canUse(pd, "11.pocket-dimension-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------
// 12 The Maker
// ---------------------------------------------------------------------------------------------------------------

test("12 The Maker: 3 or less attack damage with a tough card is prevented, and he keeps the tough card", () => {
  const t = abilityTest(pack);
  const maker = engagedMinion(t, "12");
  t.setStatus(maker, "tough");
  t.basicAttack(t.identity, maker); // ATK 3
  drive(t);
  assert.equal(t.damage(maker), 0);
  assert.ok(t.statuses(maker).tough);
});

test("12 The Maker: more than 3 attack damage uses the tough card; without one, he takes it", () => {
  const t = abilityTest(pack);
  const maker = engagedMinion(t, "12");
  t.setStatus(maker, "tough");
  t.giveResources(2);
  t.play(t.hand("01054")); // Uppercut: 5 damage
  drive(t, "The Maker");
  assert.ok(!t.statuses(maker).tough);
  assert.equal(t.damage(maker), 0);
  const u = abilityTest(pack);
  const m2 = engagedMinion(u, "12");
  const bs = u.inPlay("02");
  u.basicAttack(bs, m2); // ATK 1, no tough card
  drive(u);
  assert.equal(u.damage(m2), 1);
});

test("12 The Maker: defeated, he is shuffled into the encounter deck instead of the discard pile", () => {
  const t = abilityTest(pack);
  const maker = engagedMinion(t, "12");
  t.basicAttack(t.identity, maker); // 3 damage, 3 hit points
  drive(t);
  assert.ok(encounterPile(t).deck.includes(maker));
  assert.ok(!encounterPile(t).discard.includes(maker));
});

test("12 The Maker: discarded from the encounter deck as a boost card, he stays in the discard pile", () => {
  const t = abilityTest(pack);
  deckOf(t, "02");
  t.encounterTop("01186");
  const maker = t.encounterTop("12"); // the villain's boost card
  t.endTurn();
  drive(t);
  assert.ok(encounterPile(t).discard.includes(maker));
});

// ---------------------------------------------------------------------------------------------------------------
// 13 Mind Games
// ---------------------------------------------------------------------------------------------------------------

test("13 Mind Games: Psionic and Tactic cards cost 1 more; others do not", () => {
  const t = abilityTest(pack);
  const pd = pocketDimension(t);
  t.setExhausted(pd);
  const e = t.hand("06"); // Psionic, cost 0
  assert.equal(t.canPlay(e), true);
  t.encounterInPlay("13", 3);
  assert.equal(t.canPlay(e), false);
  t.hand("02"); // 1 resource
  assert.equal(t.canPlay(e), true);
  const u = abilityTest(pack);
  u.encounterInPlay("13", 3);
  u.setDamage(u.identity, 2);
  const fa = u.hand("01086"); // First Aid, cost 1, not Psionic or Tactic
  u.hand("02"); // 1 resource
  assert.equal(u.canPlay(fa), true);
});

test("13 Mind Games: When Revealed, discard a basic or aspect card from your hand, or 2 threat", () => {
  const t = abilityTest(pack);
  const scheme = revealInVillainPhase(t, "13", "01088"); // the end-of-turn draw: basic Energy cards
  const discarded = t.eventsOf("cardDiscardedFromHand").length;
  drive(t, "Discard a basic or aspect card from your hand");
  assert.equal(t.threat(scheme), 3);
  assert.ok(t.eventsOf("cardDiscardedFromHand").length > discarded);
});

test("13 Mind Games: with no basic or aspect card in hand, only the 2 threat", () => {
  const t = abilityTest(pack);
  const scheme = revealInVillainPhase(t, "13", "02"); // the draw: Brainstorm copies, identity-specific
  drive(t, "Discard a basic or aspect card from your hand");
  assert.equal(t.threat(scheme), 5);
});

// ---------------------------------------------------------------------------------------------------------------
// 14 Mind Manipulation
// ---------------------------------------------------------------------------------------------------------------

test("14 Mind Manipulation: attaches to your identity when revealed", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const mm = revealInVillainPhase(t, "14", "02");
  drive(t);
  assert.equal(t.hostOf(mm), t.identity);
});

test("14 Mind Manipulation: cancel the event you just played → discard this card", () => {
  const t = abilityTest(pack);
  const mm = t.inPlay("14", { attachTo: t.identity });
  t.giveResources(1);
  t.play(t.hand("01087"));
  drive(t, "Rhino", "Cancel those effects, then discard Mind Manipulation");
  assert.equal(t.damage(t.villain), 0);
  assert.notEqual(t.hostOf(mm), t.identity);
  assert.ok(["discard", "encounterDiscard"].includes(t.zoneKind(mm)));
});

test("14 Mind Manipulation: cancel and discard 2 cards → remove it from the game; needs 2 cards in hand", () => {
  const t = abilityTest(pack);
  const mm = t.inPlay("14", { attachTo: t.identity });
  t.giveResources(1);
  const h = t.hand("01087");
  t.hand("06");
  t.hand("07");
  t.play(h);
  drive(t, "Rhino", /discard 2 cards/);
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.zoneKind(mm), "removedFromGame");
  assert.equal(t.hands.hand.length, 0);
  const u = abilityTest(pack);
  u.inPlay("14", { attachTo: u.identity });
  u.giveResources(1);
  u.play(u.hand("01087"));
  const seen = [];
  for (let i = 0; i < 10 && u.prompt; i++) {
    if (kindOf(u) === "chooseOption") seen.push(...u.options());
    if (u.options().includes("Rhino")) u.answer("Rhino");
    else if (u.prompt.minSelections === 0) u.decline();
    else u.answer(u.prompt.options[0].optionId);
  }
  assert.ok(!seen.some((l) => /discard 2 cards/.test(l)));
  assert.equal(u.damage(u.villain), 0);
});

test("14 Mind Manipulation: not for a card that is not an event", () => {
  const t = abilityTest(pack);
  const mm = t.inPlay("14", { attachTo: t.identity });
  t.giveResources(2);
  const ally = t.hand("01059");
  t.play(ally);
  drive(t);
  assert.equal(t.zoneKind(ally), "playArea");
  assert.equal(t.hostOf(mm), t.identity);
});

// ---------------------------------------------------------------------------------------------------------------
// 15b Restrained Wild Side
// ---------------------------------------------------------------------------------------------------------------

test("15b Restrained Wild Side: you cannot spend cards with a printed wild resource", () => {
  const t = abilityTest(pack);
  t.setDamage(t.identity, 2);
  const fa = t.hand("01086"); // First Aid, cost 1
  t.hand("04"); // wild
  assert.equal(t.canPlay(fa), true);
  t.inPlay("15b");
  assert.equal(t.canPlay(fa), false);
  t.hand("02"); // mental, not wild
  assert.equal(t.canPlay(fa), true);
});

test("15b Restrained Wild Side: Alter-Ego Action, discard 2 Powerhouse cards → remove it from the game", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const rws = t.inPlay("15b");
  const a = t.hand("06");
  const b = t.hand("07");
  useWith(t, rws, "15b.restrained-wild-side-action", { discard: [a, b] });
  drive(t);
  assert.equal(t.zoneKind(rws), "removedFromGame");
  assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(b), "discard");
});

test("15b Restrained Wild Side: needs 2 Powerhouse cards, and alter-ego form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const rws = t.inPlay("15b");
  t.hand("06");
  t.hand("01088");
  assert.equal(t.canUse(rws, "15b.restrained-wild-side-action"), false);
  assert.notEqual(t.rejection({ type: "useAbility", playerId: t.player, cardInstanceId: rws, abilityId: ID("15b.restrained-wild-side-action"), payment: [], costChoices: { discard: t.hands.hand } }), null);
  const h = abilityTest(pack);
  const rws2 = h.inPlay("15b");
  h.hand("06");
  h.hand("07");
  assert.equal(h.canUse(rws2, "15b.restrained-wild-side-action"), false);
});
