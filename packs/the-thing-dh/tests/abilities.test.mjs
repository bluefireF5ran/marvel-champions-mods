// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`). Run: node --test
// packs/the-thing-dh/tests/abilities.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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
const packDir = new URL("../", import.meta.url);
const pack = assemblePack(await loadPackSource(fileURLToPath(packDir), { importModule }));

const PREFIX = "x.the-thing-dh.";
const HYDRA_MERCENARY = "01101"; // Core minion, SCH 0, non-unique
const HULK_ALLY = "01050"; // Core ally, ATK 3
const SHOCKER = "01103"; // Core minion: ATK 2, SCH 1, 3 hit points
const RADIOACTIVE_MAN = "01129"; // Core minion: ATK 1, 7 hit points
const MODOK = "01184"; // Core minion: 8 hit points, retaliate 2
const DOUBLE_LIFE = "27032"; // "Action: Change your form." (cost 1)

// -- helpers ----------------------------------------------------------------------------------------------------------

/** A game whose deck holds no pack cards, so refills and draws never bring a response of this pack into the hand. */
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

/** Option ids of the open prompt. */
const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
/** Whether the open prompt offers this pack ability (a response window). */
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
/** Takes this pack ability in the open response window. */
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
/** Answers the open prompt by option id (a card instance, for a target). */
const pick = (t, id) => t.answer(String(id));
/** Declines every optional prompt (and answers required ones with their first option) until none is left. */
const settle = (t) => t.answerAll();
/** Runs the villain phase with the villain stunned (no villain attack), declining defense and responses. */
function villainPhase(t, { stunVillain = true, picker } = {}) {
  if (stunVillain) t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  return picker ? t.answerAll(picker) : settle(t);
}
const handSize = (t) => t.hands.hand.length;

// -- 01a The Thing: Give 'Er ------------------------------------------------------------------------------------------

test("01a Give 'Er: discards a tough status card from The Thing", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  assert.equal(t.canUse(t.identity, "01a.give-er"), true);
  t.useAbility(t.identity, "01a.give-er");
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 0);
});

test("01a Give 'Er: not offered without a tough card, nor in alter-ego form", () => {
  const t = setup();
  assert.equal(t.canUse(t.identity, "01a.give-er"), false);
  const u = setup({ form: "alterEgo" });
  u.setStatus(u.identity, "tough", 1);
  assert.equal(u.canUse(u.identity, "01a.give-er"), false);
});

// -- 01a The Thing: Take That! ----------------------------------------------------------------------------------------

/** Discards a tough card with Give 'Er and takes (or declines) Take That!. */
function giveEr(t, take = true) {
  t.setStatus(t.identity, "tough", 1);
  t.useAbility(t.identity, "01a.give-er");
  if (take) respond(t, "01a.take-that");
  return settle(t);
}

test("01a Take That!: a basic attack deals 1 more; two discards stack to 2 more", () => {
  const one = setup();
  giveEr(one);
  one.basicAttack(one.identity, one.villain);
  settle(one);
  assert.equal(one.damage(one.villain), 3, "ATK 2 + 1");

  const two = setup();
  giveEr(two);
  giveEr(two);
  two.basicAttack(two.identity, two.villain);
  settle(two);
  assert.equal(two.damage(two.villain), 4, "ATK 2 + 1 + 1");
});

test("01a Take That!: declined, or never triggered, the attack deals its printed damage", () => {
  const t = setup();
  giveEr(t, false);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 2);
});

test("01a Take That!: an event attack deals 1 more (Sock 'Em 4 -> 5)", () => {
  const t = setup();
  giveEr(t);
  t.giveResources(3);
  t.play(t.hand("09"));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 5);
});

test("01a Take That!: non-attack damage (Yancy Street Gang) gets no bonus", () => {
  const t = setup();
  giveEr(t);
  const yancy = t.inPlay("04");
  t.useAbility(yancy, "04.yancy-street-gang-action");
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 1);
});

test("01a Take That!: \"your attacks\" are The Thing's, not an ally's", () => {
  const t = setup();
  giveEr(t);
  const torch = t.inPlay("02");
  t.basicAttack(torch, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 2, "Human Torch ATK 2, no bonus");
});

test("01a Take That!: also after a tough card prevents damage (G3)", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 1 damage to The Thing/);
  assert.ok(offers(t, "01a.take-that"), "the tough card discarded to prevent the 1 damage triggers Take That!");
  respond(t, "01a.take-that");
  settle(t);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 3);
});

test("01a Take That!: lasts until the end of the phase", () => {
  const t = setup();
  giveEr(t);
  t.encounterTop("12"); // a harmless card to reveal in the villain phase
  villainPhase(t);
  assert.equal(t.state.step.phase, "player");
  t.setStatus(t.identity, "stunned", 0);
  t.setExhausted(t.identity, false);
  const before = t.damage(t.villain);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain) - before, 2, "the next player phase's attack has no bonus");
});

