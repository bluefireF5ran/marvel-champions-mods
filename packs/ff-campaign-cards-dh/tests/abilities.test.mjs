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

// One test (or more) per scripted ability, against the printed text. Run with
// `node --test "packs/ff-campaign-cards-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: hero THW 1, ATK 2; alter-ego Peter Parker REC 3); a second seat gets Carol
// Danvers / Captain Marvel (01010a, alter-ego REC 4). The default scenario is Rhino (ATK 2). Base cards used:
// Combat Training 01057 (Aggression upgrade, cost 2), Heroic Intuition 01065 (Justice upgrade, 2), Defensive Stance
// 08032 (Protection upgrade, 2), Maria Hill 01067 (Leadership ally, 2), Stick-To-Itiveness 44030 (Determination
// upgrade, 2), Tenacity 01093 (basic upgrade, 2), Mockingbird 01083 (basic ally, 3), Web-Shooter 01008 and
// Spider-Tracer 01007 (Spider-Man upgrades, 1), Hydra Mercenary 01101 (minion, ATK 1, SCH 0, 1 boost icon) and
// Shocker 01103 (minion, ATK 2, SCH 1).
//
// The campaign box (ff-campaign-dh, #1222) does not exist yet. Its part here is played by a fixture pack whose two
// events stand in for it: 01 puts the four obligations into play in the villain's area (booklet p. 10, setup of
// scenario 5; game #1198 `putIntoPlay(..., { villainArea: true })`), 02 places 5 item counters on Find Invisible
// Components (to reach the flip without paying for upgrades), and 03 gives Namor +2 ATK until the end of the round.

const { action, putIntoPlay, find, query, you, addCounters, definePackAbilities } = sdk;
const OBLIGATIONS = ["Extinguish Fires", "Find Invisible Components", "Repair Security System", "Fix H.E.R.B.I.E."];
const fixtureEvent = (n, name) => ({
  id: `x.ff-campaign-dh.0${n}`,
  name,
  setCode: "ff-campaign-dh",
  cycleId: "ff-campaign-dh",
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
  abilities: [{ id: `x.ff-campaign-dh.0${n}.action` }],
});
const CAMPAIGN_BOX = {
  manifest: { ...pack.manifest, id: "ff-campaign-dh", name: "ff-campaign-dh stand-in" },
  files: new Map(),
  cards: [fixtureEvent(1, "Place Obligations"), fixtureEvent(2, "Place Items")],
  decks: [],
  abilities: definePackAbilities({
    "x.ff-campaign-dh.01.action": action(
      ...OBLIGATIONS.map((n) => putIntoPlay(find(query("obligation", { name: n })), you, { villainArea: true })),
    ),
    "x.ff-campaign-dh.02.action": action(
      addCounters("item", 5, find(query("obligation", { name: "Find Invisible Components" }))),
    ),
    "x.ff-campaign-dh.03.action": action(sdk.modifyStat("atk", 2, sdk.each(query("ally", { name: "Namor" })), "endOfRound")),
  }),
};
CAMPAIGN_BOX.cards.push(fixtureEvent(3, "Pump Namor"));

const PREFIX = "x.ff-campaign-cards-dh";
const FILLER = "01101";
const one = (opts = {}) => abilityTest(pack, { extraPacks: [CAMPAIGN_BOX], ...opts });
const two = (opts = {}, p2 = {}) => abilityTest(pack, { extraPacks: [CAMPAIGN_BOX], ...opts, players: [p2] });
const inst = (t, id) => t.state.instances[id];
const cardOf = (t, id) => inst(t, id).cardId;
const handOf = (t, seat) => t.state.players.find((p) => p.playerId === seat).hand;
const promptKind = (t) => t.prompt?.prompt.kind;

/** Puts the four obligations into the villain's area as the campaign does (fixture event 01). */
function placeObligations(t) {
  const ids = ["36a", "37a", "38a", "39a"].map((c) => t.encounterTop(c));
  t.play(t.hand("x.ff-campaign-dh.01")).answerAll();
  return Object.fromEntries(["36a", "37a", "38a", "39a"].map((c, i) => [c, ids[i]]));
}

/** Answers prompts until none is left: `pick` names an option (null declines), else a default. */
function drive(t, pick = () => undefined, stop = () => false) {
  for (let i = 0; i < 150 && t.prompt && !stop(t) && !t.state.outcome; i++) {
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

/** Ends the turns of every seat in order, then runs the villain phase to the next round. */
function villainPhase(t, pick) {
  const round = t.state.round;
  for (const seat of t.players) if (t.state.round === round && !t.prompt) t.as(seat).endTurn();
  drive(t, pick, (x) => x.state.round > round);
}

/** Puts these cards on top of the encounter deck, the first listed on top. */
function stack(t, ...codes) {
  const ids = [];
  for (const c of [...codes].reverse()) ids.unshift(t.encounterTop(c));
  return ids;
}

/** Deals an encounter card from the deck to the player, facedown, by surgery (the ff-annihilus-dh tests' helper). */
function dealByHand(t, code) {
  const id = t.encounterTop(code);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => x !== id) }]),
    ),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, dealtEncounter: [...p.dealtEncounter, id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], faceup: false } },
  }));
  return id;
}

