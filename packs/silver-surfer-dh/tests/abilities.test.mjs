// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`, game PR #1204). Run:
// node --test "packs/silver-surfer-dh/tests/*.test.mjs"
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

const PREFIX = "x.silver-surfer-dh.";
const ALL_TIED_UP = "02048"; // Green Goblin modular attachment: "Attached character cannot ready or change form."
const HYDRA_MERCENARY = "01101"; // Core minion, 3 HP

// Pack cards used as one-icon resources: Cosmic Speed / Cosmic Strength [energy], Rage of Retribution [physical],
// Dawn Greenwood [mental], The Silver Surfboard [wild].
const ENERGY = "06";
const ENERGY_2 = "07";
const PHYSICAL = "05";
const WILD = "03";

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

/** `encounterInPlay` leaves a minion unengaged in the villain area: engage it with the player, as the engine does. */
function engage(t, id) {
  return t.update((s) => ({
    ...s,
    villainArea: s.villainArea.filter((x) => x !== id),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, playArea: [...p.playArea.filter((x) => x !== id), id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], engagedWith: t.player } },
  }));
}

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
/** Whether the open prompt offers this pack ability (a trigger window). */
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
/** Takes this pack ability in the open trigger window. */
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
const pick = (t, id) => t.answer(String(id));
/** Declines optional prompts and answers required ones with their first option until none is left. */
const settle = (t) => t.answerAll();
const form = (t) => t.state.players.find((p) => p.playerId === t.player).identity.form;
const handSize = (t) => t.hands.hand.length;
/** Plays a card with exactly these cards paying (a fresh copy of each code in hand), with extra command fields. */
function playPaying(t, card, codes, extra = {}) {
  const pay = codes.map((c) => t.hand(c));
  return t.do({ ...t.playCommand(card, { pay }), ...extra });
}
/** Answers a payment prompt (a hero interrupt played from hand) with every resource card it offers. */
function payAll(t) {
  if (t.prompt && t.options().every((l) => /^(Energy|Genius|Strength)$/.test(l))) t.answer(...optionIds(t));
  return t;
}
/** Ends the turn with the villain stunned (no villain attack), declining everything, back to the player phase. */
function villainPhase(t, { stunVillain = true, picker } = {}) {
  if (stunVillain) t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  return picker ? t.answerAll(picker) : settle(t);
}

// -- 01a Silver Surfer: Compunction -----------------------------------------------------------------------------------

test("01a Compunction: after Silver Surfer's basic attack, he changes to Norrin Radd (not the voluntary change)", () => {
  const t = setup();
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(form(t), "alterEgo");
  assert.equal(t.state.players[0].identity.changedFormThisRound, false, "a card ability's change, not the once-per-round one");
});

test("01a Compunction: an event attack (Cosmic Energy) or an ally's basic attack does not change form", () => {
  const t = setup();
  const ce = t.hand("08");
  playPaying(t, ce, [ENERGY], { x: 1 });
  settle(t);
  assert.equal(t.damage(t.villain), 1);
  assert.equal(form(t), "hero");
  const dawn = t.inPlay("02");
  t.basicAttack(dawn, t.villain);
  settle(t);
  assert.equal(form(t), "hero");
});

// -- 01b Norrin Radd: Toomie! -----------------------------------------------------------------------------------------

test("01b Toomie!: exhaust Norrin Radd -> The Silver Surfboard from the discard pile to hand", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.discard(WILD);
  assert.equal(t.canUse(t.identity, "01b.toomie"), true);
  t.useAbility(t.identity, "01b.toomie");
  pick(t, board);
  settle(t);
  assert.equal(t.zoneKind(board), "hand");
  assert.equal(t.exhausted(t.identity), true);
});

test("01b Toomie!: also finds it in the deck, and finds nothing else", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.deckTop(WILD);
  const other = t.deckTop("04");
  t.useAbility(t.identity, "01b.toomie");
  assert.deepEqual(optionIds(t).filter((id) => id.startsWith("i")), [board], "only the Surfboard is offered");
  pick(t, board);
  settle(t);
  assert.equal(t.zoneKind(board), "hand");
  assert.equal(t.zoneKind(other), "deck");
});

test("01b Toomie!: not in hero form, nor while Norrin Radd is exhausted", () => {
  const t = setup();
  t.discard(WILD);
  assert.equal(t.canUse(t.identity, "01b.toomie"), false);
  const u = setup({ form: "alterEgo" });
  u.setExhausted(u.identity);
  assert.equal(u.canUse(u.identity, "01b.toomie"), false);
});

// -- 02 Dawn Greenwood ------------------------------------------------------------------------------------------------

test("02 Dawn Greenwood: defeated, deal 2 damage to your identity -> she returns to hand", () => {
  const t = setup();
  const dawn = t.inPlay("02");
  t.basicAttack(dawn, t.villain); // 1 consequential damage defeats her (1 HP)
  respond(t, "02.dawn-greenwood-interrupt");
  settle(t);
  assert.equal(t.zoneKind(dawn), "hand");
  assert.equal(t.damage(t.identity), 2);
});