test("01a Take That! (review 4801848440): Guardian printing; kept through a flip to Ben Grimm (Double Life) and back, gone at the phase's end", () => {
  const t = setup({ identityPrinting: "01c" });
  assert.equal(String(t.instance(t.identity).cardId), `${PREFIX}01a`);
  giveEr(t);
  // To Ben Grimm by a card effect (Double Life, max 1 per round), back by the player's own form change.
  t.giveResources(1);
  t.play(t.hand(DOUBLE_LIFE));
  settle(t);
  assert.equal(t.state.players[0].identity.form, "alterEgo");
  t.changeForm();
  settle(t);
  assert.equal(t.state.players[0].identity.form, "hero");
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 3, "ATK 2 + 1 after the two form changes");
  t.encounterTop("12");
  villainPhase(t);
  assert.equal(t.state.step.phase, "player");
  t.setExhausted(t.identity, false);
  const before = t.damage(t.villain);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain) - before, 2, "no bonus in the next player phase");
});

test("01a Take That! (review 4801848440): an attack against a minion gets it too", () => {
  const t = setup();
  const man = t.encounterInPlay(RADIOACTIVE_MAN);
  engage(t, man);
  giveEr(t);
  t.basicAttack(t.identity, man);
  settle(t);
  assert.equal(t.damage(man), 3);
  assert.equal(t.damage(t.villain), 0);
});

/** It's Clobberin' Time! with Take That! up, the two attacks at `first` then `second`. */
function clobberWithTakeThat(t, first, second) {
  giveEr(t);
  t.giveResources(3);
  t.play(t.hand("10"));
  pick(t, first);
  pick(t, second);
  return settle(t);
}

test("01a Take That! (review 4801848440): It's Clobberin' Time!, a retaliating minion then a tough villain: 1 more on each, no more", () => {
  const t = setup();
  const modok = t.encounterInPlay(MODOK);
  engage(t, modok);
  t.setStatus(t.villain, "tough", 1);
  clobberWithTakeThat(t, modok, t.villain);
  assert.equal(t.damage(modok), 5, "4 + 1, once");
  assert.equal(t.damage(t.identity), 2, "M.O.D.O.K.'s retaliate 2");
  assert.equal(t.statuses(t.villain).tough ?? 0, 0, "the tough card prevents the second attack");
  assert.equal(t.damage(t.villain), 0);
});

test("01a Take That! (review 4801848440): It's Clobberin' Time!, a tough villain then a retaliating minion: the bonus is not lost", () => {
  const t = setup();
  const modok = t.encounterInPlay(MODOK);
  engage(t, modok);
  t.setStatus(t.villain, "tough", 1);
  clobberWithTakeThat(t, t.villain, modok);
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.statuses(t.villain).tough ?? 0, 0);
  assert.equal(t.damage(modok), 5, "4 + 1 after the prevented attack");
  assert.equal(t.damage(t.identity), 2);
});

// -- 01b Ben Grimm: Ever-Lovin' Blue-Eyed Thing -----------------------------------------------------------------------

test("01b Ever-Lovin' Blue-Eyed Thing: healing 4 by a recovery gives Ben Grimm a tough card", () => {
  const t = setup({ form: "alterEgo" });
  t.setDamage(t.identity, 6);
  t.basicRecover();
  respond(t, "01b.ever-lovin-blue-eyed-thing");
  settle(t);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("01b Ever-Lovin' Blue-Eyed Thing: healing only 3 does not trigger it", () => {
  const t = setup({ form: "alterEgo" });
  t.setDamage(t.identity, 3);
  t.basicRecover();
  assert.equal(offers(t, "01b.ever-lovin-blue-eyed-thing"), false);
  settle(t);
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.statuses(t.identity).tough, 0);
});

// -- 02 Human Torch ---------------------------------------------------------------------------------------------------

test("02 Human Torch: deal 1 damage to The Thing, then give him a tough card", () => {
  const t = setup();
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 1 damage to The Thing/);
  settle(t);
  assert.equal(t.damage(t.identity), 1);
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("02 Human Torch: with a tough card already there, it prevents the damage and he gets a new one", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 1 damage to The Thing/);
  settle(t);
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.eventsOf("thenSkipped").length, 0);
});

test("02 Human Torch: at 1 hit point the damage defeats The Thing and no tough card follows", () => {
  const t = setup();
  t.setDamage(t.identity, 16); // 17 HP
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 1 damage to The Thing/);
  settle(t);
  assert.equal(t.eventsOf("statusGiven").length, 0);
  assert.ok(t.state.outcome, "the only hero is defeated: the game is lost");
});

