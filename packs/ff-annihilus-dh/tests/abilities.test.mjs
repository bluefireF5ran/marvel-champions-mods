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

// One test (or more) per scripted ability, against the printed text, in the Annihilus scenario itself (standard:
// Annihilus II-IV; the Cosmic Control Rod starts attached, Cosmic Control and The Omega Room enter play at setup).
// Run with `node --test "packs/ff-annihilus-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: THW 1, ATK 2, 10 hit points). Filler: Hydra Mercenary (01101, a minion with
// 1 boost icon); other base cards are named where used.

const SCENARIO = "ff-annihilus-dh-annihilus";
const FILLER = "01101";
const start = (opts = {}) => abilityTest(pack, { scenario: SCENARIO, ...opts });
const promptKind = (t) => t.prompt?.prompt.kind;
const deck = (t) => t.state.encounterDecks.e1.deck;
const discarded = (t) => t.state.encounterDecks.e1.discard;
const rod = (t) => t.instancesOf("07")[0];
const cosmicControl = (t) => t.instancesOf("08")[0];
const inst = (t, id) => t.state.instances[id];
const stageIndex = (t) => t.state.villains[0].stageIndex;
const dealtTo = (t, seat = t.player) => t.state.players.find((p) => p.playerId === seat).dealtEncounter;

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

const setStage = (t, idx) =>
  t.update((s) => ({ ...s, villains: s.villains.map((v) => ({ ...v, stageIndex: idx, lastStageIndex: Math.max(v.lastStageIndex, idx) })) }));
/** Expert mode by surgery: the difficulty and the last villain stage (V); setup itself stays Standard's. */
const setExpert = (t) =>
  t.update((s) => ({
    ...s,
    scenarioRules: { ...s.scenarioRules, difficulty: "expert" },
    villains: s.villains.map((v) => ({ ...v, lastStageIndex: 4 })),
  }));

/** Breaks the Rod: Spider-Man's basic attack (2 damage) is placed on it and sets it aside. */
function breakRod(t) {
  t.basicAttack(t.identity, t.villain);
  drive(t);
  t.setExhausted(t.identity, false);
}

/** Moves an encounter card from the deck to the villain as an attachment, by surgery. */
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

// ===========================================================================================================
// Setup: 06a Insectoid Ambush! 1A, 01 Annihilus II When Revealed, 08 Cosmic Control Special
// ===========================================================================================================

test("06a Setup: Annihilus II with the Rod attached; II's When Revealed dealt 1 damage to the identity; no Eradica outside a campaign", () => {
  const t = start();
  assert.equal(stageIndex(t), 1, "Standard starts at stage II (booklet Q&A)");
  assert.equal(t.hostOf(rod(t)), t.villain);
  assert.equal(t.zoneKind(cosmicControl(t)), "villainArea");
  assert.equal(t.zoneKind(t.instancesOf("23")[0]), "villainArea");
  assert.equal(t.damage(t.identity), 1, "Deal 1 damage to each friendly character");
  assert.equal(t.zoneKind(t.instancesOf("14")[0]), "encounterDeck", "Eradica is a campaign-only setup step");
  assert.equal(dealtTo(t).length, 0, "the Special: Rod already attached, but nobody is in hero form");
});

// ===========================================================================================================
// 07 Cosmic Control Rod
// ===========================================================================================================

test("07 Forced Interrupt: damage to Annihilus is placed on the Rod; at 2 damage the Rod is set aside, out of play", () => {
  const t = start();
  const r = rod(t);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 0, "Annihilus took none of it");
  assert.notEqual(t.hostOf(r), t.villain, "the Rod left Annihilus");
  assert.ok(t.state.encounterSetAside.includes(r), "set aside");
  assert.equal(inst(t, r).damage, 0, "its damage left with it");
  t.setExhausted(t.identity, false);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 2, "with the Rod gone, Annihilus takes the damage");
});

test("07 Attached enemy gains stalwart: Mockingbird cannot stun Annihilus while he has the Rod, and can once it is set aside", () => {
  const t = start();
  t.giveResources(3);
  t.play(t.hand("01083"));
  drive(t, (x) => (x.options().includes("Mockingbird") ? "Mockingbird" : undefined));
  assert.equal(t.statuses(t.villain).stunned ?? 0, 0, "stalwart");
  const u = start();
  breakRod(u);
  u.giveResources(3);
  u.play(u.hand("01083"));
  drive(u, (x) => (x.options().includes("Mockingbird") ? "Mockingbird" : undefined));
  assert.equal(u.statuses(u.villain).stunned, 1);
});

// ===========================================================================================================
// 08 Cosmic Control "Special" (through Desperate Regeneration, 20)
// ===========================================================================================================

test("08 Special: with the Rod set aside, it is summoned and attached to Annihilus", () => {
  const t = start();
  breakRod(t);
  t.setDamage(t.villain, 6);
  const [, dr] = stack(t, FILLER, "20", FILLER);
  t.endTurn();
  drive(t, undefined, (x) => x.state.round > 1);
  assert.ok(discarded(t).includes(dr) || t.zoneKind(dr) !== "encounterDeck");
  assert.equal(t.hostOf(rod(t)), t.villain, "summoned back from the set-aside area");
});