test("02 Dawn Greenwood: declined, she is discarded and nothing is paid", () => {
  const t = setup();
  const dawn = t.inPlay("02");
  t.basicAttack(dawn, t.villain);
  assert.ok(offers(t, "02.dawn-greenwood-interrupt"));
  t.decline();
  settle(t);
  assert.equal(t.zoneKind(dawn), "discard");
  assert.equal(t.damage(t.identity), 0);
});

// -- 03 The Silver Surfboard: Hero Action -----------------------------------------------------------------------------

test("03 The Silver Surfboard action: exhaust it -> ready Silver Surfer", () => {
  const t = setup();
  const board = t.inPlay(WILD);
  t.setExhausted(t.identity);
  t.useAbility(board, "03.the-silver-surfboard-action");
  settle(t);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.exhausted(board), true);
});

test("03 The Silver Surfboard action: not in alter-ego form, nor while the Surfboard is exhausted", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.inPlay(WILD);
  assert.equal(t.canUse(board, "03.the-silver-surfboard-action"), false);
  const u = setup();
  const b2 = u.inPlay(WILD);
  u.setExhausted(b2);
  assert.equal(u.canUse(b2, "03.the-silver-surfboard-action"), false);
});

// -- 03 The Silver Surfboard: Interrupt (#1176) -----------------------------------------------------------------------

test("03 Surfboard interrupt: discarded by Cosmic Speed's cost, deal 1 damage to Silver Surfer -> draw a card", () => {
  const t = setup();
  const board = t.inPlay(WILD);
  t.setThreat(t.mainScheme, 5);
  const speed = t.hand("06");
  playPaying(t, speed, [ENERGY_2, ENERGY_2, ENERGY_2]);
  t.answer(/Discard The Silver Surfboard/);
  const before = handSize(t);
  respond(t, "03.the-silver-surfboard-interrupt");
  settle(t);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 1);
  assert.equal(handSize(t), before + 1);
  assert.equal(t.threat(t.mainScheme), 2);
});

test("03 Surfboard interrupt: discarded by Cosmic Strength's cost is heard too; declined, nothing is paid or drawn", () => {
  const t = setup();
  const board = t.inPlay(WILD);
  t.hand("07");
  t.giveResources(2);
  t.basicAttack(t.identity, t.villain);
  respond(t, "07.cosmic-strength-interrupt");
  payAll(t);
  t.answer(/Discard The Silver Surfboard/);
  assert.ok(offers(t, "03.the-silver-surfboard-interrupt"));
  const before = handSize(t);
  t.decline();
  settle(t);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 0);
  assert.equal(handSize(t), before);
});

test("03 Surfboard interrupt: a Surfboard discarded from hand (spent as a resource) is not heard", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const speed = t.hand("06");
  const pay = [t.hand(WILD), t.hand(ENERGY_2), t.hand(ENERGY_2)];
  t.do({ ...t.playCommand(speed, { pay }), wildAs: ["energy"] });
  for (let guard = 0; t.prompt && guard < 10; guard++) {
    assert.equal(offers(t, "03.the-silver-surfboard-interrupt"), false);
    t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(t.zoneKind(pay[0]), "discard");
  assert.equal(t.damage(t.identity), 0);
});

test("03 Surfboard interrupt: the cost cannot be paid in alter-ego form (Silver Up's discard), so it is not offered", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.inPlay(WILD);
  const up = t.hand("09");
  playPaying(t, up, [ENERGY, ENERGY_2]);
  t.answer(/Discard The Silver Surfboard/);
  assert.equal(offers(t, "03.the-silver-surfboard-interrupt"), false);
  t.answer("Draw 2 cards", "Ready Silver Surfer");
  settle(t);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 0);
  assert.equal(handSize(t), 2, "only Silver Up's own 2 cards");
});

/**
 * Reveals encounter card `code` in the villain phase (villain stunned) with the Surfboard the only upgrade or support in
 * play, the first option of each choice taken except an "upgrade" one where offered. Returns the Surfboard, whether
 * its interrupt was offered, and the hand size just before it was taken (`take`) or declined.
 */
function surfboardDiscardedByEncounter(code, { take = true } = {}) {
  const t = setup();
  const board = t.inPlay(WILD);
  t.encounterTop(code);
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  let offered = false;
  let before = null;
  for (let guard = 0; t.prompt && guard < 30; guard++) {
    if (offers(t, "03.the-silver-surfboard-interrupt")) {
      offered = true;
      before = handSize(t);
      if (take) respond(t, "03.the-silver-surfboard-interrupt");
      else t.decline();
    } else if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else if (t.options().some((l) => /discard an upgrade/i.test(l))) t.answer(/discard an upgrade/i);
    else t.answer(t.prompt.options[0].optionId);
  }
  return { t, board, offered, before };
}

test("03 Surfboard interrupt: an encounter card that has you discard an upgrade you control (Caught Off Guard) is you discarding it", () => {
  const { t, board, offered, before } = surfboardDiscardedByEncounter("01188");
  assert.equal(offered, true);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 1);
  assert.equal(handSize(t), before + 1);
});

