import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import * as sdk from "@champions-digital-game/mod-sdk";
import { loadPackSource, assemblePack } from "@champions-digital-game/mod-sdk/build";
import { abilityTest, SMOKE_BASE_DECK } from "@champions-digital-game/mod-sdk/testing";

const importModule = (p) =>
  createJiti(p, {
    virtualModules: { "@mc/mod-sdk": sdk, "@champions-digital-game/mod-sdk": sdk },
    fsCache: false,
    moduleCache: false,
    interopDefault: false,
  }).import(p);
const pack = assemblePack(await loadPackSource(fileURLToPath(new URL("../", import.meta.url)), { importModule }));

// One test (or more) per scripted ability, against the printed text: a positive case, and a negative or limit case where
// the text has a condition. Run with `node --test "packs/infamous-iron-man-aqt/tests/*.test.mjs"`.

const HYDRA_MERCENARY = "01101"; // base minion, 3 hit points; also a plain boost card
const handCount = (t) => t.hands.hand.length;
const counters = (t, id) => t.instance(id).counters ?? {};
const total = (t, id) => Object.values(counters(t, id)).reduce((a, b) => a + b, 0);

/**
 * A minion engaged with the player, as a reveal leaves it (in their play area, `engagedWith` set). The harness's
 * `encounterInPlay` puts a minion in the villain area unengaged, where the engine never defeats or activates it.
 */
const engaged = (t, code) => {
  const id = t.encounterInPlay(code);
  t.update((s) => ({
    ...s,
    villainArea: s.villainArea.filter((x) => x !== id),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, playArea: [...p.playArea.filter((x) => x !== id), id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], engagedWith: t.player } },
  }));
  return id;
};

/** The raw use of an ability, with the cost's picks (`costChoices`) and amounts (`costSelection`) named. */
const useWith = (t, card, ability, { costChoices, costSelection, pay = [] } = {}) =>
  t.do({
    type: "useAbility",
    playerId: t.player,
    cardInstanceId: card,
    abilityId: /^[0-9]{5}\./.test(ability) ? ability : t.abilityIdOf(ability), // a base card's id is used as is
    payment: pay.map((fromHand) => ({ fromHand })),
    ...(costChoices ? { costChoices } : {}),
    ...(costSelection ? { costSelection } : {}),
  });

/** The encounter card `code` is the next one dealt in the villain phase, under a plain boost card for the villain. */
const nextEncounterCard = (t, code) => {
  const id = t.encounterTop(code);
  t.encounterTop(HYDRA_MERCENARY);
  return id;
};

/** Answers prompts until one offers `label` as a trigger (or nothing is open). */
const untilTrigger = (t, label) => {
  for (let i = 0; i < 40 && t.prompt && !t.options().includes(label); i++) {
    const o = t.prompt.options;
    if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(o[0].optionId);
  }
  return t;
};

// ---------------------------------------------------------------------------------------------------------------------
// 01a Iron Man: Response after a basic power
// ---------------------------------------------------------------------------------------------------------------------

test("Iron Man: after a basic thwart, place 2 all-purpose counters on a chosen Tech upgrade", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const gauntlets = t.inPlay("05");
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(t.identity, t.mainScheme);
  assert.ok(t.options().includes("Iron Man"));
  t.answer("Iron Man").answer("Magic Gauntlets");
  assert.equal(t.counter(gauntlets, "allPurpose"), 2);
  assert.equal(total(t, helmet), 0);
});

test("Iron Man: after a basic attack too; on Cloak of Levitation the counters are energy counters", () => {
  const t = abilityTest(pack);
  const cloak = t.inPlay("06");
  const m = engaged(t, HYDRA_MERCENARY);
  t.basicAttack(t.identity, m);
  t.answer("Iron Man");
  if (t.prompt?.prompt.kind === "chooseTarget") t.answer("Cloak of Levitation");
  assert.equal(t.counter(cloak, "energy"), 2);
});

test("Iron Man: with no Tech upgrade nothing is placed; Victor von Doom's recovery is not a power of Iron Man", () => {
  const t = abilityTest(pack);
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(t.identity, t.mainScheme);
  assert.ok(!t.options().includes("Iron Man"));
  const u = abilityTest(pack, { form: "alterEgo" });
  const helmet = u.inPlay("04");
  u.setDamage(u.identity, 2);
  u.basicRecover();
  assert.ok(!u.options().includes("Iron Man") && !u.options().includes("Victor von Doom"));
  assert.equal(total(u, helmet), 0);
});

// ---------------------------------------------------------------------------------------------------------------------
// 01b Victor von Doom: Arrogance (deck-building) and Energy Surge
// ---------------------------------------------------------------------------------------------------------------------

// Arrogance is card data the deck check reads (`deckbuilding.copyLimits`), so it is tested through the engine's own deck
// check: a game set up with `requireLegalDecks`. The SDK does not export `createGame`, so it is read from its chunk.
const sdkDir = path.dirname(createRequire(import.meta.url).resolve("@champions-digital-game/mod-sdk"));
const chunkDir = path.join(sdkDir, "chunks");
const engineChunk = readdirSync(chunkDir).find((f) =>
  /export\{[^}]*\bcreateGame\b/.test(readFileSync(path.join(chunkDir, f), "utf8")),
);
const internals = engineChunk ? await import(pathToFileURL(path.join(chunkDir, engineChunk)).href) : null;
const deckCheck = (cards) => {
  const deck = pack.decks[0];
  const deps = sdk.gameDepsWithPack(internals.PLAYABLE_DEPS, pack);
  const config = sdk.scenarioWithPacks(
    "rhino",
    { players: [{ starterDeckId: SMOKE_BASE_DECK }], seed: 1, difficulty: "standard" },
    [pack],
  );
  const list = cards.flatMap((c) => Array(c.quantity).fill(c.cardId));
  const made = internals.createGame(
    {
      ...config,
      requireLegalDecks: true,
      players: [{ identityCardId: deck.identityCardId, aspects: deck.aspects, deck: list }],
    },
    deps,
  );
  return made.ok ? null : made.error.message;
};
const withQuantity = (id, quantity) =>
  pack.decks[0].cards.map((c) => (c.cardId === id ? { ...c, quantity } : c));

test("Arrogance: the starter deck (one Hand Cannon, one Air Cover, two copies of a non-Tech aspect card) is legal", {
  skip: !internals && "the SDK's engine chunk was not found",
}, () => {
  assert.equal(deckCheck(pack.decks[0].cards), null);
});

test("Arrogance: two copies of one aspect Tech card (Hand Cannon 16046) are refused", {
  skip: !internals && "the SDK's engine chunk was not found",
}, () => {
  assert.match(deckCheck(withQuantity("16046", 2)) ?? "", /Hand Cannon has 2 copies.*no more than 1 copy of any aspect TECH/);
});