/** A play command for `card` paid only with the named resource ability of `source`. */
function payWith(t, card, source, slug) {
  const cmd = t.playCommand(card, { pay: [] });
  return { ...cmd, payment: [{ ability: { instanceId: source, abilityId: t.abilityIdOf(slug) } }] };
}
/** The resources the last resource ability generated (types with none left out). */
const lastPool = (t) =>
  Object.fromEntries(Object.entries(t.eventsOf("resourcesGenerated").at(-1)?.pool ?? {}).filter(([, n]) => n > 0));
/** Answers a "choose a player" prompt with `seat`. */
const pickPlayer = (seat) => (x) => (promptKind(x) === "choosePlayer" ? seat : undefined);

// ===========================================================================================================
// 30-33 Moloids: Korr, Mik, Tong, Turg
// ===========================================================================================================

const MOLOIDS = [
  { code: "30", slug: "korr", aspect: "aggression", extra: "physical", own: "01057", other: "01065" },
  { code: "31", slug: "mik", aspect: "justice", extra: "mental", own: "01065", other: "08032" },
  { code: "32", slug: "tong", aspect: "protection", extra: "energy", own: "08032", other: "01067" },
  { code: "33", slug: "turg", aspect: "leadership", extra: "mental", own: "01067", other: "01057" },
];

for (const m of MOLOIDS) {
  const name = pack.cards.find((c) => c.id === `${PREFIX}.${m.code}`).name;
  test(`${m.code} ${name}: discard -> [${m.extra}][wild] for a ${m.aspect} card (cost 2 paid in full); it is discarded`, () => {
    const t = one();
    const moloid = t.inPlay(m.code);
    const card = t.hand(m.own);
    t.do(payWith(t, card, moloid, `${m.code}.${m.slug}-resource-${m.aspect}`));
    t.answerAll();
    assert.deepEqual(lastPool(t), { [m.extra]: 1, wild: 1 });
    assert.equal(t.zoneKind(moloid), "discard");
    assert.notEqual(t.zoneKind(card), "hand", "the card was played");
  });

  test(`${m.code} ${name}: [${m.extra}][wild] for a Determination (purple) card too`, () => {
    const t = one();
    const moloid = t.inPlay(m.code);
    const card = t.hand("44030");
    t.do(payWith(t, card, moloid, `${m.code}.${m.slug}-resource-${m.aspect}`));
    t.answerAll();
    assert.deepEqual(lastPool(t), { [m.extra]: 1, wild: 1 });
    assert.equal(t.zoneKind(card), "attachment", "played, attached to the hero");
  });

  test(`${m.code} ${name}: not the two resources for a card of another aspect, a basic or a hero card`, () => {
    const t = one();
    const moloid = t.inPlay(m.code);
    for (const code of [m.other, "01093", "01008"]) {
      const why = t.rejection(payWith(t, t.hand(code), moloid, `${m.code}.${m.slug}-resource-${m.aspect}`));
      assert.match(String(why), /no_valid_target/, `${code}: ${why}`);
    }
    assert.equal(t.zoneKind(moloid), "playArea");
  });

  test(`${m.code} ${name}: otherwise one [wild] (pays cost-1 Web-Shooter; not enough for a cost-2 card)`, () => {
    const t = one();
    const moloid = t.inPlay(m.code);
    assert.match(String(t.rejection(payWith(t, t.hand(m.own), moloid, `${m.code}.${m.slug}-resource`))), /insufficient/);
    const shooter = t.hand("01008");
    t.do(payWith(t, shooter, moloid, `${m.code}.${m.slug}-resource`));
    t.answerAll();
    assert.deepEqual(lastPool(t), { wild: 1 });
    assert.equal(t.zoneKind(moloid), "discard");
    assert.equal(t.zoneKind(shooter), "attachment", "played");
  });
}

// ===========================================================================================================
// 34 Namor (ally)
// ===========================================================================================================

/**
 * Namor (ATK 4; made tough, so his 2 consequential damage does not defeat him) attacks `target` (a minion code, or
 * the villain) that already has `damage` on it. Returns whether his response was offered and how many cards p1 drew.
 */
function namorAttacks(t, target, damage, pick) {
  const namor = t.inPlay("34");
  t.setStatus(namor, "tough");
  const minion = target === "villain" ? t.villain : t.encounterInPlay(target);
  t.setDamage(minion, damage);
  for (let i = 0; i < 5; i++) t.deckTop("01087");
  const before = handOf(t, "p1").length;
  t.basicAttack(namor, minion);
  let offered = false;
  drive(t, (x) => {
    if (x.options().some((o) => /Namor/.test(o))) {
      offered = true;
      return pick ? pick(x) : x.options().find((o) => /Namor/.test(o));
    }
    return undefined;
  });
  return { namor, minion, drawn: handOf(t, "p1").length - before, offered };
}

