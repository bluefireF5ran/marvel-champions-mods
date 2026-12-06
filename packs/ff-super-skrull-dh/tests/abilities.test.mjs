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
// One test (or more) per scripted ability, against the printed text, in the Super-Skrull scenario itself (Standard:
// Super-Skrull I-II; 1A builds the Stabilized Powers deck and 1B reveals its top card at setup). Run with
// `node --test "packs/ff-super-skrull-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: THW 1, ATK 2, DEF 3, 10 hit points). Filler: Hydra Mercenary (01101, a minion
// with guard, 1 boost icon and no star). Resources (one printed icon each): Spider-Tracer 01007 ([energy]), Alpha Flight Station
// 01015 ([mental]), Webbed Up 01009 ([physical]) and Spider-Woman 01011 ([wild]). Black Cat (01002), Spider-Man's ally, defends where an ally is needed.

const SCENARIO = "ff-super-skrull-dh-super-skrull";
const FILLER = "01101";
const ENERGY = "01007";
const MENTAL = "01015";
const PHYSICAL = "01009";
const WILD = "01011";
const BLACK_CAT = "01002";
const POWERS = ["28", "29", "30", "31"];
const start = (opts = {}) => {
  const t = abilityTest(pack, { scenario: SCENARIO, ...opts });
  clearStabilized(t);
  return t;
};
const promptKind = (t) => t.prompt?.prompt.kind;
const deck = (t) => t.state.encounterDecks.e1.deck;
const discarded = (t) => t.state.encounterDecks.e1.discard;
const powersDeck = (t) => t.state.scenarioDecks["Stabilized Powers"].deck;
const codeOf = (t, id) => String(t.state.instances[id].cardId).split(".").pop();
const inVillainArea = (t, code) => t.state.villainArea.some((id) => codeOf(t, id) === code);
const stageIndex = (t) => t.state.villains[0].stageIndex;
const msStage = (t) => t.state.mainScheme.stageIndex;

/** Removes the Stabilized environment 1B revealed at setup (by surgery), so no power is stabilized unless a test says so. */
function clearStabilized(t) {
  t.update((s) => {
    const envs = s.villainArea.filter((id) => POWERS.includes(String(s.instances[id].cardId).split(".").pop()));
    return { ...s, villainArea: s.villainArea.filter((id) => !envs.includes(id)), removedFromGame: [...s.removedFromGame, ...envs] };
  });
}

/** Puts these cards on top of the encounter deck, the first listed on top. Returns their ids in the same order. */
function stack(t, ...codes) {
  const ids = [];
  for (const c of [...codes].reverse()) ids.unshift(t.encounterTop(c));
  return ids;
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

/** Ends the turn and resolves the villain phase (to the next round), answering prompts with `pick`. */
function villainPhase(t, pick) {
  const round = t.state.round;
  t.endTurn();
  drive(t, pick, (x) => x.state.round > round);
}

const setStage = (t, idx) =>
  t.update((s) => ({ ...s, villains: s.villains.map((v) => ({ ...v, stageIndex: idx, lastStageIndex: Math.max(v.lastStageIndex, idx) })) }));
/** Expert mode by surgery: the difficulty and the last villain stage (III). */
const setExpert = (t) =>
  t.update((s) => ({ ...s, scenarioRules: { ...s.scenarioRules, difficulty: "expert" }, villains: s.villains.map((v) => ({ ...v, lastStageIndex: 2 })) }));

/** Moves an encounter card from the deck (or wherever) to the villain as an attachment, by surgery. */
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

/** Puts an encounter card into the villain's area (a side scheme with its starting threat untouched, an environment). */
function toVillainArea(t, code) {
  const id = t.encounterInPlay(code);
  return id;
}

/** Deals an encounter card from the deck to the player, facedown, by surgery (the villain phase reveals it). */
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

/** Moves a card already somewhere to the encounter discard pile's ids check. */
const isDiscarded = (t, id) => discarded(t).includes(id);

// ===========================================================================================================
// 04 Enraged Escapee 1A/1B, Partial Powers 2B, Now or Never 3B
// ===========================================================================================================

test("04a Setup: the Stabilized Powers deck is built from the four set-aside environments; 1B reveals its top card", () => {
  const t = abilityTest(pack, { scenario: SCENARIO });
  assert.equal(msStage(t), 0);
  assert.equal(t.threat(t.mainScheme), 0, "1B starts at 0 threat");
  assert.equal(powersDeck(t).length, 3, "4 built, 1 revealed by 1B");
  const revealed = t.state.villainArea.filter((id) => POWERS.includes(codeOf(t, id)));
  assert.equal(revealed.length, 1, "exactly one Stabilized environment in play");
  const all = [...powersDeck(t), ...revealed].map((id) => codeOf(t, id)).sort();
  assert.deepEqual(all, POWERS);
  for (const id of powersDeck(t)) assert.notEqual(t.zoneKind(id), "encounterDeck");
  assert.equal(t.state.encounterSetAside.length, 0, "nothing else set aside");
  // Not in campaign mode: the campaign setup's "discard until an attachment" did not run.
  assert.equal(discarded(t).length, 0);
});

test("04a Setup: the deck is shuffled (approved ruling #6): different seeds reveal different powers", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const t = abilityTest(pack, { scenario: SCENARIO, seed });
    seen.add(t.state.villainArea.map((id) => codeOf(t, id)).find((c) => POWERS.includes(c)));
  }
  assert.ok(seen.size >= 2, `revealed: ${[...seen]}`);
});