/** Ends the turn and resolves the villain phase (to the next round), answering prompts with `pick`. */
function villainPhase(t, pick) {
  const round = t.state.round;
  t.endTurn();
  drive(t, pick, (x) => x.state.round > round);
}

test("08 Special + 21 Muster Forces: the Rod on Annihilus, a hero-form player is dealt a card; then 1 threat per facedown encounter card", () => {
  const t = start({ form: "hero" });
  const [, mf, next] = stack(t, FILLER, "21", FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  assert.ok(discarded(t).includes(mf));
  assert.notEqual(t.zoneKind(next), "encounterDeck", "the Special dealt the next card");
  // Acceleration X = 3 (stage II of II-IV) + 1 threat for the one facedown card dealt by the Special.
  assert.equal(t.threat(t.mainScheme) - before, 3 + 1);
});

test("08 Special: a player in alter-ego form is not dealt a card", () => {
  const t = start({ form: "alterEgo" });
  const [, mf, next] = stack(t, FILLER, "21", FILLER, FILLER);
  villainPhase(t);
  assert.ok(discarded(t).includes(mf));
  assert.equal(t.zoneKind(next), "encounterDeck", "no card dealt");
});

// ===========================================================================================================
// 01 Annihilus: II When Defeated, III When Revealed + Forced Response, IV When Revealed, V
// ===========================================================================================================

test("01 II When Defeated deals each player a facedown card; III When Revealed resolves the Special (the Rod comes back)", () => {
  const t = start({ players: [{}] });
  breakRod(t);
  t.setDamage(t.villain, 15); // 8[per_hero] with 2 players
  const before1 = dealtTo(t).length;
  const before2 = dealtTo(t, "p2").length;
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(stageIndex(t), 2, "stage III");
  assert.equal(dealtTo(t).length, before1 + 1);
  assert.equal(dealtTo(t, "p2").length, before2 + 1);
  assert.equal(t.hostOf(rod(t)), t.villain, "III's Special summoned the Rod");
});

test("01 IV When Revealed resolves the Special; V's When Revealed too (Rod summoned each time it is gone)", () => {
  const t = start();
  setStage(t, 2);
  breakRod(t);
  t.setDamage(t.villain, 10);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(stageIndex(t), 3, "stage IV");
  assert.equal(t.hostOf(rod(t)), t.villain);
  const u = start();
  setExpert(u);
  setStage(u, 3);
  breakRod(u);
  u.setDamage(u.villain, 13);
  u.basicAttack(u.identity, u.villain);
  drive(u, (x) => (x.options().some((o) => /threat/i.test(o)) ? x.options().find((o) => /threat/i.test(o)) : undefined));
  assert.equal(stageIndex(u), 4, "stage V (expert)");
  assert.equal(u.hostOf(rod(u)), u.villain);
});

test("01 III Forced Response: after Annihilus damages a hero, he heals that amount", () => {
  const t = start({ form: "hero" });
  setStage(t, 2);
  breakRod(t);
  t.setDamage(t.villain, 5);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  const taken = t.damage(t.identity) - 1;
  assert.ok(taken >= 1, "the hero took damage");
  assert.equal(t.damage(t.villain), 5 - taken, "healed by that amount");
});

test("01 III Forced Response: stage II does not heal", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  t.setDamage(t.villain, 5);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(t.damage(t.identity) > 1);
  assert.equal(t.damage(t.villain), 5);
});

test("01 I Forced Interrupt: when the player phase begins with the Rod on Annihilus, 2[per_hero] threat on the main scheme", () => {
  const t = start();
  setExpert(t);
  setStage(t, 0);
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  // Expert stage I: X = 5 (the hero-form player is attacked, no scheme), then 2[per_hero] as the next player phase begins.
  assert.equal(t.threat(t.mainScheme) - before, 5 + 2);
});

test("01 I Forced Interrupt: no Rod on Annihilus, no threat", () => {
  const t = start();
  setExpert(t);
  setStage(t, 0);
  breakRod(t);
  stack(t, FILLER, FILLER, FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 5);
});

test("01 V Forced Response: after you damage Annihilus, choose: 1 threat on the main scheme or take 2 damage", () => {
  const t = start();
  setExpert(t);
  setStage(t, 4);
  breakRod(t);
  // breakRod's attack was absorbed by the Rod: no choice yet.
  assert.equal(t.threat(t.mainScheme), 0);
  t.basicAttack(t.identity, t.villain);
  drive(t, (x) => (x.options().some((o) => /threat/i.test(o)) ? x.options().find((o) => /threat/i.test(o)) : undefined));
  assert.equal(t.threat(t.mainScheme), 1);
  const dmg = t.damage(t.identity);
  t.setExhausted(t.identity, false);
  t.basicAttack(t.identity, t.villain);
  drive(t, (x) => (x.options().some((o) => /Take 2/i.test(o)) ? x.options().find((o) => /Take 2/i.test(o)) : undefined));
  assert.equal(t.damage(t.identity), dmg + 2);
  assert.equal(t.threat(t.mainScheme), 1);
});