test("02 Human Torch: deal 3 damage to the villain", () => {
  const t = setup();
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 3 damage to the villain/);
  settle(t);
  assert.equal(t.damage(t.villain), 3);
});

test("02 Human Torch: in alter-ego form there is no The Thing to burn", () => {
  const t = setup({ form: "alterEgo" });
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  assert.equal(t.options().some((l) => /The Thing/.test(l)), false);
});

// -- 03 Alicia Masters ------------------------------------------------------------------------------------------------

test("03 Alicia Masters: alter-ego action, exhaust -> draw 2", () => {
  const t = setup({ form: "alterEgo" });
  const alicia = t.inPlay("03");
  const before = handSize(t);
  t.useAbility(alicia, "03.alicia-masters-action");
  settle(t);
  assert.equal(handSize(t), before + 2);
  assert.equal(t.exhausted(alicia), true);
});

test("03 Alicia Masters: not in hero form, nor when exhausted", () => {
  const t = setup();
  const alicia = t.inPlay("03");
  assert.equal(t.canUse(alicia, "03.alicia-masters-action"), false);
  const u = setup({ form: "alterEgo" });
  const tired = u.inPlay("03");
  u.setExhausted(tired);
  assert.equal(u.canUse(tired, "03.alicia-masters-action"), false);
});

// -- 04 Yancy Street Gang ---------------------------------------------------------------------------------------------

test("04 Yancy Street Gang: piercing discards The Thing's tough card, deals the damage, and readies the Gang", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  const yancy = t.inPlay("04");
  t.useAbility(yancy, "04.yancy-street-gang-action");
  pick(t, t.identity);
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.damage(t.identity), 1);
  assert.equal(t.exhausted(yancy), false);
});

test("04 Yancy Street Gang: no tough card discarded, it stays exhausted (and is then not usable)", () => {
  const t = setup();
  const yancy = t.inPlay("04");
  t.useAbility(yancy, "04.yancy-street-gang-action");
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 1);
  assert.equal(t.exhausted(yancy), true);
  assert.equal(t.canUse(yancy, "04.yancy-street-gang-action"), false);
});

// -- 05 Unstable Uniform ----------------------------------------------------------------------------------------------

/** Hulk (ATK 3) made ATK 4 by Pulling The Strings (he is the lowest-SCH minion), engaged with The Thing. */
function hulkAt4(t) {
  const hulk = t.encounterInPlay("13");
  engage(t, hulk);
  t.encounterInPlay("12", 2);
  return hulk;
}
const defendWithTheThing = (t) => (s) => {
  const c = s.pendingChoice;
  if (c.prompt.kind === "declareDefender") return [String(t.identity)];
  return c.minSelections > 0 ? [c.options[0].optionId] : [];
};

test("05 Unstable Uniform: +1 DEF (an ATK 4 attack defended deals 0 instead of 1)", () => {
  const bare = setup();
  hulkAt4(bare);
  bare.encounterTop("12");
  villainPhase(bare, { picker: defendWithTheThing(bare) });
  assert.equal(bare.damage(bare.identity), 1, "DEF 3 against ATK 4");

  const t = setup();
  hulkAt4(t);
  t.inPlay("05", { attachTo: t.identity });
  t.encounterTop("12");
  villainPhase(t, { picker: defendWithTheThing(t) });
  assert.equal(t.damage(t.identity), 0, "DEF 4 against ATK 4");
});

test("05 Unstable Uniform: after you defend, draw a card; not offered without a defense", () => {
  const t = setup();
  const hulk = t.encounterInPlay("13");
  engage(t, hulk);
  t.inPlay("05", { attachTo: t.identity });
  t.encounterTop("12");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  let at = -1;
  t.answerAll((s) => {
    const c = s.pendingChoice;
    if (c.prompt.kind === "declareDefender") return [String(t.identity)];
    const hit = c.options.find((o) => o.optionId.endsWith("05.unstable-uniform-response"));
    if (hit) {
      at = t.events.length;
      return [hit.optionId];
    }
    return c.minSelections > 0 ? [c.options[0].optionId] : [];
  });
  assert.ok(at >= 0, "offered after The Thing defends");
  const drawnAfter = t.events.slice(at).findIndex((e) => e.type === "cardDrawn");
  const nextRound = t.events.slice(at).findIndex((e) => e.type === "roundStarted");
  assert.ok(drawnAfter >= 0 && drawnAfter < nextRound, "a card is drawn right after the defense, in the villain phase");

  const u = setup();
  const hulk2 = u.encounterInPlay("13");
  engage(u, hulk2);
  u.inPlay("05", { attachTo: u.identity });
  u.encounterTop("12");
  u.setStatus(u.villain, "stunned", 1);
  u.endTurn();
  let offered = false;
  u.answerAll((s) => {
    const c = s.pendingChoice;
    if (c.options.some((o) => o.optionId.endsWith("05.unstable-uniform-response"))) offered = true;
    if (c.prompt.kind === "declareDefender") return ["decline"];
    return c.minSelections > 0 ? [c.options[0].optionId] : [];
  });
  assert.equal(offered, false);
});