test("04b When Completed: completing 1B reveals the next Stabilized power, then stage 2", () => {
  const t = start({ form: "alterEgo" });
  stack(t, FILLER, FILLER, FILLER, FILLER);
  t.setThreat(t.mainScheme, 5);
  villainPhase(t);
  assert.equal(msStage(t), 1, "advanced to Partial Powers");
  assert.equal(powersDeck(t).length, 2);
  assert.equal(t.state.villainArea.filter((id) => POWERS.includes(codeOf(t, id))).length, 1);
  assert.equal(t.state.outcome ?? null, null);
});

test("04d When Completed: completing 2B reveals the next Stabilized power, then stage 3; 3B completed loses", () => {
  const t = start({ form: "alterEgo" });
  t.update((s) => ({ ...s, mainScheme: { ...s.mainScheme, stageIndex: 1 } }));
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  t.setThreat(t.mainScheme, 5);
  villainPhase(t);
  assert.equal(msStage(t), 2, "advanced to Now or Never");
  assert.equal(powersDeck(t).length, 2);
  t.setThreat(t.mainScheme, 5);
  villainPhase(t);
  assert.equal(t.state.outcome?.result, "loss", JSON.stringify(t.state.outcome));
});

test("04b: stage 1B not completed, nothing revealed", () => {
  const t = start({ form: "alterEgo" });
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(msStage(t), 0);
  assert.equal(powersDeck(t).length, 3);
});

// ===========================================================================================================
// 01 Super-Skrull I-III
// ===========================================================================================================

/** The villain attacks Spider-Man (hero form, no defense) with a Hydra Mercenary boost card (1 icon): damage taken. */
function villainAttackDamage(t) {
  stack(t, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  villainPhase(t);
  return t.damage(t.identity) - before;
}

test("01 I Forced Interrupt: no power attachment, ATK 1 + 1 boost icon", () => {
  const t = start({ form: "hero" });
  assert.equal(villainAttackDamage(t), 2);
});

test("01 I Forced Interrupt: a Stone attachment (Hard Hide) gives +1 ATK for the activation", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "12");
  assert.equal(villainAttackDamage(t), 3);
});

test("01 I Forced Interrupt: a Fire attachment (Scorching Skin) gives +1 ATK; with Stone too still +1 (one bullet)", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "14");
  attachToVillain(t, "12");
  assert.equal(villainAttackDamage(t), 3);
});

test("01 I Forced Interrupt: a Shapeshifting attachment (Adaptive Agility) gives +1 SCH, not ATK", () => {
  const t = start({ form: "alterEgo" });
  attachToVillain(t, "13");
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  // Acceleration 1 + SCH 1 + 1 (Shapeshifting) + 1 boost icon.
  assert.equal(t.threat(t.mainScheme) - before, 4);
  const u = start({ form: "hero" });
  attachToVillain(u, "13");
  assert.equal(villainAttackDamage(u), 2, "no ATK bonus");
});

test("01 I Forced Interrupt: no Invisibility/Shapeshifting attachment, SCH 1 (+acceleration +boost)", () => {
  const t = start({ form: "alterEgo" });
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 3);
});

test("01 II Forced Interrupt: a Shapeshifting attachment (Adaptive Agility) gives +1 SCH at stage II", () => {
  const t = start({ form: "alterEgo" });
  setStage(t, 1);
  attachToVillain(t, "13");
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  // Acceleration 1 + SCH 2 + 1 (Shapeshifting) + 1 boost icon.
  assert.equal(t.threat(t.mainScheme) - before, 5);
});

test("01 II Forced Interrupt: a Fire attachment (Scorching Skin) gives +1 ATK at stage II", () => {
  const t = start({ form: "hero" });
  setStage(t, 1);
  attachToVillain(t, "14");
  assert.equal(villainAttackDamage(t), 2 + 1 + 1);
});

