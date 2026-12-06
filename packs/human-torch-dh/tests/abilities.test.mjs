// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`). Run:
// node --test "packs/human-torch-dh/tests/*.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import * as sdk from "@champions-digital-game/mod-sdk";
import { loadPackSource, assemblePack } from "@champions-digital-game/mod-sdk/build";
import { abilityTest, validatePackDeck } from "@champions-digital-game/mod-sdk/testing";

const importModule = (p) =>
  createJiti(p, {
    virtualModules: { "@mc/mod-sdk": sdk, "@champions-digital-game/mod-sdk": sdk },
    fsCache: false,
    moduleCache: false,
    interopDefault: false,
  }).import(p);
const pack = assemblePack(await loadPackSource(fileURLToPath(new URL("../", import.meta.url)), { importModule }));

const PREFIX = "x.human-torch-dh.";
const SHOCKER = "01103"; // Core minion: ATK 2, 3 hit points, no keywords (no Guard)
const ALL_TIED_UP = "02048"; // "Attached character cannot ready or change form."
const NON_FIRE = "03"; // Johnny's Workshop: a pack card without the Fire trait
const HYDRA_MERCENARY = "01101"; // Core minion: Guard, 3 hit points
const BREAKIN_AND_TAKIN = "01107"; // Core side scheme (Rhino)
const CROWD_CONTROL = "01108"; // Core side scheme with a crisis icon

// -- helpers ----------------------------------------------------------------------------------------------------------

/** A game whose deck holds no pack cards, so draws never bring a card of this pack into the hand. */
function setup(options) {
  const t = abilityTest(pack, options);
  t.update((s) => ({
    ...s,
    players: s.players.map((p) =>
      p.playerId === t.player
        ? { ...p, deck: p.deck.filter((id) => !String(s.instances[id].cardId).startsWith(PREFIX)) }
        : p,
    ),
  }));
  return t;
}

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
const pick = (t, id) => t.answer(String(id));
/**
 * Answers every prompt until none is left: `prefer(choice)` returns the option ids to pick, or null for the default
 * (decline an optional prompt, else the first legal options).
 */
function drive(t, prefer) {
  for (let guard = 0; t.prompt && guard < 200; guard++) {
    const choice = t.prompt;
    const ids = prefer(choice);
    if (ids) t.answer(...ids);
    else t.answerAll(undefined, (s) => s.pendingChoice?.choiceId !== choice.choiceId);
  }
  return t;
}
const idsOf = (choice) => (choice.options ?? []).map((o) => o.optionId);
/** Takes Flame On! each time it is offered; the default for every other prompt. */
const flameOnAll = (t) =>
  drive(t, (c) => {
    const hit = idsOf(c).find((id) => id.endsWith(`${PREFIX}01a.flame-on`));
    return hit ? [hit] : null;
  });
/** Declines Flame On! each time; answers every other prompt with its first option. */
const settle = (t) => t.answerAll();
const handSize = (t) => t.hands.hand.length;
const flame = (t, id) => t.counter(id, "flame");
/** Plays Radiate for its `ability` half, with X paid by `x` resource cards and the `radiated` cost pick if given. */
function radiate(t, ability, x, picked) {
  const card = t.hand("09");
  const pay = t.giveResources(x);
  t.do({
    type: "playCard",
    playerId: t.player,
    cardInstanceId: card,
    payment: pay.map((fromHand) => ({ fromHand })),
    attachToInstanceId: null,
    x,
    abilityId: `${PREFIX}09.${ability}`,
    ...(picked ? { costChoices: { radiated: picked.map(String) } } : {}),
  });
  return card;
}
/** Runs the villain phase with the villain stunned (no attack), answering each prompt with its first option. */
function villainPhase(t) {
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  return settle(t);
}

// -- deck ---------------------------------------------------------------------------------------------------------------

test("the pack loads, and its precon deck passes the deck-building rules", async () => {
  const { readFile } = await import("node:fs/promises");
  const deck = JSON.parse(await readFile(new URL("../decks/human-torch-dh-aggression.json", import.meta.url), "utf8"));
  assert.deepEqual(validatePackDeck(pack, deck), { ok: true });
});

// -- 01a Flame On! / flame limit ----------------------------------------------------------------------------------------

test("01a Flame On!: placing a flame counter (Spark) deals 1 damage to that enemy", () => {
  const t = setup();
  const spark = t.inPlay("06");
  t.useAbility(spark, "06.spark-action");
  pick(t, t.villain);
  respond(t, "01a.flame-on");
  settle(t);
  assert.equal(flame(t, t.villain), 1);
  assert.equal(t.damage(t.villain), 1);
});

test("01a Flame On!: it is an Interrupt the player may decline (the counter is still placed)", () => {
  const t = setup();
  const spark = t.inPlay("06");
  t.useAbility(spark, "06.spark-action");
  pick(t, t.villain);
  assert.ok(offers(t, "01a.flame-on"));
  t.decline();
  settle(t);
  assert.equal(flame(t, t.villain), 1);
  assert.equal(t.damage(t.villain), 0);
});