// -- 06 Rock 'Em ------------------------------------------------------------------------------------------------------

function rockEm(t, scheme) {
  t.giveResources(3);
  t.play(t.hand("06"));
  pick(t, scheme);
}

test("06 Rock 'Em: removing the last threat gives The Thing a tough card (or confuses the villain)", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  rockEm(t, t.mainScheme);
  t.answer(/tough status card/);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 0);
  assert.equal(t.statuses(t.identity).tough, 1);

  const u = setup();
  u.setThreat(u.mainScheme, 4);
  rockEm(u, u.mainScheme);
  u.answer(/Confuse the villain/);
  settle(u);
  assert.equal(u.statuses(u.villain).confused, 1);
});

test("06 Rock 'Em: partial removal gives nothing", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 6);
  rockEm(t, t.mainScheme);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 2);
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.statuses(t.villain).confused, 0);
});

test("06 Rock 'Em: a scheme already at 0 threat is no target (no last threat to remove)", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 0);
  t.giveResources(3);
  const rock = t.hand("06");
  assert.equal(t.canPlay(rock), false);
  assert.equal(t.whyNot(rock)?.reason, "no_valid_target");
});

test("06 Rock 'Em: a side scheme the thwart defeats still counts", () => {
  const t = setup();
  const side = t.encounterInPlay("12", 2);
  rockEm(t, side);
  assert.notEqual(t.zoneKind(side), "villainArea", "the side scheme is defeated");
  t.answer(/tough status card/);
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("06 Rock 'Em: a confused hero removes no threat and gets nothing", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  t.setStatus(t.identity, "confused", 1);
  t.giveResources(3);
  t.play(t.hand("06"));
  settle(t);
  assert.equal(t.threat(t.mainScheme), 3);
  assert.equal(t.statuses(t.identity).confused, 0, "the confused card is discarded instead");
  assert.equal(t.statuses(t.identity).tough, 0);
});

// Review 4806041448: each option is offered only if its status card can be placed (RRG 1.8 "Choose (Option)", p. 12;
// "Status Cards", p. 41). A lone legal option resolves without a prompt.
test("06 Rock 'Em: The Thing already tough -> only the villain is confused", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  t.setStatus(t.identity, "tough", 1);
  rockEm(t, t.mainScheme);
  assert.equal(t.prompt, null, "no choice: confusing the villain is the only legal option");
  assert.equal(t.threat(t.mainScheme), 0);
  assert.deepEqual(t.statuses(t.villain), { stunned: 0, confused: 1, tough: 0 });
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("06 Rock 'Em: the villain already confused -> only The Thing gets a tough card", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  t.setStatus(t.villain, "confused", 1);
  rockEm(t, t.mainScheme);
  assert.equal(t.prompt, null, "no choice: the tough card is the only legal option");
  assert.equal(t.threat(t.mainScheme), 0);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.statuses(t.villain).confused, 1);
});

test("06 Rock 'Em: neither status can be placed -> the threat is still removed, and nothing else happens", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  t.setStatus(t.identity, "tough", 1);
  t.setStatus(t.villain, "confused", 1);
  const rock = t.hand("06");
  t.giveResources(3);
  assert.equal(t.canPlay(rock), true, "the thwart alone can be played");
  t.play(rock);
  pick(t, t.mainScheme);
  assert.equal(t.prompt, null);
  assert.equal(t.threat(t.mainScheme), 0);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.deepEqual(t.statuses(t.villain), { stunned: 0, confused: 1, tough: 0 });
  assert.equal(t.zoneKind(rock), "discard");
});

test("06 Rock 'Em: both statuses can be placed -> both options are offered", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 3);
  rockEm(t, t.mainScheme);
  assert.deepEqual(t.options(), ["Give The Thing a tough status card", "Confuse the villain"]);
  t.answer(/Confuse the villain/);
  assert.equal(t.prompt, null);
  assert.equal(t.statuses(t.villain).confused, 1);
  assert.equal(t.statuses(t.identity).tough, 0);
});

// -- 07 True Grit -----------------------------------------------------------------------------------------------------