// ---------------------------------------------------------------------------------------------------------------------

test("Energy Surge: remove a counter from a Tech upgrade you control, heal 1 damage from Victor von Doom", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const helmet = t.inPlay("04");
  t.setCounter(helmet, "allPurpose", 2).setDamage(t.identity, 3);
  useWith(t, t.identity, "01b.energy-surge", { costChoices: { tech: [helmet] } });
  t.answerAll();
  assert.equal(t.counter(helmet, "allPurpose"), 1);
  assert.equal(t.damage(t.identity), 2);
});

test("Energy Surge: takes an energy counter from Cloak of Levitation (any counter type)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const cloak = t.inPlay("06");
  t.setCounter(cloak, "energy", 1).setDamage(t.identity, 1);
  useWith(t, t.identity, "01b.energy-surge", { costChoices: { tech: [cloak] } });
  t.answerAll();
  assert.equal(t.counter(cloak, "energy"), 0);
  assert.equal(t.damage(t.identity), 0);
});

test("Energy Surge: on an upgrade holding two counter types the payer picks which one goes", () => {
  for (const [picked, left] of [
    ["energy", "allPurpose"],
    ["allPurpose", "energy"],
  ]) {
    const t = abilityTest(pack, { form: "alterEgo" });
    const cloak = t.inPlay("06");
    t.setCounter(cloak, "energy", 1).setCounter(cloak, "allPurpose", 1).setDamage(t.identity, 2);
    useWith(t, t.identity, "01b.energy-surge", {
      costChoices: { tech: [cloak] },
      costSelection: { counterTypes: { [picked]: 1 } },
    });
    t.answerAll();
    assert.equal(t.counter(cloak, picked), 0);
    assert.equal(t.counter(cloak, left), 1);
    assert.equal(t.damage(t.identity), 1);
  }
});

test("Energy Surge: not offered with no counter on a Tech upgrade, nor in hero form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.inPlay("04");
  t.setDamage(t.identity, 2);
  assert.equal(t.canUse(t.identity, "01b.energy-surge"), false);
  assert.equal(t.whyNot(t.identity, "01b.energy-surge")?.reason, "no_valid_target");
  const h = abilityTest(pack);
  const helmet = h.inPlay("04");
  h.setCounter(helmet, "allPurpose", 2).setDamage(h.identity, 2);
  assert.equal(h.canUse(h.identity, "01b.energy-surge"), false);
});

