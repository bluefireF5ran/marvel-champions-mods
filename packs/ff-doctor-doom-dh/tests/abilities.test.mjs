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
// The pack this one requires (pack.json `requires.packs`), from the sibling folder packs/ff-campaign-cards-dh/, where
// mc-pack looks for it too: the Franklin Richards ally (its card 40) that Rescue Franklin! tucks.
const campaignCards = assemblePack(
  await loadPackSource(fileURLToPath(new URL("../../ff-campaign-cards-dh/", import.meta.url)), { importModule }),
);
const FRANKLIN = "x.ff-campaign-cards-dh.40";
// One test (or more) per scripted ability, against the printed text, in the Doctor Doom scenario itself (Standard:
// Doctor Doom I-II; 1A puts Leyline Network into play and builds the Portal deck). Run with
// `node --test "packs/ff-doctor-doom-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: THW 1, ATK 2, DEF 3, 10 hit points). Filler: Hydra Mercenary (01101, a Hydra
// minion with guard). Resources (one printed icon each): Spider-Tracer 01007 ([energy]), Alpha Flight Station 01015
// ([mental]), Webbed Up 01009 ([physical]) and Spider-Woman 01011 ([wild]). Black Cat (01002) is an ally. Swinging Web
// Kick (01005, cost 3) deals 8 damage, Uppercut (01054, cost 3) 5.

const SCENARIO = "ff-doctor-doom-dh-doctor-doom";
const FILLER = "01101";
const ENERGY = "01007";
const MENTAL = "01015";
const PHYSICAL = "01009";
const WILD = "01011";
const BLACK_CAT = "01002";
const WEB_KICK = "01005";
const UPPERCUT = "01054";
const LUNGING = "35010";
const PREFIX = "x.ff-doctor-doom-dh.";
const PORTALS = ["15", "16", "17", "18", "19", "20", "21", "22", "23"];
const TWO = { players: [{}] };

const start = (opts = {}) => abilityTest(pack, { scenario: SCENARIO, extraPacks: [campaignCards], ...opts });
const promptKind = (t) => t.prompt?.prompt.kind;
const deck = (t) => t.state.encounterDecks.e1.deck;
const discarded = (t) => t.state.encounterDecks.e1.discard;
const portalDeck = (t) => t.state.scenarioDecks.Portal.deck;
const codeOf = (t, id) => String(t.state.instances[id].cardId).replace(PREFIX, "");
const codes = (t, ids) => ids.map((id) => codeOf(t, id));
const inVillainArea = (t, code) => t.state.villainArea.filter((id) => codeOf(t, id) === code);
const msStage = (t) => t.state.mainScheme.stageIndex;
const stageName = (t) => {
  const card = t.state.cardPool[t.state.mainScheme.cardId];
  return card.stages[t.state.mainScheme.stageIndex].name;
};
const STAGE = {
  "Mystic Portals": 0,
  "Latverian Industriousness": 1,
  "Wakanda Infiltration": 2,
  "Go To Hell": 3,
  "Nuclear Launch": 4,
  "New York Villainy": 5,
  "Unleash Hydra": 6,
  "Space Invaders": 7,
  "Big House Breakout!": 8,
  "Limitless Arsenal": 9,
};
const boundSets = (t) => (t.state.setAsideModularSets ?? []).map((s) => s.encounterSetId.replace("ff-doctor-doom-dh-", ""));
const setAsideCodes = (t) => codes(t, t.state.encounterSetAside);
const removed = (t) => codes(t, t.state.removedFromGame);

/** Puts these cards on top of the encounter deck, the first listed on top. Returns their ids in the same order. */
function stack(t, ...cs) {
  const ids = [];
  for (const c of [...cs].reverse()) ids.unshift(t.encounterTop(c));
  return ids;
}

/** Answers prompts until none is left: `pick` names an option (null declines), else a default. */
function drive(t, pick = () => undefined, stop = () => false) {
  for (let i = 0; i < 200 && t.prompt && !stop(t) && !t.state.outcome; i++) {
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

/** Ends the turn(s) and resolves the villain phase (to the next round), answering prompts with `pick`. */
function villainPhase(t, pick) {
  const round = t.state.round;
  for (let i = 0; i < 4 && t.state.round === round && !t.state.outcome; i++) {
    if (t.activePlayer) t.as(t.activePlayer).endTurn();
    drive(t, pick, (x) => x.state.round > round);
  }
}

/** Puts this Portal environment on top of the Portal deck. */
function portalTop(t, code) {
  t.update((s) => {
    const d = s.scenarioDecks.Portal.deck;
    const id = d.find((x) => codeOf(t, x) === code);
    return { ...s, scenarioDecks: { ...s.scenarioDecks, Portal: { ...s.scenarioDecks.Portal, deck: [id, ...d.filter((x) => x !== id)] } } };
  });
}

/**
 * Takes a Portal environment out of the Portal deck and reveals it, by finishing the current stage: the main scheme
 * reaches its target threat in the villain phase (in alter-ego form the villain schemes), Leyline Network reveals the
 * Portal deck's top card. Returns the test.
 */
function revealPortal(t, code, pick) {
  portalTop(t, code);
  t.setThreat(t.mainScheme, 50);
  villainPhase(t, pick);
  return t;
}

/** Puts the main scheme at this named stage, side B, by surgery (its A side's When Revealed not resolved). */
function atStage(t, name, threat = 0) {
  t.update((s) => ({ ...s, mainScheme: { ...s.mainScheme, stageIndex: STAGE[name], faceupSide: "B", completed: false } }));
  t.setThreat(t.mainScheme, threat);
  return t;
}
/** Threat placed on the main scheme since event index `from` (its stage may have changed meanwhile). */
const placedOnMain = (t, from, source) =>
  t.events
    .slice(from)
    .filter((e) => e.type === "threatPlaced" && e.schemeInstanceId === t.mainScheme && (source === undefined || source(e)))
    .reduce((n, e) => n + e.amount, 0);

/** Sets the villain stage by surgery (0: I ... 3: IV), fully healed. */
const setStage = (t, idx) =>
  t.update((s) => ({ ...s, villains: s.villains.map((v) => ({ ...v, stageIndex: idx, lastStageIndex: Math.max(v.lastStageIndex, idx) })) }));

/** Moves an encounter card to the villain as an attachment, by surgery. */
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

/** Picks the first option naming `label` (a target), else the default. */
const prefer = (label) => (x) => {
  if (promptKind(x) === "declareDefender") return undefined;
  return x.options().find((o) => o.includes(label));
};
/** Plays an event from the hand (fresh resources pay for it) and answers its target prompt with `label`. */
function playAt(t, code, label = "Doctor Doom", pay = 3) {
  const card = t.hand(code);
  t.play(card, { pay: t.giveResources(pay) });
  drive(t, prefer(label));
  return card;
}

// ===========================================================================================================
// 05 Mystic Portals 1A/1B and Leyline Network
// ===========================================================================================================

test("05a Setup: Leyline Network in play, the nine Portal locations shuffled into the Portal deck, the rest set aside", () => {
  const t = start();
  assert.deepEqual(codes(t, t.state.villainArea), ["24"], "only Leyline Network is in play");
  assert.deepEqual(codes(t, portalDeck(t)).sort(), PORTALS);
  assert.ok(setAsideCodes(t).includes("25"), "Demoralized is set aside");
  assert.ok(!codes(t, deck(t)).some((c) => PORTALS.includes(c) || c === "24" || c === "25" || c === "34"));
  assert.deepEqual(boundSets(t).slice(0, 4), ["doombot-factory", "vibranium-heist", "possession", "nuclear-threat"]);
  // Four DH sets and one choice for each of the five other schemes (Limitless Arsenal's recommended choice is two sets).
  assert.equal(boundSets(t).length, 10);
  assert.equal(stageName(t), "Mystic Portals");
  assert.ok(t.instancesOf("50b").length === 0, "Vibranium-Infused Armor is only the other face of Vibranium Stores");
});

test("05a Setup: the Portal deck is shuffled (different seeds, different tops)", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 10; seed++) seen.add(codeOf(start({ seed }), portalDeck(start({ seed }))[0]));
  assert.ok(seen.size >= 2, `tops: ${[...seen]}`);
});