test("03 Surfboard interrupt: Electric Whip Attack's \"choose and discard an upgrade you control\" is heard too", () => {
  const { t, board, offered, before } = surfboardDiscardedByEncounter("01173");
  assert.equal(offered, true);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 1);
  assert.equal(handSize(t), before + 1);
});

// RRG 1.8 "You, Your" (p. 49): an encounter card that has "you" discard a card "you control" is you discarding it,
// whatever way it picks the card (the engine's own reading, game PR #1204 `resolve/you-perform.ts`): with
// `chooseTarget` (Caught Off Guard, Electric Whip Attack above), `chooseCards` (Laser Strike) or `bindTargets` +
// `superlative` ("I'll Take That", Jester's Yo-Yo). Heard since SDK 1.4.0-pr1204.6.
for (const [code, name] of [
  ["23031", "Laser Strike: \"Discard an upgrade you control\""],
  ["40158", "\"I'll Take That\": \"Discard the upgrade you control with the lowest cost\""],
  ["57030", "Jester's Yo-Yo: \"Discard the highest-cost card you control\""],
]) {
  test(
    `03 Surfboard interrupt: ${name} is you discarding it`,
    () => {
      const { t, board, offered, before } = surfboardDiscardedByEncounter(code);
      assert.equal(t.zoneKind(board), "discard");
      assert.equal(offered, true, "the Surfboard interrupt is offered");
      assert.equal(t.damage(t.identity), 1);
      assert.equal(handSize(t), before + 1);
    },
  );
}

test("03 Surfboard interrupt: not offered for an encounter card's discard in alter-ego form (the cost names Silver Surfer)", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.inPlay(WILD);
  t.encounterTop("01188");
  t.setStatus(t.villain, "confused", 1); // no scheme, so no boost card is dealt from the encounter deck
  t.endTurn();
  for (let guard = 0; t.prompt && guard < 30; guard++) {
    assert.equal(offers(t, "03.the-silver-surfboard-interrupt"), false);
    if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.damage(t.identity), 0);
});

// Two seats (SDK 1.4.0-pr1204.5 `players`; p2 plays Spider-Man). No printed player card discards an upgrade another
// player controls, so "another player's effect" is staged as the nearest real case: Caught Off Guard dealt to p2 has p2
// discard an upgrade or support p2 controls (Tenacity, 01093), never Silver Surfer's Surfboard, and his interrupt is
// not offered.
test("03 Surfboard interrupt (two seats): an encounter card dealt to another player discards their upgrade, not the Surfboard", () => {
  const t = setup({ players: [{}] });
  const p2 = t.as(2);
  const board = t.inPlay(WILD);
  const tenacity = p2.inPlay("01093");
  const cog = t.encounterTop("01188"); // dealt to p2
  t.encounterTop("01186"); // dealt to p1
  t.encounterTop("01186"); // the boost card of the villain's attack on p2
  t.setStatus(t.villain, "stunned", 1); // his attack on Silver Surfer is cancelled
  t.endTurn();
  p2.endTurn();
  for (let guard = 0; t.prompt && guard < 40; guard++) {
    assert.equal(offers(t, "03.the-silver-surfboard-interrupt"), false);
    if (t.prompt.prompt.kind === "declareDefender") t.answer("No defense");
    else if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  assert.ok(t.events.some((e) => e.type === "encounterCardDealt" && e.instanceId === cog && e.playerId === "p2"));
  assert.equal(t.zoneKind(tenacity), "discard");
  assert.equal(t.zoneKind(board), "playArea");
  assert.equal(t.damage(t.identity), 0);
});

// -- 04 Energy Manipulation -------------------------------------------------------------------------------------------

test("04 Energy Manipulation: spend X [energy] -> X energy counters", () => {
  const t = setup();
  const em = t.inPlay("04");
  const pay = [t.hand(ENERGY), t.hand(ENERGY_2)];
  t.useAbility(em, "04.energy-manipulation-action", pay);
  settle(t);
  assert.equal(t.counter(em, "energy"), 2);
});

test("04 Energy Manipulation: a non-[energy] resource puts no counter", () => {
  const t = setup();
  const em = t.inPlay("04");
  const r = t.rejection({
    type: "useAbility",
    playerId: t.player,
    cardInstanceId: em,
    abilityId: `${PREFIX}04.energy-manipulation-action`,
    payment: [{ fromHand: t.hand(PHYSICAL) }],
  });
  if (r === null) {
    t.useAbility(em, "04.energy-manipulation-action", [t.hand(PHYSICAL)]);
    settle(t);
  }
  assert.equal(t.counter(em, "energy"), 0);
});

test("04 Energy Manipulation: discard -> draw 1 per energy counter", () => {
  const t = setup();
  const em = t.inPlay("04");
  t.setCounter(em, "energy", 3);
  t.useAbility(em, "04.energy-manipulation-action-2");
  settle(t);
  assert.equal(handSize(t), 3);
  assert.equal(t.zoneKind(em), "discard");
});

test("04 Energy Manipulation: draws at most 5, and is a Hero Action (not in alter-ego form)", () => {
  const t = setup();
  const em = t.inPlay("04");
  t.setCounter(em, "energy", 7);
  t.useAbility(em, "04.energy-manipulation-action-2");
  settle(t);
  assert.equal(handSize(t), 5);
  const u = setup({ form: "alterEgo" });
  const em2 = u.inPlay("04");
  u.setCounter(em2, "energy", 2);
  assert.equal(u.canUse(em2, "04.energy-manipulation-action-2"), false);
});

// -- 05 Rage of Retribution -------------------------------------------------------------------------------------------

/** Runs the villain phase with Rhino attacking Silver Surfer, nobody defending. */
function villainAttacks(t) {
  t.encounterTop("13"); // a harmless card to reveal
  t.endTurn();
  return settle(t);
}

test("05 Rage of Retribution: Silver Surfer gains retaliate 1", () => {
  const t = setup();
  t.inPlay(PHYSICAL, { attachTo: t.identity });
  villainAttacks(t);
  assert.equal(t.damage(t.villain), 1, "retaliate 1 when Rhino attacks him");
  const u = setup();
  villainAttacks(u);
  assert.equal(u.damage(u.villain), 0, "no retaliate without Rage of Retribution");
});

test("05 Rage of Retribution interrupt: Compunction's change is replaced, Silver Surfer readies and stays in hero form", () => {
  const t = setup();
  const rage = t.inPlay(PHYSICAL, { attachTo: t.identity });
  t.basicAttack(t.identity, t.villain);
  respond(t, "05.rage-of-retribution-interrupt");
  settle(t);
  assert.equal(form(t), "hero");
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.zoneKind(rage), "discard");
});