test("Energy Surge: a counter on a non-Tech card cannot pay (The Iron Mage is a Title upgrade)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const mage = t.inPlay("08");
  t.setCounter(mage, "allPurpose", 2).setDamage(t.identity, 2);
  assert.equal(t.canUse(t.identity, "01b.energy-surge"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 02 Arc Reactor
// ---------------------------------------------------------------------------------------------------------------------

test("Arc Reactor: exhaust it to generate a [wild] resource that pays for a card", () => {
  const t = abilityTest(pack);
  const arc = t.inPlay("02");
  const helmet = t.hand("04"); // cost 1
  t.do({
    ...t.playCommand(helmet),
    payment: [{ ability: { instanceId: arc, abilityId: t.abilityIdOf("02.arc-reactor-resource") } }],
  });
  t.answerAll();
  assert.equal(t.zoneKind(helmet), "attachment"); // attached to Iron Man
  assert.equal(t.exhausted(arc), true);
});

test("Arc Reactor: an exhausted Arc Reactor generates nothing", () => {
  const t = abilityTest(pack);
  const arc = t.inPlay("02");
  t.setExhausted(arc);
  const helmet = t.hand("04");
  assert.equal(t.canPlay(helmet), false);
});

test("Arc Reactor: move up to 3 counters; they take the type of the upgrade they land on, amounts conserved", () => {
  const t = abilityTest(pack);
  const arc = t.inPlay("02");
  const helmet = t.inPlay("04");
  const cloak = t.inPlay("06");
  t.setCounter(cloak, "energy", 2).setCounter(cloak, "allPurpose", 2);
  t.useAbility(arc, "02.arc-reactor-action");
  assert.deepEqual(t.options(), ["Cloak of Levitation"]); // the only one holding counters
  t.answer("Cloak of Levitation");
  assert.deepEqual(t.options().sort(), ["Arc Reactor", "MK-51 Helmet"]); // another Tech upgrade, not Cloak itself
  t.answer("MK-51 Helmet");
  assert.deepEqual(t.options(), ["1", "2", "3"]); // up to 3, at least 1
  t.answer("3");
  // Mixed types on Cloak: the player picks which 3 go.
  assert.equal(t.prompt.prompt.kind, "chooseCounters");
  const [energy] = t.prompt.options.filter((o) => o.label === "energy");
  const allPurpose = t.prompt.options.filter((o) => o.label === "allPurpose");
  t.answer(energy.optionId, ...allPurpose.map((o) => o.optionId));
  assert.deepEqual(counters(t, cloak), { energy: 1 });
  assert.deepEqual(counters(t, helmet), { allPurpose: 3 });
  assert.equal(t.exhausted(arc), true);
});

test("Arc Reactor: moving onto Cloak of Levitation makes them energy counters; never more than the source holds", () => {
  const t = abilityTest(pack);
  const arc = t.inPlay("02");
  const helmet = t.inPlay("04");
  const cloak = t.inPlay("06");
  t.setCounter(helmet, "allPurpose", 2);
  t.useAbility(arc, "02.arc-reactor-action");
  t.answer("MK-51 Helmet").answer("Cloak of Levitation");
  assert.deepEqual(t.options(), ["1", "2"]);
  t.answer("2");
  t.answerAll();
  assert.equal(total(t, helmet), 0);
  assert.deepEqual(counters(t, cloak), { energy: 2 });
});

test("Arc Reactor: not offered with one Tech upgrade, with no counters, or exhausted", () => {
  const t = abilityTest(pack);
  const arc = t.inPlay("02");
  t.setCounter(arc, "allPurpose", 2);
  assert.equal(t.canUse(arc, "02.arc-reactor-action"), false); // no other Tech upgrade to move them to
  const helmet = t.inPlay("04");
  assert.equal(t.canUse(arc, "02.arc-reactor-action"), true);
  t.setExhausted(arc);
  assert.equal(t.canUse(arc, "02.arc-reactor-action"), false);
  const u = abilityTest(pack);
  const arc2 = u.inPlay("02");
  u.inPlay("04");
  assert.equal(u.canUse(arc2, "02.arc-reactor-action"), false); // no counters anywhere
  void helmet;
});

// ---------------------------------------------------------------------------------------------------------------------
// 03 MK-51
// ---------------------------------------------------------------------------------------------------------------------

test("MK-51: when you would take damage, remove a counter from it to prevent 1 of that damage", () => {
  const t = abilityTest(pack);
  const mk = t.inPlay("03");
  t.setCounter(mk, "allPurpose", 2);
  t.endTurn();
  untilTrigger(t, "MK-51");
  const before = t.damage(t.identity);
  t.answer("MK-51");
  t.answerAll(undefined, (s) => s.pendingChoice?.prompt.kind === "chooseTriggers");
  assert.equal(t.counter(mk, "allPurpose"), 1);
  // Rhino's ATK 2 with no defense: 1 is prevented.
  assert.equal(t.damage(t.identity), before + 1);
});

test("MK-51: with no counter on it the interrupt is not offered", () => {
  const t = abilityTest(pack);
  t.inPlay("03");
  t.endTurn();
  untilTrigger(t, "MK-51");
  assert.ok(!t.options().includes("MK-51"));
});

test("MK-51: exhaust it to ready Iron Man; not offered in alter-ego form", () => {
  const t = abilityTest(pack);
  const mk = t.inPlay("03");
  t.setExhausted(t.identity);
  t.useAbility(mk, "03.mk-51-action").answerAll();
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.exhausted(mk), true);
  const u = abilityTest(pack, { form: "alterEgo" });
  const mk2 = u.inPlay("03");
  u.setExhausted(u.identity);
  assert.equal(u.canUse(mk2, "03.mk-51-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 04 MK-51 Helmet / 05 Magic Gauntlets
// ---------------------------------------------------------------------------------------------------------------------

test("MK-51 Helmet: exhaust and remove any number of counters, remove that much threat", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  t.setCounter(helmet, "allPurpose", 3);
  t.setThreat(t.mainScheme, 5);
  useWith(t, helmet, "04.mk-51-helmet-action", { costSelection: { counters: 2 } });
  if (t.prompt?.prompt.kind === "chooseTarget") t.answer(/./);
  t.answerAll();
  assert.equal(t.threat(t.mainScheme), 3);
  assert.equal(t.counter(helmet, "allPurpose"), 1);
  assert.equal(t.exhausted(helmet), true);
});

test("MK-51 Helmet: needs at least one counter, and is a hero action", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  t.setThreat(t.mainScheme, 5);
  assert.equal(t.canUse(helmet, "04.mk-51-helmet-action"), false);
  const u = abilityTest(pack, { form: "alterEgo" });
  const helmet2 = u.inPlay("04");
  u.setCounter(helmet2, "allPurpose", 2);
  u.setThreat(u.mainScheme, 5);
  assert.equal(u.canUse(helmet2, "04.mk-51-helmet-action"), false);
});

test("Magic Gauntlets: exhaust and remove any number of counters, deal that much damage to an enemy", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("05");
  t.setCounter(g, "allPurpose", 3);
  const before = t.damage(t.villain);
  useWith(t, g, "05.magic-gauntlets-action", { costSelection: { counters: 3 } });
  if (t.prompt?.prompt.kind === "chooseTarget") t.answer("Rhino");
  t.answerAll();
  assert.equal(t.damage(t.villain), before + 3);
  assert.equal(total(t, g), 0);
  assert.equal(t.exhausted(g), true);
});

test("Magic Gauntlets: not offered with no counter, or exhausted", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("05");
  assert.equal(t.canUse(g, "05.magic-gauntlets-action"), false);
  t.setCounter(g, "allPurpose", 1);
  assert.equal(t.canUse(g, "05.magic-gauntlets-action"), true);
  t.setExhausted(g);
  assert.equal(t.canUse(g, "05.magic-gauntlets-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 06 Cloak of Levitation
// ---------------------------------------------------------------------------------------------------------------------

test("Cloak of Levitation: your hero gains the Aerial trait (scripted as gainsTrait AERIAL on YOUR_HERO)", () => {
  // No rule the harness can read checks a trait, so this checks the script's shape: a constant granting AERIAL to your
  // identity in hero form (Cosmic Flight 01017).
  const ability = pack.abilities["x.infamous-iron-man-aqt.06.cloak-of-levitation-constant"];
  const text = JSON.stringify(ability);
  assert.match(text, /AERIAL/);
  assert.match(text, /"hero"/);
});

test("Cloak of Levitation: after you play a Spell event, place 1 energy counter on it; not after a non-Spell card", () => {
  const t = abilityTest(pack);
  const cloak = t.inPlay("06");
  const might = t.hand("12"); // Arcane Might, Spell event: its own 2 counters go on Cloak too (energy there)
  t.giveResources(1);
  t.setThreat(t.mainScheme, 5);
  t.play(might);
  t.answer("The Break-In!"); // remove 2 threat
  t.answer("Cloak of Levitation"); // Arcane Might's 2 counters: energy on Cloak
  assert.equal(t.counter(cloak, "energy"), 2);
  assert.equal(t.prompt.prompt.kind, "chooseTriggers");
  t.answer("Cloak of Levitation"); // its Response
  t.answerAll();
  assert.equal(t.counter(cloak, "energy"), 3);
  const u = abilityTest(pack);
  const cloak2 = u.inPlay("06");
  const gauntlets = u.hand("05"); // an upgrade, not a Spell event
  u.giveResources(1);
  u.play(gauntlets);
  assert.ok(!u.options().includes("Cloak of Levitation"));
  assert.equal(u.counter(cloak2, "energy"), 0);
});

test("Cloak of Levitation: remove 3 energy counters to draw 1 card; not with 2, nor with all-purpose ones", () => {
  const t = abilityTest(pack);
  const cloak = t.inPlay("06");
  t.setCounter(cloak, "energy", 3);
  const before = handCount(t);
  t.useAbility(cloak, "06.cloak-of-levitation-action").answerAll();
  assert.equal(handCount(t), before + 1);
  assert.equal(t.counter(cloak, "energy"), 0);
  const u = abilityTest(pack);
  const cloak2 = u.inPlay("06");
  u.setCounter(cloak2, "energy", 2).setCounter(cloak2, "allPurpose", 2);
  assert.equal(u.canUse(cloak2, "06.cloak-of-levitation-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 07 Doctor Strange
// ---------------------------------------------------------------------------------------------------------------------

test("Doctor Strange: after he thwarts, 1 all-purpose counter on each of up to 3 different Tech upgrades", () => {
  const t = abilityTest(pack);
  const strange = t.inPlay("07");
  const ups = ["02", "03", "04", "05"].map((c) => t.inPlay(c));
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(strange, t.mainScheme);
  untilTrigger(t, "Doctor Strange");
  t.answer("Doctor Strange");
  assert.equal(t.prompt.maxSelections, 3);
  t.answer("Arc Reactor", "MK-51", "MK-51 Helmet");
  t.answerAll();
  assert.deepEqual(
    ups.map((u) => total(t, u)),
    [1, 1, 1, 0],
  );
});

test("Doctor Strange: after he attacks too, and fewer than 3 may be chosen; nothing after Iron Man's own attack", () => {
  const t = abilityTest(pack);
  const strange = t.inPlay("07");
  const helmet = t.inPlay("04");
  t.inPlay("05");
  const m = engaged(t, HYDRA_MERCENARY);
  t.basicAttack(strange, m);
  untilTrigger(t, "Doctor Strange");
  t.answer("Doctor Strange").answer("MK-51 Helmet");
  t.answerAll();
  assert.equal(total(t, helmet), 1);
  const u = abilityTest(pack);
  u.inPlay("07");
  u.inPlay("04");
  u.setThreat(u.mainScheme, 5);
  u.basicThwart(u.identity, u.mainScheme);
  assert.ok(!u.options().includes("Doctor Strange"));
});

// ---------------------------------------------------------------------------------------------------------------------
// 08 The Iron Mage
// ---------------------------------------------------------------------------------------------------------------------

test("The Iron Mage: a tough card prevents 2 (Rhino's attack): 1 counter on each of up to 2 Tech upgrades", () => {
  const t = abilityTest(pack);
  t.inPlay("08");
  const ups = ["02", "04", "05"].map((c) => t.inPlay(c));
  t.setStatus(t.identity, "tough");
  t.endTurn();
  untilTrigger(t, "The Iron Mage");
  assert.equal(t.prompt.prompt.event.amount, 2);
  t.answer("The Iron Mage");
  assert.equal(t.prompt.maxSelections, 2);
  t.answer("MK-51 Helmet", "Magic Gauntlets");
  assert.deepEqual(
    ups.map((u) => total(t, u)),
    [0, 1, 1],
  );
});

test("The Iron Mage: MK-51 prevents 1 of the damage (partial prevention): X is 1", () => {
  const t = abilityTest(pack);
  t.inPlay("08");
  const mk = t.inPlay("03");
  const helmet = t.inPlay("04");
  t.setCounter(mk, "allPurpose", 1);
  t.endTurn();
  untilTrigger(t, "MK-51");
  t.answer("MK-51");
  untilTrigger(t, "The Iron Mage");
  assert.equal(t.prompt.prompt.event.amount, 1);
  t.answer("The Iron Mage");
  assert.equal(t.prompt.maxSelections, 1);
  t.answer("MK-51 Helmet");
  assert.equal(total(t, helmet), 1);
  assert.equal(total(t, mk), 0);
});

test("The Iron Mage: limit once per phase", () => {
  const t = abilityTest(pack);
  t.inPlay("08");
  const helmet = t.inPlay("04");
  t.setStatus(t.identity, "tough", 2);
  // Two attacks in one villain phase: Rhino's, then an engaged minion's.
  engaged(t, HYDRA_MERCENARY);
  t.endTurn();
  untilTrigger(t, "The Iron Mage");
  t.answer("The Iron Mage").answer("MK-51 Helmet");
  let offeredAgain = false;
  for (let i = 0; i < 40 && t.prompt && !t.state.outcome; i++) {
    if (t.options().includes("The Iron Mage")) offeredAgain = true;
    if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[t.prompt.prompt.kind === "declareDefender" ? 0 : 0].optionId);
    if (t.state.step.phase === "player") break;
  }
  assert.equal(offeredAgain, false);
  assert.equal(total(t, helmet), 1);
});

test("The Iron Mage: no damage prevented, no response; damage prevented on Victor von Doom does not count", () => {
  const t = abilityTest(pack);
  t.inPlay("08");
  t.inPlay("04");
  t.endTurn();
  untilTrigger(t, "The Iron Mage");
  assert.ok(!t.options().includes("The Iron Mage"));
  // Alter-ego form: Damnation's 1 damage to Victor von Doom is prevented by a tough card, but he is not Iron Man.
  const u = abilityTest(pack, { form: "alterEgo" });
  u.inPlay("08");
  u.inPlay("04");
  u.encounterInPlay("14");
  u.setStatus(u.identity, "tough");
  u.endTurn();
  untilTrigger(u, "The Iron Mage");
  assert.equal(u.statuses(u.identity).tough ?? 0, 0); // the tough card was used
  assert.equal(u.damage(u.identity), 0);
  assert.ok(!u.options().includes("The Iron Mage"));
});

// ---------------------------------------------------------------------------------------------------------------------
// 09 Forcefield
// ---------------------------------------------------------------------------------------------------------------------

test("Forcefield: exhaust it and remove X counters to prevent X of the damage to a friendly character", () => {
  const t = abilityTest(pack);
  const ff = t.inPlay("09");
  t.setCounter(ff, "allPurpose", 3);
  t.endTurn();
  untilTrigger(t, "Forcefield");
  assert.equal(t.prompt.prompt.event.amount, 2); // Rhino's ATK 2, undefended
  t.answer("Forcefield");
  assert.deepEqual(t.options(), [
    "Remove 3 allPurpose counters",
    "Remove 2 allPurpose counters",
    "Remove 1 allPurpose counter",
  ]);
  t.answer("Remove 2 allPurpose counters");
  t.answerAll(undefined, (s) => ["declareDefender", "chooseTriggers"].includes(s.pendingChoice?.prompt.kind));
  assert.equal(t.exhausted(ff), true);
  assert.equal(t.counter(ff, "allPurpose"), 1);
  assert.equal(t.damage(t.identity), 0); // all 2 prevented
});

test("Forcefield: an ally is a friendly character too; not offered exhausted or with no counter", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const ff = t.inPlay("09");
  t.encounterInPlay("14"); // Damnation deals 1 damage to each friendly character after the player phase
  const strange = t.inPlay("07");
  t.setCounter(ff, "allPurpose", 1);
  t.endTurn();
  let onStrange = false;
  for (let i = 0; i < 20 && t.prompt && !onStrange; i++) {
    if (t.options().includes("Forcefield") && t.prompt.prompt.event?.targetInstanceId === strange) onStrange = true;
    else if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  assert.ok(onStrange);
  t.answer("Forcefield").answerAll(undefined, (s) => s.step.phase === "player");
  assert.equal(t.damage(strange), 0);
  // Exhausted (players ready at the end of their turn, so it is exhausted at the first villain-phase prompt).
  const u = abilityTest(pack);
  const ff2 = u.inPlay("09");
  u.setCounter(ff2, "allPurpose", 2);
  u.endTurn();
  u.setExhausted(ff2);
  untilTrigger(u, "Forcefield");
  assert.ok(!u.options().includes("Forcefield"));
  // No counter.
  const v = abilityTest(pack);
  v.inPlay("09");
  v.endTurn();
  untilTrigger(v, "Forcefield");
  assert.ok(!v.options().includes("Forcefield"));
});

// ---------------------------------------------------------------------------------------------------------------------
// 10 Magic and Technology
// ---------------------------------------------------------------------------------------------------------------------

test("Magic and Technology: paying for a Tech upgrade, the counters go on once it is in play, on it too", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const mt = t.hand("10");
  const gauntlets = t.hand("05"); // cost 1
  t.play(gauntlets, { pay: [mt] });
  untilTrigger(t, "Magic and Technology");
  t.answer("Magic and Technology");
  t.answerAll();
  assert.equal(t.zoneKind(gauntlets), "attachment");
  assert.equal(t.counter(helmet, "allPurpose"), 1);
  assert.equal(t.counter(gauntlets, "allPurpose"), 1);
});

test("Magic and Technology: paying for an event works; paying for an ally (not an upgrade or event) does not", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const mt = t.hand("10");
  const blast = t.hand("13"); // Repulsor Blast, cost 1
  t.play(blast, { pay: [mt] });
  untilTrigger(t, "Magic and Technology");
  t.answer("Magic and Technology");
  t.answerAll();
  assert.equal(t.counter(helmet, "allPurpose"), 3); // 2 from Repulsor Blast, 1 from Magic and Technology
  const u = abilityTest(pack);
  u.inPlay("04");
  const mt2 = u.hand("10");
  const strange = u.hand("07"); // ally, cost 3
  const extra = u.giveResources(1);
  u.play(strange, { pay: [mt2, ...extra] });
  assert.ok(!u.options().includes("Magic and Technology"));
});

test("Magic and Technology: paying for an ability's cost does not trigger it", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const tenacity = t.inPlay("01093"); // Tenacity: "Hero Action: Spend a [physical] resource and discard Tenacity → ready"
  const mt = t.hand("10");
  t.setExhausted(t.identity);
  useWith(t, tenacity, "01093.tenacity-action", { pay: [mt] });
  assert.ok(!t.options().includes("Magic and Technology"));
  t.answerAll();
  assert.equal(t.exhausted(t.identity), false); // the ability resolved, paid with Magic and Technology
  assert.equal(t.zoneKind(mt), "discard");
  assert.equal(total(t, helmet), 0);
});

// ---------------------------------------------------------------------------------------------------------------------
// 11 Recharge / 12 Arcane Might / 13 Repulsor Blast
// ---------------------------------------------------------------------------------------------------------------------

test("Recharge: 2 counters for each resource paid, divided as you choose among Tech upgrades", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const g = t.inPlay("05");
  const recharge = t.hand("11");
  const res = t.giveResources(2);
  t.do({ ...t.playCommand(recharge, { pay: res }), x: 2 }); // printed cost X, paid 2
  // 4 counters, one at a time
  for (const pick of ["MK-51 Helmet", "Magic Gauntlets", "Magic Gauntlets", "Magic Gauntlets"]) t.answer(pick);
  t.answerAll();
  assert.equal(t.counter(helmet, "allPurpose"), 1);
  assert.equal(t.counter(g, "allPurpose"), 3);
});

test("Recharge: with 1 resource paid (X = 1), 2 counters", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const recharge = t.hand("11");
  const res = t.giveResources(1);
  t.do({ ...t.playCommand(recharge, { pay: res }), x: 1 });
  t.answerAll();
  assert.equal(t.counter(helmet, "allPurpose"), 2);
});

// Review 4806040737: "for each resource spent to pay for this card" counts the resources the cost took (`paid.count`),
// not X: RRG 1.8 "Non-Numerical Variable" (p. 30), "the amount paid may be modified by effects without changing the
// value of X"; RRG 1.8 "Cost" (p. 13), overpaid resources "were not paid for that cost". First Aid (01086) generates 1
// resource; the harness's Energy (01088, `giveResources`) generates 2.
const FIRST_AID = "01086";
const singles = (t, n) => Array.from({ length: n }, () => t.hand(FIRST_AID));

test("Recharge (review 4806040737): X = 2 reduced by 1 (Helicarrier), 1 resource spent: 2 counters, not 4", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const helicarrier = t.inPlay("01092");
  t.useAbility(helicarrier, "01092.helicarrier-action");
  t.answerAll();
  const recharge = t.hand("11");
  t.do({ ...t.playCommand(recharge, { pay: singles(t, 1) }), x: 2 });
  t.answerAll();
  assert.equal(t.zoneKind(recharge), "discard", "Recharge was played");
  assert.equal(t.counter(helmet, "allPurpose"), 2);
});

test("Recharge (review 4806040737): X = 1 increased by 1 (T'Challa's Shadow), 2 resources spent: 4 counters, not 2", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  t.inPlay("51031"); // obligation: "each card its holder plays costs 1 more"
  const recharge = t.hand("11");
  const pay = singles(t, 2);
  assert.match(String(t.rejection({ ...t.playCommand(recharge, { pay: pay.slice(0, 1) }), x: 1 })), /insufficient/, "X = 1 now costs 2");
  t.do({ ...t.playCommand(recharge, { pay }), x: 1 });
  t.answerAll();
  assert.equal(t.zoneKind(recharge), "discard", "Recharge was played");
  assert.equal(t.counter(helmet, "allPurpose"), 4);
});

test("Recharge (review 4806040737): X = 1 overpaid (Energy generates 2): 1 resource spent for the cost, 2 counters", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const recharge = t.hand("11");
  t.do({ ...t.playCommand(recharge, { pay: t.giveResources(1) }), x: 1 });
  t.answerAll();
  assert.equal(t.zoneKind(recharge), "discard", "Recharge was played");
  assert.equal(t.counter(helmet, "allPurpose"), 2);
});

test("Recharge (review 4806040737): X = 2 paid with 2 single resources, no modifier: 4 counters", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const recharge = t.hand("11");
  t.do({ ...t.playCommand(recharge, { pay: singles(t, 2) }), x: 2 });
  t.answerAll();
  assert.equal(t.counter(helmet, "allPurpose"), 4);
});