test("07 True Grit: 2 damage to The Thing -> ready him and discard a status card", () => {
  const t = setup();
  const grit = t.inPlay("07", { attachTo: t.identity });
  t.setExhausted(t.identity);
  t.setStatus(t.identity, "stunned", 1);
  t.useAbility(grit, "07.true-grit-action");
  settle(t);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.statuses(t.identity).stunned, 0);
});

test("07 True Grit: the player chooses which status card", () => {
  const t = setup();
  const grit = t.inPlay("07", { attachTo: t.identity });
  t.setStatus(t.identity, "confused", 1);
  t.setStatus(t.identity, "stunned", 1);
  t.useAbility(grit, "07.true-grit-action");
  t.answer(/confused/);
  settle(t);
  assert.equal(t.statuses(t.identity).confused, 0);
  assert.equal(t.statuses(t.identity).stunned, 1);
});

test("07 True Grit: a tough card prevents the cost's damage (it is still dealt), and Take That! hears it", () => {
  const t = setup();
  const grit = t.inPlay("07", { attachTo: t.identity });
  t.setStatus(t.identity, "tough", 1);
  t.setExhausted(t.identity);
  t.useAbility(grit, "07.true-grit-action");
  respond(t, "01a.take-that");
  settle(t);
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.exhausted(t.identity), false);
});

test("07 True Grit: limit once per round; not in alter-ego form", () => {
  const t = setup();
  const grit = t.inPlay("07", { attachTo: t.identity });
  t.useAbility(grit, "07.true-grit-action");
  settle(t);
  assert.equal(t.canUse(grit, "07.true-grit-action"), false);
  const u = setup({ form: "alterEgo" });
  const grit2 = u.inPlay("07", { attachTo: u.identity });
  assert.equal(u.canUse(grit2, "07.true-grit-action"), false);
});

// -- 08 Toughen Up ----------------------------------------------------------------------------------------------------

test("08 Toughen Up: after your identity takes damage, give it a tough card", () => {
  const t = setup();
  const toughen = t.hand("08");
  const yancy = t.inPlay("04");
  t.useAbility(yancy, "04.yancy-street-gang-action");
  pick(t, t.identity);
  respond(t, "08.toughen-up-response");
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.zoneKind(toughen), "discard");
});

test("08 Toughen Up: damage a tough card prevents is not taken", () => {
  const t = setup();
  t.hand("08");
  t.setStatus(t.identity, "tough", 1);
  t.giveResources(3);
  t.play(t.hand("02"));
  respond(t, "02.human-torch-response");
  t.answer(/Deal 1 damage to The Thing/);
  assert.equal(offers(t, "08.toughen-up-response"), false);
  settle(t);
});

// -- 09 Sock 'Em ------------------------------------------------------------------------------------------------------

test("09 Sock 'Em: defeating the enemy gives a tough card or a draw", () => {
  const t = setup();
  const puppet = t.encounterInPlay("11");
  engage(t, puppet);
  t.giveResources(3);
  t.play(t.hand("09"));
  pick(t, puppet);
  t.answer(/tough status card/);
  settle(t);
  assert.notEqual(t.zoneKind(puppet), "playArea");
  assert.equal(t.statuses(t.identity).tough, 1);

  const u = setup();
  const p2 = u.encounterInPlay("11");
  engage(u, p2);
  u.giveResources(3);
  u.play(u.hand("09"));
  pick(u, p2);
  const before = handSize(u);
  u.answer(/Draw a card/);
  settle(u);
  assert.equal(handSize(u), before + 1);
});

test("09 Sock 'Em: an enemy that survives gives nothing", () => {
  const t = setup();
  t.giveResources(3);
  t.play(t.hand("09"));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(t.statuses(t.identity).tough, 0);
});

// Review 4806041457: the tough card is offered only if The Thing can take one; drawing is always legal.
test("09 Sock 'Em: an already-tough Thing is not offered the tough card and draws", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  const puppet = t.encounterInPlay("11");
  engage(t, puppet);
  t.giveResources(3);
  t.play(t.hand("09"));
  const before = handSize(t);
  pick(t, puppet);
  assert.equal(t.prompt, null, "no choice: drawing is the only legal option");
  assert.notEqual(t.zoneKind(puppet), "playArea");
  assert.equal(handSize(t), before + 1);
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("09 Sock 'Em: a Thing without a tough card is offered both", () => {
  const t = setup();
  const puppet = t.encounterInPlay("11");
  engage(t, puppet);
  t.giveResources(3);
  t.play(t.hand("09"));
  pick(t, puppet);
  assert.deepEqual(t.options(), ["Give The Thing a tough status card", "Draw a card"]);
});

// -- 10 It's Clobberin' Time! -----------------------------------------------------------------------------------------

test("10 It's Clobberin' Time!: two attacks of 4, each choosing its enemy", () => {
  const t = setup();
  const merc = t.encounterInPlay(HYDRA_MERCENARY);
  engage(t, merc);
  t.giveResources(3);
  t.play(t.hand("10"));
  pick(t, merc); // Guard: the minion first
  pick(t, t.villain);
  settle(t);
  assert.notEqual(t.zoneKind(merc), "playArea");
  assert.equal(t.damage(t.villain), 4);
});

test("10 It's Clobberin' Time!: each damage is its own attack (Take That! adds 1 to each)", () => {
  const t = setup();
  giveEr(t);
  t.giveResources(3);
  t.play(t.hand("10"));
  pick(t, t.villain);
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 10);
});