test("01 I Forced Interrupt: an Invisibility attachment (Vanishing Veneer, +1 SCH box) gives +1 SCH more", () => {
  const t = start({ form: "alterEgo" });
  attachToVillain(t, "11");
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  // Acceleration 1 + SCH 1 + 1 (box) + 1 (Invisibility) + 1 boost icon.
  assert.equal(t.threat(t.mainScheme) - before, 5);
});

test("01 III Forced Interrupt: Stone attachment +1 ATK at stage III", () => {
  const t = start({ form: "hero" });
  setExpert(t);
  setStage(t, 2);
  attachToVillain(t, "12");
  assert.equal(villainAttackDamage(t), 3 + 1 + 1);
});

test("01 III When Revealed: defeating stage II in expert reveals the top Stabilized power", () => {
  const t = start({ form: "hero" });
  setExpert(t);
  setStage(t, 1);
  t.setDamage(t.villain, 17);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(stageIndex(t), 2, "Super-Skrull III");
  assert.equal(powersDeck(t).length, 2);
  assert.equal(t.state.villainArea.filter((id) => POWERS.includes(codeOf(t, id))).length, 1);
});

test("01 III When Revealed: with the deck empty nothing is revealed and the game goes on", () => {
  const t = start({ form: "hero" });
  setExpert(t);
  setStage(t, 1);
  t.update((s) => ({ ...s, scenarioDecks: { ...s.scenarioDecks, "Stabilized Powers": { ...s.scenarioDecks["Stabilized Powers"], deck: [] } } }));
  t.setDamage(t.villain, 17);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(stageIndex(t), 2);
  assert.equal(t.state.villainArea.filter((id) => POWERS.includes(codeOf(t, id))).length, 0);
});

// ===========================================================================================================
// 07-14 Superpower attachments
// ===========================================================================================================

/** The labels offered at the villain attack's defender prompt (then no defense). */
function defenderOptions(t) {
  stack(t, FILLER, FILLER, FILLER);
  let seen = null;
  villainPhase(t, (x) => {
    if (promptKind(x) === "declareDefender" && seen === null) seen = x.options();
    return undefined;
  });
  return seen;
}

test("07 Force Fields Forced Interrupt: when Super-Skrull attacks you, Black Cat cannot defend, your hero can", () => {
  const t = start({ form: "hero" });
  t.inPlay(BLACK_CAT);
  attachToVillain(t, "07");
  const opts = defenderOptions(t);
  assert.ok(opts.some((o) => /Spider-Man/.test(o)), JSON.stringify(opts));
  assert.ok(!opts.some((o) => /Black Cat/.test(o)), JSON.stringify(opts));
});

test("07 Force Fields: without it, Black Cat may defend", () => {
  const t = start({ form: "hero" });
  t.inPlay(BLACK_CAT);
  const opts = defenderOptions(t);
  assert.ok(opts.some((o) => /Black Cat/.test(o)), JSON.stringify(opts));
});

/** Gives these resource cards to the hand and uses the attachment's Hero Action, paying with exactly them. */
function useHeroAction(t, att, ...codes) {
  const pay = codes.map((c) => t.hand(c));
  t.useAbility(att, `x.ff-super-skrull-dh.${codeOf(t, att)}.hero-action`, pay);
  drive(t);
}

for (const [code, name, good, bad] of [
  ["07", "Force Fields", [MENTAL, PHYSICAL], [ENERGY, PHYSICAL]],
  ["08", "Built to Clobber", [ENERGY, PHYSICAL], [MENTAL, PHYSICAL]],
  ["09", "Fantastic Flexibility", [ENERGY, MENTAL], [ENERGY, PHYSICAL]],
  ["10", "Flame Thrower", [MENTAL, MENTAL], [MENTAL, ENERGY]],
  ["11", "Vanishing Veneer", [ENERGY, ENERGY], [ENERGY, MENTAL]],
  ["12", "Hard Hide", [ENERGY, WILD], [ENERGY, ENERGY]],
  ["13", "Adaptive Agility", [PHYSICAL, WILD], [PHYSICAL, PHYSICAL]],
  ["14", "Scorching Skin", [MENTAL, WILD], [MENTAL, MENTAL]],
]) {
  test(`${code} ${name} Hero Action: spending the printed resources discards it`, () => {
    const t = start({ form: "hero" });
    const att = attachToVillain(t, code);
    useHeroAction(t, att, ...good);
    assert.ok(isDiscarded(t, att), "discarded");
  });
  test(`${code} ${name} Hero Action: not payable with the wrong resources, nor in alter-ego form`, () => {
    const t = start({ form: "hero" });
    const att = attachToVillain(t, code);
    for (const c of bad) t.hand(c);
    assert.equal(t.canUse(att, `x.ff-super-skrull-dh.${code}.hero-action`), false);
    const u = start({ form: "alterEgo" });
    const att2 = attachToVillain(u, code);
    for (const c of good) u.hand(c);
    assert.equal(u.canUse(att2, `x.ff-super-skrull-dh.${code}.hero-action`), false);
  });
}