test("05 Rage of Retribution interrupt: declined, he changes form; Norrin Radd flipping to hero form is not heard", () => {
  const t = setup();
  const rage = t.inPlay(PHYSICAL, { attachTo: t.identity });
  t.basicAttack(t.identity, t.villain);
  assert.ok(offers(t, "05.rage-of-retribution-interrupt"));
  t.decline();
  settle(t);
  assert.equal(form(t), "alterEgo");
  t.changeForm();
  assert.equal(offers(t, "05.rage-of-retribution-interrupt"), false);
  settle(t);
  assert.equal(form(t), "hero");
  assert.equal(t.zoneKind(rage), "attachment", "still attached: not discarded");
});

// -- 06 Cosmic Speed --------------------------------------------------------------------------------------------------

test("06 Cosmic Speed: remove 4 threat from a scheme", () => {
  const t = setup();
  const side = t.encounterInPlay("13", 5);
  t.setThreat(t.mainScheme, 5);
  const speed = t.hand("06");
  playPaying(t, speed, [ENERGY_2, ENERGY_2, ENERGY_2]);
  if (t.prompt?.prompt.kind === "chooseOption") t.answer("Remove 4 threat from a scheme");
  pick(t, side);
  settle(t);
  assert.equal(t.threat(side), 1);
  assert.equal(t.threat(t.mainScheme), 5);
});

test("06 Cosmic Speed: discard the Surfboard -> up to 3 threat from each scheme; not offered without it", () => {
  const t = setup();
  const board = t.inPlay(WILD);
  const side = t.encounterInPlay("13", 5);
  t.setThreat(t.mainScheme, 5);
  playPaying(t, t.hand("06"), [ENERGY_2, ENERGY_2, ENERGY_2]);
  t.answer(/Discard The Silver Surfboard/);
  settle(t);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(t.threat(side), 2);
  assert.equal(t.threat(t.mainScheme), 2);

  const u = setup();
  u.setThreat(u.mainScheme, 5);
  playPaying(u, u.hand("06"), [ENERGY_2, ENERGY_2, ENERGY_2]);
  assert.equal(u.options().some((l) => /Surfboard/.test(l)), false);
  settle(u);
  assert.equal(u.threat(u.mainScheme), 1);
});

// -- 07 Cosmic Strength -----------------------------------------------------------------------------------------------

test("07 Cosmic Strength: +7 ATK for that basic attack", () => {
  const t = setup();
  t.hand("07");
  t.giveResources(2);
  t.basicAttack(t.identity, t.villain);
  respond(t, "07.cosmic-strength-interrupt");
  payAll(t);
  assert.equal(t.options().some((l) => /Surfboard/.test(l)), false, "no Surfboard option without the Surfboard");
  settle(t);
  assert.equal(t.damage(t.villain), 10);
});

test("07 Cosmic Strength: discard the Surfboard -> +9 ATK and overkill", () => {
  const t = setup();
  t.inPlay(WILD);
  t.hand("07");
  t.giveResources(2);
  const minion = t.encounterInPlay(HYDRA_MERCENARY);
  engage(t, minion);
  t.basicAttack(t.identity, minion);
  respond(t, "07.cosmic-strength-interrupt");
  payAll(t);
  t.answer(/Discard The Silver Surfboard/);
  settle(t);
  assert.notEqual(t.zoneKind(minion), "playArea");
  assert.equal(t.damage(t.villain), 12 - 3, "ATK 12 less the minion's 3 HP goes to the villain");
});