test("05b Forced Interrupt: a portal counter at each villain phase's end; the second completes 1B and Leyline reveals a Portal", () => {
  const t = start();
  stack(t, FILLER, FILLER, FILLER, FILLER);
  portalTop(t, "15");
  villainPhase(t);
  assert.equal(t.counter(t.mainScheme, "portal"), 1);
  assert.equal(stageName(t), "Mystic Portals");
  t.setThreat(t.mainScheme, 0);
  villainPhase(t);
  assert.equal(stageName(t), "Latverian Industriousness", "two counters complete the scheme; Latveria advances to its scheme");
  assert.equal(t.state.outcome ?? null, null, "completing a stage is no loss");
  assert.ok(inVillainArea(t, "15").length === 1, "Latveria revealed from the Portal deck");
  assert.equal(portalDeck(t).length, 8);
});

test("05b: reaching the target threat completes 1B too (no loss), and Leyline reveals the next Portal", () => {
  const t = start({ form: "alterEgo" });
  revealPortal(t, "22");
  assert.equal(stageName(t), "Big House Breakout!");
  assert.equal(t.state.outcome ?? null, null);
});

test("24 Leyline Network: 4 Portal environments in play lose the game; 3 do not", () => {
  const t = start();
  t.encounterInPlay("21");
  t.encounterInPlay("22");
  drive(t);
  assert.equal(t.state.outcome ?? null, null, "Leyline and two Portals");
  t.encounterInPlay("16");
  t.endTurn();
  drive(t);
  assert.equal(t.state.outcome?.result ?? t.state.outcome?.kind ?? t.state.outcome, "loss");
});

// ===========================================================================================================
// The nine Portal schemes (A: When Revealed; B) and their Portal environments
// ===========================================================================================================

/** A started game whose first stage was completed by threat, revealing this Portal (round 2, player phase). */
const afterPortal = (code, opts = {}) => revealPortal(start(opts), code);
/** Threat placed on the main scheme during one villain phase with these cards dealt (hero form: the villain attacks). */
function threatAfterDeal(t, ...cs) {
  // One filler per player first: the villain's attack against each player takes a boost card from the top.
  stack(t, ...t.players.map(() => FILLER), ...cs);
  const from = t.events.length;
  villainPhase(t);
  return placedOnMain(t, from);
}

test("15 Latveria When Revealed / 05c: advance to Latverian Industriousness; Doombot Multiplication revealed, the rest shuffled in", () => {
  const t = afterPortal("15");
  assert.equal(stageName(t), "Latverian Industriousness");
  assert.equal(inVillainArea(t, "35").length, 1, "Doombot Multiplication in play");
  assert.ok(!boundSets(t).includes("doombot-factory"));
  const all = [...deck(t), ...discarded(t)];
  assert.equal(codes(t, all).filter((c) => c === "36").length, 2, "Deadlines x2 shuffled in");
  assert.ok(codes(t, all).filter((c) => c === "37").length >= 1, "Doombots shuffled in");
});

test("05d Latverian Industriousness B: a Robot minion entering play places 1[per_hero] threat here; another minion none", () => {
  const robot = threatAfterDeal(atStage(start(TWO), "Latverian Industriousness"), "33", "37");
  const other = threatAfterDeal(atStage(start(TWO), "Latverian Industriousness"), FILLER, FILLER);
  assert.equal(robot - other, 2 * 2, "two Doombots, 1 per hero each with two heroes");
});

test("15 Latveria: Robot minions get +1 SCH (a Doombot schemes for 2)", () => {
  const scheme = (latveria) => {
    const t = start({ form: "alterEgo" });
    if (latveria) t.encounterInPlay("15");
    const bot = t.encounterInPlay("33");
    t.setStatus(t.villain, "stunned");
    t.setThreat(t.mainScheme, 0);
    stack(t, FILLER, FILLER, FILLER);
    villainPhase(t);
    return t.threat(t.mainScheme);
  };
  assert.equal(scheme(true) - scheme(false), 1);
});

test("16 Wakanda: Robot minions gain incite 1 (a revealed Doombot places 1 threat on the main scheme)", () => {
  const run = (wakanda) => {
    const t = start();
    if (wakanda) t.encounterInPlay("16");
    return threatAfterDeal(t, "33");
  };
  assert.equal(run(true) - run(false), 1);
});

test("16 Wakanda When Revealed / 05e: Wakanda Infiltration; the Vault revealed puts Vibranium Stores into play (49); the set shuffled in", () => {
  const t = afterPortal("16");
  assert.equal(stageName(t), "Wakanda Infiltration");
  assert.equal(inVillainArea(t, "49").length, 1);
  assert.equal(inVillainArea(t, "50a").length, 1);
  assert.equal(t.instancesOf("50b").length, 0, "the Armor face is not shuffled in");
  const all = codes(t, [...deck(t), ...discarded(t)]);
  assert.equal(all.filter((c) => c === "51").length, 3);
  assert.equal(all.filter((c) => c === "52").length, 2);
  assert.ok(!boundSets(t).includes("vibranium-heist"));
});

test("05f Wakanda Infiltration B When Completed: the Vault removed, Vibranium Stores flipped to the Armor on Doctor Doom", () => {
  const t = afterPortal("16");
  const vault = inVillainArea(t, "49")[0];
  revealPortal(t, "21");
  assert.equal(t.zoneKind(vault), "removedFromGame");
  assert.equal(inVillainArea(t, "50a").length, 0);
  const armor = t.state.instances[t.villain].attachments.filter((id) => codeOf(t, id) === "50b");
  assert.equal(armor.length, 1, "Vibranium-Infused Armor attached to the villain");
  assert.equal(stageName(t), "Space Invaders");
});

test("05f: with the Vault already gone, nothing flips", () => {
  const t = afterPortal("16");
  const vault = inVillainArea(t, "49")[0];
  t.update((s) => ({ ...s, villainArea: s.villainArea.filter((x) => x !== vault), removedFromGame: [...s.removedFromGame, vault] }));
  revealPortal(t, "21");
  assert.equal(inVillainArea(t, "50a").length, 1, "Vibranium Stores stays");
  assert.equal(t.instancesOf("50b").length, 0);
});

test("17 Hell When Revealed / 05g: Go To Hell; Rescue Franklin! revealed, the Possession set shuffled in", () => {
  const t = afterPortal("17");
  assert.equal(stageName(t), "Go To Hell");
  assert.equal(inVillainArea(t, "45").length, 1);
  const all = codes(t, [...deck(t), ...discarded(t)]);
  for (const c of ["46", "47", "48"]) assert.ok(all.includes(c), c);
});

test("05h Go To Hell B When Completed: Rescue Franklin! removed from the game, then Demoralized put into play", () => {
  const t = afterPortal("17");
  const franklin = inVillainArea(t, "45")[0];
  revealPortal(t, "21");
  assert.equal(t.zoneKind(franklin), "removedFromGame");
  assert.equal(inVillainArea(t, "25").length, 1, "Demoralized in play");
});

test("05h: Rescue Franklin! already defeated: Demoralized is still put into play", () => {
  const t = afterPortal("17");
  const franklin = inVillainArea(t, "45")[0];
  t.update((s) => ({ ...s, villainArea: s.villainArea.filter((x) => x !== franklin), victoryDisplay: [...s.victoryDisplay, franklin] }));
  revealPortal(t, "21");
  assert.equal(t.zoneKind(franklin), "victoryDisplay");
  assert.equal(inVillainArea(t, "25").length, 1);
});

test("17 Hell: Demon minions gain villainous (one more boost card when a Demon Enforcer attacks)", () => {
  const run = (hell) => {
    const t = start();
    if (hell) t.encounterInPlay("17");
    t.encounterInPlay("47");
    t.setStatus(t.villain, "stunned");
    stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
    villainPhase(t);
    return discarded(t).length;
  };
  assert.equal(run(true) - run(false), 1);
});