test("08 Built to Clobber: Super-Skrull's attack gains overkill (excess past Black Cat reaches the hero)", () => {
  const t = start({ form: "hero" });
  const cat = t.inPlay(BLACK_CAT);
  attachToVillain(t, "08");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t, (x) => (promptKind(x) === "declareDefender" ? x.options().find((o) => /Black Cat/.test(o)) : undefined));
  // ATK 1 + 1 (box) + 1 (Stone) + 1 boost icon = 4 against Black Cat's 2 hit points: 2 excess.
  assert.notEqual(t.zoneKind(cat), "playArea");
  assert.equal(t.damage(t.identity), 2);
});

test("08 Built to Clobber: without it, no overkill", () => {
  const t = start({ form: "hero" });
  const cat = t.inPlay(BLACK_CAT);
  attachToVillain(t, "10"); // Flame Thrower: +1 ATK box, Fire +1 ATK, no overkill
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t, (x) => (promptKind(x) === "declareDefender" ? x.options().find((o) => /Black Cat/.test(o)) : undefined));
  assert.notEqual(t.zoneKind(cat), "playArea");
  assert.equal(t.damage(t.identity), 0);
});

test("08 Built to Clobber [star] Boost: revealed as a boost card, it attaches to Super-Skrull", () => {
  const t = start({ form: "hero" });
  const [btc] = stack(t, "08", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(btc), t.villain);
});

test("09 Fantastic Flexibility Forced Interrupt: when Super-Skrull schemes, 1 additional threat on each side scheme", () => {
  const t = start({ form: "alterEgo" });
  attachToVillain(t, "09");
  const ss = toVillainArea(t, "16");
  t.setThreat(ss, 3);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.threat(ss), 4);
});

test("09 Fantastic Flexibility: not when he attacks", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "09");
  const ss = toVillainArea(t, "16");
  t.setThreat(ss, 3);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.threat(ss), 3);
});

test("09 Fantastic Flexibility [star] Boost: reveals and attaches", () => {
  const t = start({ form: "alterEgo" });
  const [ff] = stack(t, "09", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(ff), t.villain);
});

test("10 Flame Thrower Forced Response: after he damages your hero, discard a card from hand (chosen)", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "10");
  const card = t.hand(ENERGY);
  stack(t, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  villainPhase(t, (x) => (x.options().includes("Discard a card from your hand") ? "Discard a card from your hand" : undefined));
  assert.equal(t.zoneKind(card), "discard");
  // ATK 1 + 1 (box) + 1 (Fire) + 1 boost icon.
  assert.equal(t.damage(t.identity) - before, 4);
});

test("10 Flame Thrower: or take 1 additional damage", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "10");
  const card = t.hand(ENERGY);
  stack(t, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  villainPhase(t, (x) => (x.options().includes("Take 1 additional damage") ? "Take 1 additional damage" : undefined));
  assert.equal(t.zoneKind(card), "hand");
  assert.equal(t.damage(t.identity) - before, 5);
});

test("10 Flame Thrower: no damage to your hero (a tough card absorbs it), no response", () => {
  const u = start({ form: "hero" });
  attachToVillain(u, "10");
  u.setStatus(u.identity, "tough");
  stack(u, FILLER, FILLER, FILLER);
  let asked = false;
  villainPhase(u, (x) => {
    if (x.options().includes("Take 1 additional damage")) asked = true;
    return undefined;
  });
  assert.equal(asked, false);
  assert.equal(u.damage(u.identity), 0);
});

const villainAttackable = (t) =>
  t.legal().some((a) => a.action.kind === "basicAttack" && a.targets.includes(t.villain));

test("11 Vanishing Veneer: each minion has guard (Skrull Aerialist engaged blocks attacks on the villain)", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "11");
  t.encounterInPlay("22");
  assert.equal(villainAttackable(t), false);
  const u = start({ form: "hero" });
  u.encounterInPlay("22");
  assert.equal(villainAttackable(u), true, "without it Skrull Aerialist has no guard");
});

test("11 Vanishing Veneer [star] Boost: reveals and attaches", () => {
  const t = start({ form: "hero" });
  const [vv] = stack(t, "11", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(vv), t.villain);
});

test("12 Hard Hide Forced Response: after your turn ends, Super-Skrull gets a tough status card", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "12");
  t.setForm("alterEgo");
  t.endTurn();
  assert.equal(t.state.instances[t.villain].statuses.tough, 1);
});

test("12 Hard Hide: already tough, heal 1 damage from him instead", () => {
  const t = start({ form: "alterEgo" });
  attachToVillain(t, "12");
  t.setStatus(t.villain, "tough");
  t.setDamage(t.villain, 3);
  stack(t, FILLER, FILLER, FILLER);
  t.endTurn();
  assert.equal(t.state.instances[t.villain].statuses.tough, 1, "still one tough card");
  assert.equal(t.damage(t.villain), 2);
});