test("Arcane Might: remove 2 threat, then 2 counters on a Tech upgrade; a hero action", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const might = t.hand("12");
  t.giveResources(1);
  t.setThreat(t.mainScheme, 5);
  t.play(might);
  t.answerAll();
  assert.equal(t.threat(t.mainScheme), 3);
  assert.equal(t.counter(helmet, "allPurpose"), 2);
  const u = abilityTest(pack, { form: "alterEgo" });
  u.giveResources(1);
  assert.equal(u.canPlay(u.hand("12")), false);
});

test("Repulsor Blast: deal 2 damage to an enemy, then 2 counters on a Tech upgrade; a hero action", () => {
  const t = abilityTest(pack);
  const g = t.inPlay("05");
  const blast = t.hand("13");
  t.giveResources(1);
  const before = t.damage(t.villain);
  t.play(blast);
  t.answerAll();
  assert.equal(t.damage(t.villain), before + 2);
  assert.equal(t.counter(g, "allPurpose"), 2);
  const u = abilityTest(pack, { form: "alterEgo" });
  u.giveResources(1);
  assert.equal(u.canPlay(u.hand("13")), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 14 Damnation / 15 Mephisto
// ---------------------------------------------------------------------------------------------------------------------

test("Damnation: Mephisto cannot take damage while it is in play", () => {
  const t = abilityTest(pack);
  const meph = engaged(t, "15");
  t.encounterInPlay("14");
  // The engine refuses an attack on an enemy that cannot take damage from it.
  assert.throws(() => t.basicAttack(t.identity, meph), /cannot take damage/);
  assert.equal(t.damage(meph), 0);
  const u = abilityTest(pack);
  const meph2 = engaged(u, "15");
  u.basicAttack(u.identity, meph2);
  u.answerAll();
  assert.equal(u.damage(meph2), 2);
});

test("Damnation: after the player phase ends, 1 damage to each friendly character", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.encounterInPlay("14");
  const strange = t.inPlay("07");
  t.endTurn();
  t.answerAll(undefined, (s) => s.step.phase === "player");
  assert.equal(t.damage(strange), 1);
  assert.equal(t.damage(t.identity), 1);
  const u = abilityTest(pack, { form: "alterEgo" });
  u.endTurn();
  u.answerAll(undefined, (s) => s.step.phase === "player");
  assert.equal(u.damage(u.identity), 0);
});

/** The threat Mephisto's scheme places in a villain phase in alter-ego form, with `upgrades` upgrades in play. */
const mephistoScheme = (upgrades) => {
  const t = abilityTest(pack, { form: "alterEgo" });
  for (const code of upgrades) t.inPlay(code);
  engaged(t, "15");
  t.setThreat(t.mainScheme, 0);
  t.endTurn();
  t.answerAll(undefined, (s) => s.step.phase === "player");
  return t.threat(t.mainScheme);
};

test("Mephisto: +1 SCH for each upgrade the engaged player controls", () => {
  const none = mephistoScheme([]);
  const two = mephistoScheme(["04", "05"]);
  assert.equal(two - none, 2);
});

test("Mephisto: +1 ATK for each upgrade the engaged player controls", () => {
  const attack = (upgrades) => {
    const t = abilityTest(pack);
    for (const code of upgrades) t.inPlay(code);
    engaged(t, "15");
    const start = t.damage(t.identity);
    t.endTurn();
    t.answerAll((s) => {
      const c = s.pendingChoice;
      if (c.prompt.kind === "declareDefender") return [c.options[0].optionId]; // no defense
      return c.minSelections > 0 ? [c.options[0].optionId] : [];
    }, (s) => s.step.phase === "player");
    return t.damage(t.identity) - start;
  };
  assert.equal(attack(["04", "05", "08"]) - attack([]), 3);
});

test("Mephisto: Boost: reveal this card (he engages the player Rhino attacks)", () => {
  const t = abilityTest(pack);
  const meph = t.encounterTop("15");
  t.endTurn();
  t.answerAll((s) => [s.pendingChoice.options[0].optionId], (s) => s.step.phase === "player");
  assert.equal(t.zoneKind(meph), "playArea");
  assert.equal(t.instance(meph).engagedWith, t.player);
});

// ---------------------------------------------------------------------------------------------------------------------
// 16 The Devil's Machinations
// ---------------------------------------------------------------------------------------------------------------------

test("The Devil's Machinations: Forced Action: exhaust it, give the villain a facedown boost card and draw 1", () => {
  const t = abilityTest(pack);
  const d = t.inPlay("16");
  assert.throws(() => t.endTurn(), /forced_action_outstanding/);
  const boostsBefore = (t.instance(t.villain).boostCards ?? []).length;
  const before = handCount(t);
  t.useAbility(d, "16.forced-action").answerAll();
  assert.equal(t.exhausted(d), true);
  assert.equal(handCount(t), before + 1);
  assert.equal((t.instance(t.villain).boostCards ?? []).length, boostsBefore + 1);
  assert.equal(t.canUse(d, "16.forced-action"), false); // exhausted: done for the round
});

test("The Devil's Machinations: Alter-Ego Action: exhaust it to discard it; not in hero form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const d = t.inPlay("16");
  t.useAbility(d, "16.alter-ego-action").answerAll();
  assert.notEqual(t.zoneKind(d), "playArea");
  const u = abilityTest(pack);
  const d2 = u.inPlay("16");
  assert.equal(u.canUse(d2, "16.alter-ego-action"), false);
});

test("The Devil's Machinations: Boost: reveal this card (into the player's area)", () => {
  const t = abilityTest(pack);
  const d = t.encounterTop("16");
  t.endTurn();
  t.answerAll((s) => [s.pendingChoice.options[0].optionId], (s) => s.step.phase === "player");
  assert.equal(t.zoneKind(d), "playArea");
});

// ---------------------------------------------------------------------------------------------------------------------
// 17 Enough!
// ---------------------------------------------------------------------------------------------------------------------

test("Enough!: find Mephisto and Damnation and reveal them; Mephisto not in play, so he does not activate", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const e = nextEncounterCard(t, "17");
  t.endTurn();
  t.answerAll(undefined, (s) => s.step.phase === "player");
  assert.equal(t.zoneKind(e), "encounterDiscard");
  const [meph] = t.instancesOf("15");
  const [dam] = t.instancesOf("14");
  assert.equal(t.zoneKind(meph), "playArea");
  assert.equal(t.zoneKind(dam), "villainArea");
  assert.equal(t.eventsOf("enemyActivated").filter((ev) => ev.enemyInstanceId === meph).length, 0);
  assert.equal(t.eventsOf("schemeResolved").length, 1); // Rhino's only
});