test("18 Nuclear Facility When Revealed / 05i: Nuclear Launch; the set shuffled in, then discard until a City or Disarm Code, revealed", () => {
  const t = start();
  portalTop(t, "18");
  t.setThreat(t.mainScheme, 50);
  const from = t.events.length;
  villainPhase(t);
  assert.equal(stageName(t), "Nuclear Launch");
  assert.ok(!boundSets(t).includes("nuclear-threat"));
  const ev = t.events.slice(from);
  const wr = ev.findIndex((e) => e.type === "abilityResolved" && e.abilityId === PREFIX + "05i.when-revealed");
  const firstReveal = ev.findIndex((e, i) => i > ev.findIndex((x) => x.type === "deckShuffled") && e.type === "encounterCardRevealed");
  const revealed = ev[firstReveal].cardId.replace(PREFIX, "");
  assert.ok(["38", "39", "40", "41", "42", "43"].includes(revealed), `revealed ${revealed}`);
  assert.ok(wr >= 0);
  const cities = ["38", "40", "42"].flatMap((c) => inVillainArea(t, c));
  assert.ok(cities.length >= 1);
  for (const city of cities) assert.equal(t.state.instances[city].attachments.length, 1, "each City has its Disarm attachment");
});

test("18 Nuclear Facility: 1 acceleration icon for each City in play (0, 1, 2, 3 more threat in step 1)", () => {
  const accel = (n) => {
    const t = atStage(start(), "Space Invaders");
    t.encounterInPlay("18");
    for (const c of ["38", "40", "42"].slice(0, n)) t.encounterInPlay(c);
    stack(t, FILLER, FILLER, FILLER);
    const from = t.events.length;
    villainPhase(t);
    return placedOnMain(t, from, (e) => e.sourceInstanceId === null);
  };
  const base = accel(0);
  // Each City also prints its own icon: Moscow [crisis], London [hazard], Washington [acceleration] (ruling #8).
  assert.equal(accel(1) - base, 1, "Moscow: +1 from Nuclear Facility");
  assert.equal(accel(2) - base, 2, "Moscow, London: +2");
  assert.equal(accel(3) - base, 4, "Moscow, London, Washington: +3 and Washington's own icon");
});

test("05j Nuclear Launch B When Completed: Cities removed; each player removes 2 deck and 2 discard cards per City", () => {
  const t = atStage(start(TWO), "Nuclear Launch");
  const cities = [t.encounterInPlay("38"), t.encounterInPlay("40")];
  // Five Lunging Strikes (35010, in neither starter deck) in each discard pile: 4 of them go (2 Cities x 2).
  for (const p of t.players) for (let i = 0; i < 5; i++) t.as(p).discard(LUNGING);
  portalTop(t, "21");
  t.setThreat(t.mainScheme, 50);
  villainPhase(t);
  for (const c of cities) assert.equal(t.zoneKind(c), "removedFromGame");
  for (const p of t.players) {
    const gone = t.state.removedFromGame.filter((id) => t.state.instances[id].ownerId === p);
    assert.equal(gone.length, 8, `${p}: (2 + 2) x 2 Cities`);
    assert.equal(gone.filter((id) => codeOf(t, id) === LUNGING).length, 4, `${p}: 4 from the discard pile`);
    assert.equal(t.state.players.find((x) => x.playerId === p).discard.filter((id) => codeOf(t, id) === LUNGING).length, 1);
  }
});

test("05j: with no City in play nothing is removed", () => {
  const t = afterPortal("18");
  for (const c of ["38", "40", "42"].flatMap((x) => inVillainArea(t, x)))
    t.update((s) => ({ ...s, villainArea: s.villainArea.filter((x) => x !== c), removedFromGame: [...s.removedFromGame, c] }));
  const removedBefore = t.state.removedFromGame.length;
  revealPortal(t, "21");
  assert.equal(t.state.removedFromGame.length, removedBefore);
});

const BOUND = { "19": "10a", "20": "11a", "21": "12a", "22": "13a", "23": "14a" };
const NAMES = { "19": "New York Villainy", "20": "Unleash Hydra", "21": "Space Invaders", "22": "Big House Breakout!", "23": "Limitless Arsenal" };
for (const [portal, printed] of Object.entries(BOUND)) {
  const ability = { "10a": "05k", "11a": "05m", "12a": "05o", "13a": "05q", "14a": "05s" }[printed];
  test(`${portal} When Revealed / ${ability}: advance to ${NAMES[portal]}; its selected modular set(s) shuffled in`, () => {
    const t = start();
    const sets = t.state.setAsideModularSets.filter((x) => x.boundTo === PREFIX + printed);
    assert.ok(sets.length >= 1);
    const ids = sets.flatMap((x) => x.instanceIds);
    revealPortal(t, portal);
    assert.equal(stageName(t), NAMES[portal]);
    assert.equal(inVillainArea(t, portal).length, 1);
    for (const x of sets) assert.ok(!t.state.setAsideModularSets.some((y) => y.encounterSetId === x.encounterSetId));
    for (const id of ids) assert.ok(!t.state.encounterSetAside.includes(id), `${id} no longer set aside`);
    assert.equal(t.state.setAsideModularSets.length, 10 - sets.length, "the other schemes keep theirs");
  });
}

test("19 New York When Revealed: heal 2[per_hero] from Doctor Doom for each Portal in play (2 players: Leyline + New York = 8)", () => {
  const run = (extra) => {
    const t = start(TWO);
    if (extra) t.encounterInPlay("21");
    t.setDamage(t.villain, 20);
    revealPortal(t, "19");
    return t.damage(t.villain);
  };
  assert.equal(run(false), 20 - 2 * 2 * 2);
  assert.equal(run(true), 20 - 2 * 2 * 3, "a third Portal in play: 12");
});

test("19 New York Hero Action: spend [mental] [wild] to discard it; [mental] [energy] is no payment", () => {
  const t = start();
  const ny = t.encounterInPlay("19");
  const bad = [t.hand(MENTAL), t.hand(ENERGY)];
  assert.throws(() => t.useAbility(ny, "19.hero-action", bad));
  assert.equal(t.zoneKind(ny), "villainArea");
  t.useAbility(ny, "19.hero-action", [t.hand(MENTAL), t.hand(WILD)]);
  drive(t);
  assert.equal(t.zoneKind(ny), "encounterDiscard");
});

test("20 Hydra Base Forced Response: after you defeat a Hydra minion, discard 5; the first Hydra minion discarded enters play engaged with you", () => {
  for (const seat of ["p1", "p2"]) {
    const t = start(TWO);
    t.encounterInPlay("20");
    if (seat === "p2") t.endTurn();
    const u = t.as(seat);
    const merc = u.encounterInPlay(FILLER);
    t.setDamage(merc, 2);
    const [a, b, c, d, e, f] = stack(t, "30", FILLER, "32", FILLER, "31", FILLER);
    u.basicAttack(u.identity, merc);
    drive(t);
    assert.equal(t.zoneKind(merc), "encounterDiscard");
    for (const id of [a, c, d, e]) assert.equal(t.zoneKind(id), "encounterDiscard", codeOf(t, id));
    assert.equal(t.zoneKind(b), "playArea", "the first Hydra minion discarded");
    assert.equal(t.instance(b).engagedWith ?? t.instance(b).controllerId, seat);
    assert.equal(t.zoneKind(f), "encounterDeck", "only 5 discarded");
  }
});

test("20 Hydra Base: no Hydra minion among the 5, nothing enters play; a non-Hydra minion defeated does not trigger", () => {
  const t = start();
  t.encounterInPlay("20");
  const merc = t.encounterInPlay(FILLER);
  t.setDamage(merc, 2);
  const five = stack(t, "30", "31", "32", "30", "31");
  t.basicAttack(t.identity, merc);
  drive(t);
  for (const id of five) assert.equal(t.zoneKind(id), "encounterDiscard");
  assert.equal(t.state.players[0].engaged?.length ?? 0, 0);
  const u = start();
  u.encounterInPlay("20");
  const enforcer = u.encounterInPlay("47");
  u.setDamage(enforcer, 3);
  const top = stack(u, "30")[0];
  u.basicAttack(u.identity, enforcer);
  drive(u);
  assert.equal(u.zoneKind(top), "encounterDeck", "a Demon defeated: no discard");
});