// ===========================================================================================================
// 06b Insectoid Ambush! 1B
// ===========================================================================================================

test("06b acceleration X: 3 at stage II in Standard (II-IV), 1 at stage IV; Expert 5 at stage I", () => {
  for (const [expert, idx, x] of [[false, 1, 3], [false, 3, 1], [true, 0, 5], [true, 4, 1]]) {
    const t = start({ form: "hero" });
    if (expert) setExpert(t);
    setStage(t, idx);
    breakRod(t); // no Rod: stage I's interrupt places nothing
    stack(t, FILLER, FILLER, FILLER);
    const before = t.threat(t.mainScheme);
    villainPhase(t);
    assert.equal(t.threat(t.mainScheme) - before, x, `expert=${expert} stage index ${idx}`);
  }
});

test("06b Hero Interrupt: a basic thwart of the main scheme may use ATK (2) instead of THW (1)", () => {
  const t = start({ form: "hero" });
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t, (x) => (x.options().some((o) => /06b|Insectoid|ATK/i.test(o)) ? x.options().find((o) => /06b|Insectoid|ATK/i.test(o)) : undefined));
  assert.equal(t.threat(t.mainScheme), 3);
});

test("06b Hero Interrupt is optional: declined, the thwart uses THW", () => {
  const t = start({ form: "hero" });
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t, () => null);
  assert.equal(t.threat(t.mainScheme), 4);
});

const pickOpt = (re) => (x) => (x.options().some((o) => re.test(o)) ? x.options().find((o) => re.test(o)) : undefined);
const playMockingbird = (t) => {
  t.giveResources(3);
  t.play(t.hand("01083"));
  drive(t, pickOpt(/^Mockingbird$/));
};

// ===========================================================================================================
// 09 Evolved Carapace
// ===========================================================================================================

test("09 Evolved Carapace: +8 hit points (stage II, 8 + 8): 8 damage + 2 does not defeat him", () => {
  const t = start();
  attachToVillain(t, "09");
  breakRod(t);
  t.setDamage(t.villain, 8);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(stageIndex(t), 1);
  assert.equal(t.damage(t.villain), 10);
});

test("09 Evolved Carapace: steady (one stun card does not stun him, no response); the second stuns him and the Hero Response discards it", () => {
  const t = start();
  const carapace = attachToVillain(t, "09");
  breakRod(t);
  playMockingbird(t);
  assert.equal(t.statuses(t.villain).stunned, 1);
  assert.equal(t.hostOf(carapace), t.villain, "not stunned yet: no response");
  const u = start();
  const c2 = attachToVillain(u, "09");
  breakRod(u);
  u.setStatus(u.villain, "stunned", 1);
  u.giveResources(3);
  u.play(u.hand("01083"));
  drive(u, (x) => (x.options().includes("Mockingbird") ? "Mockingbird" : x.options().find((o) => /Evolved Carapace/.test(o))));
  assert.notEqual(u.hostOf(c2), u.villain, "discarded");
  assert.ok(u.statuses(u.villain).stunned >= 1, "stunned (steady gone with the Carapace, he keeps one card)");
});

// ===========================================================================================================
// 10 Evolved Cognition
// ===========================================================================================================

test("10 Evolved Cognition Forced Response: after Annihilus schemes, the Special (the Rod is summoned back)", () => {
  const t = start();
  attachToVillain(t, "10");
  breakRod(t);
  t.setForm("alterEgo");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(rod(t)), t.villain);
});

test("10 Evolved Cognition: an attack (no scheme) does not trigger it", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "10");
  breakRod(t);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.notEqual(t.hostOf(rod(t)), t.villain);
});

/** Plays Swinging Web Kick (01005: 8 damage, an attack) on the villain, answering prompts with `pick`. */
function webKick(t, pick) {
  t.giveResources(3);
  t.play(t.hand("01005"));
  drive(t, (x) => (x.prompt.options.some((o) => o.optionId === t.villain) && promptKind(x) !== "chooseTriggers" ? x.villain : pick?.(x)));
}

test("10 Evolved Cognition Hero Response: after Annihilus takes 5 or more damage from an attack, discard it", () => {
  const t = start();
  setStage(t, 3); // stage IV, 14 hit points: 8 damage does not defeat him
  const cog = attachToVillain(t, "10");
  breakRod(t);
  webKick(t, pickOpt(/Evolved Cognition/));
  assert.equal(t.damage(t.villain), 8);
  assert.notEqual(t.hostOf(cog), t.villain);
});