test("Enough!: Mephisto already in play activates against the player he is engaged with; Damnation still revealed", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const meph = engaged(t, "15");
  nextEncounterCard(t, "17");
  t.setThreat(t.mainScheme, 0);
  t.endTurn();
  t.answerAll(undefined, (s) => s.step.phase === "player");
  // Alter-ego form, so every activation is a scheme: Rhino's, Mephisto's in the minion step, and Mephisto's again for
  // Enough! (an activation by an effect resolves a scheme without an `enemyActivated` event).
  assert.equal(t.eventsOf("schemeResolved").length, 3);
  assert.equal(t.instancesOf("15").filter((m) => t.zoneKind(m) === "playArea").length, 1);
  assert.equal(t.zoneKind(t.instancesOf("14")[0]), "villainArea");
});

// ---------------------------------------------------------------------------------------------------------------------
// 18b Road to Redemption
// ---------------------------------------------------------------------------------------------------------------------

test("Road to Redemption: exhaust Victor von Doom to remove it from the game", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const r = nextEncounterCard(t, "18b");
  t.endTurn();
  untilTrigger(t, "__none__"); // stop at the first prompt below
  t.answerAll((s) => {
    const c = s.pendingChoice;
    const exhaust = c.options.find((o) => /Exhaust/.test(o.label));
    return [(exhaust ?? c.options[0]).optionId];
  }, (s) => s.step.phase === "player");
  assert.equal(t.zoneKind(r), "removedFromGame");
});