test("12 Hard Hide: no Hard Hide, no tough card at the end of the turn", () => {
  const t = start({ form: "alterEgo" });
  t.endTurn();
  assert.equal(t.state.instances[t.villain].statuses.tough, 0);
});

test("12 Hard Hide [star] Boost: reveals and attaches", () => {
  const t = start({ form: "hero" });
  const [hh] = stack(t, "12", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(hh), t.villain);
});

test("13 Adaptive Agility Forced Interrupt: damage to Super-Skrull is reduced by 1", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "13");
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 1);
  const u = start({ form: "hero" });
  u.basicAttack(u.identity, u.villain);
  drive(u);
  assert.equal(u.damage(u.villain), 2, "without it");
});

test("13 Adaptive Agility [star] Boost: reveals and attaches", () => {
  const t = start({ form: "hero" });
  const [aa] = stack(t, "13", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(aa), t.villain);
});

test("14 Scorching Skin (erratum C1): Super-Skrull has retaliate 1", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "14");
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.identity), 1);
  const u = start({ form: "hero" });
  u.basicAttack(u.identity, u.villain);
  drive(u);
  assert.equal(u.damage(u.identity), 0, "without it");
});

test("14 Scorching Skin [star] Boost: reveals and attaches", () => {
  const t = start({ form: "hero" });
  const [sk] = stack(t, "14", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(sk), t.villain);
});

// ===========================================================================================================
// 28-31 Stabilized environments, 15-18 Stabilizing side schemes
// ===========================================================================================================

for (const [env, side, trait, att, other, pay, otherPay] of [
  ["28", "15", "Invisibility", "07", "08", [MENTAL, PHYSICAL], [ENERGY, PHYSICAL]],
  ["29", "17", "Shapeshifting", "09", "08", [ENERGY, MENTAL], [ENERGY, PHYSICAL]],
  ["30", "16", "Stone", "08", "07", [ENERGY, PHYSICAL], [MENTAL, PHYSICAL]],
  ["31", "18", "Fire", "10", "07", [MENTAL, MENTAL], [MENTAL, PHYSICAL]],
]) {
  test(`${env} Stabilized: ${trait}: a ${trait} attachment cannot be discarded, so its Hero Action is not offered (owner ruling 2026-12-05)`, () => {
    const t = start({ form: "hero" });
    toVillainArea(t, env);
    const a = attachToVillain(t, att);
    for (const c of pay) t.hand(c);
    assert.equal(t.canUse(a, `x.ff-super-skrull-dh.${att}.hero-action`), false, "no valid target: not offered");
    assert.equal(t.hostOf(a), t.villain, "still attached");
  });
  test(`${env} Stabilized: ${trait}: another power's attachment can still be discarded`, () => {
    const t = start({ form: "hero" });
    toVillainArea(t, env);
    const b = attachToVillain(t, other);
    useHeroAction(t, b, ...otherPay);
    assert.ok(isDiscarded(t, b));
  });
  test(`${side} ${trait} Stabilizing constant: a ${trait} attachment cannot be discarded; another can`, () => {
    const t = start({ form: "hero" });
    toVillainArea(t, side);
    const a = attachToVillain(t, att);
    for (const c of pay) t.hand(c);
    assert.equal(t.canUse(a, `x.ff-super-skrull-dh.${att}.hero-action`), false, "not offered");
    assert.equal(t.hostOf(a), t.villain);
    const b = attachToVillain(t, other);
    useHeroAction(t, b, ...otherPay);
    assert.ok(isDiscarded(t, b));
  });
  test(`${side} ${trait} Stabilizing When Revealed: discard 5; the ${trait} attachment among them is revealed`, () => {
    const t = start({ form: "alterEgo" });
    const ss = dealByHand(t, side);
    // The villain's scheme takes the top card as its boost card; the villain phase deals the next one; then the dealt
    // cards are revealed (ours first): it discards the following 5.
    const ids = stack(t, FILLER, FILLER, FILLER, FILLER, att, FILLER, other, FILLER, FILLER, FILLER);
    villainPhase(t);
    assert.equal(t.zoneKind(ss), "villainArea");
    assert.equal(t.hostOf(ids[4]), t.villain, `${trait} attachment revealed`);
    assert.ok(isDiscarded(t, ids[6]), "the other attachment stays discarded");
    assert.equal(t.zoneKind(ids[7]), "encounterDeck", "exactly 5 discarded");
  });
  test(`${side} ${trait} Stabilizing When Revealed: no ${trait} attachment in the 5, nothing revealed`, () => {
    const t = start({ form: "alterEgo" });
    dealByHand(t, side);
    const ids = stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, other, FILLER, FILLER, FILLER);
    villainPhase(t);
    assert.ok(isDiscarded(t, ids[6]));
    assert.equal(t.state.instances[t.villain].attachments.length, 0);
  });
}