test("07 Cosmic Strength: not offered for an attack that is not a basic attack", () => {
  const t = setup();
  t.hand("07");
  t.giveResources(2);
  const ce = t.hand("08");
  playPaying(t, ce, [ENERGY], { x: 1 });
  for (let guard = 0; t.prompt && guard < 10; guard++) {
    assert.equal(offers(t, "07.cosmic-strength-interrupt"), false);
    t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(t.damage(t.villain), 1);
});

// -- 08 Cosmic Energy -------------------------------------------------------------------------------------------------

/** Plays Cosmic Energy for X = `x` paid with `codes`; returns the game and a side scheme with 3 threat. */
function cosmicEnergy(codes, x, extra = {}) {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const side = t.encounterInPlay("13", 3);
  playPaying(t, t.hand("08"), codes, { x, ...extra });
  return { t, side };
}

test("08 Cosmic Energy: X = [energy] paid; X threat divided as you choose, then X damage to an enemy", () => {
  const { t, side } = cosmicEnergy([ENERGY, ENERGY_2], 2);
  assert.equal(t.prompt.prompt.kind, "divide");
  assert.equal(t.prompt.minSelections, 2);
  t.answer(`${t.mainScheme}#1`, `${side}#1`);
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 2);
  assert.equal(t.damage(t.villain), 0, "the threat is removed before the attack");
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 2);
});

test("08 Cosmic Energy: a [physical] paid does not count (X = 1)", () => {
  const { t, side } = cosmicEnergy([ENERGY, PHYSICAL], 2);
  assert.equal(t.prompt.minSelections, 1);
  pick(t, `${side}#1`);
  pick(t, t.villain);
  settle(t);
  assert.equal(t.threat(side), 2);
  assert.equal(t.damage(t.villain), 1);
});

test("08 Cosmic Energy: a wild declared [energy] counts; declared [physical] it does not", () => {
  const a = cosmicEnergy([WILD, ENERGY], 2, { wildAs: ["energy"] });
  assert.equal(a.t.prompt.minSelections, 2);
  a.t.answer(`${a.side}#1`, `${a.side}#2`);
  pick(a.t, a.t.villain);
  settle(a.t);
  assert.equal(a.t.threat(a.side), 1);
  assert.equal(a.t.damage(a.t.villain), 2);

  const b = cosmicEnergy([WILD, ENERGY], 2, { wildAs: ["physical"] });
  assert.equal(b.t.prompt.minSelections, 1);
  pick(b.t, `${b.side}#1`);
  pick(b.t, b.t.villain);
  settle(b.t);
  assert.equal(b.t.damage(b.t.villain), 1);
});

test("08 Cosmic Energy: no [energy] paid (X = 0) removes no threat and deals no damage", () => {
  const { t, side } = cosmicEnergy([PHYSICAL], 1);
  assert.notEqual(t.prompt?.prompt.kind, "divide", "no division prompt for 0 threat");
  settle(t);
  assert.equal(t.threat(side), 3);
  assert.equal(t.threat(t.mainScheme), 5);
  assert.equal(t.damage(t.villain), 0);
});

// The threat division is part of the "(attack)" ability (RRG 1.8 "Labeled Ability", p. 26: the identity attacks from
// the moment the labeled ability begins), so a stunned Silver Surfer's whole ability is replaced by discarding the
// stunned card ("Stun, Stunned", p. 41): no threat is removed and no damage is dealt; the cost stays paid.
test("08 Cosmic Energy: stunned, the stun is discarded instead and no threat is removed (X = 2 and X = 0)", () => {
  for (const [codes, x] of [[[ENERGY, ENERGY_2], 2], [[PHYSICAL], 1]]) {
    const t = setup();
    t.setThreat(t.mainScheme, 5);
    const side = t.encounterInPlay("13", 3);
    t.setStatus(t.identity, "stunned", 1);
    const ce = t.hand("08");
    const pay = codes.map((c) => t.hand(c));
    t.do({ ...t.playCommand(ce, { pay }), x });
    assert.notEqual(t.prompt?.prompt.kind, "divide", "no threat division is offered");
    settle(t);
    assert.equal(t.statuses(t.identity).stunned, 0, "the stunned card is discarded");
    assert.equal(t.threat(t.mainScheme), 5);
    assert.equal(t.threat(side), 3);
    assert.equal(t.damage(t.villain), 0);
    assert.equal(t.zoneKind(ce), "discard");
    for (const p of pay) assert.equal(t.zoneKind(p), "discard", "the cost stays paid");
  }
});