// Review 4806041134: "When *you* place a flame counter". A second seat (a Core hero) holding a Spark is a stand-in for
// any other card that places flame counters; the `countersPlaced` event names the placing player (`eventPlayer`).
function twoSeats() {
  const t = setup({ players: [{}] });
  const p2 = t.as("p2");
  t.endTurn();
  t.answerAll(undefined, () => t.activePlayer === "p2");
  assert.equal(t.activePlayer, "p2", "p2's turn");
  return { t, p2 };
}

test("01a Flame On! (review 4806041134): p2 places a flame counter: Torch's interrupt is not offered, no damage", () => {
  const { t, p2 } = twoSeats();
  const spark = p2.inPlay("06");
  p2.useAbility(spark, "06.spark-action");
  pick(p2, t.villain);
  const offered = [];
  for (let guard = 0; t.prompt && guard < 20; guard++) {
    offered.push(...idsOf(t.prompt));
    t.answerAll(undefined, () => true);
    if (t.prompt) t.prompt.minSelections === 0 ? t.decline() : t.answer(idsOf(t.prompt)[0]);
  }
  assert.equal(offered.some((id) => id.endsWith(`${PREFIX}01a.flame-on`)), false, `not offered: ${offered.join(", ")}`);
  assert.equal(flame(t, t.villain), 1, "p2's counter is placed");
  assert.equal(t.damage(t.villain), 0, "no Flame On! damage");
});

test("01a Flame On! (review 4806041134): at the same two-seat table, Torch placing a flame counter still offers it", () => {
  const t = setup({ players: [{}] });
  const spark = t.inPlay("06");
  t.useAbility(spark, "06.spark-action");
  pick(t, t.villain);
  respond(t, "01a.flame-on");
  settle(t);
  assert.equal(flame(t, t.villain), 1);
  assert.equal(t.damage(t.villain), 1);
});

test("01a Flame On!: 3 counters at once deal 1 damage three times, each its own instance (a tough card stops one)", () => {
  const t = setup();
  t.setStatus(t.villain, "tough", 1);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, t.villain);
  t.answer(/Place 3 flame counters/);
  flameOnAll(t);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.statuses(t.villain).tough ?? 0, 0, "the first instance discards the tough card");
  // 2 Flame On! damage got through, then the 7-damage attack.
  assert.equal(t.damage(t.villain), 2 + 7);
});

test("01a Flame On! (review 4799442079): an enemy at 2 given 2 counters gets 1, and takes 1 damage", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 2);
  radiate(t, "radiate-action", 1);
  pick(t, t.villain);
  flameOnAll(t);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.damage(t.villain), 1, "only the counter placed deals damage");
});

// An enemy at the cap of 3 gets no counter and no Flame On! damage: Nova Flame, which still offers it (its 7 damage can
// affect it), covers that below ("an enemy at the cap may take none"). Spark cannot target it at all (RRG 1.8 "Target",
// p. 42; SDK 1.4.0-pr1204.6 judges `addCounters` against the `counterLimit`).
test("01a Flame On! (review 4799442079): an enemy at the cap of 3 cannot be given a counter by Spark", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 3);
  const spark = t.inPlay("06");
  assert.equal(t.canUse(spark, "06.spark-action"), false, "no valid target");
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.damage(t.villain), 0);
});

test("01a Flame On! (review 4799442079): Hydro-Man (cap 0) gets no counter and takes no damage", () => {
  const t = setup();
  const hydro = t.encounterInPlay("11");
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, hydro);
  t.answer(/Place 3 flame counters/);
  assert.equal(offers(t, "01a.flame-on"), false);
  settle(t);
  assert.equal(flame(t, hydro), 0);
  assert.equal(t.eventsOf("damageDealt").filter((e) => e.amount === 1).length, 0, "no Flame On! damage");
});

test("01a Flame On! (review 4799442079): a minion defeated by the first instance takes no further damage", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setDamage(merc, 2); // 1 hit point left
  radiate(t, "radiate-action", 1);
  pick(t, merc);
  flameOnAll(t);
  assert.notEqual(t.zoneKind(merc), "playArea", "defeated");
  assert.equal(t.state.pendingChoice ?? null, null, "play goes on");
});

test("01a flame limit: an enemy cannot have more than 3 flame counters", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, t.villain);
  t.answer(/Place 3 flame counters/);
  flameOnAll(t);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.damage(t.villain), 1 + 7, "1 counter placed: 1 Flame On! damage, then the attack");
});

// -- 01b Ignition -----------------------------------------------------------------------------------------------------