test("21 Space Portal: minion attacks deal 1 additional damage to allies; the villain's attacks do not", () => {
  const defendWithCat = (x) => (promptKind(x) === "declareDefender" ? (x.options().find((o) => o.includes("Black Cat")) ?? "No defense") : undefined);
  const catHit = (portal, minion) => {
    const t = start();
    if (portal) t.encounterInPlay("21");
    const cat = t.inPlay(BLACK_CAT);
    if (minion) {
      t.encounterInPlay(FILLER);
      t.setStatus(t.villain, "stunned");
    }
    stack(t, "30", "30", "30");
    const from = t.events.length;
    villainPhase(t, defendWithCat);
    return t.events.slice(from).filter((e) => e.type === "damageDealt" && e.targetInstanceId === cat).reduce((n, e) => n + e.amount, 0);
  };
  // Hydra Mercenary (ATK 1) attacks Black Cat: 1, 2 with Space Portal. The villain (ATK 1, Eldritch Shield's boost: 0
  // icons) hits her for 1 either way.
  assert.equal(catHit(false, true), 1);
  assert.equal(catHit(true, true), 2);
  assert.equal(catHit(true, false), catHit(false, false));
});

test("22 Big House: Masters of Evil or Brute minions gain retaliate 1 (attacking Brothers Grimm or Mandrill hurts; a Hydra Mercenary does not)", () => {
  const hurt = (bighouse, code) => {
    const t = start();
    if (bighouse) t.encounterInPlay("22");
    const m = t.encounterInPlay(code);
    const hp = t.damage(t.identity);
    t.basicAttack(t.identity, m);
    drive(t);
    return t.damage(t.identity) - hp;
  };
  assert.equal(hurt(true, "24018"), 1, "Brothers Grimm (Masters of Evil)");
  assert.equal(hurt(true, "24016"), 1, "Mandrill (Brute)");
  assert.equal(hurt(false, "24018"), 0);
  assert.equal(hurt(true, FILLER), 0, "Hydra Mercenary");
});

test("23 Limitless Library Forced Interrupt: an attachment attached to an enemy gives it a tough status card", () => {
  const run = (library) => {
    const t = start();
    if (library) t.encounterInPlay("23");
    stack(t, FILLER, "28");
    villainPhase(t);
    return t.statuses(t.villain).tough ?? 0;
  };
  assert.equal(run(true), 1, "Spiked Armor attached to Doctor Doom");
  assert.equal(run(false), 0);
});

test("23 Limitless Library: a Disarm attaching to its City (not an enemy) gives nothing", () => {
  const t = start();
  t.encounterInPlay("23");
  stack(t, FILLER, "38");
  villainPhase(t);
  const moscow = inVillainArea(t, "38")[0];
  assert.equal(t.instance(moscow).attachments.length, 1);
  assert.equal(t.statuses(moscow).tough ?? 0, 0);
  assert.equal(t.statuses(t.villain).tough ?? 0, 0);
});

test("25 Demoralized: Thwart events cost 1 more (For Justice!, cost 2, needs 3 resources); other events do not", () => {
  const pays = (demoralized, code, n) => {
    const t = start();
    if (demoralized) t.encounterInPlay("25");
    t.setThreat(t.mainScheme, 3);
    const card = t.hand(code);
    const pay = Array.from({ length: n }, () => t.hand(ENERGY));
    try {
      t.play(card, { pay });
      return true;
    } catch {
      return false;
    }
  };
  assert.equal(pays(false, "01060", 2), true);
  assert.equal(pays(true, "01060", 2), false);
  assert.equal(pays(true, "01060", 3), true);
  assert.equal(pays(true, UPPERCUT, 3), true, "Uppercut (an Attack event, cost 3) is not a Thwart event");
});

test("05n Unleash Hydra B: a side scheme revealed places 2[per_hero] threat here; a treachery none", () => {
  const scheme = threatAfterDeal(atStage(start(TWO), "Unleash Hydra"), "27", FILLER);
  const other = threatAfterDeal(atStage(start(TWO), "Unleash Hydra"), "30", FILLER);
  assert.equal(scheme - other, 2 * 2);
});

test("05p Space Invaders B: a defending ally defeated places 1[per_hero] threat here; an ally defeated otherwise none", () => {
  const defended = (() => {
    const t = atStage(start(TWO), "Space Invaders");
    const cat = t.inPlay(BLACK_CAT);
    t.setDamage(cat, 1);
    stack(t, FILLER, FILLER, FILLER, FILLER);
    const from = t.events.length;
    villainPhase(t, (x) => (promptKind(x) === "declareDefender" ? (x.options().find((o) => o.includes("Black Cat")) ?? "No defense") : undefined));
    assert.notEqual(t.zoneKind(cat), "playArea");
    return placedOnMain(t, from, (e) => e.sourceInstanceId === t.mainScheme);
  })();
  assert.equal(defended, 2);
  const t = atStage(start(TWO), "Space Invaders");
  const cat = t.inPlay(BLACK_CAT);
  t.setDamage(cat, 1);
  stack(t, FILLER, FILLER, "32", FILLER);
  const from = t.events.length;
  villainPhase(t, (x) => {
    if (promptKind(x) === "declareDefender") return "No defense";
    if (promptKind(x) === "assignIndirectDamage") return ["Black Cat (1)", "Spider-Man (1)"];
    return undefined;
  });
  assert.notEqual(t.zoneKind(cat), "playArea", "Black Cat defeated by the indirect damage");
  assert.equal(placedOnMain(t, from, (e) => e.sourceInstanceId === t.mainScheme), 0, "Eldritch Bolts' indirect damage");
});

test("05r Big House Breakout! B: a Masters of Evil or Brute minion entering play places 1[per_hero] threat here", () => {
  const moe = threatAfterDeal(atStage(start(TWO), "Big House Breakout!"), "24018", "24016");
  const other = threatAfterDeal(atStage(start(TWO), "Big House Breakout!"), FILLER, FILLER);
  assert.equal(moe - other, 2 * 2);
});

test("05l New York Villainy B: the minion engaged with each player with the most remaining hit points gains villainous", () => {
  // Doom is stunned (no boost card of his own). Two Hydra Mercenaries engaged with you, one damaged: only the undamaged
  // one gains villainous, so it is dealt a boost card as it activates, and none when it is the one stunned.
  const boosts = (stage, stun) => {
    const t = start();
    if (stage) atStage(t, "New York Villainy");
    t.setStatus(t.villain, "stunned");
    const [high, low] = [t.encounterInPlay(FILLER), t.encounterInPlay(FILLER)];
    t.setDamage(low, 1);
    if (stun) t.setStatus(stun === "high" ? high : low, "stunned");
    stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
    villainPhase(t, noDefense);
    return discarded(t).length;
  };
  assert.equal(boosts(true) - boosts(false), 1, "one of the two gains villainous");
  assert.equal(boosts(true, "high") - boosts(false, "high"), 0, "the undamaged one is stunned: no boost card");
  assert.equal(boosts(true, "low") - boosts(false, "low"), 1, "the damaged one is stunned: the other still gets one");
});

test("05l New York Villainy B (two seats): one minion for each player gains villainous", () => {
  const boosts = (stage) => {
    const t = start(TWO);
    if (stage) atStage(t, "New York Villainy");
    t.setStatus(t.villain, "stunned");
    t.encounterInPlay(FILLER);
    t.as("p2").encounterInPlay(FILLER);
    stack(t, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER);
    villainPhase(t, noDefense);
    return discarded(t).length;
  };
  assert.equal(boosts(true) - boosts(false), 2);
});

test("05t Limitless Arsenal B: after you discard an attachment from Doctor Doom, place 2[per_hero] threat here", () => {
  const t = atStage(start(TWO), "Limitless Arsenal");
  const armor = attachToVillain(t, "28");
  const from = t.events.length;
  t.useAbility(armor, "28.hero-action", [t.hand(MENTAL), t.hand(WILD)]);
  drive(t);
  assert.equal(t.zoneKind(armor), "encounterDiscard");
  assert.equal(placedOnMain(t, from), 2 * 2);
  const u = atStage(start(TWO), "Limitless Arsenal");
  const ny = u.encounterInPlay("19");
  const ufrom = u.events.length;
  u.useAbility(ny, "19.hero-action", [u.hand(MENTAL), u.hand(WILD)]);
  drive(u);
  assert.equal(placedOnMain(u, ufrom), 0, "an environment discarded");
});