test("34 Namor [star]: his ATK cannot exceed 4, so +2 ATK still deals 4 damage", () => {
  const run = (pump) => {
    const t = one({ form: "hero" });
    const namor = t.inPlay("34");
    t.setStatus(namor, "tough");
    if (pump) t.play(t.hand("x.ff-campaign-dh.03")).answerAll();
    t.basicAttack(namor, t.villain);
    drive(t, () => null);
    return t.damage(t.villain);
  };
  assert.equal(run(false), 4, "printed ATK 4");
  assert.equal(run(true), 4, "capped at 4");
});

test("34 Namor Hero Response: defeats a Shocker (3 HP) with 2 damage on it: 3 points of excess -> draws 3", () => {
  const t = one({ form: "hero" });
  const r = namorAttacks(t, "01103", 2);
  assert.equal(t.zoneKind(r.minion), "encounterDiscard");
  assert.equal(r.offered, true);
  assert.equal(r.drawn, 3);
});

test("34 Namor Hero Response: an undamaged Shocker: 1 point of excess -> draws 1", () => {
  const t = one({ form: "hero" });
  const r = namorAttacks(t, "01103", 0);
  assert.equal(r.drawn, 1);
});

test("34 Namor Hero Response: optional, declined -> draws nothing", () => {
  const t = one({ form: "hero" });
  const r = namorAttacks(t, "01103", 2, () => null);
  assert.equal(r.offered, true);
  assert.equal(r.drawn, 0);
});

test("34 Namor Hero Response: exact lethal (Sandman, 4 HP) has no excess: not offered (owner ruling 2026-12-05)", () => {
  const t = one({ form: "hero" });
  const r = namorAttacks(t, "01102", 0);
  assert.equal(t.zoneKind(r.minion), "encounterDiscard");
  assert.equal(r.offered, false);
  assert.equal(r.drawn, 0);
});

test("34 Namor Hero Response: no defeat (he attacks Rhino), not offered", () => {
  const t = one({ form: "hero" });
  const r = namorAttacks(t, "villain", 0);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(r.offered, false);
  assert.equal(r.drawn, 0);
});

/** p1's Namor is defeated by his own consequential damage (1 HP, 2 consequential). Returns his instance id. */
function defeatNamor(t) {
  const namor = t.inPlay("34");
  const minion = t.encounterInPlay("01102");
  t.basicAttack(namor, minion);
  drive(t, () => null);
  return namor;
}

test("34 Namor When Defeated (standalone game): shuffled into the next player's (p2's) deck", () => {
  const t = two({ form: "hero" });
  const namor = defeatNamor(t);
  assert.deepEqual(t.zone(namor), { kind: "deck", playerId: "p2" });
});

test("34 Namor When Defeated (campaign, Standard): the booklet's line, on top of the next player's discard pile (ruling #2)", () => {
  const t = two({ form: "hero" });
  t.update((s) => ({ ...s, campaign: { id: "ff-campaign-dh" } }));
  const under = t.as("p2").discard("01087");
  const namor = defeatNamor(t);
  assert.deepEqual(t.zone(namor), { kind: "discard", playerId: "p2" });
  const discard = t.state.players.find((p) => p.playerId === "p2").discard;
  assert.deepEqual(discard, [namor, under], "on top (index 0 is the top of a discard pile)");
});

test("34 Namor When Defeated (campaign, Expert): the card's own line, into the next player's deck (ruling #2)", () => {
  const t = two({ form: "hero" });
  t.update((s) => ({ ...s, campaign: { id: "ff-campaign-dh" }, scenarioRules: { ...s.scenarioRules, difficulty: "expert" } }));
  const namor = defeatNamor(t);
  assert.deepEqual(t.zone(namor), { kind: "deck", playerId: "p2" });
});

test("34 Namor When Defeated, one player: there is no next player (engine: a player is not their own), so he stays in your discard pile", () => {
  const t = one({ form: "hero" });
  const namor = defeatNamor(t);
  assert.deepEqual(t.zone(namor), { kind: "discard", playerId: "p1" });
});

// ===========================================================================================================
// 35 Cosmic Control Rod
// ===========================================================================================================

const ROD = "35.cosmic-control-rod-action";

test("35 Cosmic Control Rod: remove 1 card in your discard pile from the game", () => {
  const t = one({ form: "hero" });
  const rod = t.inPlay("35");
  const gone = t.discard("01087");
  t.useAbility(rod, ROD);
  drive(t, (x) => (x.options().some((o) => /Remove 1 card/.test(o)) ? x.options().find((o) => /Remove 1 card/.test(o)) : undefined));
  assert.equal(t.zoneKind(gone), "removedFromGame");
  assert.equal(t.exhausted(rod), true);
});