test("01b Ignition: finds a Fire card in the top 4 and adds it to hand; Johnny stays exhausted", () => {
  const t = setup({ form: "alterEgo" });
  const flyBy = t.deckTop("07");
  t.deckTop("01092"); // not Fire
  const before = handSize(t);
  t.useAbility(t.identity, "01b.ignition");
  pick(t, flyBy);
  settle(t);
  assert.equal(t.zoneKind(flyBy), "hand");
  assert.equal(handSize(t), before + 1);
  assert.equal(t.exhausted(t.identity), true);
});

test("01b Ignition: a Fire card below the top 4 is not found, and Johnny readies", () => {
  const t = setup({ form: "alterEgo" });
  const deep = t.deckTop("07");
  for (const code of ["01092", "01092", "01092", "01092"]) t.deckTop(code);
  t.useAbility(t.identity, "01b.ignition");
  settle(t);
  assert.equal(t.zoneKind(deep), "deck");
  assert.equal(t.exhausted(t.identity), false, "nothing added: ready Johnny Storm");
});

test("01b Ignition: once per round, and only in alter-ego form", () => {
  const t = setup({ form: "alterEgo" });
  for (const code of ["01092", "01092", "01092", "01092"]) t.deckTop(code);
  t.useAbility(t.identity, "01b.ignition");
  settle(t);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.canUse(t.identity, "01b.ignition"), false, "limit once per round");

  const h = setup();
  assert.equal(h.canUse(h.identity, "01b.ignition"), false, "hero form");
});

// -- 02 The Thing -----------------------------------------------------------------------------------------------------

/** Rhino attacks with a boost of 3 (Tidal Surge's icons); `defender` defends. */
function defendRhino(t, defender) {
  t.encounterTop("13");
  t.endTurn();
  t.answer(String(defender));
}

test("02 The Thing: after he defends, ready him", () => {
  const t = setup();
  const thing = t.inPlay("02");
  t.encounterTop("12"); // 1 boost icon: ATK 3, which The Thing (5 hit points) survives
  t.endTurn();
  t.answer(String(thing));
  assert.equal(t.exhausted(thing), true, "defending exhausts him");
  respond(t, "02.the-thing-response");
  settle(t);
  assert.equal(t.exhausted(thing), false);
});

test("02 The Thing: once per phase (Rhino, then a minion attack in the same villain phase)", () => {
  const t = setup();
  const thing = t.inPlay("02");
  t.encounterInPlay(SHOCKER);
  let offered = 0;
  t.endTurn();
  drive(t, (c) => {
    if (c.prompt.kind === "declareDefender" && t.zoneKind(thing) === "playArea" && !t.exhausted(thing))
      return idsOf(c).includes(String(thing)) ? [String(thing)] : null;
    const hit = idsOf(c).find((id) => id.endsWith(`${PREFIX}02.the-thing-response`));
    if (hit) {
      offered++;
      return [hit];
    }
    return null;
  });
  assert.equal(offered, 1, "readied after the first defense only");
  assert.equal(t.eventsOf("defenderDeclared").length, 2, "he defended both attacks");
});

// -- 03 Johnny's Workshop ---------------------------------------------------------------------------------------------

test("03 Johnny's Workshop: after you change to Johnny Storm, draw 1 card", () => {
  const t = setup();
  t.inPlay("03");
  const before = handSize(t);
  t.changeForm();
  respond(t, "03.johnnys-workshop-response");
  settle(t);
  assert.equal(handSize(t), before + 1);
});

test("03 Johnny's Workshop: after you change to Human Torch, ready a Fire card (Spark)", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay("03");
  const spark = t.inPlay("06");
  t.setExhausted(spark, true);
  t.changeForm();
  assert.equal(offers(t, "03.johnnys-workshop-response"), false, "not the draw: you changed to Human Torch");
  respond(t, "03.johnnys-workshop-response-2");
  pick(t, spark);
  settle(t);
  assert.equal(t.exhausted(spark), false);
});

test("03 Johnny's Workshop: a non-Fire card cannot be the one readied", () => {
  const t = setup({ form: "alterEgo" });
  const workshop = t.inPlay("03");
  t.setExhausted(workshop, true);
  t.changeForm();
  respond(t, "03.johnnys-workshop-response-2");
  assert.equal(optionIds(t).includes(String(workshop)), false);
  assert.ok(optionIds(t).includes(String(t.identity)), "Human Torch himself is a Fire card (T6)");
});

// -- 04 Unstable Uniform ----------------------------------------------------------------------------------------------

test("04 Unstable Uniform: +1 DEF (defending a 5-damage attack takes 2, not 3)", () => {
  const t = setup();
  t.inPlay("04", { attachTo: t.identity });
  defendRhino(t, t.identity);
  settle(t);
  assert.equal(t.damage(t.identity), 2);

  const u = setup();
  defendRhino(u, u.identity);
  settle(u);
  assert.equal(u.damage(u.identity), 3, "without it, DEF 2");
});

test("04 Unstable Uniform: after you take damage from an attack, place a flame counter on the attacker", () => {
  const t = setup();
  t.inPlay("04", { attachTo: t.identity });
  defendRhino(t, t.identity);
  respond(t, "04.unstable-uniform-response");
  flameOnAll(t);
  assert.equal(flame(t, t.villain), 1);
});