// -- 11 Puppet Master -------------------------------------------------------------------------------------------------

test("11 Puppet Master: cannot be attacked while Hulk is in play; can be once he is gone", () => {
  const t = setup();
  const puppet = t.encounterInPlay("11");
  engage(t, puppet);
  const hulk = t.encounterInPlay("13");
  engage(t, hulk);
  assert.notEqual(
    t.rejection({ type: "basicAttack", playerId: t.player, attackerInstanceId: t.identity, targetInstanceId: puppet }),
    null,
  );
  const u = setup();
  const p2 = u.encounterInPlay("11");
  engage(u, p2);
  u.basicAttack(u.identity, p2);
  settle(u);
  assert.notEqual(u.zoneKind(p2), "playArea", "2 damage defeats him (2 HP)");
});

test("11 Puppet Master: when revealed, Hulk is searched out of the encounter deck and revealed", () => {
  const t = setup();
  t.encounterTop("12");
  const hulk = t.encounterTop("13");
  t.encounterTop("12");
  const puppet = t.encounterTop("11");
  villainPhase(t);
  assert.equal(t.zoneKind(puppet), "playArea");
  assert.equal(t.zoneKind(hulk), "playArea", "Hulk is revealed and engages the player");
});

test("11 Puppet Master: with no Hulk in the encounter deck the search finds nothing and play goes on", () => {
  const t = setup();
  t.encounterTop("12");
  const puppet = t.encounterTop("11");
  villainPhase(t);
  assert.equal(t.zoneKind(puppet), "playArea");
  assert.equal(t.state.step.phase, "player");
});

// -- 12 Pulling The Strings -------------------------------------------------------------------------------------------

test("12 Pulling The Strings: the lowest-SCH minion gets +1 ATK (Hulk 3 -> 4), the others nothing", () => {
  const without = setup();
  engage(without, without.encounterInPlay("13"));
  without.encounterTop("12");
  villainPhase(without);
  assert.equal(without.damage(without.identity), 3);

  const t = setup();
  engage(t, t.encounterInPlay("13")); // SCH 0
  engage(t, t.encounterInPlay("11")); // SCH 3, ATK 0
  t.encounterInPlay("12", 2);
  t.encounterTop("12");
  villainPhase(t);
  assert.equal(t.damage(t.identity), 4, "Hulk 4, Puppet Master 0");
});

test("12 Pulling The Strings: +1 SCH on the lowest-SCH minion (alter-ego: Hulk schemes 1, Puppet Master 3)", () => {
  const run = (withScheme) => {
    const t = setup({ form: "alterEgo" });
    engage(t, t.encounterInPlay("13"));
    engage(t, t.encounterInPlay("11"));
    if (withScheme) t.encounterInPlay("12", 2);
    t.setThreat(t.mainScheme, 0);
    t.encounterTop("12");
    t.endTurn();
    const placed = () =>
      t.eventsOf("threatPlaced").filter((e) => e.schemeInstanceId === t.mainScheme).reduce((n, e) => n + (e.amount ?? 0), 0);
    t.setStatus(t.villain, "stunned", 0);
    settle(t);
    return placed();
  };
  assert.equal(run(true) - run(false), 1);
});

test("12 Pulling The Strings: a tie is asked of the first player", () => {
  const t = setup();
  const hulk = t.encounterInPlay("13");
  engage(t, hulk);
  const merc = t.encounterInPlay(HYDRA_MERCENARY);
  engage(t, merc);
  t.encounterInPlay("12", 2);
  t.setStatus(t.identity, "tough", 1);
  t.useAbility(t.identity, "01a.give-er"); // any command lets the state checks run
  const seen = [];
  t.answerAll((s) => {
    const c = s.pendingChoice;
    seen.push(c.options.map((o) => o.optionId));
    const tie = c.options.find((o) => o.optionId === String(merc));
    return tie ? [tie.optionId] : c.minSelections > 0 ? [c.options[0].optionId] : [];
  });
  assert.ok(
    seen.some((ids) => ids.includes(String(hulk)) && ids.includes(String(merc))),
    `a prompt offers both tied minions; prompts: ${JSON.stringify(seen)}`,
  );
});