test("35 Cosmic Control Rod: +1 THW and +1 ATK until the end of the round", () => {
  const t = one({ form: "hero" });
  const rod = t.inPlay("35");
  t.useAbility(rod, ROD);
  t.answer(/\+1 THW/);
  t.answerAll();
  const scheme = t.mainScheme;
  t.setThreat(scheme, 5);
  t.basicThwart(t.identity, scheme);
  t.answerAll();
  assert.equal(t.threat(scheme), 5 - 2, "THW 1 + 1");
  const minion = t.encounterInPlay("01102");
  t.setExhausted(t.identity, false);
  t.basicAttack(t.identity, minion);
  t.answerAll();
  assert.equal(t.damage(minion), 2 + 1, "ATK 2 + 1");
});

test("35 Cosmic Control Rod: draw 1 card", () => {
  const t = one({ form: "hero" });
  const rod = t.inPlay("35");
  t.deckTop("01087");
  t.useAbility(rod, ROD);
  t.answer(/Draw 1/);
  t.answerAll();
  assert.equal(t.state.players[0].hand.length, 1);
});

test("35 Cosmic Control Rod: with an empty discard pile the remove option is not offered", () => {
  const t = one({ form: "hero" });
  const rod = t.inPlay("35");
  t.useAbility(rod, ROD);
  assert.deepEqual(t.options().filter((o) => /Remove/.test(o)), []);
  assert.equal(t.options().length, 2);
});

test("35 Cosmic Control Rod: First Player Action: not usable by p2, nor once exhausted", () => {
  const t = two({ form: "hero" });
  const p2 = t.as("p2");
  const rod = p2.inPlay("35");
  assert.equal(p2.canUse(rod, t.abilityIdOf(ROD)), false, "p2 is not the first player");
  const own = t.inPlay("35");
  t.useAbility(own, ROD);
  t.answer(/Draw 1/);
  assert.equal(t.canUse(own, t.abilityIdOf(ROD)), false, "exhausted");
});

// ===========================================================================================================
// 36a Extinguish Fires (obligation) / 36b Omega Room
// ===========================================================================================================

const EXTINGUISH = "36a.extinguish-fires-action";

test("36a Extinguish Fires: Hinder 4[per_hero] puts 8 threat on it with two players; any player's Action removes their REC", () => {
  const t = two({ form: "alterEgo" }, { form: "alterEgo" });
  const { "36a": fires } = placeObligations(t);
  assert.equal(t.zoneKind(fires), "villainArea");
  assert.equal(inst(t, fires).controllerId, null);
  assert.equal(t.threat(fires), 8);
  t.useAbility(fires, EXTINGUISH);
  t.answerAll();
  assert.equal(t.threat(fires), 8 - 3, "Peter Parker REC 3");
  assert.equal(t.exhausted(t.identity), true);
  t.as("p2").useAbility(fires, EXTINGUISH);
  t.answerAll();
  assert.equal(t.threat(fires), 5 - 4, "Carol Danvers REC 4");
  assert.equal(t.exhausted(t.identityOf("p2")), true);
});

test("36a Extinguish Fires: not usable with your identity exhausted, nor in hero form (no REC)", () => {
  const t = two({ form: "hero" }, { form: "alterEgo" });
  const { "36a": fires } = placeObligations(t);
  assert.equal(t.canUse(fires, t.abilityIdOf(EXTINGUISH)), false, "a hero has no REC");
  const p2 = t.as("p2");
  p2.setExhausted(t.identityOf("p2"), true);
  assert.equal(p2.canUse(fires, t.abilityIdOf(EXTINGUISH)), false, "exhausted identity");
});

test("36a When Defeated: flips; Omega Room goes to the player who removed the last threat (p2, ruling #9)", () => {
  const t = two({ form: "alterEgo" }, { form: "alterEgo" });
  const { "36a": fires } = placeObligations(t);
  t.setThreat(fires, 2);
  t.as("p2").useAbility(fires, EXTINGUISH);
  t.answerAll();
  assert.equal(cardOf(t, fires), `${PREFIX}.36b`);
  assert.deepEqual(t.zone(fires), { kind: "playArea", playerId: "p2" });
  assert.equal(inst(t, fires).controllerId, "p2");
});

test("36a When Defeated: by p1 -> Omega Room is p1's", () => {
  const t = two({ form: "alterEgo" }, { form: "alterEgo" });
  const { "36a": fires } = placeObligations(t);
  t.setThreat(fires, 3);
  t.useAbility(fires, EXTINGUISH);
  t.answerAll();
  assert.deepEqual(t.zone(fires), { kind: "playArea", playerId: "p1" });
});