test("04 Unstable Uniform: no damage taken (blocked by DEF) gives no counter", () => {
  const t = setup();
  t.inPlay("04", { attachTo: t.identity });
  t.encounterTop("12"); // 1 boost icon: ATK 3 against DEF 3
  t.endTurn();
  t.answer(String(t.identity));
  assert.equal(t.damage(t.identity), 0);
  assert.equal(offers(t, "04.unstable-uniform-response"), false);
  settle(t);
  assert.equal(flame(t, t.villain), 0);
});

test("04 Unstable Uniform: damage not from an attack (Tidal Surge's indirect damage) gives no counter", () => {
  const t = setup();
  t.inPlay("04", { attachTo: t.identity });
  const hydro = t.encounterInPlay("11");
  t.setStatus(hydro, "stunned", 1); // no Hydro-Man attack
  t.encounterTop("12");
  t.encounterTop("13");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  drive(t, (c) => {
    assert.equal(idsOf(c).some((id) => id.endsWith("04.unstable-uniform-response")), false);
    const indirect = (c.options ?? []).find((o) => /indirect damage/.test(o.label ?? ""));
    return indirect ? [indirect.optionId] : null;
  });
  assert.ok(t.damage(t.identity) >= 3, "the indirect damage was taken");
});

// -- 05 Internal Combustion -------------------------------------------------------------------------------------------

test("05 Internal Combustion: remove 3 flame counters from an enemy and discard it -> draw 3", () => {
  const t = setup();
  const ic = t.inPlay("05", { attachTo: t.identity });
  t.setCounter(t.villain, "flame", 3);
  const before = handSize(t);
  t.useAbility(ic, "05.internal-combustion-action", [], { costChoices: { burning: [String(t.villain)] } });
  settle(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.zoneKind(ic), "discard");
  assert.equal(handSize(t), before + 3);
});

test("05 Internal Combustion: not usable with an enemy at 2 counters, nor in alter-ego form", () => {
  const t = setup();
  const ic = t.inPlay("05", { attachTo: t.identity });
  t.setCounter(t.villain, "flame", 2);
  assert.equal(t.canUse(ic, "05.internal-combustion-action"), false);

  const u = setup({ form: "alterEgo" });
  const ic2 = u.inPlay("05", { attachTo: u.identity });
  u.setCounter(u.villain, "flame", 3);
  assert.equal(u.canUse(ic2, "05.internal-combustion-action"), false);
});

// -- 06 Spark ---------------------------------------------------------------------------------------------------------

const sparkPay = (t, spark) => ({ ability: { instanceId: spark, abilityId: `${PREFIX}06.spark-resource` } });

test("06 Spark: exhaust it to generate an energy resource for a Fire card (Fly-By, cost 2)", () => {
  const t = setup();
  const spark = t.inPlay("06");
  const flyBy = t.hand("07");
  const [one] = t.giveResources(1);
  t.setThreat(t.mainScheme, 5);
  t.do({ ...t.playCommand(flyBy, { pay: [one] }), payment: [{ fromHand: one }, sparkPay(t, spark)] });
  pick(t, t.mainScheme);
  settle(t);
  assert.equal(t.exhausted(spark), true);
  assert.equal(t.zoneKind(flyBy), "discard");
});

test("06 Spark: not for a card without the Fire trait (Johnny's Workshop)", () => {
  const t = setup();
  const spark = t.inPlay("06");
  const workshop = t.hand(NON_FIRE);
  const [one] = t.giveResources(1);
  const why = t.rejection({ ...t.playCommand(workshop, { pay: [one] }), payment: [{ fromHand: one }, sparkPay(t, spark)] });
  assert.ok(why, "refused");
});

test("06 Spark: exhaust it to place a flame counter on an enemy; exhausted, it cannot", () => {
  const t = setup();
  const spark = t.inPlay("06");
  const merc = t.encounterInPlay(SHOCKER);
  t.useAbility(spark, "06.spark-action");
  pick(t, merc);
  settle(t);
  assert.equal(flame(t, merc), 1);
  assert.equal(t.exhausted(spark), true);
  assert.equal(t.canUse(spark, "06.spark-action"), false);
});

test("06 Spark: an enemy at 3 flame counters and Hydro-Man are no valid targets", () => {
  const t = setup();
  const hydro = t.encounterInPlay("11");
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 3);
  const spark = t.inPlay("06");
  t.useAbility(spark, "06.spark-action");
  // RRG 1.8 "Target" (p. 42): valid only if the ability can affect it; neither can take a flame counter.
  assert.deepEqual(optionIds(t), [String(merc)]);
  assert.ok(!optionIds(t).includes(String(hydro)));
  // With only those two enemies, Spark cannot be used.
  const u = setup();
  u.encounterInPlay("11");
  u.setCounter(u.villain, "flame", 3);
  assert.equal(u.canUse(u.inPlay("06"), "06.spark-action"), false);
});