// ===========================================================================================================
// 26-36 Doctor Doom and Doombot Factory encounter cards
// ===========================================================================================================

/** Answers defender prompts with "No defense" and the Spider-Sense interrupt with a decline. */
const noDefense = (x) => (promptKind(x) === "declareDefender" ? "No defense" : undefined);

test("26 Protection Spell Forced Interrupt: damage Doctor Doom would take removes that much threat here instead", () => {
  const t = start();
  const spell = t.encounterInPlay("26", 5);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.threat(spell), 3);
  playAt(t, WEB_KICK);
  assert.equal(t.damage(t.villain), 0, "all 8 replaced, though only 3 threat was here");
  assert.equal(t.zoneKind(spell), "encounterDiscard", "0 threat: the side scheme is defeated");
  const u = start();
  u.basicAttack(u.identity, u.villain);
  drive(u);
  assert.equal(u.damage(u.villain), 2, "without it Doom takes the damage");
});

test("26 Protection Spell Forced Response: after the villain phase begins, complete the main scheme, then discard this card", () => {
  const t = start();
  const spell = t.encounterInPlay("26", 5);
  portalTop(t, "21");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(stageName(t), "Space Invaders", "Mystic Portals completed; Leyline revealed Space Portal");
  assert.equal(t.zoneKind(spell), "encounterDiscard");
  assert.equal(t.state.outcome ?? null, null);
});

test("26 / 27 / 35 Boost: Reveal this card (the boost card enters play as a side scheme)", () => {
  for (const code of ["26", "27", "35"]) {
    const t = start();
    const [boost] = stack(t, code, FILLER, FILLER);
    villainPhase(t, noDefense);
    assert.equal(t.zoneKind(boost), "villainArea", code);
  }
});

test("28 Spiked Armor: Doctor Doom gains retaliate 1; Hero Action [mental] [wild] discards it", () => {
  const t = start();
  const armor = attachToVillain(t, "28");
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.identity), 1, "retaliate 1");
  assert.throws(() => t.useAbility(armor, "28.hero-action", [t.hand(MENTAL), t.hand(ENERGY)]));
  t.useAbility(armor, "28.hero-action", [t.hand(MENTAL), t.hand(WILD)]);
  drive(t);
  assert.equal(t.zoneKind(armor), "encounterDiscard");
});

test("29 Doom's Other Mask Hero Action: [physical] [wild] discards it; [physical] [mental] does not pay", () => {
  const t = start();
  const mask = attachToVillain(t, "29");
  assert.throws(() => t.useAbility(mask, "29.hero-action", [t.hand(PHYSICAL), t.hand(MENTAL)]));
  t.useAbility(mask, "29.hero-action", [t.hand(PHYSICAL), t.hand(WILD)]);
  drive(t);
  assert.equal(t.zoneKind(mask), "encounterDiscard");
});

test("30 Eldritch Shield: Doctor Doom gets a tough status card; already tough, 1 damage to each friendly character instead", () => {
  const t = start(TWO);
  stack(t, FILLER, FILLER, "30", FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.statuses(t.villain).tough, 1);
  const u = start();
  u.setStatus(u.villain, "tough");
  u.setStatus(u.villain, "stunned");
  const cat = u.inPlay(BLACK_CAT);
  stack(u, "30", FILLER);
  villainPhase(u, noDefense);
  assert.equal(u.statuses(u.villain).tough, 1);
  assert.equal(u.damage(u.identity), 1, "the hero");
  assert.equal(u.damage(cat), 1, "and the ally");
});

test("27 Reflection Spell Forced Interrupt: a tough card given to Doctor Doom while he is tough deals 1 damage to each friendly character instead", () => {
  // Energy Inversion Spell discards your hero's tough card, then gives Doom one: he already has one.
  const run = (reflection) => {
    const t = start();
    if (reflection) t.encounterInPlay("27");
    t.setStatus(t.villain, "tough");
    t.setStatus(t.villain, "stunned");
    t.setStatus(t.identity, "tough");
    const cat = t.inPlay(BLACK_CAT);
    stack(t, "31", FILLER);
    villainPhase(t, noDefense);
    return { hero: t.damage(t.identity), cat: t.damage(cat), tough: t.statuses(t.villain).tough };
  };
  assert.deepEqual(run(false), { hero: 0, cat: 0, tough: 1 });
  assert.deepEqual(run(true), { hero: 1, cat: 1, tough: 1 });
});

test("27 Reflection Spell: not when Doctor Doom is not tough (he gets the card)", () => {
  const t = start();
  t.encounterInPlay("27");
  t.setStatus(t.villain, "stunned");
  t.setStatus(t.identity, "tough");
  stack(t, "31", FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.damage(t.identity), 0);
});
test("31 Energy Inversion Spell: friendly tough cards discarded, then Doctor Doom gets one; none discarded, he attacks you", () => {
  const t = start();
  t.setStatus(t.villain, "stunned");
  t.setStatus(t.identity, "tough");
  const cat = t.inPlay(BLACK_CAT);
  t.setStatus(cat, "tough");
  stack(t, "31");
  villainPhase(t, noDefense);
  assert.equal(t.statuses(t.identity).tough ?? 0, 0);
  assert.equal(t.statuses(cat).tough ?? 0, 0);
  assert.equal(t.statuses(t.villain).tough, 1);
  const u = start();
  u.setStatus(u.villain, "stunned");
  stack(u, "31", FILLER, FILLER);
  const from = u.events.length;
  villainPhase(u, noDefense);
  assert.equal(u.statuses(u.villain).tough ?? 0, 0);
  assert.ok(u.events.slice(from).some((e) => e.type === "triggerEvent" && e.event.kind === "enemyAttack" && e.event.enemyInstanceId === u.villain), "Doctor Doom attacks");
  assert.ok(u.damage(u.identity) >= 1);
});

test("32 Eldritch Bolts: 2 indirect damage; your identity damaged, you are stunned; all on an ally, not", () => {
  const t = start();
  t.setStatus(t.villain, "stunned");
  stack(t, "32");
  villainPhase(t, noDefense);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.statuses(t.identity).stunned, 1);
  const u = start();
  u.setStatus(u.villain, "stunned");
  const cat = u.inPlay(BLACK_CAT);
  stack(u, "32");
  villainPhase(u, (x) => (promptKind(x) === "assignIndirectDamage" ? ["Black Cat (1)", "Black Cat (2)"] : noDefense(x)));
  assert.notEqual(u.zoneKind(cat), "playArea");
  assert.equal(u.statuses(u.identity).stunned ?? 0, 0);
});

test("33 / 37 Doombot: ATK equals the number of Doombot minions in play (two Doombots hit for 2 each)", () => {
  for (const [a, b] of [["33", "33"], ["33", "37"], ["37", "37"]]) {
    const t = start();
    t.setStatus(t.villain, "stunned");
    t.encounterInPlay(a);
    t.encounterInPlay(b);
    stack(t, FILLER, FILLER, FILLER);
    villainPhase(t, noDefense);
    assert.equal(t.damage(t.identity), 4, `${a} + ${b}`);
  }
  const t = start();
  t.setStatus(t.villain, "stunned");
  t.encounterInPlay("37");
  stack(t, FILLER, FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.damage(t.identity), 1, "alone: ATK 1");
});

test("33 / 37 Doombot ignores piercing: Piercing Strike does not discard its tough card first", () => {
  for (const code of ["33", "37"]) {
    const t = start();
    const bot = t.encounterInPlay(code);
    t.setStatus(bot, "tough");
    playAt(t, "04044", "Doombot", 2);
    assert.equal(t.damage(bot), 0, `${code}: the tough card prevents the damage`);
    assert.equal(t.statuses(bot).tough ?? 0, 0);
  }
  const t = start();
  const merc = t.encounterInPlay(FILLER);
  t.setStatus(merc, "tough");
  playAt(t, "04044", "Hydra Mercenary", 2);
  assert.equal(t.zoneKind(merc), "encounterDiscard", "a minion without it: tough discarded, 3 damage defeats it");
});

