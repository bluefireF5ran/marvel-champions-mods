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

// One test (or more) per scripted ability, against the printed text, in the Mole Man scenario itself (Monster Isle and
// the four Subterranean Exits enter play at setup). Run with `node --test "packs/ff-mole-man-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: ATK 2). Fillers: Hydra Mercenary (01101, a minion with no star icon and no
// Subterranean trait). Star-icon cards: Cover of Darkness (10, attachment, no trait).

const SCENARIO = "ff-mole-man-dh-mole-man";
const FILLER = "01101";
const EXIT_CODES = ["06a", "07a", "08a", "09a"];
const start = (opts = {}) => abilityTest(pack, { scenario: SCENARIO, ...opts });
const promptKind = (t) => t.prompt?.prompt.kind;
const exits = (t) => EXIT_CODES.map((c) => t.instancesOf(c)[0]);
const isle = (t) => t.instancesOf("05")[0];
const moloids = (t, id) => t.counter(id, "moloid");
const deck = (t) => t.state.encounterDecks.e1.deck;
const discarded = (t) => t.state.encounterDecks.e1.discard;
const codeOf = (t, id) => String(t.state.instances[id].cardId).split(".").pop();
const flipped = (t, id) => Boolean(t.state.instances[id].flipped);

/** Puts these cards on top of the encounter deck, the first listed on top. Returns their ids in the same order. */
function stack(t, ...codes) {
  const ids = [];
  for (const c of [...codes].reverse()) ids.unshift(t.encounterTop(c));
  return ids;
}

/** Moves a card to a play area of the scenario by surgery (no reveal, no When Revealed). */
function engaged(t, code) {
  const id = t.encounterTop(code);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => x !== id) }]),
    ),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, playArea: [...p.playArea.filter((x) => x !== id), id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], engagedWith: t.player, controllerId: null, faceup: true } },
  }));
  return id;
}

/** Answers prompts until none is left: `pick` names an option (null declines), else a default. */
function drive(t, pick = () => undefined, stop = () => false) {
  for (let i = 0; i < 120 && t.prompt && !stop(t) && !t.state.outcome; i++) {
    if (process.env.TRACE)
      console.log("PROMPT", promptKind(t), JSON.stringify(t.prompt.prompt).slice(0, 220), "|", t.options().join(" | "));
    const want = pick(t);
    if (want === null) t.decline();
    else if (Array.isArray(want)) t.answer(...want);
    else if (want !== undefined) t.answer(want);
    else if (promptKind(t) === "declareDefender") t.answer("No defense");
    else if (t.prompt.minSelections === 0) t.decline();
    else t.answer(...t.prompt.options.slice(0, t.prompt.minSelections).map((o) => o.optionId));
  }
}

const setStage = (t, stageIndex) =>
  t.update((s) => ({ ...s, villains: s.villains.map((v) => ({ ...v, stageIndex, lastStageIndex: Math.max(v.lastStageIndex, stageIndex) })) }));

// ===========================================================================================================
// 01 Mole Man: Radar Sense I-III
// ===========================================================================================================

const dug = (t, id) => discarded(t).includes(id);

test("01 Radar Sense I: attacking Mole Man digs 2; 1 star icon discarded reduces the damage by 1", () => {
  const t = start();
  const top = stack(t, "10", FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, false], "the top 2 cards dug");
  assert.equal(t.damage(t.villain), 1, "ATK 2 - 1 star");
});

test("01 Radar Sense I: no star icon discarded, full damage", () => {
  const t = start();
  stack(t, FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 2);
});

test("01 Radar Sense II: digs 3; 2 star icons reduce the damage by 2", () => {
  const t = start();
  setStage(t, 1);
  const top = stack(t, "10", FILLER, "10", FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, true, false]);
  assert.equal(t.damage(t.villain), 0, "ATK 2 - 2 stars");
});

test("01 Radar Sense III: digs 4", () => {
  const t = start();
  setStage(t, 2);
  const top = stack(t, FILLER, FILLER, FILLER, "10", FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, true, true, false]);
  assert.equal(t.damage(t.villain), 1, "ATK 2 - 1 star (the fourth card)");
});

// ===========================================================================================================
// 04 Amassing the Moloids
// ===========================================================================================================

test("04a Setup: the game starts on stage 1B with 2 threat; not in campaign mode, Mole Man's Stave stays in the deck", () => {
  const t = start();
  assert.equal(t.threat(t.mainScheme), 2);
  assert.equal(t.zoneKind(t.instancesOf("11")[0]), "encounterDeck");
  for (const e of exits(t)) assert.equal(moloids(t, e), 0);
});