test("15 Invisibility Stabilizing When Revealed: two Invisibility attachments discarded, only the first is revealed (reading: \"reveal it\")", () => {
  const t = start({ form: "alterEgo" });
  dealByHand(t, "15");
  const ids = stack(t, FILLER, FILLER, FILLER, "11", FILLER, "07", FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(ids[3]), t.villain, "Vanishing Veneer, discarded first, revealed");
  assert.ok(isDiscarded(t, ids[5]), "Force Fields stays discarded");
});

// ===========================================================================================================
// 19-23 Minions
// ===========================================================================================================

test("19 R'kin When Defeated: Super-Skrull attacks the player who defeated R'kin", () => {
  const t = start({ form: "hero" });
  const rkin = t.encounterInPlay("19");
  stack(t, FILLER, FILLER);
  t.basicAttack(t.identity, rkin);
  drive(t);
  assert.ok(isDiscarded(t, rkin));
  assert.equal(t.damage(t.identity), 2, "ATK 1 + 1 boost icon, undefended");
});

test("19 R'kin: damaged but not defeated, no attack", () => {
  const t = start({ form: "hero" });
  const rkin = t.encounterInPlay("19");
  t.setStatus(rkin, "tough");
  t.basicAttack(t.identity, rkin);
  drive(t);
  assert.equal(t.zoneKind(rkin), "playArea");
  assert.equal(t.damage(t.identity), 0);
});

test("20 Praxagora Forced Response: after she activates, discard 3; an attachment among them is revealed", () => {
  const t = start({ form: "hero" });
  t.encounterInPlay("20");
  // The villain's attack takes the top card as its boost card; Praxagora (no boost) then discards the next 3.
  const ids = stack(t, FILLER, FILLER, "12", FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(isDiscarded(t, ids[1]) && isDiscarded(t, ids[3]));
  assert.equal(t.hostOf(ids[2]), t.villain, "Hard Hide revealed and attached");
  assert.ok(!isDiscarded(t, ids[4]), "only 3 discarded (the next card is dealt)");
});

test("20 Praxagora: no attachment among the 3, nothing revealed", () => {
  const t = start({ form: "hero" });
  t.encounterInPlay("20");
  // Boost card, 3 discarded, the dealt card; Hard Hide is the card after those, never touched.
  const ids = stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, "12", FILLER);
  villainPhase(t);
  assert.ok(isDiscarded(t, ids[1]) && isDiscarded(t, ids[2]) && isDiscarded(t, ids[3]));
  assert.equal(t.zoneKind(ids[5]), "encounterDeck");
  assert.equal(t.state.instances[t.villain].attachments.length, 0);
});

test("21 Preak: with no clone counter he makes no attack (approved ruling #5)", () => {
  const t = start({ form: "hero" });
  t.setStatus(t.identity, "tough"); // soaks the villain's attack
  t.encounterInPlay("21");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 0);
});

test("21 Preak: attacks once for each clone counter (2 counters: 2 attacks of 1)", () => {
  const t = start({ form: "hero" });
  t.setStatus(t.identity, "tough");
  const preak = t.encounterInPlay("21");
  t.setCounter(preak, "clone", 2);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2);
});

test("21 Preak Forced Response: after Preak takes damage, place a clone counter", () => {
  const t = start({ form: "hero" });
  const preak = t.encounterInPlay("21");
  t.basicAttack(t.identity, preak);
  drive(t);
  assert.equal(t.counter(preak, "clone"), 1);
  const u = start({ form: "hero" });
  const p2 = u.encounterInPlay("21");
  u.setStatus(p2, "tough");
  u.basicAttack(u.identity, p2);
  drive(u);
  assert.equal(u.counter(p2, "clone"), 0, "no damage taken, no counter");
});

test("22 Skrull Aerialist Forced Response: after it schemes, discard 1; an attachment is revealed", () => {
  const t = start({ form: "alterEgo" });
  t.encounterInPlay("22");
  const ids = stack(t, FILLER, "13", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(ids[1]), t.villain, "Adaptive Agility revealed");
});