test("10 Evolved Cognition Hero Response: 2 damage is not enough; and while the Rod is attached he takes none", () => {
  const t = start();
  const cog = attachToVillain(t, "10");
  breakRod(t);
  t.basicAttack(t.identity, t.villain);
  drive(t, pickOpt(/Evolved Cognition/));
  assert.equal(t.hostOf(cog), t.villain);
  const u = start();
  const c2 = attachToVillain(u, "10");
  webKick(u, pickOpt(/Evolved Cognition/));
  assert.equal(u.damage(u.villain), 0, "placed on the Rod");
  assert.equal(u.hostOf(c2), u.villain);
});

// ===========================================================================================================
// 11 Admiral Salo, 15 Ravenous (stats equal to the stage), 12 Blastaar, 13 Curr, 14 Eradica, 16 Seeker
// ===========================================================================================================

test("11 Admiral Salo: hit points equal to Annihilus' stage number (2 at stage II: 2 damage defeats him, 1 does not)", () => {
  const t = start();
  const salo = t.encounterInPlay("11");
  t.setDamage(salo, 1);
  assert.equal(t.zoneKind(salo), "playArea");
  t.basicAttack(t.identity, salo);
  drive(t);
  assert.notEqual(t.zoneKind(salo), "playArea", "defeated");
  const u = start();
  setStage(u, 3);
  const s2 = u.encounterInPlay("11");
  u.basicAttack(u.identity, s2);
  drive(u);
  assert.equal(u.zoneKind(s2), "playArea", "4 hit points at stage IV");
  assert.equal(u.damage(s2), 2);
});

test("15 Ravenous: ATK equal to Annihilus' stage number (2 at stage II, 4 at stage IV)", () => {
  for (const [idx, atk] of [[1, 2], [3, 4]]) {
    const t = start({ form: "hero" });
    setStage(t, idx);
    breakRod(t);
    const rav = t.encounterInPlay("15");
    const before = t.damage(t.identity);
    stack(t, FILLER, FILLER, FILLER, FILLER, FILLER);
    // Annihilus is stunned so only Ravenous attacks; its boost card: none for a minion.
    t.setStatus(t.villain, "stunned", 1);
    villainPhase(t);
    assert.equal(t.damage(t.identity) - before, atk, `stage index ${idx}`);
    void rav;
  }
});

test("15 Ravenous / 16 Seeker When Revealed: summon a Curr and put it into play engaged with you (no incite: not revealed)", () => {
  for (const code of ["15", "16"]) {
    const t = start();
    breakRod(t);
    t.setForm("alterEgo");
    t.setStatus(t.villain, "confused", 1); // no scheme activation
    const [card] = stack(t, code, FILLER, FILLER); // confused: no activation, so no boost card is dealt
    const before = t.threat(t.mainScheme);
    villainPhase(t);
    assert.equal(t.zoneKind(card), "playArea");
    const currs = t.instancesOf("13").filter((id) => t.zoneKind(id) === "playArea");
    assert.equal(currs.length, 1, `${code}: one Curr engaged`);
    assert.equal(inst(t, currs[0]).engagedWith, t.player);
    assert.equal(t.threat(t.mainScheme) - before, 3, "acceleration only: put into play, so no incite 1");
  }
});

test("16 Seeker cannot be defeated while a Curr is in play; with none it is", () => {
  const t = start();
  const seeker = t.encounterInPlay("16");
  t.encounterInPlay("13");
  t.setDamage(seeker, 3);
  t.basicAttack(t.identity, seeker);
  drive(t);
  assert.equal(t.zoneKind(seeker), "playArea");
  const u = start();
  const s2 = u.encounterInPlay("16");
  u.setDamage(s2, 3);
  u.basicAttack(u.identity, s2);
  drive(u);
  assert.notEqual(u.zoneKind(s2), "playArea");
});

test("12 Blastaar Forced Response: after he enters play he summons the Rod (from Annihilus); 08's Special takes it back", () => {
  const t = start({ form: "alterEgo" });
  const [, blastaar] = stack(t, FILLER, "12", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.zoneKind(blastaar), "playArea");
  assert.equal(t.hostOf(rod(t)), blastaar, "the Rod moved to Blastaar");
  // Muster Forces' boost (the Special) on Annihilus' next activation brings it back.
  const [mf] = stack(t, "21", FILLER, FILLER, FILLER);
  t.setStatus(blastaar, "stunned", 1);
  villainPhase(t);
  assert.ok(discarded(t).includes(mf));
  assert.equal(t.hostOf(rod(t)), t.villain, "summoned back");
});

test("12 Blastaar / 14 Eradica / 29 Takin' & Breakin' boosts: reveal this card", () => {
  for (const code of ["12", "14", "29"]) {
    const t = start({ form: "hero" });
    const [card] = stack(t, code, FILLER, FILLER, FILLER);
    villainPhase(t);
    assert.notEqual(t.zoneKind(card), "encounterDeck");
    assert.ok(!discarded(t).includes(card), `${code} revealed into play, not discarded`);
  }
});