/** `chooseRankedTie` prompts answered with `pick` (the first tied minion offered in `pick`); others by default. */
function tiePicker(seen, pick) {
  return (s) => {
    const c = s.pendingChoice;
    if (c.prompt?.kind === "chooseRankedTie") {
      const ids = c.options.map((o) => o.optionId);
      seen.push(ids);
      return [pick.map(String).find((id) => ids.includes(id))];
    }
    return c.minSelections > 0 ? [c.options[0].optionId] : [];
  };
}
/** Pulling The Strings in play, the villain stunned; the first command (Give 'Er) lets the tie be asked. */
function strings(t, minions) {
  const ids = minions.map((code) => {
    const id = t.encounterInPlay(code);
    engage(t, id);
    return id;
  });
  t.encounterInPlay("12", 2);
  return ids;
}
const attacksBy = (t, id, since) =>
  t.events.slice(since).filter((e) => e.type === "damageDealt" && e.sourceInstanceId === id).reduce((n, e) => n + e.amount, 0);
const schemesBy = (t, id, since) =>
  t.events.slice(since).filter((e) => e.type === "threatPlaced" && e.sourceInstanceId === id).reduce((n, e) => n + e.amount, 0);

test("12 Pulling The Strings (review 4801848429): the tied minion picked gets +1 ATK and +1 SCH, the other neither, asked once", () => {
  for (const which of [0, 1]) {
    const t = setup();
    const mercs = strings(t, [HYDRA_MERCENARY, HYDRA_MERCENARY]); // ATK 1, SCH 0 each
    const [picked, other] = which === 0 ? mercs : [mercs[1], mercs[0]];
    const seen = [];
    // Round 1, hero form: they attack.
    t.setStatus(t.villain, "stunned", 1);
    let since = t.events.length;
    t.endTurn().answerAll(tiePicker(seen, [picked]));
    assert.equal(t.state.step.phase, "player");
    assert.equal(attacksBy(t, picked, since), 2, "ATK 1 + 1");
    assert.equal(attacksBy(t, other, since), 1);
    // Round 2, alter-ego form: they scheme. Unrelated commands in between ask nothing again.
    t.changeForm("alterEgo");
    settle(t);
    t.setStatus(t.villain, "stunned", 1);
    since = t.events.length;
    t.endTurn().answerAll(tiePicker(seen, [other]));
    assert.equal(schemesBy(t, picked, since), 1, "SCH 0 + 1: the same minion, not re-ranked by its own bonus");
    assert.equal(schemesBy(t, other, since), 0);
    assert.equal(seen.length, 1, `one tie prompt in two rounds; prompts: ${JSON.stringify(seen)}`);
    assert.deepEqual([...seen[0]].sort(), mercs.map(String).sort());
  }
});

test("12 Pulling The Strings (review 4801848429): the picked minion leaves play, and the tie left is asked again", () => {
  const t = setup();
  const [a, b, c] = strings(t, [HYDRA_MERCENARY, HYDRA_MERCENARY, HYDRA_MERCENARY]);
  const seen = [];
  t.setStatus(t.identity, "tough", 1);
  t.useAbility(t.identity, "01a.give-er");
  t.answerAll(tiePicker(seen, [a]));
  assert.equal(seen.length, 1);
  t.setDamage(a, 2);
  t.basicAttack(t.identity, a);
  t.answerAll(tiePicker(seen, [c]));
  assert.notEqual(t.zoneKind(a), "playArea");
  assert.equal(seen.length, 2, "asked again");
  assert.deepEqual([...seen[1]].sort(), [String(b), String(c)].sort());
  t.setStatus(t.villain, "stunned", 1);
  const since = t.events.length;
  t.endTurn().answerAll(tiePicker(seen, [b]));
  assert.equal(attacksBy(t, c, since), 2);
  assert.equal(attacksBy(t, b, since), 1);
  assert.equal(seen.length, 2);
});

test("12 Pulling The Strings (review 4801848429): a minion strictly lower than the tied pick takes the bonus, unasked", () => {
  const t = setup();
  const [s1, s2] = strings(t, [SHOCKER, SHOCKER]); // ATK 2, SCH 1 each
  const seen = [];
  t.setStatus(t.identity, "tough", 1);
  t.useAbility(t.identity, "01a.give-er");
  t.answerAll(tiePicker(seen, [s1]));
  assert.equal(seen.length, 1);
  const merc = t.encounterInPlay(HYDRA_MERCENARY); // SCH 0
  engage(t, merc);
  t.setStatus(t.villain, "stunned", 1);
  const since = t.events.length;
  t.endTurn().answerAll(tiePicker(seen, [s2]));
  assert.equal(seen.length, 1, "no tie to ask");
  assert.equal(attacksBy(t, merc, since), 2, "ATK 1 + 1");
  assert.equal(attacksBy(t, s1, since), 2, "Shocker ATK 2, no bonus");
  assert.equal(attacksBy(t, s2, since), 2);
});