test("33 / 37 Doombot Boost: Reveal this card", () => {
  for (const code of ["33", "37"]) {
    const t = start();
    const [boost] = stack(t, code, FILLER, FILLER);
    villainPhase(t, noDefense);
    assert.equal(t.zoneKind(boost), "playArea", code);
  }
});

test("34 Welcome Your Doom: allies take 1 additional consequential damage (Black Cat's thwart: 2, defeated)", () => {
  const run = (doom) => {
    const t = start();
    if (doom) t.encounterInPlay("34");
    t.setThreat(t.mainScheme, 2);
    const cat = t.inPlay(BLACK_CAT);
    t.basicThwart(cat, t.mainScheme);
    drive(t);
    return t.zoneKind(cat) === "playArea" ? t.damage(cat) : "defeated";
  };
  assert.equal(run(false), 1);
  assert.equal(run(true), "defeated");
});

test("34 Welcome Your Doom Forced Response: after your hero readies on your turn, take 1 damage; the phase-end ready does not", () => {
  const t = start();
  t.encounterInPlay("34");
  const ten = t.inPlay("01093", { attachTo: t.identity });
  t.setExhausted(t.identity, true);
  t.useAbility(ten, "01093.tenacity-action", [t.hand(PHYSICAL)]);
  drive(t);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.damage(t.identity), 1);
  const u = start();
  u.encounterInPlay("34");
  u.setStatus(u.villain, "stunned");
  u.setExhausted(u.identity, true);
  stack(u, FILLER, FILLER, FILLER);
  villainPhase(u, noDefense);
  assert.equal(u.damage(u.identity), 0);
  // Two seats: p2 readies its hero on its own turn; only p2 takes the damage.
  const w = start(TWO);
  w.encounterInPlay("34");
  w.endTurn();
  const p2 = w.as("p2");
  const pten = p2.inPlay("01093", { attachTo: p2.identity });
  p2.setExhausted(p2.identity, true);
  p2.useAbility(pten, "01093.tenacity-action", [p2.hand(PHYSICAL)]);
  drive(w);
  assert.equal(p2.damage(p2.identity), 1);
  assert.equal(w.damage(w.identityOf("p1")), 0);
});

test("35 Doombot Multiplication Forced Response: after step 1, discard until a Doombot and reveal it", () => {
  const t = start();
  t.encounterInPlay("35", 1);
  const [x, y, bot] = stack(t, "30", "31", "37", FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.zoneKind(x), "encounterDiscard");
  assert.equal(t.zoneKind(y), "encounterDiscard");
  assert.equal(t.zoneKind(bot), "playArea");
  const u = start();
  const [top] = stack(u, "30", FILLER, FILLER);
  villainPhase(u, noDefense);
  assert.notEqual(u.zoneKind(top), "playArea", "no Doombot Multiplication: Eldritch Shield is only the boost card");
});

test("36 Deadlines: discard until a Doombot and reveal it; then 2[per_hero] threat on Doombot Multiplication if in play", () => {
  const t = start(TWO);
  const dm = t.encounterInPlay("35", 1);
  t.setStatus(t.villain, "stunned");
  // Step 1: Doombot Multiplication discards to the first Doombot (33); the dealt cards are 36 and a filler.
  // Then the villain (stunned for p1 only) attacks p2 with a filler boost; 36 is dealt to p1, a filler to p2.
  const [, first, , deadl, , x, bot2] = stack(t, "30", "33", FILLER, "36", FILLER, "31", "37");
  villainPhase(t, noDefense);
  assert.equal(t.zoneKind(first), "playArea");
  assert.equal(t.zoneKind(deadl), "encounterDiscard");
  assert.equal(t.zoneKind(x), "encounterDiscard");
  assert.equal(t.zoneKind(bot2), "playArea", "Deadlines revealed the next Doombot");
  assert.equal(t.threat(dm), 1 + 2 * 2);
  const u = start(TWO);
  u.setStatus(u.villain, "stunned");
  const [, d, , , ubot] = stack(u, FILLER, "36", FILLER, "31", "37");
  villainPhase(u, noDefense);
  assert.equal(u.zoneKind(ubot), "playArea");
  assert.equal(u.zoneKind(d), "encounterDiscard");
});

// ===========================================================================================================
// 38-44 Nuclear Threat
// ===========================================================================================================

const DISARM = { "38": "39", "40": "41", "42": "43" };

test("38 / 40 / 42 City When Revealed: summon its Disarm attachment and put it into play attached to the City", () => {
  for (const [city, disarm] of Object.entries(DISARM)) {
    const t = start();
    t.setStatus(t.villain, "stunned");
    const [c] = stack(t, city);
    villainPhase(t, noDefense);
    assert.equal(t.zoneKind(c), "villainArea");
    assert.deepEqual(codes(t, t.instance(c).attachments), [disarm], city);
  }
});

test("39 / 41 / 43 Disarm When Revealed: summon its City and put it into play; the Disarm attaches to it", () => {
  for (const [city, disarm] of Object.entries(DISARM)) {
    const t = start();
    t.setStatus(t.villain, "stunned");
    const [d] = stack(t, disarm);
    villainPhase(t, noDefense);
    const cities = inVillainArea(t, city);
    assert.equal(cities.length, 1, disarm);
    assert.equal(t.hostOf(d), cities[0]);
  }
});

test("39 Disarm Action: attach a card from your hand here; 4 cards costing 1, 1, 2, 3 remove Moscow from the game", () => {
  const t = start();
  const moscow = t.encounterInPlay("38");
  const disarm = stack(t, "39")[0];
  t.update((s) => ({
    ...s,
    encounterDecks: { ...s.encounterDecks, e1: { ...s.encounterDecks.e1, deck: s.encounterDecks.e1.deck.filter((x) => x !== disarm) } },
    instances: {
      ...s.instances,
      [disarm]: { ...s.instances[disarm], attachedTo: moscow, faceup: true },
      [moscow]: { ...s.instances[moscow], attachments: [...s.instances[moscow].attachments, disarm] },
    },
  }));
  // Costs: Webbed Up 01009? no: player cards. Spider-Tracer (01007, cost 1), Black Cat (01002, cost 2), Uppercut (01054, cost 3).
  const attach = (code) => {
    const card = t.hand(code);
    t.useAbility(disarm, "39.action");
    drive(t, (x) => x.options().find((o) => x.prompt.options.some((p) => p.ref?.instanceId === card && p.label === o)));
    return card;
  };
  const a = attach(ENERGY);
  assert.equal(t.hostOf(a), disarm, "attached to the Disarm");
  attach(ENERGY);
  attach(BLACK_CAT);
  assert.equal(t.zoneKind(moscow), "villainArea", "three cards: not yet");
  const last = attach(UPPERCUT);
  assert.equal(t.zoneKind(moscow), "removedFromGame", "1, 1, 2, 3");
  // Booklet Q&A (review D5): the attached cards go to the discard pile when it leaves.
  assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(last), "discard");
  assert.equal(t.zoneKind(disarm), "encounterDiscard");
});

/** A Disarm attachment on its City, by surgery; returns both. */
function disarmOn(t, city, disarmCode) {
  const host = t.encounterInPlay(city);
  const disarm = stack(t, disarmCode)[0];
  t.update((s) => ({
    ...s,
    encounterDecks: { ...s.encounterDecks, e1: { ...s.encounterDecks.e1, deck: s.encounterDecks.e1.deck.filter((x) => x !== disarm) } },
    instances: {
      ...s.instances,
      [disarm]: { ...s.instances[disarm], attachedTo: host, faceup: true },
      [host]: { ...s.instances[host], attachments: [...s.instances[host].attachments, disarm] },
    },
  }));
  return { host, disarm };
}
/** Attaches these hand cards to the Disarm with its Action, one use each. */
function disarmWith(t, disarm, code, cards) {
  for (const c of cards) {
    const card = t.hand(c);
    t.useAbility(disarm, `${code}.action`);
    drive(t, (x) => x.options().find((o) => x.prompt.options.some((p) => p.ref?.instanceId === card && p.label === o)));
  }
}