test("04b: a Subterranean minion dug places 1 Moloid counter on the Exit with the fewest", () => {
  const t = start();
  const [a, b, c, d] = exits(t);
  t.setCounter(a, "moloid", 2).setCounter(b, "moloid", 1).setCounter(d, "moloid", 3);
  stack(t, "14", FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual([a, b, c, d].map((e) => moloids(t, e)), [2, 1, 1, 3], "the empty Exit got it");
});

test("04b: ties: the first player chooses among the fewest", () => {
  const t = start();
  const [a, b, c, d] = exits(t);
  t.setCounter(a, "moloid", 2).setCounter(b, "moloid", 2);
  stack(t, "16", FILLER);
  t.basicAttack(t.identity, t.villain);
  let offered = null;
  drive(t, (x) => {
    if (x.prompt.prompt.slot === "moloidExit") offered = x.prompt.options.map((o) => o.optionId).sort();
    return undefined;
  });
  assert.equal(moloids(t, c) + moloids(t, d), 1, "one counter, on one of the two empty Exits");
  assert.deepEqual([moloids(t, a), moloids(t, b)], [2, 2]);
  assert.deepEqual(offered, [c, d].sort(), "a choice between the two tied Exits");
});

test("04b: a non-Subterranean card dug places nothing", () => {
  const t = start();
  stack(t, FILLER, "10");
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual(exits(t).map((e) => moloids(t, e)), [0, 0, 0, 0]);
});

// ===========================================================================================================
// 06a-09a Subterranean Exit: the fifth Moloid counter; 13 Giganto When Revealed
// ===========================================================================================================

test("06a-09a + 13: a fifth Moloid counter reveals Giganto instead (+1 threat), and Giganto flips that full Exit", () => {
  const t = start();
  const ex = exits(t);
  for (const e of ex) t.setCounter(e, "moloid", 4);
  stack(t, "14", FILLER);
  const threat = t.threat(t.mainScheme);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  const giganto = t.instancesOf("13").filter((id) => t.zoneKind(id) !== "encounterDeck" && !dug(t, id));
  assert.equal(giganto.length, 1, "one Giganto revealed into play");
  assert.equal(t.threat(t.mainScheme), threat + 1, "1[per_hero] threat");
  assert.equal(ex.filter((e) => flipped(t, e)).length, 1, "one Exit flipped");
  for (const e of ex.filter((x) => !flipped(t, x))) assert.equal(moloids(t, e), 4, "no fifth counter anywhere");
});

// A stand-in pack whose events put a minion into play from wherever it is, without revealing it.
const fixtureEvent = (n, name) => ({
  id: `x.ff-fixture-dh.0${n}`,
  name,
  setCode: "ff-fixture-dh",
  cycleId: "ff-fixture-dh",
  collectorNumber: String(n),
  quantityInSet: 1,
  unique: false,
  type: "event",
  aspect: "basic",
  deckLimit: 3,
  cost: 0,
  resourceIcons: {},
  traits: [],
  keywords: [],
  text: { printed: "", current: "" },
  abilities: [{ id: `x.ff-fixture-dh.0${n}.action` }],
});
const PUT_INTO_PLAY = {
  manifest: { ...pack.manifest, id: "ff-fixture-dh", name: "ff-fixture-dh" },
  files: new Map(),
  cards: [fixtureEvent(1, "Put Giganto into Play"), fixtureEvent(2, "Put Moloid Diggers into Play")],
  decks: [],
  abilities: sdk.definePackAbilities({
    "x.ff-fixture-dh.01.action": sdk.action(sdk.putIntoPlay(sdk.find(sdk.query("minion", { name: "Giganto" })), sdk.you)),
    "x.ff-fixture-dh.02.action": sdk.action(
      sdk.putIntoPlay(sdk.find(sdk.query("minion", { name: "Moloid Diggers" })), sdk.you),
    ),
  }),
};
const inPlay = (t, code) => t.instancesOf(code).filter((id) => t.zoneKind(id) === "playArea");

test("13 Giganto: cannot enter play unless revealed: an effect that puts it into play does not", () => {
  const t = start({ extraPacks: [PUT_INTO_PLAY] });
  t.play(t.hand("x.ff-fixture-dh.02")).answerAll();
  assert.ok(inPlay(t, "14").length > 0, "control: the same effect puts Moloid Diggers into play");
  t.play(t.hand("x.ff-fixture-dh.01")).answerAll();
  assert.equal(inPlay(t, "13").length, 0, "Giganto stays out of play");
});

test("13 Giganto: with no Exit at 4 counters, discard it and dig 4", () => {
  const t = start();
  t.setCounter(exits(t)[0], "moloid", 3);
  // The villain phase: Mole Man's boost card (a filler), then Giganto dealt to the player.
  const [boostCard, giganto, ...rest] = stack(t, FILLER, "13", FILLER, FILLER, FILLER, FILLER, FILLER);
  t.endTurn();
  drive(t);
  assert.ok(dug(t, giganto), "Giganto discarded");
  assert.deepEqual(rest.map((id) => dug(t, id)), [true, true, true, true, false], "dig 4");
  assert.ok(!exits(t).some((e) => flipped(t, e)));
  void boostCard;
});

test("13 Giganto boost reveals it; a second Giganto in the same phase cannot flip (max once per phase)", () => {
  const t = start();
  const [a, b] = exits(t);
  t.setCounter(a, "moloid", 4).setCounter(b, "moloid", 4);
  const [boosted, dealt] = stack(t, "13", "13", FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  t.endTurn();
  drive(t);
  assert.notEqual(t.zoneKind(boosted), "encounterDeck");
  assert.ok(!dug(t, boosted), "the boost card revealed Giganto, now in play");
  assert.equal([a, b].filter((e) => flipped(t, e)).length, 1, "only one Exit flipped this phase");
  assert.ok(dug(t, dealt), "the second Giganto could not flip: discarded");
});

// ===========================================================================================================
// 05 Monster Isle
// ===========================================================================================================

test("05 Hero Action: exhaust your hero, move ATK (2) Moloid counters from 1 Exit to other environments", () => {
  const t = start();
  const [a, b] = exits(t);
  t.setCounter(a, "moloid", 3);
  t.useAbility(isle(t), "05.hero-action");
  drive(t);
  assert.ok(t.exhausted(t.identity), "hero exhausted");
  assert.equal(moloids(t, a), 1, "2 moved off");
  const elsewhere = [isle(t), ...exits(t).slice(1)].reduce((n, id) => n + moloids(t, id), 0);
  assert.equal(elsewhere, 2, "2 placed on other environments");
  assert.equal(moloids(t, a) + elsewhere, 3, "moved, not added");
  void b;
});

test("05 Hero Action: X is capped at the counters on that Exit", () => {
  const t = start();
  const [a] = exits(t);
  t.setCounter(a, "moloid", 1);
  t.useAbility(isle(t), "05.hero-action");
  drive(t);
  assert.equal(moloids(t, a), 0);
  assert.equal([isle(t), ...exits(t).slice(1)].reduce((n, id) => n + moloids(t, id), 0), 1);
});

test("05 If there are 4 copies of Giganto in the victory display, the players win", () => {
  const t = start();
  const gigantos = t.instancesOf("13");
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => !gigantos.includes(x)) }]),
    ),
    victoryDisplay: [...s.victoryDisplay, ...gigantos],
  }));
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  // The engine records every win as `villainDefeated`; Mole Man has no damage.
  assert.equal(t.state.outcome?.result, "win");
  assert.equal(t.damage(t.villain), 0);
});