test("13 Curr boost: give Annihilus a tough status card", () => {
  const t = start({ form: "hero" });
  const [curr] = stack(t, "13", FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(discarded(t).includes(curr));
  assert.equal(t.statuses(t.villain).tough, 1);
});

test("14 Eradica When Defeated: the Special (the Rod comes back)", () => {
  const t = start();
  breakRod(t);
  const eradica = t.encounterInPlay("14");
  t.setDamage(eradica, 2);
  t.basicAttack(t.identity, eradica);
  drive(t);
  assert.notEqual(t.zoneKind(eradica), "playArea");
  assert.equal(t.hostOf(rod(t)), t.villain);
});

// ===========================================================================================================
// 17 Evolved Blasting, 18 Evolved Tactics, 19 Self-Preservation (side schemes)
// ===========================================================================================================

test("17 Evolved Blasting: with the Rod on Annihilus his attacks gain piercing (the hero's tough card is discarded, the damage dealt)", () => {
  const t = start({ form: "hero" });
  t.encounterInPlay("17");
  t.setStatus(t.identity, "tough", 1);
  const before = t.damage(t.identity);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.damage(t.identity) - before, 3, "ATK 1 + 1 (the Rod) + 1 boost icon");
});

test("17 Evolved Blasting: with the Rod set aside, no piercing (the tough card prevents the damage)", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  t.encounterInPlay("17");
  t.setStatus(t.identity, "tough", 1);
  const before = t.damage(t.identity);
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.identity) - before, 0);
});

test("17 / 18 boost: the card gains boost icons equal to the stage (2 at stage II, 4 at stage IV)", () => {
  for (const [code, idx, icons] of [["17", 1, 2], ["18", 3, 4]]) {
    const t = start({ form: "hero" });
    setStage(t, idx);
    breakRod(t);
    const atk = idx === 1 ? 1 : 2;
    const before = t.damage(t.identity);
    stack(t, code, FILLER, FILLER);
    villainPhase(t);
    assert.equal(t.damage(t.identity) - before, atk + icons, `${code} at stage index ${idx}`);
  }
});

test("18 Evolved Tactics: +1 SCH while the Rod is on Annihilus; not once it is set aside", () => {
  for (const [rodOn, sch] of [[true, 3], [false, 2]]) {
    const t = start();
    if (!rodOn) breakRod(t);
    t.setForm("alterEgo");
    t.encounterInPlay("18");
    stack(t, FILLER, FILLER, FILLER);
    const before = t.threat(t.mainScheme);
    villainPhase(t);
    // Acceleration 3 + SCH + 1 boost icon.
    assert.equal(t.threat(t.mainScheme) - before, 3 + sch + 1, `rod on: ${rodOn}`);
  }
});

test("18 Evolved Tactics When Revealed: X[per_hero] additional threat, X the stage (1 + 2 at stage II)", () => {
  const t = start({ form: "hero" });
  const [, tactics] = stack(t, FILLER, "18", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.threat(tactics), 1 + 2);
});

test("19 Self-Preservation When Revealed: the Special (the Rod comes back)", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  const [, sp] = stack(t, FILLER, "19", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.zoneKind(sp), "villainArea");
  assert.equal(t.hostOf(rod(t)), t.villain);
});

test("19 Self-Preservation When Defeated: the Special", () => {
  const t = start();
  breakRod(t);
  const sp = t.encounterInPlay("19", 1);
  t.basicThwart(t.identity, sp);
  drive(t, () => null);
  assert.notEqual(t.zoneKind(sp), "villainArea");
  assert.equal(t.hostOf(rod(t)), t.villain);
});

// ===========================================================================================================
// 20 Desperate Regeneration, 22 Opposing Force (treacheries)
// ===========================================================================================================

test("20 Desperate Regeneration: heal X (2 at stage II); 2 or less healed: the Special", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  t.setDamage(t.villain, 5);
  // Stunned (the Rod is set aside, so no stalwart): no boost card, the top card is the one dealt.
  stack(t, "20", FILLER, FILLER);
  t.setStatus(t.villain, "stunned", 1);
  villainPhase(t);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.hostOf(rod(t)), t.villain);
});

test("20 Desperate Regeneration: 4 healed at stage IV: no Special", () => {
  const t = start({ form: "hero" });
  setStage(t, 3);
  breakRod(t);
  t.setDamage(t.villain, 6);
  t.setStatus(t.villain, "stunned", 1);
  stack(t, "20", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.damage(t.villain), 2);
  assert.notEqual(t.hostOf(rod(t)), t.villain);
});

test("22 Opposing Force: choose X = 2 times (stage II), the same option allowed: 2 indirect damage twice", () => {
  const t = start({ form: "hero" });
  // The Rod's stalwart keeps Annihilus from being stunned: the top card is his boost card, Opposing Force the next.
  stack(t, FILLER, "22", FILLER);
  const dmg = t.damage(t.identity);
  const threat = t.threat(t.mainScheme);
  villainPhase(t, pickOpt(/indirect/i));
  assert.equal(t.damage(t.identity) - dmg, 3 + 2 * 2, "his attack (ATK 1 + the Rod's 1 + 1 boost icon), then 2 indirect twice");
  assert.equal(t.threat(t.mainScheme) - threat, 3, "acceleration only");
});