test("36a Extinguish Fires: not defeated while threat remains", () => {
  const t = one({ form: "alterEgo" });
  const { "36a": fires } = placeObligations(t);
  assert.equal(t.threat(fires), 4, "4[per_hero] with one player");
  t.useAbility(fires, EXTINGUISH);
  t.answerAll();
  assert.equal(t.threat(fires), 1);
  assert.equal(cardOf(t, fires), `${PREFIX}.36a`);
  assert.equal(t.zoneKind(fires), "villainArea");
});

/** Runs a villain phase; when Omega Room is offered, exhausts the identity (to see the ready) and answers `choice`. */
function omegaPhase(t, choice) {
  let offered = false;
  villainPhase(t, (x) => {
    if (x.options().includes("Omega Room")) {
      offered = true;
      x.setExhausted(x.identity, true);
      return choice === "use" ? "Omega Room" : x.options().find((o) => o !== "Omega Room");
    }
    if (x.prompt.prompt.slot === "omega") return x.prompt.options.map((o) => o.optionId);
    return undefined;
  });
  return offered;
}

test("36b Omega Room Interrupt: a facedown encounter card in front of you becomes the villain's boost card; ready your identity", () => {
  const t = one({ form: "hero" });
  const room = t.inPlay("36b");
  const card = dealByHand(t, FILLER);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  assert.equal(omegaPhase(t, "use"), true);
  assert.equal(t.damage(t.identity) - before, 2 + 1 + 1, "Rhino ATK 2 + his boost card + the given one (1 icon each)");
  assert.equal(t.zoneKind(card), "encounterDiscard", "used as a boost card, never revealed");
  assert.equal(t.exhausted(room), true);
  assert.equal(t.exhausted(t.identity), false, "Ready your identity");
});

test("36b Omega Room: optional; declined, the card stays dealt (then revealed) and the identity stays exhausted", () => {
  const t = one({ form: "hero" });
  const room = t.inPlay("36b");
  const card = dealByHand(t, FILLER);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  assert.equal(omegaPhase(t, "decline"), true);
  assert.equal(t.damage(t.identity) - before, 2 + 1);
  assert.equal(t.zoneKind(card), "playArea", "revealed: a Hydra Mercenary minion");
  assert.equal(t.exhausted(room), false);
  assert.equal(t.exhausted(t.identity), true);
});

test("36b Omega Room: not offered with no facedown encounter card in front of you (owner ruling 2026-12-05)", () => {
  const t = one({ form: "hero" });
  t.inPlay("36b");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  assert.equal(omegaPhase(t, "use"), false);
});

test("36b Omega Room: not offered when the villain activates against another player (p2's card, Rhino attacks p1)", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  t.as("p2").inPlay("36b");
  dealByHandTo(t, "p2", FILLER);
  dealByHandTo(t, "p1", FILLER);
  stack(t, ...Array(8).fill(FILLER));
  // Rhino activates twice (against p1, then p2); both players hold a facedown card; only p2 controls the Room.
  const offers = [];
  villainPhase(t, (x) => {
    if (x.options().includes("Omega Room")) {
      offers.push(x.prompt.playerId);
      return x.options().find((o) => o !== "Omega Room");
    }
    return undefined;
  });
  assert.deepEqual(offers, ["p2"], "once, to p2, for the activation against p2");
});

function dealByHandTo(t, seat, code) {
  const id = t.encounterTop(code);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, deck: pile.deck.filter((x) => x !== id) }]),
    ),
    players: s.players.map((p) => (p.playerId === seat ? { ...p, dealtEncounter: [...p.dealtEncounter, id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], faceup: false } },
  }));
  return id;
}

// ===========================================================================================================
// 37a Find Invisible Components (obligation) / 37b Enhanced Equipment
// ===========================================================================================================

test("37a Forced Response: 5 item counters placed (one player) -> flips to Enhanced Equipment under the player who placed them", () => {
  const t = one({ form: "hero" });
  const { "37a": parts } = placeObligations(t);
  t.play(t.hand("x.ff-campaign-dh.02")).answerAll();
  assert.equal(cardOf(t, parts), `${PREFIX}.37b`);
  assert.deepEqual(t.zone(parts), { kind: "playArea", playerId: "p1" });
});

test("37a Forced Response: two players need 10 (5[per_hero]); the second 5, placed by p2, flips it to p2 (ruling #9)", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const { "37a": parts } = placeObligations(t);
  t.play(t.hand("x.ff-campaign-dh.02")).answerAll();
  assert.equal(cardOf(t, parts), `${PREFIX}.37a`);
  assert.equal(t.counter(parts, "item"), 5);
  assert.equal(t.zoneKind(parts), "villainArea");
  const p2 = t.as("p2");
  p2.play(p2.hand("x.ff-campaign-dh.02")).answerAll();
  assert.equal(cardOf(t, parts), `${PREFIX}.37b`);
  assert.deepEqual(t.zone(parts), { kind: "playArea", playerId: "p2" });
});