test("41 / 43 Disarm: London 1, 2, 2, 3 and Washington 2, 2, 3, 3 remove their City", () => {
  const t = start();
  const london = disarmOn(t, "40", "41");
  disarmWith(t, london.disarm, "41", [ENERGY, BLACK_CAT, BLACK_CAT, UPPERCUT]);
  assert.equal(t.zoneKind(london.host), "removedFromGame");
  const u = start();
  const wash = disarmOn(u, "42", "43");
  disarmWith(u, wash.disarm, "43", [BLACK_CAT, BLACK_CAT, UPPERCUT]);
  assert.equal(u.zoneKind(wash.host), "villainArea", "three cards");
  disarmWith(u, wash.disarm, "43", [UPPERCUT]);
  assert.equal(u.zoneKind(wash.host), "removedFromGame");
});

test("41 Disarm: London: 1, 1, 2, 3 is not its code (1, 2, 2, 3): London stays", () => {
  const t = start();
  const london = t.encounterInPlay("40");
  const disarm = stack(t, "41")[0];
  t.update((s) => ({
    ...s,
    encounterDecks: { ...s.encounterDecks, e1: { ...s.encounterDecks.e1, deck: s.encounterDecks.e1.deck.filter((x) => x !== disarm) } },
    instances: {
      ...s.instances,
      [disarm]: { ...s.instances[disarm], attachedTo: london, faceup: true },
      [london]: { ...s.instances[london], attachments: [...s.instances[london].attachments, disarm] },
    },
  }));
  for (const code of [ENERGY, ENERGY, BLACK_CAT, UPPERCUT]) {
    const card = t.hand(code);
    t.useAbility(disarm, "41.action");
    drive(t, (x) => x.options().find((o) => x.prompt.options.some((p) => p.ref?.instanceId === card && p.label === o)));
  }
  assert.equal(t.zoneKind(london), "villainArea");
});

test("44 Global Attack: discard until an environment or attachment, and reveal it", () => {
  const t = start();
  t.setStatus(t.villain, "stunned");
  const [, a, b, env] = stack(t, "44", "30", FILLER, "21");
  villainPhase(t, noDefense);
  assert.equal(t.zoneKind(a), "encounterDiscard");
  assert.equal(t.zoneKind(b), "encounterDiscard");
  assert.equal(t.zoneKind(env), "villainArea", "Space Portal revealed");
  assert.equal(stageName(t), "Space Invaders", "its When Revealed resolved");
});

// ===========================================================================================================
// 45-48 Possession
// ===========================================================================================================

test("45 Rescue Franklin! When Revealed: the set-aside Franklin Richards ally is tucked under it", () => {
  const t = afterPortal("17");
  const scheme = inVillainArea(t, "45")[0];
  const franklin = t.instancesOf(FRANKLIN);
  assert.equal(franklin.length, 1, "one Franklin Richards ally");
  assert.deepEqual(t.zone(franklin[0]), { kind: "tucked", hostInstanceId: scheme });
  assert.ok(!t.state.encounterSetAside.includes(franklin[0]), "no longer set aside");
});

test("45 Rescue Franklin! When Defeated: the defeating player adds the tucked ally to their hand", () => {
  const t = afterPortal("17");
  const scheme = inVillainArea(t, "45")[0];
  const [franklin] = t.instancesOf(FRANKLIN);
  t.setThreat(scheme, 1);
  t.basicThwart(t.identity, scheme);
  drive(t);
  assert.equal(t.zoneKind(scheme), "victoryDisplay", "Victory 0: to the victory display");
  assert.equal(t.zoneKind(franklin), "hand");
  assert.ok(t.hands.hand.includes(franklin), "in the defeating player's hand");
});

test("05h with Franklin still tucked: Rescue Franklin! and the ally are both removed from the game", () => {
  const t = afterPortal("17");
  const [franklin] = t.instancesOf(FRANKLIN);
  revealPortal(t, "21");
  assert.equal(t.zoneKind(franklin), "removedFromGame");
});

test("45 Rescue Franklin! Boost: Reveal this card", () => {
  const t = start();
  const [boost] = stack(t, "45", FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.zoneKind(boost), "villainArea");
});

test("47 Demon Enforcer: its attacks gain piercing (a tough card is discarded first); Demon Guards' do not", () => {
  const run = (code) => {
    const t = start();
    t.setStatus(t.villain, "stunned");
    t.encounterInPlay(code);
    t.setStatus(t.identity, "tough");
    stack(t, FILLER, FILLER, FILLER);
    villainPhase(t, noDefense);
    return { tough: t.statuses(t.identity).tough ?? 0, damage: t.damage(t.identity) };
  };
  assert.deepEqual(run("47"), { tough: 0, damage: 2 });
  assert.deepEqual(run(FILLER), { tough: 0, damage: 0 }, "the tough card absorbs a Hydra Mercenary's attack");
});

test("48 Haazareth Three: would be defeated, heals all and takes a defeat counter instead; the third counter removes them", () => {
  const t = start();
  const h = t.encounterInPlay("48");
  for (let i = 1; i <= 3; i++) {
    t.setDamage(h, 5);
    t.setExhausted(t.identity, false);
    t.basicAttack(t.identity, h);
    drive(t);
    if (i < 3) {
      assert.equal(t.zoneKind(h), "playArea", `defeat ${i}`);
      assert.equal(t.damage(h), 0);
      assert.equal(t.counter(h, "defeat"), i);
    }
  }
  assert.equal(t.zoneKind(h), "removedFromGame");
});

// ===========================================================================================================
// 49-52 Vibranium Heist
// ===========================================================================================================

/** The Vault and Vibranium Stores in play (the Vault's When Revealed not resolved; Stores put in by hand). */
function heist(t) {
  const vault = t.encounterInPlay("49");
  const stores = t.encounterInPlay("50a");
  return { vault, stores };
}

test("49 Vibranium Vault When Revealed: put the set-aside Vibranium Stores into play", () => {
  const t = afterPortal("16");
  assert.equal(inVillainArea(t, "49").length, 1);
  assert.equal(inVillainArea(t, "50a").length, 1);
  assert.ok(!setAsideCodes(t).includes("50a"));
});

test("49 Vibranium Vault Forced Response: after step 1, the villain attacks the Vault (undefended, it takes the damage)", () => {
  const t = start();
  const { vault } = heist(t);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.damage(vault), 1 + 1, "Doom ATK 1 + the Hydra Mercenary's boost icon");
});

test("49: the Vault's attack can be defended (Spider-Man takes it)", () => {
  const t = start();
  const { vault } = heist(t);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  let asked = false;
  villainPhase(t, (x) => {
    if (promptKind(x) !== "declareDefender") return undefined;
    if (asked) return "No defense";
    asked = true;
    return x.options().find((o) => o.includes("Spider-Man"));
  });
  assert.equal(t.damage(vault), 0);
  assert.ok(t.damage(t.identity) >= 1, "Spider-Man defended");
});

test("49 When Defeated: at 10 damage the Vault is removed from the game and Vibranium Stores flips to the Armor", () => {
  const t = start();
  const { vault, stores } = heist(t);
  t.setDamage(vault, 9);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.zoneKind(vault), "removedFromGame");
  assert.equal(t.zoneKind(stores) === "villainArea" && codeOf(t, stores) === "50a", false, "Stores flipped");
  const armor = t.instancesOf("50b");
  assert.equal(armor.length, 1);
  assert.equal(t.hostOf(armor[0]), t.villain);
});