test("Road to Redemption: remove 3 or more counters from a Tech upgrade: discarded, no surge", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  t.setCounter(helmet, "allPurpose", 3);
  const r = nextEncounterCard(t, "18b");
  t.setExhausted(t.identity); // Victor cannot be exhausted: only the counters option
  t.endTurn();
  t.answerAll((s) => {
    const c = s.pendingChoice;
    if (c.prompt.kind === "declareDefender") return [c.options[0].optionId];
    const stay = c.options.find((o) => /Stay/.test(o.label));
    return [(stay ?? c.options[0]).optionId];
  }, (s) => s.step.phase === "player");
  assert.equal(t.zoneKind(r), "encounterDiscard");
  assert.equal(total(t, helmet), 0);
  assert.equal(t.eventsOf("surgeTriggered").length, 0);
});

test("Road to Redemption: fewer than 3 counters removed (or no Tech upgrade): it surges", () => {
  for (const n of [2, null]) {
    const t = abilityTest(pack);
    if (n !== null) t.setCounter(t.inPlay("04"), "allPurpose", n);
    const r = nextEncounterCard(t, "18b");
    t.endTurn();
    t.answerAll((s) => {
      const c = s.pendingChoice;
      const stay = c.options.find((o) => /Stay/.test(o.label));
      return [(stay ?? c.options[0]).optionId];
    }, (s) => s.step.phase === "player");
    assert.equal(t.zoneKind(r), "encounterDiscard");
    assert.equal(t.eventsOf("surgeTriggered").length, 1);
  }
});