test("08 Cosmic Energy: with a Guard minion engaged, only the minion can be attacked; the threat is still removed", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const side = t.encounterInPlay("13", 3);
  const guard = t.encounterInPlay(HYDRA_MERCENARY); // Guard, 3 HP
  engage(t, guard);
  playPaying(t, t.hand("08"), [ENERGY, ENERGY_2], { x: 2 });
  t.answer(`${t.mainScheme}#1`, `${side}#1`);
  assert.equal(t.prompt.prompt.kind, "chooseTarget");
  assert.deepEqual(optionIds(t), [String(guard)], "the villain is not a legal target");
  pick(t, guard);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 2);
  assert.equal(t.damage(guard), 2);
  assert.equal(t.damage(t.villain), 0);
});

test("08 Cosmic Energy: the attack that defeats a villain stage advances it, after the threat was removed", () => {
  const { t, side } = cosmicEnergy([ENERGY, ENERGY_2], 2);
  t.setDamage(t.villain, 12); // Rhino I: 14 hit points
  t.answer(`${t.mainScheme}#1`, `${side}#1`);
  pick(t, t.villain);
  settle(t);
  assert.equal(t.eventsOf("villainStageAdvanced").length, 1);
  assert.equal(t.damage(t.villain), 0, "the next stage enters with no damage");
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 2);
});

// -- 09 Silver Up -----------------------------------------------------------------------------------------------------

test("09 Silver Up: flip to Silver Surfer, then choose one (draw 2)", () => {
  const t = setup({ form: "alterEgo" });
  playPaying(t, t.hand("09"), [ENERGY, ENERGY_2]);
  assert.deepEqual(t.options(), ["Draw 2 cards", "Deal 4 damage to an enemy", "Ready Silver Surfer"]);
  t.answer("Draw 2 cards");
  settle(t);
  assert.equal(form(t), "hero");
  assert.equal(handSize(t), 2);
});

test("09 Silver Up: discarding the Surfboard, choose two (draw 2 and deal 4)", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.inPlay(WILD);
  playPaying(t, t.hand("09"), [ENERGY, ENERGY_2]);
  assert.deepEqual(t.options(), ["Discard The Silver Surfboard, then choose two", "Choose one"]);
  t.answer(/Discard The Silver Surfboard/);
  t.answer("Draw 2 cards", "Deal 4 damage to an enemy");
  settle(t);
  assert.equal(t.zoneKind(board), "discard");
  assert.equal(form(t), "hero");
  assert.equal(handSize(t), 2);
  assert.equal(t.damage(t.villain), 4);
});

test("09 Silver Up: when the flip is prevented (All Tied Up), nothing is chosen", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay(ALL_TIED_UP, { attachTo: t.identity });
  playPaying(t, t.hand("09"), [ENERGY, ENERGY_2]);
  settle(t);
  assert.equal(form(t), "alterEgo");
  assert.equal(handSize(t), 0);
  assert.equal(t.damage(t.villain), 0);

  const u = setup({ form: "alterEgo" });
  u.inPlay(ALL_TIED_UP, { attachTo: u.identity });
  u.setExhausted(u.identity);
  const board = u.inPlay(WILD);
  playPaying(u, u.hand("09"), [ENERGY, ENERGY_2]);
  u.answer(/Discard The Silver Surfboard/);
  assert.equal(u.prompt?.prompt.kind === "chooseOption" && u.options().includes("Draw 2 cards"), false);
  settle(u);
  assert.equal(u.zoneKind(board), "discard");
  assert.equal(form(u), "alterEgo");
  assert.equal(handSize(u), 0);
  assert.equal(u.exhausted(u.identity), true);
});

// Review 4806039845: "When you play this card, you may discard The Silver Surfboard, then choose two instead" has no
// "→" and is not "As an additional cost to play" (RRG 1.8 "Cost", p. 13; "Additional Costs"), so it is part of the
// card's ability, the effect that resolves as the event is played, not a cost or election made in the
// `cardBeingPlayed` window. RRG 1.8 "Cancel" (p. 11): "If the effects of an event card are canceled, the card is still
// considered played, and it is discarded": so when Counterspell (09030, Forced Interrupt: "When you play an event,
// cancel its effects") cancels Silver Up, nothing of its text resolves, the Surfboard included.
test("09 Silver Up canceled by Counterspell: the Surfboard stays in play, no flip, no Surfboard interrupt", () => {
  const t = setup({ form: "alterEgo" });
  const board = t.inPlay(WILD);
  const spell = t.inPlay("09030", { attachTo: t.identity }); // Counterspell, attached to your hero
  const up = t.hand("09");
  playPaying(t, up, [ENERGY, ENERGY_2]);
  const seen = [];
  for (let i = 0; i < 20 && t.prompt; i++) {
    seen.push(...t.options());
    assert.equal(offers(t, "03.the-silver-surfboard-interrupt"), false);
    if (t.prompt.minSelections === 0) t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(seen.some((l) => /Discard The Silver Surfboard|Choose one|Draw 2 cards/.test(l)), false);
  assert.equal(t.zoneKind(board), "playArea");
  assert.equal(t.hostOf(board) ?? null, null);
  assert.equal(t.zoneKind(up), "discard"); // still played, and discarded
  assert.notEqual(t.zoneKind(spell), "playArea"); // "Then, discard this card": it resolved (staged copy, owned by you)
  assert.equal(form(t), "alterEgo");
  assert.equal(handSize(t), 0);
});

test("09 Silver Up: an Alter-Ego Action, not playable in hero form", () => {
  const t = setup();
  t.giveResources(1);
  assert.equal(t.canPlay(t.hand("09")), false);
});

// -- 10 The Power Cosmic ----------------------------------------------------------------------------------------------

test("10 The Power Cosmic: spent to play a Cosmic event -> deal 2 damage to an enemy", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const speed = t.hand("06");
  const power = t.hand("10");
  t.do({ ...t.playCommand(speed, { pay: [power, t.hand(ENERGY_2)] }) });
  if (t.prompt?.prompt.kind === "chooseOption") t.answer("Remove 4 threat from a scheme");
  for (let guard = 0; t.prompt && !offers(t, "10.the-power-cosmic-response") && guard < 10; guard++)
    t.answer(t.prompt.options[0].optionId);
  respond(t, "10.the-power-cosmic-response");
  settle(t);
  assert.equal(t.damage(t.villain), 2);
});