/**
 * Puts Find Invisible Components in the villain's area, then p1 (in `form`) plays Tenacity (01093, basic upgrade, cost
 * 2) paying with the hand cards `payCodes`, taking the obligation's response when offered. Returns its item counters
 * and whether it was offered.
 */
function spendOnUpgrade(form, payCodes, card = "01093") {
  const t = one({ form });
  const { "37a": parts } = placeObligations(t);
  const pay = payCodes.map((c) => t.hand(c));
  t.play(t.hand(card), { pay });
  let offered = false;
  drive(t, (x) => {
    const o = x.options().find((v) => /Find Invisible Components/.test(v));
    if (o) offered = true;
    return o;
  });
  return { items: t.counter(parts, "item"), offered };
}

test("37a Alter-Ego Response: spend 2 [mental] (Alpha Flight Station x2) on an upgrade -> 2 item counters", () => {
  const r = spendOnUpgrade("alterEgo", ["01015", "01015"]);
  assert.equal(r.offered, true);
  assert.equal(r.items, 2);
});

test("37a Alter-Ego Response: 1 [mental] and 1 [energy] -> only 1 item counter (X counts [mental])", () => {
  const r = spendOnUpgrade("alterEgo", ["01015", "01007"]);
  assert.equal(r.items, 1);
});

test("37a Alter-Ego Response: not in hero form; not for an ally (Mockingbird 01083)", () => {
  assert.equal(spendOnUpgrade("hero", ["01015", "01015"]).offered, false);
  assert.equal(spendOnUpgrade("alterEgo", ["01015", "01015", "01015"], "01083").items, 0);
});

/** p1 and p2 each engaged with a Shocker; p1 uses Enhanced Equipment on `chosen` (or not at all); returns damage taken. */
function equipmentRound(use, chosen) {
  const t = two({ form: "hero" }, { form: "hero" });
  const equipment = t.inPlay("37b");
  t.encounterInPlay("01103");
  t.as("p2").encounterInPlay("01103");
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  if (use) {
    t.useAbility(equipment, "37b.enhanced-equipment-action");
    drive(t, pickPlayer(chosen));
  }
  const d1 = t.damage(t.identity);
  const d2 = t.damage(t.identityOf("p2"));
  villainPhase(t);
  return { t, p1: t.damage(t.identity) - d1, p2: t.damage(t.identityOf("p2")) - d2 };
}

test("37b Enhanced Equipment: the minion engaged with the chosen player (p2) deals 1 less damage; p1's does not", () => {
  const base = equipmentRound(false);
  const used = equipmentRound(true, "p2");
  assert.equal(used.p2, base.p2 - 1);
  assert.equal(used.p1, base.p1);
});

test("37b Enhanced Equipment: choosing p1 reduces p1's minion instead", () => {
  const base = equipmentRound(false);
  const used = equipmentRound(true, "p1");
  assert.equal(used.p1, base.p1 - 1);
  assert.equal(used.p2, base.p2);
});

test("37b Enhanced Equipment: First Player Action, exhausts; not usable by p2", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const equipment = t.inPlay("37b");
  const p2 = t.as("p2");
  const theirs = p2.inPlay("37b");
  assert.equal(p2.canUse(theirs, t.abilityIdOf("37b.enhanced-equipment-action")), false);
  t.useAbility(equipment, "37b.enhanced-equipment-action");
  t.answerAll();
  assert.equal(t.exhausted(equipment), true);
  assert.equal(t.canUse(equipment, t.abilityIdOf("37b.enhanced-equipment-action")), false);
});

// ===========================================================================================================
// 38a Repair Security System (obligation) / 38b Enhanced Security
// ===========================================================================================================

const ATTACH_38 = "38a.repair-security-system-action";

function attachTo(t, host, slug, code) {
  const card = t.hand(code);
  t.useAbility(host, slug);
  drive(t, (x) => (x.prompt.prompt.slot === "attached" ? card : undefined));
  return card;
}

test("38a Repair Security System: each enemy gains quickstrike (a revealed minion attacks as it engages)", () => {
  const run = (obligations) => {
    const t = one({ form: "hero" });
    if (obligations) placeObligations(t);
    // Rhino's boost card, then the encounter card dealt to p1 (a Hydra Mercenary, ATK 1), then fillers.
    stack(t, "01104", FILLER, "01104", "01104", "01104");
    const before = t.damage(t.identity);
    villainPhase(t);
    return t.damage(t.identity) - before;
  };
  assert.equal(run(true), run(false) + 1);
});