test("22 Opposing Force: at stage IV, 4 choices: threat four times (+4 threat)", () => {
  const t = start({ form: "hero" });
  setStage(t, 3);
  stack(t, FILLER, "22", FILLER);
  const threat = t.threat(t.mainScheme);
  villainPhase(t, pickOpt(/Place 1/i));
  assert.equal(t.threat(t.mainScheme) - threat, 1 + 4, "acceleration 1 at stage IV, + 4");
});

// ===========================================================================================================
// 23 The Omega Room
// ===========================================================================================================

/** Deals an encounter card from the deck to the player, facedown, by surgery. */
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

test("23 The Omega Room Interrupt: give a facedown encounter card in front of you to Annihilus as a boost card", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  const card = dealByHand(t, FILLER);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  villainPhase(t, (x) => {
    if (x.options().includes("The Omega Room")) return "The Omega Room";
    if (x.prompt.prompt.slot === "omega") return x.prompt.options.map((o) => o.optionId);
    return undefined;
  });
  assert.equal(t.damage(t.identity) - before, 1 + 1 + 1, "ATK 1 + the activation's boost card + the given one");
  assert.ok(discarded(t).includes(card), "used as a boost card, never revealed");
});

test("23 The Omega Room is optional: declined, the card stays dealt and is revealed", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  const card = dealByHand(t, FILLER);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  const before = t.damage(t.identity);
  // Only the Omega Room trigger is declined (the attack's trigger window then asks for its remaining choice).
  villainPhase(t, (x) => (x.options().includes("The Omega Room") ? x.options().find((o) => o !== "The Omega Room") : undefined));
  assert.equal(t.damage(t.identity) - before, 2);
  assert.equal(t.zoneKind(card), "playArea", "revealed (a Hydra Mercenary minion)");
});

test("23 The Omega Room: not offered with no facedown encounter card in front of you (owner ruling 2026-12-05)", () => {
  const t = start({ form: "hero" });
  breakRod(t);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  let offered = false;
  villainPhase(t, (x) => {
    if (x.options().includes("The Omega Room")) offered = true;
    return undefined;
  });
  assert.equal(offered, false);
});

// ===========================================================================================================
// Baxter Building modular set: 24 Stolen Displacer Unit, 25 Stolen Proto Spectrolyzer, 26 Stolen Unstable Molecules
// ===========================================================================================================

/** Moves the whole encounter deck to its discard pile (by surgery): the next card needed reshuffles it. */
const emptyEncounterDeck = (t) =>
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([k, pile]) => [k, { ...pile, discard: [...pile.discard, ...pile.deck], deck: [] }]),
    ),
  }));

test("24 Stolen Displacer Unit Forced Response: after Annihilus activates, discard X = attachments in play (2: the Rod and the Unit)", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "24");
  const [boost, d1, d2, dealt] = stack(t, FILLER, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(discarded(t).includes(boost));
  assert.ok(discarded(t).includes(d1) && discarded(t).includes(d2), "2 discarded");
  assert.equal(t.zoneKind(dealt), "playArea", "the next card was the one dealt (and revealed)");
});

test("24 Stolen Displacer Unit: with the Rod set aside, X = 1", () => {
  const t = start({ form: "hero" });
  attachToVillain(t, "24");
  breakRod(t);
  const [, d1, dealt] = stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t);
  assert.ok(discarded(t).includes(d1));
  assert.equal(t.zoneKind(dealt), "playArea");
});

test("24 Stolen Displacer Unit Interrupt: when an acceleration token is placed on the main scheme, discard it (optional)", () => {
  for (const take of [true, false]) {
    const t = start({ form: "hero" });
    const unit = attachToVillain(t, "24");
    breakRod(t);
    t.setStatus(t.villain, "stunned", 1); // no boost card: the reshuffle comes when the encounter card is dealt
    emptyEncounterDeck(t);
    let offered = false;
    villainPhase(t, (x) => {
      if (!x.options().includes("Stolen Displacer Unit")) return undefined;
      offered = true;
      return take ? "Stolen Displacer Unit" : x.options().find((o) => o !== "Stolen Displacer Unit") ?? null;
    });
    assert.ok(offered, "offered at the acceleration token");
    if (take) assert.equal(t.zoneKind(unit), "encounterDiscard");
    else assert.equal(t.hostOf(unit), t.villain);
  }
});

test("25 Stolen Proto Spectrolyzer Hero Interrupt: 4 or more damage from one attack: discard it instead (no damage)", () => {
  const t = start();
  setStage(t, 3);
  const spec = attachToVillain(t, "25");
  breakRod(t);
  webKick(t, pickOpt(/Stolen Proto Spectrolyzer/));
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.zoneKind(spec), "encounterDiscard");
});