test("05: 3 copies of Giganto in the victory display do not win", () => {
  const t = start();
  const gigantos = t.instancesOf("13").slice(0, 3);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => !gigantos.includes(x)) }]),
    ),
    victoryDisplay: [...s.victoryDisplay, ...gigantos],
  }));
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  assert.equal(t.state.outcome, null);
});

// ===========================================================================================================
// 10 Cover of Darkness, 11 Mole Man's Stave, 12 Mole Man's Visor (attachments, surgery-attached to Mole Man)
// ===========================================================================================================

/** Attaches an encounter attachment to Mole Man by surgery. */
function attachToVillain(t, code) {
  const id = t.encounterTop(code);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => x !== id) }]),
    ),
    instances: {
      ...s.instances,
      [id]: { ...s.instances[id], attachedTo: t.villain, faceup: true },
      [t.villain]: { ...s.instances[t.villain], attachments: [...s.instances[t.villain].attachments, id] },
    },
  }));
  return id;
}

test("10 Cover of Darkness: each dig is increased by 2 (Radar Sense I digs 4)", () => {
  const t = start();
  attachToVillain(t, "10");
  const top = stack(t, FILLER, FILLER, FILLER, FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, true, true, false]);
});

test("10 Cover of Darkness Hero Response: after a Giganto is added to the victory display, discard this card", () => {
  const t = start();
  const cover = attachToVillain(t, "10");
  const giganto = engaged(t, "13");
  t.setDamage(giganto, 20);
  t.basicAttack(t.identity, giganto);
  drive(t, (x) => (x.options().some((o) => /Cover of Darkness|hero-response|Discard/i.test(o)) ? x.options().find((o) => /Cover of Darkness|hero-response|Discard/i.test(o)) : undefined));
  assert.equal(t.zoneKind(giganto), "victoryDisplay");
  assert.notEqual(t.hostOf(cover), t.villain, "Cover of Darkness discarded");
});

test("10 Cover of Darkness boost: dig 2", () => {
  const t = start();
  const [cover, ...rest] = stack(t, "10", FILLER, FILLER, FILLER);
  t.endTurn();
  drive(t, undefined, (x) => x.state.round > 1 || false);
  assert.ok(dug(t, cover));
  assert.deepEqual(rest.slice(0, 2).map((id) => dug(t, id)), [true, true]);
});