test("10 The Power Cosmic: not after paying for a card that is not a Cosmic event (Rage of Retribution)", () => {
  const t = setup();
  const rage = t.hand(PHYSICAL);
  const power = t.hand("10");
  t.do({ ...t.playCommand(rage, { pay: [power] }) });
  for (let guard = 0; t.prompt && guard < 10; guard++) {
    assert.equal(offers(t, "10.the-power-cosmic-response"), false);
    t.answer(t.prompt.options[0].optionId);
  }
  assert.equal(t.damage(t.villain), 0);
});

// -- 11 Galactus ------------------------------------------------------------------------------------------------------

test("11 Galactus: When Revealed, find The World Eater and put it into play engaged with you", () => {
  const t = setup();
  t.encounterTop("11");
  villainPhase(t);
  const eaters = t.instancesOf("12").filter((i) => t.zoneKind(i) === "playArea");
  assert.equal(eaters.length, 1);
  assert.equal(t.instance(eaters[0]).engagedWith, t.player);
});

test("11 Galactus: When Revealed with The World Eater already in play, it engages you (no second copy)", () => {
  const t = setup();
  const eater = t.encounterInPlay("12");
  t.encounterTop("11");
  villainPhase(t);
  assert.equal(t.instance(eater).engagedWith, t.player);
  assert.equal(t.instancesOf("12").filter((i) => t.zoneKind(i) === "playArea").length, 1);
});

test("11 Galactus: When Defeated, removed from the game", () => {
  const t = setup();
  const g = t.encounterInPlay("11");
  engage(t, g);
  t.basicAttack(t.identity, g);
  settle(t);
  assert.equal(t.zoneKind(g), "removedFromGame");
});

// -- 12 The World Eater -----------------------------------------------------------------------------------------------

test("12 The World Eater: Galactus cannot take damage", () => {
  const t = setup();
  engage(t, t.encounterInPlay("12"));
  const g = t.encounterInPlay("11");
  engage(t, g);
  assert.match(
    t.rejection({ type: "basicAttack", playerId: t.player, attackerInstanceId: t.identity, targetInstanceId: g }),
    /cannot take damage/,
  );
  const ce = t.hand("08");
  playPaying(t, ce, [ENERGY], { x: 1 });
  assert.equal(optionIds(t).includes(String(g)), false, "Galactus is not a target for damage");
  settle(t);
  assert.equal(t.damage(g), 0);
});

/**
 * The villain phase with Dawn Greenwood (1 HP) defending against `attacker`, her own interrupt declined; returns the
 * attack's damage as resolved (a boost card may add to it).
 */
function dawnDefends(t, attacker) {
  const dawn = t.inPlay("02");
  t.encounterTop("13");
  t.endTurn();
  for (let guard = 0; t.prompt && guard < 40; guard++) {
    const ids = optionIds(t);
    if (t.prompt.prompt.kind === "chooseTriggers") t.decline();
    else if (t.prompt.prompt.kind === "declareDefender") t.answer(String(dawn));
    else if (ids.includes(String(attacker))) t.answer(String(attacker));
    else t.answer(ids[0]);
  }
  assert.equal(t.zoneKind(dawn), "discard");
  const hit = t.events.find((e) => e.type === "attackResolved" && e.enemyInstanceId === attacker && e.targetInstanceId === dawn);
  assert.ok(hit, "the attacker attacked Dawn Greenwood");
  return hit.damageDealt;
}