test("25 Stolen Proto Spectrolyzer: optional (declined, 8 damage), and not offered for 2 damage", () => {
  const t = start();
  setStage(t, 3);
  const spec = attachToVillain(t, "25");
  breakRod(t);
  let offered = false;
  t.basicAttack(t.identity, t.villain);
  drive(t, (x) => {
    if (x.options().includes("Stolen Proto Spectrolyzer")) offered = true;
    return undefined;
  });
  assert.equal(offered, false);
  assert.equal(t.damage(t.villain), 2);
  webKick(t);
  assert.equal(t.damage(t.villain), 2 + 8);
  assert.equal(t.hostOf(spec), t.villain);
});

test("26 Stolen Unstable Molecules: revealed, it attaches to the enemy with the highest SCH (Annihilus); -2 damage from each attack", () => {
  const t = start({ form: "hero" });
  setStage(t, 3);
  breakRod(t);
  t.setDamage(t.villain, 0);
  const [, mol] = stack(t, FILLER, "26", FILLER, FILLER);
  villainPhase(t);
  assert.equal(t.hostOf(mol), t.villain);
  webKick(t);
  assert.equal(t.damage(t.villain), 6, "8 - 2");
  t.setExhausted(t.identity, false);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 6, "2 - 2");
});

test("25 Stolen Proto Spectrolyzer Forced Interrupt: the villain activates: it is given 1 more boost card, and the facedown card with the fewest icons goes", () => {
  // The interrupt comes before the activation deals its own boost card, so at that point the villain holds only the card
  // the Spectrolyzer gave (the SDK's own example for this card, game #1216): that card is discarded unturned, and the
  // attack keeps the next card as its own boost card. Annihilus I attacks for 1.
  for (const [order, expected] of [[["15", "16"], 1 + 2], [["16", "15"], 1 + 3]]) {
    const t = start({ form: "hero" });
    const spec = attachToVillain(t, "25");
    breakRod(t);
    const [given, own] = stack(t, ...order, FILLER, FILLER, FILLER);
    const hp = t.damage(t.identity);
    villainPhase(t);
    assert.equal(t.damage(t.identity) - hp, expected, `${order}: ATK 1 + the own boost card's icons`);
    assert.equal(t.zoneKind(given), "encounterDiscard", "the given card is discarded");
    assert.equal(t.zoneKind(own), "encounterDiscard", "the own boost card, flipped and discarded");
    assert.equal(t.hostOf(spec), t.villain, "the Spectrolyzer stays");
  }
});

test("26 Stolen Unstable Molecules Hero Action: your hero is given a tough, then a stunned and a confused status card; it is discarded", () => {
  const t = start({ form: "hero" });
  const mol = attachToVillain(t, "26");
  assert.ok(t.canUse(mol, "26.hero-action"));
  t.useAbility(mol, "26.hero-action");
  drive(t);
  const s = t.statuses(t.identity);
  assert.deepEqual([s.tough, s.stunned, s.confused], [1, 1, 1]);
  assert.equal(t.zoneKind(mol), "encounterDiscard");
});

test("26 Stolen Unstable Molecules Hero Action: not while your hero cannot take all three (already tough), not in alter-ego form", () => {
  const t = start({ form: "hero" });
  const mol = attachToVillain(t, "26");
  t.setStatus(t.identity, "tough", 1);
  assert.equal(t.canUse(mol, "26.hero-action"), false, "already tough");
  t.setStatus(t.identity, "tough", 0);
  t.setForm("alterEgo");
  assert.equal(t.canUse(mol, "26.hero-action"), false, "alter-ego form");
});

// ===========================================================================================================
// 27 Compromised Baxter Building, 28 Hacked Security Drone, 29 Takin' & Breakin'
// ===========================================================================================================

test("27 Compromised Baxter Building: an attachment revealed: 1 threat on the main scheme", () => {
  const t = start({ form: "hero" });
  const env = t.encounterInPlay("27");
  const [, carapace] = stack(t, FILLER, "09", FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t, pickOpt(/^Place 1 threat/));
  assert.equal(t.hostOf(carapace), t.villain);
  assert.equal(t.threat(t.mainScheme) - before, 3 + 1, "acceleration 3 + 1");
  assert.equal(t.zoneKind(env), "villainArea");
});

test("27 Compromised Baxter Building: or 3 threat and discard it; a non-attachment revealed does nothing", () => {
  const t = start({ form: "hero" });
  const env = t.encounterInPlay("27");
  stack(t, FILLER, "09", FILLER);
  const before = t.threat(t.mainScheme);
  villainPhase(t, pickOpt(/^Place 3 threat/));
  assert.equal(t.threat(t.mainScheme) - before, 3 + 3);
  assert.equal(t.zoneKind(env), "encounterDiscard");
  const u = start({ form: "hero" });
  u.encounterInPlay("27");
  stack(u, FILLER, FILLER, FILLER);
  const b = u.threat(u.mainScheme);
  villainPhase(u);
  assert.equal(u.threat(u.mainScheme) - b, 3);
});