test("22 Skrull Aerialist: a non-attachment is just discarded; when it attacks, nothing is discarded", () => {
  const t = start({ form: "alterEgo" });
  t.encounterInPlay("22");
  // Boost card, 1 discarded, the dealt card; Adaptive Agility is the card after those.
  const ids = stack(t, FILLER, FILLER, FILLER, "13", FILLER);
  villainPhase(t);
  assert.ok(isDiscarded(t, ids[1]));
  assert.equal(t.zoneKind(ids[3]), "encounterDeck");
  assert.equal(t.state.instances[t.villain].attachments.length, 0);
  const u = start({ form: "hero" });
  u.setStatus(u.identity, "tough");
  u.encounterInPlay("22");
  const jds = stack(u, FILLER, FILLER, FILLER);
  villainPhase(u);
  assert.ok(!isDiscarded(u, jds[1]), "the second card was dealt, not discarded");
  assert.equal(u.zoneKind(jds[2]), "encounterDeck");
});

test("23 Skrull Soldier: piercing discards the hero's tough card", () => {
  const t = start({ form: "hero" });
  const soldier = t.encounterInPlay("23");
  t.setStatus(t.identity, "tough");
  stack(t, FILLER, FILLER, FILLER);
  // Remove the villain from the attack by stunning him: his activation is spent removing the stun.
  t.setStatus(t.villain, "stunned");
  villainPhase(t);
  assert.equal(t.state.instances[t.identity].statuses.tough, 0, "tough discarded by piercing");
  assert.equal(t.damage(t.identity), 2);
  assert.ok(soldier);
});

test("23 Skrull Soldier: without it (Hydra Mercenary), the tough card soaks the attack", () => {
  const t = start({ form: "hero" });
  t.encounterInPlay(FILLER);
  t.setStatus(t.identity, "tough");
  t.setStatus(t.villain, "stunned");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 0);
});

// ===========================================================================================================
// 24-27 Treacheries
// ===========================================================================================================

/** Invisible Suckerpunch dealt to you in alter-ego form (no villain attack), your identity at `damage`. */
function suckerpunch(damage, take) {
  const t = start({ form: "alterEgo" });
  t.setDamage(t.identity, damage);
  const card = dealByHand(t, "24");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t, (x) => (promptKind(x) === "chooseTriggers" && x.options().includes("Invisible Suckerpunch") ? (take ? "Invisible Suckerpunch" : null) : undefined));
  return { t, card };
}

test("24 Invisible Suckerpunch When Revealed: 3 damage to your identity; not defeated, nothing else happens", () => {
  const { t, card } = suckerpunch(0, true);
  assert.equal(t.damage(t.identity), 3);
  assert.equal(t.state.outcome ?? null, null);
  assert.ok(t.state.players[0].hand.length > 0, "hand kept");
  assert.equal(t.zoneKind(card), "encounterDiscard");
});

test("24 Invisible Suckerpunch: it would defeat you: you may discard your hand and exhaust your identity instead (left at 1 hit point)", () => {
  const { t } = suckerpunch(9, true);
  assert.equal(t.state.outcome ?? null, null, "not defeated");
  assert.equal(t.damage(t.identity), 9, "Spider-Man (10 hit points) left at 1");
  assert.equal(t.state.players[0].hand.length, 0, "hand discarded");
  assert.ok(t.exhausted(t.identity), "identity exhausted");
});

test("24 Invisible Suckerpunch: declined, you are defeated", () => {
  const { t } = suckerpunch(9, false);
  assert.equal(t.state.outcome?.result, "loss");
});

test("25 Stone Strength When Revealed: Super-Skrull attacks you, even in alter-ego form (booklet Q&A)", () => {
  const t = start({ form: "alterEgo" });
  dealByHand(t, "25");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2, "ATK 1 + 1 boost icon");
});

test("25 Stone Strength: that attack gains overkill (excess past Black Cat reaches the hero)", () => {
  const t = start({ form: "hero" });
  const cat = t.inPlay(BLACK_CAT);
  t.setStatus(t.villain, "stunned"); // no step-2 attack
  dealByHand(t, "25");
  // The villain phase deals the top card (a filler); the attack's boost card is Fiery Fists (2 icons).
  stack(t, FILLER, "27", FILLER, FILLER);
  villainPhase(t, (x) => (promptKind(x) === "declareDefender" ? x.options().find((o) => /Black Cat/.test(o)) : undefined));
  assert.notEqual(t.zoneKind(cat), "playArea");
  assert.equal(t.damage(t.identity), 1, "1 + 2 = 3 against 2 hit points: 1 excess");
});

test("26 Stretchy Strike When Revealed: 1 damage to each identity, 1 threat on each scheme", () => {
  const t = start({ form: "alterEgo" });
  const ss = toVillainArea(t, "16");
  t.setThreat(ss, 2);
  dealByHand(t, "26");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 1);
  assert.equal(t.threat(ss), 3);
  // Acceleration 1 + the side scheme's acceleration icon 1 + SCH 1 + 1 boost icon + 1.
  assert.equal(t.threat(t.mainScheme) - before, 5);
});