// -- 13 Hulk ----------------------------------------------------------------------------------------------------------

test("13 Hulk: his attacks gain piercing (The Thing's tough card is discarded and the damage dealt)", () => {
  const t = setup();
  engage(t, t.encounterInPlay("13"));
  t.setStatus(t.identity, "tough", 1);
  t.encounterTop("12");
  villainPhase(t);
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.damage(t.identity), 3);
});

test("13 Hulk: his attacks gain overkill (excess over a defending ally goes to the hero)", () => {
  const t = setup();
  engage(t, t.encounterInPlay("13"));
  const torch = t.inPlay("02"); // 3 HP
  t.setDamage(torch, 1);
  t.encounterTop("12");
  villainPhase(t, {
    picker: (s) => {
      const c = s.pendingChoice;
      if (c.prompt.kind === "declareDefender") return [String(torch)];
      return c.minSelections > 0 ? [c.options[0].optionId] : [];
    },
  });
  assert.notEqual(t.zoneKind(torch), "playArea");
  assert.equal(t.damage(t.identity), 1);
});

// -- 14 Friendly Fire -------------------------------------------------------------------------------------------------

test("14 Friendly Fire: alone, you take your identity's ATK and it surges", () => {
  const t = setup();
  t.encounterTop("12");
  t.encounterTop("14");
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.eventsOf("surgeTriggered").length, 1);
});

test("14 Friendly Fire: X is the highest ATK among friendly characters; no surge with an ally", () => {
  const t = setup();
  t.inPlay(HULK_ALLY); // ATK 3
  t.encounterTop("12");
  t.encounterTop("14");
  villainPhase(t);
  assert.equal(t.damage(t.identity), 3);
  assert.equal(t.eventsOf("surgeTriggered").length, 0);
});

// -- 15b Annual Shedding ----------------------------------------------------------------------------------------------

test("15b Annual Shedding: flips to Ben Grimm; discarding his tough card discards the obligation", () => {
  const t = setup();
  t.setStatus(t.identity, "tough", 1);
  t.encounterTop("12");
  const shed = t.encounterTop("15b");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  t.answerAll((s) => {
    const c = s.pendingChoice;
    const hit = c.options.find((o) => /Discard a tough status card from Ben Grimm/.test(o.label));
    return hit ? [hit.optionId] : c.minSelections > 0 ? [c.options[0].optionId] : [];
  });
  assert.equal(t.canUse(t.identity, "01a.give-er"), false, "Ben Grimm now: no hero action");
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.zoneKind(shed), "encounterDiscard");
});

test("15b Annual Shedding: without a tough card, that option is not offered; stun discards it", () => {
  const t = setup();
  t.encounterTop("12");
  const shed = t.encounterTop("15b");
  t.setStatus(t.villain, "stunned", 1);
  t.endTurn();
  let labels = [];
  t.answerAll((s) => {
    const c = s.pendingChoice;
    const stun = c.options.find((o) => o.label === "Stun Ben Grimm");
    if (stun) {
      labels = c.options.map((o) => o.label);
      return [stun.optionId];
    }
    return c.minSelections > 0 ? [c.options[0].optionId] : [];
  });
  assert.deepEqual(labels, ["Stun Ben Grimm", "Confuse Ben Grimm"]);
  assert.equal(t.statuses(t.identity).stunned, 1);
  assert.equal(t.zoneKind(shed), "encounterDiscard");
});

// -- 01c/01d The Guardian printing ------------------------------------------------------------------------------------

test("01c/01d Guardian printing: the pool lists it on the identity, with the Guardian traits and both pictures", () => {
  const identity = sdk.cardPoolWithPack([], pack).find((c) => String(c.id) === `${PREFIX}01a`);
  assert.ok(identity);
  assert.deepEqual(identity.alternatePrintings, [
    {
      id: `${PREFIX}01c`,
      name: "Guardian",
      hero: { traits: ["FANTASTIC FOUR", "GUARDIAN", "STONE"] },
      alterEgo: { id: `${PREFIX}01d` },
    },
  ]);
  assert.deepEqual(identity.hero.traits, ["AVENGER", "FANTASTIC FOUR", "STONE"], "the main printing is unchanged");
  for (const lang of ["en", "es"])
    for (const code of ["01c", "01d"])
      assert.ok(existsSync(new URL(`cards/${lang}/${PREFIX}${code}.webp`, packDir)), `${lang}/${code}`);
});