// -- 07 Fly-By --------------------------------------------------------------------------------------------------------

test("07 Fly-By: remove 2 threat, then 1 more for each flame counter on the villain", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 8);
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(2);
  t.play(t.hand("07"));
  drive(t, (c) => (idsOf(c).includes(String(t.mainScheme)) ? [String(t.mainScheme)] : null));
  assert.equal(t.threat(t.mainScheme), 8 - 2 - 2);
});

test("07 Fly-By: no flame counters on the villain removes just 2 (counters on a minion do not count)", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 8);
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(merc, "flame", 3);
  t.giveResources(2);
  t.play(t.hand("07"));
  pick(t, t.mainScheme);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 6);
});

// RRG 1.8 "Then" (p. 44) needs the pre-"then" text to fully resolve. A thwart of 2 on a scheme with 1 threat removes
// "as much threat as you are able up to the indicated amount" and the post-"then" text still resolves (FFG ruling,
// September 10, 2026 - Ruling 1, The King's Gambit; Nebula's Cutthroat Ambition, RRG 1.0-1.4 rulings), as the engine
// reads core Crisis Interdiction (01012).
test("07 Fly-By (review 4805108085): a scheme with only 1 threat loses it, and the villain's counters still remove threat", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 6);
  const side = t.encounterInPlay(BREAKIN_AND_TAKIN);
  t.setThreat(side, 1);
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(2);
  t.play(t.hand("07"));
  pick(t, side);
  drive(t, (c) => (idsOf(c).includes(String(t.mainScheme)) ? [String(t.mainScheme)] : null));
  assert.notEqual(t.zoneKind(side), "playArea", "the side scheme lost its only threat and was defeated");
  assert.equal(t.threat(t.mainScheme), 6 - 2, "1 threat from the main scheme for each of the 2 flame counters");
  assert.equal(t.eventsOf("thenSkipped").length, 0);
});

// Threat that cannot be removed is no target (RRG 1.8 "Target", p. 43, the crisis example): under a crisis icon the
// main scheme is offered neither for the 2 threat nor for the further threat, so no chosen removal is prevented.
test("07 Fly-By (review 4805108085): under a crisis icon the main scheme is never chosen; the side scheme takes it all", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 6);
  const crowd = t.encounterInPlay(CROWD_CONTROL);
  t.setThreat(crowd, 5);
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(2);
  t.play(t.hand("07"));
  const offered = [];
  drive(t, (c) => {
    offered.push(idsOf(c));
    return null;
  });
  assert.ok(offered.length >= 1);
  assert.ok(offered.every((ids) => !ids.includes(String(t.mainScheme))), JSON.stringify(offered));
  assert.equal(t.threat(crowd), 5 - 2 - 2);
  assert.equal(t.threat(t.mainScheme), 6);
});

// -- 08 Blaze and Daze ------------------------------------------------------------------------------------------------

test("08 Blaze and Daze: 4 damage; at 3 flame counters, remove them all and stun the enemy", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 3);
  t.giveResources(3);
  t.play(t.hand("08"));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.statuses(t.villain).stunned ?? 0, 1);
});

test("08 Blaze and Daze: at 2 counters, 4 damage only (no stun, counters stay)", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(3);
  t.play(t.hand("08"));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(flame(t, t.villain), 2);
  assert.equal(t.statuses(t.villain).stunned ?? 0, 0);
});

// Damage a tough card prevents is still dealt (RRG 1.8 "Prevent", p. 35; the reading `the-thing-dh`'s Human Torch ally
// records), so the 4 damage resolved and the post-"then" text follows (RRG 1.8 "Then", p. 44).
test("08 Blaze and Daze (review 4805108100): a tough enemy at 3 counters loses the tough card, the counters and is stunned", () => {
  const t = setup();
  t.setStatus(t.villain, "tough", 1);
  t.setCounter(t.villain, "flame", 3);
  t.giveResources(3);
  t.play(t.hand("08"));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.statuses(t.villain).tough ?? 0, 0, "the tough card prevented the damage");
  assert.equal(t.damage(t.villain), 0);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.statuses(t.villain).stunned ?? 0, 1);
});

// The attack that is not made does not resolve (RRG 1.8 "Stun", p. 41; FFG ruling, April 30, 2026 - Ruling 5): nothing
// after "then" happens.
test("08 Blaze and Daze (review 4805108100): a stunned Human Torch loses the stun; the enemy keeps its counters, unstunned", () => {
  const t = setup();
  t.setStatus(t.identity, "stunned", 1);
  t.setCounter(t.villain, "flame", 3);
  t.giveResources(3);
  const card = t.hand("08");
  t.play(card);
  drive(t, () => null);
  assert.equal(t.statuses(t.identity).stunned ?? 0, 0);
  assert.equal(t.damage(t.villain), 0);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.statuses(t.villain).stunned ?? 0, 0);
  assert.equal(t.zoneKind(card), "discard");
});