test("10 Cover of Darkness Hero Response is optional: declined, it stays", () => {
  const t = start();
  const cover = attachToVillain(t, "10");
  const giganto = engaged(t, "13");
  t.setDamage(giganto, 20);
  t.basicAttack(t.identity, giganto);
  drive(t, () => null);
  assert.equal(t.zoneKind(giganto), "victoryDisplay");
  assert.equal(t.hostOf(cover), t.villain);
});

/** Ends the turn and resolves the villain phase, answering prompts with `pick`. */
function villainPhase(t, pick) {
  t.endTurn();
  drive(t, pick);
}

test("11 Mole Man's Stave: Mole Man attacks and damages your hero, dig 1", () => {
  const t = start();
  attachToVillain(t, "11");
  // The villain phase: Mole Man's boost card, his attack (the Stave digs 1), then the card dealt to the player.
  const [boostCard, digged, dealt, after] = stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(t.damage(t.identity) > 0, "damaged");
  assert.ok(dug(t, boostCard), "the boost card");
  assert.ok(dug(t, digged), "dig 1");
  assert.notEqual(t.zoneKind(dealt), "encounterDeck", "dealt to the player");
  assert.equal(t.zoneKind(after), "encounterDeck");
});

test("11 Mole Man's Stave: an ally defends, your hero is not damaged, no dig", () => {
  const t = start();
  attachToVillain(t, "11");
  t.inPlay("01002"); // Black Cat
  const [boostCard, dealt, after] = stack(t, FILLER, FILLER, FILLER);
  villainPhase(t, (x) => (promptKind(x) === "declareDefender" ? "Black Cat" : undefined));
  assert.equal(t.damage(t.identity), 0);
  assert.ok(dug(t, boostCard));
  assert.notEqual(t.zoneKind(dealt), "encounterDeck", "dealt to the player, not dug");
  assert.ok(!dug(t, dealt));
  assert.equal(t.zoneKind(after), "encounterDeck");
});

test("11 Mole Man's Stave Hero Action: spend [energy][physical] to discard it", () => {
  const t = start();
  const stave = attachToVillain(t, "11");
  const pay = [t.hand("01088"), t.hand("01090")];
  t.useAbility(stave, "11.hero-action", pay);
  drive(t);
  assert.notEqual(t.hostOf(stave), t.villain);
  assert.ok(dug(t, stave), "in the encounter discard pile");
});

test("11 Mole Man's Stave boost: dig 3", () => {
  const t = start();
  const [stave, ...rest] = stack(t, "11", FILLER, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(dug(t, stave));
  // The dealt card is the first after the boost's dig 3.
  assert.deepEqual(rest.slice(0, 3).map((id) => dug(t, id)), [true, true, true]);
});

test("12 Mole Man's Visor: after your hero damages Mole Man, choose dig 2", () => {
  const t = start();
  attachToVillain(t, "12");
  const top = stack(t, FILLER, FILLER, FILLER, FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t, (x) => (x.options().includes("Dig 2") ? "Dig 2" : undefined));
  // Radar Sense digs 2, then the Visor digs 2.
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, true, true, false]);
  assert.equal(t.damage(t.identity), 0);
});

test("12 Mole Man's Visor: or take 1 damage", () => {
  const t = start();
  attachToVillain(t, "12");
  const top = stack(t, FILLER, FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t, (x) => (x.options().includes("Take 1 damage") ? "Take 1 damage" : undefined));
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, false]);
  assert.equal(t.damage(t.identity), 1);
});

test("12 Mole Man's Visor Hero Response: after moving 2 Moloid counters with Monster Isle, discard it", () => {
  const t = start();
  const visor = attachToVillain(t, "12");
  t.setCounter(exits(t)[0], "moloid", 3);
  t.useAbility(isle(t), "05.hero-action");
  let offered = false;
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers" || x.options().some((o) => /Visor/.test(o))) {
      offered = true;
      return x.options().find((o) => /Visor/.test(o));
    }
    return undefined;
  });
  assert.ok(offered, "the response is offered");
  assert.ok(dug(t, visor), "Visor discarded");
});

test("12 Mole Man's Visor Hero Response: moving only 1 counter does not offer it", () => {
  const t = start();
  const visor = attachToVillain(t, "12");
  t.setCounter(exits(t)[0], "moloid", 1);
  t.useAbility(isle(t), "05.hero-action");
  let offered = false;
  drive(t, (x) => {
    if (x.options().some((o) => /Visor/.test(o))) offered = true;
    return undefined;
  });
  assert.ok(!offered);
  assert.equal(t.hostOf(visor), t.villain);
});