test("Road to Redemption: you may flip to alter-ego form", () => {
  const t = abilityTest(pack);
  nextEncounterCard(t, "18b");
  t.endTurn();
  t.answerAll((s) => {
    const c = s.pendingChoice;
    const flip = c.options.find((o) => /Flip to alter-ego/.test(o.label));
    return [(flip ?? c.options[0]).optionId];
  }, (s) => s.step.phase === "player");
  assert.equal(t.state.players[0].identity.form, "alterEgo");
});

// ---------------------------------------------------------------------------------------------------------------------
// Review follow-ups (PR #100, round 2)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Review 4801847610: one hit (Rhino's undefended ATK 2) prevented by more than one thing. `interrupts` lists the
 * damage interrupts to use, in order; `forcefield` is the counter-cost label Forcefield pays. The Iron Mage is taken
 * whenever offered, on as many Tech upgrades as it allows. Stops at the next attack's defend step.
 */
function preventedHit(t, { interrupts = [], forcefield } = {}) {
  const seen = { hitAmount: null, ironMage: [], maxSelections: null };
  const left = [...interrupts];
  t.endTurn();
  let defends = 0;
  for (let i = 0; i < 40 && t.prompt && t.state.step.phase !== "player"; i++) {
    const kind = t.prompt.prompt.kind;
    if (kind === "declareDefender" && ++defends > 1) break; // the next attack: Rhino's is over
    const event = t.prompt.prompt.event;
    if (kind === "declareDefender") t.answer("No defense");
    else if (kind === "chooseTriggers" && event?.kind === "dealDamage" && event.targetInstanceId === t.identity) {
      seen.hitAmount ??= event.amount;
      const next = left.find((name) => t.options().includes(name));
      if (next) {
        left.splice(left.indexOf(next), 1);
        t.answer(next);
      } else t.decline();
    } else if (kind === "chooseCostCounters") t.answer(forcefield);
    else if (kind === "chooseTriggers" && t.options().includes("The Iron Mage")) {
      seen.ironMage.push(event.amount);
      t.answer("The Iron Mage");
      seen.maxSelections = t.prompt.maxSelections;
      // MK-51 Helmet and Magic Gauntlets first, so the counters paid off MK-51 and Forcefield stay readable.
      const order = ["MK-51 Helmet", "Magic Gauntlets", "MK-51", "Forcefield"];
      const options = [...t.prompt.options].sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
      t.answer(...options.slice(0, t.prompt.maxSelections).map((o) => o.optionId));
    } else if (kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  seen.windows = t.eventsOf("windowOpened").filter((e) => e.event?.kind === "damageTotalPrevented").map((e) => e.event.amount);
  return seen;
}

/** The Iron Mage, MK-51 (1 counter), Forcefield (3 counters), MK-51 Helmet, Magic Gauntlets: four Tech upgrades. */
function ironMageTable(t) {
  t.inPlay("08");
  const mk = t.inPlay("03");
  const ff = t.inPlay("09");
  const ups = [t.inPlay("04"), t.inPlay("05")];
  t.setCounter(mk, "allPurpose", 1);
  t.setCounter(ff, "allPurpose", 3);
  return { mk, ff, ups };
}

test("The Iron Mage (review 4801847610): MK-51 then Forcefield on one hit: one response, X is the combined 2", () => {
  const t = abilityTest(pack);
  const { mk, ff, ups } = ironMageTable(t);
  const seen = preventedHit(t, { interrupts: ["MK-51", "Forcefield"], forcefield: "Remove 1 allPurpose counter" });
  assert.equal(seen.hitAmount, 2, "Rhino's attack deals 2");
  assert.deepEqual(seen.windows, [2], "one damage-prevented event for the hit, with the total");
  assert.deepEqual(seen.ironMage, [2], "offered once, with X = 2 (not 1 for the first part)");
  assert.equal(seen.maxSelections, 2);
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.counter(mk, "allPurpose"), 0, "MK-51 paid its counter");
  assert.equal(t.exhausted(ff), true);
  assert.equal(t.counter(ff, "allPurpose"), 2, "Forcefield paid 1 of its 3");
  assert.deepEqual(ups.map((u) => total(t, u)), [1, 1], "1 counter on each of 2 Tech upgrades");
});

test("The Iron Mage (review 4801847610): a tough card pre-empts MK-51 and Forcefield (engine rule): one response, X is 2", () => {
  // MK-51 and Forcefield answer "would take damage", which a tough status card resolves before and stops entirely
  // (engine docs/phase7-wave3.md §3.12, RRG 1.8 "Damage" p. 14 and "Tough" p. 44), so "MK-51 then a tough card" on one
  // hit cannot happen: the tough card alone prevents the 2.
  const t = abilityTest(pack);
  const { mk, ff, ups } = ironMageTable(t);
  t.setStatus(t.identity, "tough");
  const seen = preventedHit(t, { interrupts: ["MK-51", "Forcefield"], forcefield: "Remove 1 allPurpose counter" });
  assert.equal(seen.hitAmount, null, "no damage interrupt was offered");
  assert.equal(t.eventsOf("interruptsPreempted").filter((e) => e.reason === "tough").length, 1);
  assert.deepEqual(seen.windows, [2]);
  assert.deepEqual(seen.ironMage, [2], "once, X = 2");
  assert.equal(t.statuses(t.identity).tough ?? 0, 0, "the tough card was used");
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.counter(mk, "allPurpose"), 1, "MK-51 kept its counter");
  assert.equal(t.counter(ff, "allPurpose"), 3, "Forcefield kept its counters");
  assert.equal(t.exhausted(ff), false);
  assert.deepEqual(ups.map((u) => total(t, u)), [1, 1]);
});