test("26 Stretchy Strike: no side scheme in play, 2 threat on the main scheme instead", () => {
  const t = start({ form: "alterEgo" });
  dealByHand(t, "26");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  // Acceleration 1 + SCH 1 + 1 boost icon + 2.
  assert.equal(t.threat(t.mainScheme) - before, 5);
  assert.equal(t.damage(t.identity), 1);
});

/** The open "choose N (repeats allowed)" prompt lists each option once per pick: every copy of `label`, by option id. */
const pickAll = (x, label) => x.prompt.options.filter((o) => x.options()[x.prompt.options.indexOf(o)] === label).map((o) => o.optionId);

test("27 Fiery Fists When Revealed: choose 3 times; the same option may repeat (3 damage)", () => {
  const t = start({ form: "alterEgo" });
  dealByHand(t, "27");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const D = "Deal 1 damage to your identity";
  villainPhase(t, (x) => (x.options().includes(D) ? pickAll(x, D) : undefined));
  assert.equal(t.damage(t.identity), 3);
});

test("27 Fiery Fists: discard 3 cards from hand", () => {
  const t = start({ form: "alterEgo" });
  dealByHand(t, "27");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const discardPile = (x) => x.state.players[0].discard.length;
  const before = discardPile(t);
  const H = "Discard 1 card from your hand";
  villainPhase(t, (x) => (x.options().includes(H) ? pickAll(x, H) : undefined));
  assert.equal(t.damage(t.identity), 0);
  assert.equal(discardPile(t) - before, 3);
});

// ===========================================================================================================
// Two seats (texts naming "you", "your" or "each identity")
// ===========================================================================================================

const twoSeats = (opts = {}) => start({ players: [{ deck: "core-iron-man-aggression", form: "hero" }], ...opts });

test("2 seats, 12 Hard Hide: after each player's turn ends (p1: tough card; p2: already tough, heal 1)", () => {
  const t = twoSeats({ form: "hero" });
  const p2 = t.as("p2");
  attachToVillain(t, "12");
  t.setDamage(t.villain, 3);
  t.endTurn();
  assert.equal(t.activePlayer, "p2");
  assert.equal(t.state.instances[t.villain].statuses.tough, 1, "after p1's turn");
  assert.equal(t.damage(t.villain), 3);
  p2.endTurn();
  assert.equal(t.state.instances[t.villain].statuses.tough, 1);
  assert.equal(t.damage(t.villain), 2, "after p2's turn: healed 1 instead");
});

test("2 seats, 19 R'kin: the player who defeated R'kin (p2) is attacked, not p1", () => {
  const t = twoSeats({ form: "hero" });
  const p2 = t.as("p2");
  const rkin = p2.encounterInPlay("19");
  t.setDamage(rkin, 1);
  stack(t, FILLER, FILLER);
  t.endTurn();
  p2.basicAttack(t.identityOf("p2"), rkin);
  drive(t);
  assert.ok(isDiscarded(t, rkin));
  assert.equal(t.damage(t.identityOf("p2")), 2);
  assert.equal(t.damage(t.identity), 0);
});

test("2 seats, 26 Stretchy Strike: 1 damage to each identity", () => {
  const t = twoSeats({ form: "alterEgo", players: [{ deck: "core-iron-man-aggression", form: "alterEgo" }] });
  dealByHand(t, "26");
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  villainPhaseAll(t);
  assert.equal(t.damage(t.identity), 1);
  assert.equal(t.damage(t.identityOf("p2")), 1);
});

test("2 seats, 07 Force Fields: when Super-Skrull attacks p1, p2's hero cannot defend for p1 either", () => {
  const t = twoSeats({ form: "hero" });
  t.inPlay(BLACK_CAT);
  attachToVillain(t, "07");
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  let first = null;
  villainPhaseAll(t, (x) => {
    if (promptKind(x) === "declareDefender" && first === null) first = x.options();
    return undefined;
  });
  assert.ok(first.some((o) => /Spider-Man/.test(o)), JSON.stringify(first));
  assert.ok(!first.some((o) => /Black Cat|Iron Man/.test(o)), JSON.stringify(first));
});

test("2 seats, 07 Force Fields: without it, Black Cat may defend p1", () => {
  const t = twoSeats({ form: "hero" });
  t.inPlay(BLACK_CAT);
  stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
  let first = null;
  villainPhaseAll(t, (x) => {
    if (promptKind(x) === "declareDefender" && first === null) first = x.options();
    return undefined;
  });
  assert.ok(first.some((o) => /Black Cat/.test(o)), JSON.stringify(first));
});

/** With two seats: p1 and p2 end their turns, then the villain phase runs to the next round. */
function villainPhaseAll(t, pick) {
  const round = t.state.round;
  t.endTurn();
  t.as("p2").endTurn();
  drive(t, pick, (x) => x.state.round > round);
}