test("12 Mole Man's Visor: with 2 players, the player whose hero dealt the damage takes it", () => {
  const t0 = start({ players: [{ hero: "01010a" }] });
  attachToVillain(t0, "12");
  stack(t0, FILLER, FILLER, FILLER);
  t0.endTurn();
  drive(t0);
  const p2 = t0.as("p2");
  const before = [t0.damage(t0.identity), p2.damage(p2.identity)];
  p2.basicAttack(p2.identity, p2.villain);
  drive(p2, (x) => (x.options().includes("Take 1 damage") ? "Take 1 damage" : undefined));
  assert.deepEqual([t0.damage(t0.identity), p2.damage(p2.identity)], [before[0], before[1] + 1]);
});

// ===========================================================================================================
// 06b-09b the flipped Exits (Giganto's buffs)
// ===========================================================================================================

/** Flips the Exit `code` by surgery (its other face, no flip ability). */
const flipExit = (t, code) => {
  const id = t.instancesOf(code)[0];
  t.update((s) => ({ ...s, instances: { ...s.instances, [id]: { ...s.instances[id], flipped: true } } }));
  return id;
};

test("06b Vicious!: Giganto gets +3[per_hero] hit points (survives 2 more damage than printed)", () => {
  for (const [flip, survives] of [[true, true], [false, false]]) {
    const t = start();
    if (flip) flipExit(t, "06a");
    const giganto = engaged(t, "13");
    const hp = pack.cards.find((c) => c.id.endsWith(".13")).hp;
    t.setDamage(giganto, hp - 1);
    t.basicAttack(t.identity, giganto);
    drive(t);
    assert.equal(t.zoneKind(giganto) !== "victoryDisplay", survives, `flipped: ${flip}`);
  }
});

test("08b Protective!: Giganto gains guard (Mole Man cannot be attacked)", () => {
  const t = start();
  flipExit(t, "08a");
  engaged(t, "13");
  const cmd = { type: "basicAttack", playerId: t.player, attackerInstanceId: t.identity, targetInstanceId: t.villain };
  const u = start();
  engaged(u, "13");
  assert.ok(t.legal().every((a) => !(a.type === "basicAttack" && a.targetInstanceId === t.villain)), "no attack on Mole Man");
  assert.ok(u.legal().some((a) => JSON.stringify(a).includes(u.villain) && /attack/i.test(JSON.stringify(a))), "unflipped: Mole Man attackable");
  void cmd;
});

/** Runs one villain phase with Giganto engaged, after `prep`; returns the table. */
function gigantoRound(prep) {
  const t = start();
  const giganto = engaged(t, "13");
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  prep(t, giganto);
  villainPhase(t);
  return t;
}

test("06b Vicious!: Giganto gains villainous (one more boost card when he activates)", () => {
  const plain = gigantoRound(() => {});
  const vicious = gigantoRound((t) => flipExit(t, "06a"));
  assert.equal(discarded(vicious).length, discarded(plain).length + 1);
});

test("07b Quickened!: Giganto gets +1 SCH (alter-ego form: 1 more threat)", () => {
  const plain = gigantoRound((t) => t.changeForm("alterEgo"));
  const quick = gigantoRound((t) => {
    flipExit(t, "07a");
    t.changeForm("alterEgo");
  });
  assert.equal(quick.threat(quick.mainScheme), plain.threat(plain.mainScheme) + 1);
});

test("07b Quickened!: Giganto gains quickstrike (attacks as he engages)", () => {
  // More Moloids! dealt in the villain phase puts the fifth counter on Exit 08a: Giganto is revealed after the
  // minions' activations, so only quickstrike can make him attack this phase. He flips 08a (Protective!, nothing for his attack).
  const run = (flip) => {
    const t = start();
    const target = t.instancesOf("08a")[0];
    if (flip) flipExit(t, "07a");
    t.setCounter(target, "moloid", 4);
    stack(t, FILLER, "23", FILLER, FILLER, FILLER, FILLER);
    villainPhase(t, (x) => (x.prompt.options.some((o) => o.optionId === target) ? target : undefined));
    assert.ok(flipped(t, target), "08a flipped by Giganto");
    assert.ok(t.instancesOf("13").some((id) => t.zoneKind(id) !== "encounterDeck" && !dug(t, id)), "Giganto in play");
    return t.damage(t.identity);
  };
  const gigantoAtk = pack.cards.find((c) => c.id.endsWith(".13")).atk;
  assert.equal(run(true), run(false) + gigantoAtk);
});

test("09b Enraged!: Giganto gets +1 ATK", () => {
  const plain = gigantoRound(() => {});
  const enraged = gigantoRound((t) => flipExit(t, "09a"));
  assert.equal(enraged.damage(enraged.identity), plain.damage(plain.identity) + 1);
});