// -- 09 Radiate: Hero Action (attack) ---------------------------------------------------------------------------------

test("09 Radiate (attack): X = 2 places 2 flame counters on each of 2 enemies", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  radiate(t, "radiate-action", 2);
  t.answer(String(t.villain), String(merc));
  settle(t);
  assert.equal(flame(t, t.villain), 2);
  assert.equal(flame(t, merc), 2);
});

test("09 Radiate (attack): a Hero Action, not playable in alter-ego form", () => {
  const t = setup({ form: "alterEgo" });
  const card = t.hand("09");
  const pay = t.giveResources(1);
  const why = t.rejection({
    type: "playCard",
    playerId: t.player,
    cardInstanceId: card,
    payment: pay.map((fromHand) => ({ fromHand })),
    attachToInstanceId: null,
    x: 1,
    abilityId: `${PREFIX}09.radiate-action`,
  });
  assert.ok(why);
});

test("09 Radiate (attack, review 4801847998): Guard keeps the villain out of the X enemies", () => {
  const t = setup();
  const guard = t.encounterInPlay(HYDRA_MERCENARY);
  const merc = t.encounterInPlay(SHOCKER);
  radiate(t, "radiate-action", 2);
  assert.deepEqual(optionIds(t).sort(), [String(guard), String(merc)].sort(), "the villain is not offered");
  t.answer(String(guard), String(merc));
  settle(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(flame(t, guard), 2);
  assert.equal(flame(t, merc), 2);
});

test("09 Radiate (attack, review 4801847998): X larger than the enemies it may attack chooses each of them once", () => {
  const t = setup();
  const guard = t.encounterInPlay(HYDRA_MERCENARY);
  const merc = t.encounterInPlay(SHOCKER);
  const card = radiate(t, "radiate-action", 3);
  // Two enemies may be attacked (the villain is guarded): the choice asks for those two, no more.
  assert.equal(t.prompt?.minSelections, 2);
  assert.equal(t.prompt?.maxSelections, 2);
  t.answer(String(guard), String(merc));
  settle(t);
  assert.equal(flame(t, guard), 2);
  assert.equal(flame(t, merc), 2);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.zoneKind(card), "discard");
  assert.equal(handSize(t), 0, "all 3 resources spent for X = 3");
});

test("09 Radiate (attack, review 4801847998): a stunned Human Torch loses the stun instead, and places no counters", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setStatus(t.identity, "stunned", 1);
  const card = radiate(t, "radiate-action", 2);
  assert.equal(t.prompt ?? null, null, "no enemies are chosen");
  settle(t);
  assert.equal(t.statuses(t.identity).stunned ?? 0, 0);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(flame(t, merc), 0);
  assert.equal(t.zoneKind(card), "discard");
});

test(
  "09 Radiate (attack, review 4801847998): Hydro-Man and an enemy at 3 flame counters are no valid targets",
  () => {
    const t = setup();
    const hydro = t.encounterInPlay("11");
    const merc = t.encounterInPlay(SHOCKER);
    t.setCounter(t.villain, "flame", 3);
    radiate(t, "radiate-action", 1);
    // RRG 1.8 "Target" (p. 42): valid only if the ability can affect it; neither can take a flame counter.
    assert.deepEqual(optionIds(t), [String(merc)]);
  },
);

// -- 09 Radiate: Action (review 4799442098) ---------------------------------------------------------------------------

test("09 Radiate (action): X = 2 removes all flame counters from 2 enemies, changes form, heals 1 per counter", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 3);
  t.setCounter(merc, "flame", 1);
  t.setDamage(t.identity, 6);
  radiate(t, "radiate-action-2", 2, [t.villain, merc]);
  settle(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(flame(t, merc), 0);
  assert.equal(t.state.players[0].identity.form ?? t.instance(t.identity).form, "alterEgo");
  assert.equal(t.damage(t.identity), 6 - 4);
});

test("09 Radiate (action): the heal is at most 5 (6 counters removed)", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 3);
  t.setCounter(merc, "flame", 3);
  t.setDamage(t.identity, 8);
  radiate(t, "radiate-action-2", 2, [t.villain, merc]);
  settle(t);
  assert.equal(t.damage(t.identity), 3);
});

test("09 Radiate (action): an Action, playable in alter-ego form too (changes to Human Torch)", () => {
  const t = setup({ form: "alterEgo" });
  t.setCounter(t.villain, "flame", 2);
  t.setDamage(t.identity, 4);
  radiate(t, "radiate-action-2", 1, [t.villain]);
  settle(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.damage(t.identity), 2);
});