test("38a Action: attach a card from your hand here; with 1 hero-specific, 1 aspect and 1 basic card it flips to the attaching player", () => {
  const t = one({ form: "hero" });
  const { "38a": repair } = placeObligations(t);
  const a = attachTo(t, repair, ATTACH_38, "01008");
  assert.equal(t.hostOf(a), repair);
  attachTo(t, repair, ATTACH_38, "01057");
  assert.equal(cardOf(t, repair), `${PREFIX}.38a`, "no basic card yet");
  const last = attachTo(t, repair, ATTACH_38, "01093");
  assert.equal(cardOf(t, repair), `${PREFIX}.38b`);
  assert.deepEqual(t.zone(repair), { kind: "playArea", playerId: "p1" });
  // The engine discards the cards attached to it when it flips to an upgrade (README, open question: kept or discarded).
  assert.deepEqual(t.zone(a), { kind: "discard", playerId: "p1" });
  assert.deepEqual(t.zone(last), { kind: "discard", playerId: "p1" });
  assert.deepEqual(inst(t, repair).attachments, []);
});

test("38a: two aspect cards and a basic card do not flip it (a hero-specific card is missing)", () => {
  const t = one({ form: "hero" });
  const { "38a": repair } = placeObligations(t);
  for (const code of ["01057", "01065", "01093"]) attachTo(t, repair, ATTACH_38, code);
  assert.equal(cardOf(t, repair), `${PREFIX}.38a`);
});

test("38a: two players need 2 hero-specific cards (1[per_hero]); p2 attaches the last and gets Enhanced Security", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const { "38a": repair } = placeObligations(t);
  for (const code of ["01008", "01057", "01093"]) attachTo(t, repair, ATTACH_38, code);
  assert.equal(cardOf(t, repair), `${PREFIX}.38a`, "1 hero-specific card of 2");
  const p2 = t.as("p2");
  assert.equal(inst(t, t.identityOf("p2")).cardId, "01010a");
  attachTo(p2, repair, ATTACH_38, "01016"); // a Captain Marvel card (hero-specific)
  assert.equal(cardOf(t, repair), `${PREFIX}.38b`);
  assert.deepEqual(t.zone(repair), { kind: "playArea", playerId: "p2" });
});

test("38a Action: not usable with an empty hand", () => {
  const t = one({ form: "hero" });
  const { "38a": repair } = placeObligations(t);
  assert.equal(t.canUse(repair, t.abilityIdOf(ATTACH_38)), false);
});

/**
 * p1 (hero form) and p2 (alter-ego, so p2's minions scheme) with a Shocker (SCH 1) engaged with `shockerWith`. If
 * `chosen`, p1 uses Enhanced Security on that player. Returns the threat the villain phase put on the main scheme.
 */
function securityRound(shockerWith, chosen) {
  const t = two({ form: "hero" }, { form: "alterEgo" });
  const security = t.inPlay("38b");
  const shocker = t.as(shockerWith).encounterInPlay("01103");
  stack(t, ...Array(8).fill("01104"));
  if (chosen) {
    t.useAbility(security, "38b.enhanced-security-action");
    drive(t, pickPlayer(chosen));
  }
  const engagedWith = inst(t, shocker).engagedWith;
  const threat = t.threat(t.mainScheme);
  villainPhase(t);
  return { t, engagedWith, threat: t.threat(t.mainScheme) - threat };
}

test("38b Enhanced Security: the chosen player (p2) engages p1's Shocker, which then gets -1 SCH", () => {
  const control = securityRound("p2"); // the Shocker with p2, no ability: it schemes for 1
  const used = securityRound("p1", "p2");
  assert.equal(used.engagedWith, "p2");
  assert.equal(used.threat, control.threat - 1);
});

test("38b Enhanced Security: with no minion to engage, each minion already engaged with p2 still gets -1 SCH", () => {
  const control = securityRound("p2");
  const used = securityRound("p2", "p2");
  assert.equal(used.engagedWith, "p2");
  assert.equal(used.threat, control.threat - 1);
});

test("38b Enhanced Security: choosing p1 leaves p2's minion's SCH alone; First Player Action", () => {
  const control = securityRound("p2");
  const used = securityRound("p2", "p1");
  assert.equal(used.engagedWith, "p1", "p1 engaged p2's Shocker");
  assert.equal(used.threat, control.threat - 1, "it no longer schemes against alter-ego p2 (p1 is a hero)");
  const t = two({ form: "hero" }, { form: "alterEgo" });
  const theirs = t.as("p2").inPlay("38b");
  assert.equal(t.as("p2").canUse(theirs, t.abilityIdOf("38b.enhanced-security-action")), false);
});

// ===========================================================================================================
// 39a Fix H.E.R.B.I.E. (obligation) / 39b H.E.R.B.I.E. Mk. II
// ===========================================================================================================

const ATTACH_39 = "39a.fix-herbie-action";

test("39a: an upgrade and an ally with a combined cost of 4 or more flip it (Web-Shooter 1 + Maria Hill 2 = 3, + Tenacity 2 = 5)", () => {
  const t = one({ form: "hero" });
  const { "39a": herbie } = placeObligations(t);
  attachTo(t, herbie, ATTACH_39, "01008");
  attachTo(t, herbie, ATTACH_39, "01067");
  assert.equal(cardOf(t, herbie), `${PREFIX}.39a`, "cost 3");
  attachTo(t, herbie, ATTACH_39, "01093");
  assert.equal(cardOf(t, herbie), `${PREFIX}.39b`);
  assert.deepEqual(t.zone(herbie), { kind: "playArea", playerId: "p1" });
});