test("The Iron Mage (review 4801847610): over-prevention: MK-51 1 then Forcefield removing 3 counts 2, not 4", () => {
  const t = abilityTest(pack);
  const { ff } = ironMageTable(t);
  const seen = preventedHit(t, { interrupts: ["MK-51", "Forcefield"], forcefield: "Remove 3 allPurpose counters" });
  assert.equal(seen.hitAmount, 2);
  assert.deepEqual(seen.windows, [2], "only the damage that would otherwise be dealt counts");
  assert.deepEqual(seen.ironMage, [2]);
  assert.equal(seen.maxSelections, 2);
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.exhausted(ff), true);
});

test("The Iron Mage (review 4801847610): over-prevention: Forcefield alone removing 3 on a 2-damage hit counts 2", () => {
  const t = abilityTest(pack);
  const { ff } = ironMageTable(t);
  const seen = preventedHit(t, { interrupts: ["Forcefield"], forcefield: "Remove 3 allPurpose counters" });
  assert.equal(seen.hitAmount, 2);
  assert.deepEqual(seen.windows, [2]);
  assert.deepEqual(seen.ironMage, [2], "X = 2, not the 3 counters removed");
  assert.equal(seen.maxSelections, 2);
  assert.equal(t.counter(ff, "allPurpose"), 0, "the cost was paid in full");
  assert.equal(t.damage(t.identity), 0);
});

/** Counterspell (09030), an encounter attachment on Iron Man: "Forced Interrupt: When you play an event, cancel its effects and discard it. Then, discard this card." */
function counterspell(t) {
  const cs = t.inPlay("09030", { attachTo: t.identity });
  t.update((s) => ({ ...s, instances: { ...s.instances, [cs]: { ...s.instances[cs], ownerId: null, home: { kind: "activeEncounterDeck" } } } }));
  return cs;
}

/** A later plain play (Magic Gauntlets, 1 resource): nothing waiting from Magic and Technology may add a counter. */
function laterPlayAddsNothing(t, upgrades) {
  const before = upgrades.map((u) => total(t, u));
  const gauntlets = t.hand("05");
  t.play(gauntlets, { pay: t.giveResources(1) });
  t.answerAll();
  assert.equal(t.zoneKind(gauntlets), "attachment");
  assert.equal(total(t, gauntlets), 0, "the later upgrade gets no counter");
  assert.deepEqual(upgrades.map((u) => total(t, u)), before, "nor does any other Tech upgrade");
}

const delayedFired = (t) => t.eventsOf("lastingEffectEnded").filter((e) => e.reason === "fired").length;

test("Magic and Technology (review 4801847615): the paid event's effects canceled: still played, counters once, nothing left waiting", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const cs = counterspell(t);
  const mt = t.hand("10");
  const blast = t.hand("13"); // Repulsor Blast: 2 damage to an enemy, then 2 counters on a Tech upgrade
  t.play(blast, { pay: [mt] });
  untilTrigger(t, "Magic and Technology");
  t.answer("Magic and Technology");
  t.answerAll();
  assert.equal(t.zoneKind(cs), "encounterDiscard", "Counterspell canceled it and was discarded");
  assert.equal(t.zoneKind(blast), "discard");
  assert.equal(t.damage(t.villain), 0, "Repulsor Blast's effects were canceled");
  assert.equal(t.counter(helmet, "allPurpose"), 1, "Magic and Technology's 1 counter only, once (RRG 1.8 'Cancel': still played)");
  assert.equal(delayedFired(t), 1);
  assert.deepEqual(t.state.lastingEffects, [], "nothing waits for a later play");
  laterPlayAddsNothing(t, [helmet]);
});

test("Magic and Technology (review 4801847615): a card played inside the paid event does not fire it; it fires once, after the paid card", () => {
  const t = abilityTest(pack);
  const helmet = t.inPlay("04");
  const cloak = t.inPlay("06"); // Iron Man gains Aerial, for Aerial Intervention's cost
  const mt = t.hand("10");
  const blast = t.hand("13");
  // Aerial Intervention (42014, cost 0): "Interrupt: When a character would take any amount of damage from an attack,
  // exhaust an [[Aerial]] character you control → prevent up to 3 of that damage." Played during Repulsor Blast's attack.
  const aerial = t.hand("42014");
  t.play(blast, { pay: [mt] });
  for (let i = 0; i < 20 && t.prompt; i++) {
    if (t.options().includes("Magic and Technology")) t.answer("Magic and Technology");
    else if (t.options().includes("Aerial Intervention")) t.answer("Aerial Intervention");
    else if (t.prompt.prompt.kind === "chooseTarget" && t.options().includes("MK-51 Helmet")) t.answer("MK-51 Helmet");
    else if (t.options().includes("Cloak of Levitation")) t.answer("Cloak of Levitation");
    else if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(t.zoneKind(aerial), "discard", "Aerial Intervention was played inside Repulsor Blast");
  assert.equal(t.damage(t.villain), 0, "and prevented its damage");
  const events = t.events;
  const nestedPlayed = events.findIndex((e) => e.type === "cardPlayed" && e.instanceId === aerial);
  const blastCounters = events.findIndex((e) => e.type === "counterAdded" && e.instanceId === helmet && e.amount === 2);
  const fired = events.findIndex((e) => e.type === "lastingEffectEnded" && e.reason === "fired");
  assert.ok(nestedPlayed >= 0 && blastCounters > nestedPlayed, "the nested play came before Repulsor Blast's own counters");
  assert.ok(fired > blastCounters, "Magic and Technology fired after the paid card's last effect, not at the nested play");
  assert.equal(delayedFired(t), 1, "once");
  assert.equal(t.counter(helmet, "allPurpose"), 3, "2 from Repulsor Blast, 1 from Magic and Technology");
  assert.equal(t.counter(cloak, "energy"), 2, "1 from Magic and Technology, 1 from Cloak (a Spell event played)");
  assert.deepEqual(t.state.lastingEffects, []);
  laterPlayAddsNothing(t, [helmet, cloak]);
});