/** A pick that names these card types, in order, at the Drone's "name a card type" prompts. */
/** Fills the hand (Peter Parker's hand size, 6) so the end of the turn draws nothing, then stacks the deck's top. */
function deckTopUndrawn(t, ...codesTopFirst) {
  for (let i = 0; i < 6; i++) t.hand("01005");
  for (const code of [...codesTopFirst].reverse()) t.deckTop(code);
}

function nameTypes(...types) {
  let n = 0;
  const pick = (x) => (x.prompt.prompt.list === "cardType" ? types[n++] : undefined);
  pick.count = () => n;
  return pick;
}

test("28 Hacked Security Drone When Revealed: both named types discarded: it is put into play as your ally", () => {
  const t = start({ form: "alterEgo" });
  // Spider-Man's deck: from the top an ally (Mockingbird), an event (Swinging Web Kick) and two more cards.
  deckTopUndrawn(t, "01083", "01005", "01005", "01005");
  const [, drone] = stack(t, FILLER, "28", FILLER);
  const named = nameTypes("Ally", "Event");
  villainPhase(t, named);
  assert.equal(named.count(), 2, "two card types named");
  assert.equal(inst(t, drone).controllerId, t.player);
  assert.equal(t.counter(drone, "hacked"), 1);
  assert.ok(t.instancesOf("01083").some((id) => t.zoneKind(id) === "discard"), "the top 4 cards were discarded");
});

test("28 Hacked Security Drone: one type named twice never meets the check: it stays an enemy (owner ruling 2026-12-05)", () => {
  const t = start({ form: "alterEgo" });
  deckTopUndrawn(t, "01083", "01005", "01005", "01005");
  const [, drone] = stack(t, FILLER, "28", FILLER);
  const named = nameTypes("Event", "Event");
  villainPhase(t, named);
  assert.equal(named.count(), 2);
  assert.equal(inst(t, drone).controllerId, null);
  assert.equal(t.counter(drone, "hacked"), 0);
});

test("28 Hacked Security Drone: an ally that cannot defend; after it attacks it is discarded", () => {
  const t = start({ form: "alterEgo" });
  deckTopUndrawn(t, "01083", "01005", "01005", "01005");
  const [, drone] = stack(t, FILLER, "28", FILLER);
  villainPhase(t, nameTypes("Ally", "Event"));
  assert.equal(inst(t, drone).controllerId, t.player);
  // Cannot defend: hero form, Annihilus attacks, the Drone is not offered as a defender.
  t.setForm("hero");
  const [, guard] = stack(t, FILLER, FILLER, FILLER);
  const defenders = [];
  villainPhase(t, (x) => {
    if (promptKind(x) === "declareDefender") defenders.push(...x.options());
    return undefined;
  });
  assert.ok(defenders.length > 0);
  assert.ok(!defenders.includes("Hacked Security Drone"), defenders.join(", "));
  assert.equal(inst(t, drone).controllerId, t.player);
  // The Hydra Mercenary dealt this villain phase has guard: the Drone attacks it.
  t.basicAttack(drone, guard);
  drive(t);
  assert.equal(t.zoneKind(drone), "encounterDiscard");
});

test("28 Hacked Security Drone: a named type missing: it stays an enemy minion; after it attacks it is discarded", () => {
  const t = start({ form: "alterEgo" });
  deckTopUndrawn(t, "01005", "01005", "01005", "01005");
  const [, drone] = stack(t, FILLER, "28", FILLER);
  villainPhase(t, nameTypes("Ally", "Event"));
  assert.equal(inst(t, drone).controllerId, null);
  assert.equal(t.counter(drone, "hacked"), 0);
  assert.equal(t.zoneKind(drone), "playArea");
  t.setForm("hero");
  stack(t, FILLER, FILLER, FILLER);
  breakRod(t);
  t.setStatus(t.villain, "stunned", 1); // only the Drone attacks
  const dmg = t.damage(t.identity);
  villainPhase(t);
  assert.equal(t.damage(t.identity) - dmg, 4, "ATK 4, no boost card for a minion");
  assert.equal(t.zoneKind(drone), "encounterDiscard");
});

test("29 Takin' & Breakin' Forced Response: after step 1, discard until an attachment and reveal it", () => {
  const t = start({ form: "hero" });
  t.encounterInPlay("29");
  const [f1, f2, carapace] = stack(t, FILLER, FILLER, "09", FILLER, FILLER);
  villainPhase(t);
  assert.ok(discarded(t).includes(f1) && discarded(t).includes(f2));
  assert.equal(t.hostOf(carapace), t.villain, "revealed: attached to Annihilus");
});

test("29 Takin' & Breakin': out of play, no discard", () => {
  const t = start({ form: "hero" });
  const [boost, dealt, next] = stack(t, FILLER, FILLER, "09");
  villainPhase(t);
  assert.ok(discarded(t).includes(boost));
  assert.equal(t.zoneKind(dealt), "playArea");
  assert.equal(t.zoneKind(next), "encounterDeck");
});