test("12 The World Eater: Galactus's attacks gain overkill (excess over a defending ally hits the hero)", () => {
  const t = setup();
  t.setStatus(t.villain, "stunned", 1);
  engage(t, t.encounterInPlay("12"));
  const g = t.encounterInPlay("11");
  engage(t, g);
  const dealt = dawnDefends(t, g);
  assert.equal(t.damage(t.identity), dealt - 1, "the attack's damage less Dawn's 1 HP");
  assert.ok(t.damage(t.identity) >= 1);

  const u = setup();
  u.setStatus(u.villain, "stunned", 1);
  const g2 = u.encounterInPlay("11");
  engage(u, g2);
  dawnDefends(u, g2);
  assert.equal(u.damage(u.identity), 0, "no overkill without The World Eater");
});

test("12 The World Eater: When Defeated, removed from the game", () => {
  const t = setup();
  const eater = t.encounterInPlay("12");
  engage(t, eater);
  t.setDamage(eater, 4);
  t.basicAttack(t.identity, eater);
  settle(t);
  assert.equal(t.zoneKind(eater), "removedFromGame");
});

// -- 13 The Life Stealer ----------------------------------------------------------------------------------------------

test("13 The Life Stealer: all friendly characters get -1 ATK", () => {
  const t = setup();
  t.encounterInPlay("13", 2);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 2);
  const u = setup();
  u.basicAttack(u.identity, u.villain);
  settle(u);
  assert.equal(u.damage(u.villain), 3);
});

test("13 The Life Stealer: When Revealed, 1 additional threat per friendly character", () => {
  const t = setup();
  t.inPlay("02");
  t.encounterTop("13");
  villainPhase(t);
  const side = t.instancesOf("13").find((i) => t.zoneKind(i) === "villainArea" || t.zoneKind(i) !== "setAside");
  assert.equal(t.threat(side), 2 + 2, "starting 2, + Silver Surfer and Dawn Greenwood");
});

// -- 14 Cosmic Power --------------------------------------------------------------------------------------------------

test("14 Cosmic Power: the attached enemy's attacks gain overkill", () => {
  const t = setup();
  t.setStatus(t.villain, "stunned", 1);
  const g = t.encounterInPlay("11");
  engage(t, g);
  const power = t.encounterInPlay("14");
  t.update((s) => ({
    ...s,
    villainArea: s.villainArea.filter((x) => x !== power),
    instances: {
      ...s.instances,
      [power]: { ...s.instances[power], attachedTo: g },
      [g]: { ...s.instances[g], attachments: [...(s.instances[g].attachments ?? []), power] },
    },
  }));
  const dealt = dawnDefends(t, g);
  assert.equal(t.damage(t.identity), dealt - 1);
  assert.ok(t.damage(t.identity) >= 1);
});

test("14 Cosmic Power: revealed, attaches to the villain; Hero Action: take 3 damage -> remove it from the game", () => {
  const t = setup();
  t.encounterTop("14");
  villainPhase(t);
  const power = t.instancesOf("14").find((i) => t.hostOf(i) !== null);
  assert.equal(t.hostOf(power), t.villain);
  assert.equal(t.canUse(power, "14.cosmic-power-action"), true);
  t.useAbility(power, "14.cosmic-power-action");
  settle(t);
  assert.equal(t.zoneKind(power), "removedFromGame");
  assert.equal(t.damage(t.identity), 3);
  const u = setup({ form: "alterEgo" });
  u.encounterTop("14");
  villainPhase(u);
  const p2 = u.instancesOf("14").find((i) => u.hostOf(i) !== null);
  assert.equal(u.canUse(p2, "14.cosmic-power-action"), false, "a Hero Action");
});

// -- 15b Silver Down --------------------------------------------------------------------------------------------------

test("15b Silver Down: flip to alter-ego, exhaust Norrin Radd -> removed from the game", () => {
  const t = setup();
  const down = t.encounterTop("15b");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  t.answer("Flip to alter-ego form");
  if (t.prompt) t.answer(/Exhaust Norrin Radd/);
  settle(t);
  assert.equal(t.exhausted(t.identity), true);
  assert.equal(t.zoneKind(down), "removedFromGame");
  assert.equal(form(t), "alterEgo");
});

test("15b Silver Down: summon Dawn Greenwood from the deck and remove her -> Silver Down removed", () => {
  const t = setup();
  const dawn = t.deckTop("02");
  const down = t.encounterTop("15b");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  t.answer("Stay in hero form");
  settle(t);
  assert.equal(t.zoneKind(dawn), "removedFromGame");
  assert.equal(t.zoneKind(down), "removedFromGame");
});

test("15b Silver Down: the summon option is not offered once Dawn Greenwood was removed from the game", () => {
  const t = setup({ form: "alterEgo" });
  const dawn = t.deckTop("02");
  t.update((s) => ({
    ...s,
    players: s.players.map((p) =>
      p.playerId === t.player ? { ...p, deck: p.deck.filter((x) => x !== dawn) } : p,
    ),
    removedFromGame: [...(s.removedFromGame ?? []), dawn],
  }));
  t.encounterTop("15b");
  t.endTurn();
  for (let guard = 0; t.prompt && guard < 10; guard++) {
    assert.equal(t.options().some((l) => /Summon Dawn Greenwood/.test(l)), false);
    t.answer(t.prompt.options[0].optionId);
  }
});