test("09b Enraged!: Giganto's attacks gain piercing (a tough status does not stop them)", () => {
  // Mole Man is stunned (his attack is canceled), so only Giganto attacks the tough hero.
  const prep = (t) => t.setStatus(t.identity, "tough", 1).setStatus(t.villain, "stunned", 1);
  const plain = gigantoRound(prep);
  const enraged = gigantoRound((t) => {
    flipExit(t, "09a");
    prep(t);
  });
  const gigantoAtk = pack.cards.find((c) => c.id.endsWith(".13")).atk;
  assert.equal(plain.damage(plain.identity), 0, "the tough status prevents it");
  assert.equal(enraged.damage(enraged.identity), gigantoAtk + 1, "piercing: the full ATK + 1");
});

// ===========================================================================================================
// 14 Moloid Diggers, 15 Moloid Gargantuan, 16 Moloid Sentry, 18 Tricephalous
// ===========================================================================================================

/** Deals `code` to the player in the villain phase (the first filler is Mole Man's boost card). Returns its id and the cards under it. */
function dealInVillainPhase(t, code, under = 6, pick) {
  const [, card, ...rest] = stack(t, FILLER, code, ...Array(under).fill(FILLER));
  villainPhase(t, pick);
  return [card, rest];
}

test("17 Subterranean Packbeast When Revealed: dig 3; each Moloid Diggers dug enters play engaged with you", () => {
  const t = start();
  const [, beast, , diggers, , other] = stack(t, FILLER, "17", FILLER, "14", FILLER, FILLER, ...Array(6).fill(FILLER));
  villainPhase(t);
  assert.equal(t.zoneKind(beast), "playArea", "Packbeast revealed");
  assert.equal(t.zoneKind(diggers), "playArea", "the Moloid Diggers dug entered play");
  assert.equal(t.instance(diggers).engagedWith, t.player, "engaged with you");
  assert.ok(!dug(t, other), "dig 3 only");
});

/** The lasting +N stat grants on a card (`modifyStat`), as [stat, amount, duration]. */
const grantsOn = (t, id) =>
  t.state.lastingEffects
    .filter((e) => e.kind === "statModifier" && e.targets.includes(id))
    .map((e) => [e.stat, e.amount.value, e.duration.kind])
    .sort();

test("17 Subterranean Packbeast: with no minion put into play it gets +1 ATK and +1 SCH while it stays in play (game #1213)", () => {
  const t = start();
  const [, beast] = stack(t, FILLER, "17", FILLER, FILLER, FILLER, ...Array(6).fill(FILLER));
  villainPhase(t);
  assert.equal(t.zoneKind(beast), "playArea");
  assert.deepEqual(grantsOn(t, beast), [["atk", 1, "whileInPlay"], ["sch", 1, "whileInPlay"]]);
  t.setDamage(beast, 99);
  t.basicAttack(t.identity, beast);
  drive(t);
  assert.notEqual(t.zoneKind(beast), "playArea", "defeated");
  assert.deepEqual(grantsOn(t, beast), [], "the grant ended as it left play");
  // A Moloid Diggers dug and put into play: no bonus.
  const u = start();
  const [, beast2] = stack(u, FILLER, "17", "14", FILLER, FILLER, ...Array(6).fill(FILLER));
  villainPhase(u);
  assert.deepEqual(grantsOn(u, beast2), []);
});

test("14 Moloid Diggers When Revealed: dig X = Subterranean minions in play (itself + 1 engaged)", () => {
  const t = start();
  engaged(t, "16");
  const [card, rest] = dealInVillainPhase(t, "14");
  assert.notEqual(t.zoneKind(card), "encounterDeck");
  assert.deepEqual(rest.slice(0, 3).map((id) => dug(t, id)), [true, true, false]);
});

test("14 Moloid Diggers When Defeated: dig 2", () => {
  const t = start();
  const diggers = engaged(t, "14");
  const top = stack(t, FILLER, FILLER, FILLER);
  t.setDamage(diggers, 5);
  t.basicAttack(t.identity, diggers);
  drive(t);
  assert.ok(dug(t, diggers));
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, false]);
});