test("09 Radiate (action): the X enemies must be distinct, have a flame counter, and number exactly X", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 2);
  const play = (x, picked) => {
    const card = t.hand("09");
    const pay = t.giveResources(x);
    return t.rejection({
      type: "playCard",
      playerId: t.player,
      cardInstanceId: card,
      payment: pay.map((fromHand) => ({ fromHand })),
      attachToInstanceId: null,
      x,
      abilityId: `${PREFIX}09.radiate-action-2`,
      costChoices: { radiated: picked.map(String) },
    });
  };
  assert.ok(play(1, [merc]), "a minion with no flame counter is no legal pick");
  assert.ok(play(2, [t.villain, t.villain]), "the same enemy twice");
  assert.ok(play(2, [t.villain]), "fewer than X");
  assert.equal(play(1, [t.villain]), null, "exactly X with flame counters");
});

test("09 Radiate (action): X = 0 cannot be played", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 2);
  const card = t.hand("09");
  const why = t.rejection({
    type: "playCard",
    playerId: t.player,
    cardInstanceId: card,
    payment: [],
    attachToInstanceId: null,
    x: 0,
    abilityId: `${PREFIX}09.radiate-action-2`,
    costChoices: { radiated: [] },
  });
  assert.ok(why);
});

test("09 Radiate (action): if the form change is blocked (All Tied Up), the counters are still removed but nothing heals", () => {
  const t = setup();
  t.inPlay(ALL_TIED_UP, { attachTo: t.identity });
  t.setCounter(t.villain, "flame", 3);
  t.setDamage(t.identity, 5);
  radiate(t, "radiate-action-2", 1, [t.villain]);
  settle(t);
  assert.equal(flame(t, t.villain), 0, "the cost is paid");
  assert.equal(t.damage(t.identity), 5, "'then': no form change, no heal");
});

// -- 10 Nova Flame ----------------------------------------------------------------------------------------------------

test("10 Nova Flame: exhaust Human Torch, place up to 3 counters, deal 7 damage with overkill", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, merc);
  t.answer(/Place 1 flame counter/);
  t.decline(); // Flame On!
  settle(t);
  assert.equal(t.exhausted(t.identity), true);
  assert.notEqual(t.zoneKind(merc), "playArea");
  assert.equal(t.damage(t.villain), 7 - 3, "overkill: the excess goes to the villain");
});

test("10 Nova Flame (review 4801848008, Q16): with room for a counter, placing none is not offered", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, merc);
  const labels = t.prompt.options.map((o) => o.label);
  assert.deepEqual(labels, ["Place 3 flame counters", "Place 2 flame counters", "Place 1 flame counter"]);
});

test("10 Nova Flame (review 4801848008): an enemy at the cap may take none; no Flame On!, and the 7 damage", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 3);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, t.villain);
  assert.ok(t.prompt.options.some((o) => o.label === "Place no flame counters"));
  t.answer(/Place 3 flame counters/);
  assert.equal(offers(t, "01a.flame-on"), false);
  settle(t);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.damage(t.villain), 7);
});

test("10 Nova Flame (review 4801848008): Hydro-Man takes no counter, only the 7 damage", () => {
  const t = setup();
  const hydro = t.encounterInPlay("11");
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, hydro);
  t.answer(/Place no flame counters/);
  settle(t);
  assert.equal(flame(t, hydro), 0);
  assert.equal(t.damage(hydro), 7);
  assert.equal(t.damage(t.villain), 0);
});

test("10 Nova Flame (review 4801848008): a minion Flame On! defeats takes no 7 damage, and nothing overkills", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setDamage(merc, 2); // 1 hit point left
  t.giveResources(4);
  const nova = t.hand("10");
  const before = t.events.length;
  t.play(nova);
  pick(t, merc);
  t.answer(/Place 1 flame counter/);
  respond(t, "01a.flame-on");
  settle(t);
  assert.equal(t.zoneKind(merc), "encounterDiscard");
  const damage = t.events.slice(before).filter((e) => e.type === "damageDealt");
  assert.deepEqual(
    damage.map((e) => [e.targetInstanceId, e.amount]),
    [[String(merc), 1]],
    "only Flame On!'s 1 damage: no 7 to a minion that left play",
  );
  assert.equal(t.damage(t.villain), 0, "no overkill from the stale target");
  assert.equal(t.zoneKind(nova), "discard");
  assert.equal(t.exhausted(t.identity), true);
  assert.equal(t.state.pendingChoice ?? null, null);
});

// "Up to 3" is fully resolved by placing none when none can be placed (do as much as you can: FFG ruling, September 10,
// 2026 - Ruling 1), so the 7 damage after "then" follows; it is why a capped enemy is a valid target at all (RRG 1.8
// "Target", p. 42; FFG rulings March 19, 2026 - Ruling 2 and April 30, 2026 - Ruling 1; SDK thread verdict).
test("10 Nova Flame (review 4805108075): an enemy at the cap, placing none, still takes the 7 damage after \"then\"", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 3);
  t.giveResources(4);
  t.play(t.hand("10"));
  pick(t, t.villain);
  t.answer(/Place no flame counters/);
  settle(t);
  assert.equal(flame(t, t.villain), 3);
  assert.equal(t.damage(t.villain), 7);
  assert.equal(t.eventsOf("thenSkipped").length, 0);
});