test("50a Vibranium Stores First Player Resource: a [wild] resource for the first player, once per round", () => {
  const t = start(TWO);
  const { stores } = heist(t);
  t.setThreat(t.mainScheme, 5);
  const use = { ability: { instanceId: stores, abilityId: PREFIX + "50a.first-player-resource" } };
  const withStores = (u, card) => {
    const cmd = u.playCommand(card, { pay: [u.hand(ENERGY)] });
    return { ...cmd, payment: [...cmd.payment, use] };
  };
  const fj = t.hand("01060");
  const cmd = withStores(t, fj);
  assert.equal(t.rejection(cmd), null, "For Justice! (cost 2): 1 card and the Stores' [wild]");
  t.do(cmd);
  drive(t);
  assert.equal(t.zoneKind(fj), "discard");
  assert.notEqual(t.rejection(withStores(t, t.hand("01060"))), null, "once per round");
  t.endTurn();
  const p2 = t.as("p2");
  assert.notEqual(p2.rejection(withStores(p2, p2.hand("01060"))), null, "p2 is not the first player");
});

test("50b Vibranium-Infused Armor: the villain gains stalwart (Mockingbird cannot stun him); it cannot leave play", () => {
  const t = start();
  const { vault } = heist(t);
  t.setDamage(vault, 9);
  stack(t, FILLER, FILLER, FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.equal(t.instancesOf("50b").length, 1);
  t.setStatus(t.villain, "stunned", 0);
  t.play(t.hand("01083"), { pay: t.giveResources(2) });
  drive(t, (x) => (x.options().includes("Mockingbird") ? "Mockingbird" : undefined));
  assert.equal(t.statuses(t.villain).stunned ?? 0, 0, "stalwart");
});

test("51 Break In: the villain attacks the Vault; with no Vault in play, he activates against you instead", () => {
  const t = start();
  const { vault } = heist(t);
  t.setStatus(t.villain, "stunned");
  stack(t, FILLER, "51", FILLER, FILLER);
  villainPhase(t, noDefense);
  assert.ok(t.damage(vault) >= 1 + 1, "the step 1 attack and Break In's");
  const u = start();
  u.setStatus(u.villain, "stunned");
  stack(u, "51", FILLER, FILLER);
  const from = u.events.length;
  villainPhase(u, noDefense);
  assert.ok(u.events.slice(from).some((e) => e.type === "triggerEvent" && e.event.kind === "enemyAttack" && e.event.enemyInstanceId === u.villain));
  assert.ok(u.damage(u.identity) >= 1, "no Vault: Doctor Doom activates (attacks Spider-Man)");
});

test("52 Vaultbreaker Forced Response: after it activates against you, 1 damage to the Vault; no Vault, you and it are confused", () => {
  const t = start();
  const { vault } = heist(t);
  t.setStatus(t.villain, "stunned");
  t.setDamage(vault, 0);
  const vb = t.encounterInPlay("52");
  stack(t, FILLER, FILLER, FILLER, FILLER);
  // The Vault's own step-1 attack is defended by Spider-Man so only Vaultbreaker damages it.
  let first = true;
  villainPhase(t, (x) => {
    if (promptKind(x) !== "declareDefender") return undefined;
    if (first) { first = false; return x.options().find((o) => o.includes("Spider-Man")); }
    return "No defense";
  });
  assert.equal(t.damage(vault), 1);
  assert.equal(t.statuses(vb).confused ?? 0, 0);
  const u = start();
  u.setStatus(u.villain, "stunned");
  const ub = u.encounterInPlay("52");
  stack(u, FILLER, FILLER, FILLER);
  villainPhase(u, noDefense);
  assert.equal(u.statuses(u.identity).confused, 1);
  assert.equal(u.statuses(ub).confused, 1);
  // Prevented damage is still dealt (owner ruling 2026-12-05): a tough Vault takes none, and nobody is confused.
  const w = start();
  const { vault: wv } = heist(w);
  w.setStatus(w.villain, "stunned");
  w.setDamage(wv, 0);
  w.setStatus(wv, "tough");
  const wb = w.encounterInPlay("52");
  stack(w, FILLER, FILLER, FILLER, FILLER);
  let wfirst = true;
  villainPhase(w, (x) => {
    if (promptKind(x) !== "declareDefender") return undefined;
    if (wfirst) { wfirst = false; return x.options().find((o) => o.includes("Spider-Man")); }
    return "No defense";
  });
  assert.equal(w.damage(wv), 0, "the tough status card prevented it");
  assert.equal(w.statuses(wv).tough ?? 0, 0, "and was discarded");
  assert.equal(w.statuses(wb).confused ?? 0, 0, "Vaultbreaker not confused");
  assert.equal(w.statuses(w.identity).confused ?? 0, 0, "you not confused");
});

// ===========================================================================================================
// 01 Doctor Doom I-IV
// ===========================================================================================================

/** Doctor Doom at this stage (0: I ... 3: IV) takes an attack; the top encounter card is `top`. */
function doomHit(stage, how, top, opts = {}) {
  const t = start(opts.two ? TWO : {});
  if (opts.two) t.endTurn();
  const u = opts.two ? t.as("p2") : t;
  setStage(t, stage);
  t.setThreat(t.mainScheme, 0);
  const [card] = stack(t, top, FILLER);
  const before = { doom: 4, hero: u.damage(u.identity) };
  t.setDamage(t.villain, 4);
  if (how === "basic") {
    u.basicAttack(u.identity, t.villain);
    drive(t);
  } else playAt(u, how);
  return { t, u, card, before };
}

test("01 Doctor Doom I: 6+ attack damage discards the top card; Swinging Web Kick (8) triggers, Uppercut (5) does not", () => {
  const hit = doomHit(0, WEB_KICK, "30");
  assert.equal(hit.t.zoneKind(hit.card), "encounterDiscard");
  const miss = doomHit(0, UPPERCUT, "30");
  assert.equal(miss.t.zoneKind(miss.card), "encounterDeck");
});

test("01 Doctor Doom I-III, each discarded type: attachment tough; minion revealed; side scheme 1 threat; treachery heal 2", () => {
  const att = doomHit(0, WEB_KICK, "28");
  assert.equal(att.t.statuses(att.t.villain).tough, 1);
  assert.equal(att.t.zoneKind(att.card), "encounterDiscard", "the attachment stays discarded");
  const min = doomHit(0, WEB_KICK, FILLER);
  assert.equal(min.t.zoneKind(min.card), "playArea", "the minion revealed, engaged with the attacking player");
  const sch = doomHit(0, WEB_KICK, "27");
  assert.equal(sch.t.threat(sch.t.mainScheme), 1);
  assert.equal(sch.t.zoneKind(sch.card), "encounterDiscard", "the side scheme is not revealed");
  const tr = doomHit(0, WEB_KICK, "30");
  assert.equal(tr.t.damage(tr.t.villain), 4 + 8 - 2);
  assert.equal(tr.t.statuses(tr.t.villain).tough ?? 0, 0, "the treachery is not revealed");
});

test("01 Doctor Doom II: 5 or more (Uppercut triggers); III: 4 or more (Uppercut yes, a basic attack for 2 no)", () => {
  const ii = doomHit(1, UPPERCUT, "30");
  assert.equal(ii.t.zoneKind(ii.card), "encounterDiscard");
  const iii = doomHit(2, UPPERCUT, "30");
  assert.equal(iii.t.zoneKind(iii.card), "encounterDiscard");
  const iiiMiss = doomHit(2, "basic", "30");
  assert.equal(iiiMiss.t.zoneKind(iiiMiss.card), "encounterDeck");
});

test("01 Doctor Doom IV: any damage; attachment tough + 1 damage to your hero; side scheme 3 threat; treachery 1 damage to your hero", () => {
  const att = doomHit(3, "basic", "28", { two: true });
  assert.equal(att.t.statuses(att.t.villain).tough, 1);
  assert.equal(att.u.damage(att.u.identity) - att.before.hero, 1, "p2 attacked: p2's hero takes it");
  assert.equal(att.t.damage(att.t.identityOf("p1")), 0, "not p1's");
  const sch = doomHit(3, "basic", "27", { two: true });
  assert.equal(sch.t.threat(sch.t.mainScheme), 3, "two players: below Mystic Portals' 6");
  const tr = doomHit(3, "basic", "30", { two: true });
  assert.equal(tr.u.damage(tr.u.identity) - tr.before.hero, 1);
  assert.equal(tr.t.damage(tr.t.villain), 4 + 2, "no heal at stage IV");
  const min = doomHit(3, "basic", FILLER);
  assert.equal(min.t.zoneKind(min.card), "playArea");
});