test("14 Moloid Diggers boost: reveal this card", () => {
  const t = start();
  const [diggers] = stack(t, "14", FILLER, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(!dug(t, diggers), "revealed, in play");
  assert.notEqual(t.zoneKind(diggers), "encounterDeck");
});

test("15 Moloid Gargantuan: enters play, digs 1; a Subterranean minion dug: Mole Man attacks you", () => {
  const run = (under) => {
    const t = start();
    const [, garg, dugCard] = stack(t, FILLER, "15", under, FILLER, FILLER);
    villainPhase(t);
    assert.notEqual(t.zoneKind(garg), "encounterDeck", "the Gargantuan entered play");
    assert.ok(dug(t, dugCard), "dig 1");
    return t.events.filter((e) => e.type === "attackResolved" && JSON.stringify(e).includes(`"${t.villain}"`)).length;
  };
  if (process.env.TRACE) {
    const t = start();
    stack(t, FILLER, "15", "16", FILLER);
    villainPhase(t);
    console.log(t.events.filter((e) => e.type === "attackResolved").map((e) => JSON.stringify(e)));
  }
  assert.equal(run("16"), 2, "Moloid Sentry dug: Mole Man attacks again");
  assert.equal(run(FILLER), 1, "a non-Subterranean card: his villain-phase attack only");
});

test("16 Moloid Sentry When Defeated: dig 2; boost: dig 2", () => {
  const t = start();
  const sentry = engaged(t, "16");
  const top = stack(t, FILLER, FILLER, FILLER);
  t.setDamage(sentry, 5);
  t.basicAttack(t.identity, sentry);
  drive(t);
  assert.ok(dug(t, sentry));
  assert.deepEqual(top.map((id) => dug(t, id)), [true, true, false]);
  const u = start();
  const [boosted, ...rest] = stack(u, "16", FILLER, FILLER, FILLER, FILLER);
  villainPhase(u);
  assert.ok(dug(u, boosted));
  assert.deepEqual(rest.slice(0, 2).map((id) => dug(u, id)), [true, true]);
});

test("18 Tricephalous: each attack places 1 head counter (max 3); it cannot be defeated with fewer than 3", () => {
  const t = start();
  const tri = engaged(t, "18");
  t.setDamage(tri, 50);
  t.basicAttack(t.identity, tri);
  drive(t);
  assert.notEqual(t.zoneKind(tri), "encounterDiscard");
  assert.ok(!dug(t, tri), "not defeated: 1 head counter");
  assert.equal(t.counter(tri, "head"), 1);
  t.setCounter(tri, "head", 3);
  t.setExhausted(t.identity, false);
  t.basicAttack(t.identity, tri);
  drive(t);
  assert.ok(dug(t, tri), "defeated with 3 head counters");
});

test("18 Tricephalous: head counters stop at 3", () => {
  const t = start();
  const tri = engaged(t, "18");
  t.setCounter(tri, "head", 3);
  t.setDamage(tri, 0);
  t.basicAttack(t.identity, tri);
  drive(t);
  assert.equal(t.counter(tri, "head"), 3);
});

// ===========================================================================================================
// 19 Critical Mass, 20 Overrun with Moloids!, 21 Surfacing Moloids (side schemes)
// ===========================================================================================================

/** Puts a side scheme into play by surgery (no When Revealed). */
const sideScheme = (t, code, threat = 3) => t.encounterInPlay(code, threat);

/** The boost cards Mole Man's villain-phase attack turned over. */
const villainBoosts = (t) =>
  t.events.filter((e) => e.type === "attackResolved" && e.enemyInstanceId === t.villain).map((e) => e.boostIcons);

test("19 Critical Mass: each Exit has a Moloid counter: Mole Man gets 1 additional boost card", () => {
  const run = (counters) => {
    const t = start();
    sideScheme(t, "19");
    exits(t).forEach((e, i) => t.setCounter(e, "moloid", counters[i]));
    const top = stack(t, FILLER, FILLER, FILLER, FILLER);
    villainPhase(t);
    return top.slice(0, 2).map((id) => dug(t, id));
  };
  assert.deepEqual(run([1, 1, 1, 2]), [true, true], "two boost cards, then the dealt card under them");
  assert.deepEqual(run([1, 1, 1, 0]), [true, false], "one boost card; the second filler is dealt");
});

test("19 Critical Mass boost: give Mole Man 1 additional boost card", () => {
  const t = start();
  const [cm, second] = stack(t, "19", FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(dug(t, cm));
  assert.ok(dug(t, second), "a second boost card");
});

test("20 Overrun with Moloids! When Revealed: 1[per_hero] more threat for each Exit in play (4 Exits, 1 player)", () => {
  const run = (flips) => {
    const t = start();
    for (const c of flips) flipExit(t, c);
    const [, overrun] = stack(t, FILLER, "20", FILLER, FILLER);
    villainPhase(t);
    return t.threat(overrun);
  };
  const printed = pack.cards.find((c) => c.id.endsWith(".20")).startingThreat;
  const base = printed.base + printed.perPlayer;
  assert.equal(run([]), base + 4);
  assert.equal(run(["06a"]), base + 3, "a flipped Exit is no longer an Exit");
});

test("20 Overrun with Moloids! boost: 1 threat on the main scheme for each Exit", () => {
  const run = (flips) => {
    const t = start();
    for (const c of flips) flipExit(t, c);
    const [overrun] = stack(t, "20", FILLER, FILLER, FILLER);
    t.changeForm("alterEgo");
    villainPhase(t);
    return t.events.filter((e) => e.type === "threatPlaced" && e.sourceInstanceId === overrun).map((e) => e.amount);
  };
  assert.deepEqual(run([]), [4], "4 Exits");
  assert.deepEqual(run(["06a", "07a"]), [2], "2 Exits left");
});

test("21 Surfacing Moloids When Revealed: dig 2; the first Moloid Diggers dug this turn is revealed", () => {
  const t = start();
  const [, surfacing, a, b, c] = stack(t, FILLER, "21", "14", "14", FILLER, FILLER);
  villainPhase(t);
  assert.notEqual(t.zoneKind(surfacing), "encounterDeck");
  assert.ok(!dug(t, a), "the first Moloid Diggers revealed, in play");
  assert.notEqual(t.zoneKind(a), "encounterDeck");
  assert.ok(dug(t, b), "the second stays discarded (once per turn)");
  void c;
});

test("21 Surfacing Moloids: reveals a Moloid Sentry; not another minion", () => {
  const t = start();
  sideScheme(t, "21");
  const [sentry] = stack(t, "16", FILLER, FILLER);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.ok(!dug(t, sentry), "Moloid Sentry revealed");
  assert.notEqual(t.zoneKind(sentry), "encounterDeck");
  const u = start();
  sideScheme(u, "21");
  const [garg] = stack(u, "15", FILLER, FILLER);
  u.basicAttack(u.identity, u.villain);
  drive(u);
  assert.ok(dug(u, garg), "Moloid Gargantuan stays discarded");
});

test("21 Surfacing Moloids boost: dig 2", () => {
  const t = start();
  const [s, x, y] = stack(t, "21", FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(dug(t, s));
  assert.deepEqual([x, y].map((id) => dug(t, id)), [true, true]);
});

// ===========================================================================================================
// 22 Dark Dealings, 23 More Moloids! (treacheries)
// ===========================================================================================================

test("22 Dark Dealings: Dig 3. Dig 2. Dig 1. (6 cards)", () => {
  const t = start();
  const [, dd, ...rest] = stack(t, FILLER, "22", ...Array(8).fill(FILLER));
  villainPhase(t, (x) => (x.options().includes("Dig 3. Dig 2. Dig 1.") ? "Dig 3. Dig 2. Dig 1." : undefined));
  assert.ok(dug(t, dd));
  assert.deepEqual(rest.slice(0, 7).map((id) => dug(t, id)), [true, true, true, true, true, true, false]);
});

test("22 Dark Dealings: Mole Man schemes", () => {
  const run = (choice) => {
    const t = start();
    stack(t, FILLER, "22", ...Array(8).fill(FILLER));
    villainPhase(t, (x) => (x.options().includes(choice) ? choice : undefined));
    return t;
  };
  const schemed = run("Mole Man schemes");
  const confused = run("Confuse your identity");
  const moleSch = pack.cards.find((c) => c.id.endsWith(".01")).sides[0].stages[0].sch;
  assert.ok(schemed.threat(schemed.mainScheme) >= confused.threat(confused.mainScheme) + moleSch, "Mole Man's SCH (+ his boost)");
  assert.equal(confused.statuses(confused.identity).confused, 1);
  assert.equal(schemed.statuses(schemed.identity).confused, 0);
});

test("23 More Moloids!: 4 counters divided among Exits; X[per_hero] threat for the Exits used", () => {
  const run = (picks) => {
    const t = start();
    const ex = exits(t);
    stack(t, FILLER, "23", FILLER, FILLER);
    const threat = t.threat(t.mainScheme);
    let n = 0;
    villainPhase(t, (x) => {
      const slot = x.prompt.prompt.slot;
      if (slot === "moreExits") return picks.map((i) => ex[i]);
      if (slot === "moreOne") return ex[picks[n++ % picks.length]];
      return undefined;
    });
    return { counters: ex.map((e) => moloids(t, e)), threat: t.threat(t.mainScheme) - threat, t };
  };
  const two = run([0, 2]);
  assert.equal(two.counters.reduce((a, b) => a + b, 0), 4);
  assert.ok(two.counters[0] >= 1 && two.counters[2] >= 1 && two.counters[1] === 0 && two.counters[3] === 0);
  const one = run([1]);
  assert.deepEqual(one.counters, [0, 4, 0, 0]);
  assert.equal(two.threat - one.threat, 1, "X = 2 against X = 1 (1 player)");
});

test("01 + 21: with 2 players, the attacking player resolves Radar Sense's dig (Surfacing reveals the Sentry for them)", () => {
  const t = start({ players: [{ hero: "01010a" }] });
  sideScheme(t, "21");
  t.endTurn();
  drive(t);
  const p2 = t.as("p2");
  const [sentry] = stack(p2, "16", FILLER, FILLER);
  p2.basicAttack(p2.identity, p2.villain);
  drive(p2);
  assert.equal(p2.instance(sentry).engagedWith, "p2");
});