test("39a: two upgrades of cost 4 and no ally do not flip it", () => {
  const t = one({ form: "hero" });
  const { "39a": herbie } = placeObligations(t);
  attachTo(t, herbie, ATTACH_39, "01057");
  attachTo(t, herbie, ATTACH_39, "01093");
  assert.equal(cardOf(t, herbie), `${PREFIX}.39a`);
});

test("39a: events do not count toward the cost (an ally, an upgrade and a cost-2 event: 3 + 0)", () => {
  const t = one({ form: "hero" });
  const { "39a": herbie } = placeObligations(t);
  for (const code of ["01008", "01067", "01087"]) attachTo(t, herbie, ATTACH_39, code);
  assert.equal(cardOf(t, herbie), `${PREFIX}.39a`);
});

test("39a: two players need 2 upgrades, 2 allies and a cost of 8; p2 completes it and gets H.E.R.B.I.E. Mk. II", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const { "39a": herbie } = placeObligations(t);
  for (const code of ["01008", "01067", "01083"]) attachTo(t, herbie, ATTACH_39, code);
  assert.equal(cardOf(t, herbie), `${PREFIX}.39a`, "1 upgrade of 2 (cost 6)");
  attachTo(t.as("p2"), herbie, ATTACH_39, "01093");
  assert.equal(cardOf(t, herbie), `${PREFIX}.39b`);
  assert.deepEqual(t.zone(herbie), { kind: "playArea", playerId: "p2" });
});

test("39b H.E.R.B.I.E. Mk. II: the chosen player (p2) discards X cards and draws X", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const herbie = t.inPlay("39b");
  const p2 = t.as("p2");
  const a = p2.hand("01087");
  const b = p2.hand("01093");
  const keep = p2.hand("01057");
  p2.deckTop("01065");
  p2.deckTop("01060");
  t.useAbility(herbie, "39b.herbie-mk-ii-action");
  drive(t, (x) => {
    if (promptKind(x) === "choosePlayer") return "p2";
    if (x.prompt.prompt.slot === "tossed") {
      assert.equal(x.prompt.playerId, "p2", "that player chooses");
      return [a, b];
    }
    return undefined;
  });
  assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(b), "discard");
  assert.equal(t.zoneKind(keep), "hand");
  assert.equal(handOf(t, "p2").length, 3, "1 kept + 2 drawn");
  assert.equal(handOf(t, "p1").length, 0, "p1 drew nothing");
});

test("39b H.E.R.B.I.E. Mk. II: may discard none (X = 0): nothing drawn; First Player Action", () => {
  const t = two({ form: "hero" }, { form: "hero" });
  const herbie = t.inPlay("39b");
  const card = t.hand("01087");
  t.useAbility(herbie, "39b.herbie-mk-ii-action");
  drive(t, pickPlayer("p1"));
  assert.equal(t.zoneKind(card), "hand");
  assert.equal(handOf(t, "p1").length, 1);
  assert.equal(t.exhausted(herbie), true);
  const theirs = t.as("p2").inPlay("39b");
  assert.equal(t.as("p2").canUse(theirs, t.abilityIdOf("39b.herbie-mk-ii-action")), false);
});

// ===========================================================================================================
// 40 Franklin Richards
// ===========================================================================================================

test("40 Franklin Richards Resource: discard -> [mental][wild] (pays a cost-2 card in full)", () => {
  const t = one({ form: "hero" });
  const franklin = t.inPlay("40");
  const card = t.hand("01093");
  t.do(payWith(t, card, franklin, "40.franklin-richards-resource"));
  t.answerAll();
  assert.deepEqual(lastPool(t), { mental: 1, wild: 1 });
  assert.equal(t.zoneKind(franklin), "discard");
  assert.equal(t.zoneKind(card), "attachment", "Tenacity played");
});

test("40 Franklin Richards cannot defend (Maria Hill can)", () => {
  const t = one({ form: "hero" });
  const franklin = t.inPlay("40");
  const maria = t.inPlay("01067");
  stack(t, "01104", "01104", "01104");
  let options = null;
  villainPhase(t, (x) => {
    if (promptKind(x) === "declareDefender" && options === null) options = x.prompt.options.map((o) => o.optionId);
    return undefined;
  });
  assert.ok(options, "a defender was asked for");
  assert.ok(options.includes(maria));
  assert.ok(!options.includes(franklin));
});

// ===========================================================================================================
// Coverage
// ===========================================================================================================

test("every ability of the pack is scripted", () => {
  const unscripted = pack.cards
    .flatMap((c) => c.abilities.map((a) => a.id))
    .filter((id) => !pack.abilities[id]);
  assert.deepEqual(unscripted, []);
});