test("10 Nova Flame: not playable with Human Torch exhausted", () => {
  const t = setup();
  t.setExhausted(t.identity, true);
  t.giveResources(4);
  assert.equal(t.canPlay(t.hand("10")), false);
});

// -- 11 Hydro-Man -----------------------------------------------------------------------------------------------------

test("11 Hydro-Man: cannot have flame counters placed on him", () => {
  const t = setup();
  const hydro = t.encounterInPlay("11");
  const spark = t.inPlay("06");
  t.useAbility(spark, "06.spark-action");
  // Spark cannot affect him, so he is no valid target (RRG 1.8 "Target", p. 42); Nova Flame's "Hydro-Man takes no
  // counter" test covers an effect that places none on him.
  assert.deepEqual(optionIds(t), [String(t.villain)]);
  pick(t, t.villain);
  settle(t);
  assert.equal(flame(t, hydro), 0);
  // Any other enemy still takes them.
  const u = setup();
  const shocker = u.encounterInPlay(SHOCKER);
  u.useAbility(u.inPlay("06"), "06.spark-action");
  pick(u, shocker);
  settle(u);
  assert.equal(flame(u, shocker), 1);
});

test("11 Hydro-Man: as a boost card, he is put into play engaged with you", () => {
  const t = setup();
  const hydro = t.encounterTop("11");
  t.endTurn();
  settle(t);
  assert.equal(t.zoneKind(hydro), "playArea");
  assert.equal(t.instance(hydro).engagedWith, t.player);
});

// -- 12 Dam It --------------------------------------------------------------------------------------------------------

test("12 Dam It: when revealed, removes all flame counters from enemies and adds 1 threat per counter removed", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 3);
  t.setCounter(merc, "flame", 2);
  const dam = t.encounterTop("12");
  villainPhase(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(flame(t, merc), 0);
  assert.equal(t.threat(dam), 1 + 5, "starting threat 1, plus 5 removed");
});

test("12 Dam It: with no flame counters in play it keeps its starting threat", () => {
  const t = setup();
  const dam = t.encounterTop("12");
  villainPhase(t);
  assert.equal(t.threat(dam), 1);
});

// -- 13 Tidal Surge ---------------------------------------------------------------------------------------------------

/** Reveals Tidal Surge in the villain phase and returns the options of its choice (or null if none is asked). */
function revealTidalSurge(t) {
  t.encounterTop("12");
  const surge = t.encounterTop("13");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  let asked = null;
  drive(t, (c) => {
    const opts = c.options ?? [];
    if (!opts.some((o) => /indirect damage/.test(o.label ?? ""))) return null;
    asked = opts.map((o) => o.label);
    return [opts.find((o) => /indirect damage/.test(o.label)).optionId];
  });
  return { asked, surge };
}

test("13 Tidal Surge: with Hydro-Man in play, a ready identity chooses exhaust or 3 indirect damage", () => {
  const t = setup();
  t.encounterInPlay("11");
  const { asked } = revealTidalSurge(t);
  assert.ok(asked?.some((l) => /Exhaust your identity/.test(l)), JSON.stringify(asked));
  assert.ok(asked?.some((l) => /indirect damage/.test(l)));
});

test("13 Tidal Surge (review 4799442090): an exhausted identity is not offered the exhaust option", () => {
  const t = setup();
  t.encounterInPlay("11");
  t.endTurn = ((orig) =>
    function () {
      orig.call(this);
      this.setExhausted(this.identity, true);
      return this;
    })(t.endTurn);
  const { asked } = revealTidalSurge(t);
  assert.ok(asked === null || !asked.some((l) => /Exhaust your identity/.test(l)), JSON.stringify(asked));
});

test("13 Tidal Surge: without Hydro-Man nothing happens (no choice, no damage)", () => {
  const t = setup();
  const { asked } = revealTidalSurge(t);
  assert.equal(asked, null);
  assert.equal(t.damage(t.identity), 0);
});

// -- 14b Flame Off ----------------------------------------------------------------------------------------------------

test("14b Flame Off: flips to alter-ego, removes the counters; 3 or fewer removed: discard it", () => {
  const t = setup();
  t.setCounter(t.villain, "flame", 3);
  const off = t.encounterTop("14b");
  villainPhase(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(t.zoneKind(off), "encounterDiscard");
});

test("14b Flame Off: 4 or more removed (across enemies): remove it from the game", () => {
  const t = setup();
  const merc = t.encounterInPlay(SHOCKER);
  t.setCounter(t.villain, "flame", 3);
  t.setCounter(merc, "flame", 1);
  const off = t.encounterTop("14b");
  villainPhase(t);
  assert.equal(flame(t, t.villain), 0);
  assert.equal(flame(t, merc), 0);
  assert.equal(t.zoneKind(off), "removedFromGame");
});
