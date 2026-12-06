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

// One test (or more) per scripted ability, against the printed text: a positive case, and a negative or limit case where
// the text has a condition. Run with `node --test "packs/brainstorm-dh/tests/*.test.mjs"`.

const HYDRA_MERCENARY = "01101"; // base minion, 3 hit points
const handCount = (t) => t.hands.hand.length;

/**
 * A minion engaged with the player, as a reveal leaves it (in their play area, `engagedWith` set). The harness's
 * `encounterInPlay` puts a minion in the villain area unengaged, where the engine's defeat sweep never looks, so such
 * a minion cannot be defeated; this moves it where a reveal would.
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

/** Plays a card from the hand with the given cards as payment, answering nothing. */
const playWith = (t, card, pay) => t.play(card, { pay });

// ---------------------------------------------------------------------------------------------------------------------
// 01a String Theory
// ---------------------------------------------------------------------------------------------------------------------

test("String Theory: a tough card discarded from an enemy deals 2 damage; a kill removes 2 threat; a defeated scheme draws 2", () => {
  const t = abilityTest(pack);
  const broad = t.hand("08");
  t.play(broad).answerAll();
  assert.equal(t.threat(broad), 2);
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough").setDamage(m, 1);
  t.basicAttack(t.identity, m); // the tough card absorbs the attack and is discarded
  assert.equal(t.statuses(m).tough, 0);
  assert.deepEqual(t.options(), ["Brainstorm"]);
  t.answer("Brainstorm");
  t.answer("Hydra Mercenary"); // 1 + 2 damage: defeated
  assert.equal(t.zoneKind(m), "encounterDiscard");
  const before = handCount(t);
  t.answer("Broad Theory"); // 2 threat removed: defeated (Victory 0)
  t.answerAll();
  assert.equal(t.zoneKind(broad), "victoryDisplay");
  assert.equal(handCount(t), before + 2);
});

test("String Theory: an enemy that survives the damage removes no threat", () => {
  const t = abilityTest(pack);
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough");
  t.setThreat(t.mainScheme, 5);
  t.basicAttack(t.identity, m);
  t.answer("Brainstorm").answer("Hydra Mercenary");
  assert.equal(t.damage(m), 2);
  assert.equal(t.prompt, null);
  assert.equal(t.threat(t.mainScheme), 5);
});

test("String Theory: no trigger when no tough card is discarded", () => {
  const t = abilityTest(pack);
  const m = engaged(t, HYDRA_MERCENARY);
  t.basicAttack(t.identity, m);
  assert.equal(t.prompt, null);
  assert.equal(t.damage(m), 1);
});

test("String Theory: a tough card discarded from a character you control triggers it", () => {
  const t = abilityTest(pack);
  t.setStatus(t.identity, "tough");
  const m = engaged(t, HYDRA_MERCENARY);
  t.endTurn();
  // The villain phase: Rhino attacks Brainstorm; her tough card absorbs it.
  t.answerAll(undefined, (s) => s.pendingChoice?.prompt.kind === "chooseTriggers");
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.ok(t.options().includes("Brainstorm"));
  t.answer("Brainstorm").answer("Hydra Mercenary");
  assert.equal(t.damage(m), 2);
});

// 08 / 09 Victory display bonuses (read by String Theory)
test("Dangerous Theory in the Victory display: String Theory deals 3 damage", () => {
  const t = abilityTest(pack);
  const dangerous = t.hand("09");
  t.play(dangerous).answerAll();
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough").setDamage(m, 1);
  t.basicAttack(t.identity, m);
  t.answer("Brainstorm").answer("Hydra Mercenary").answer("Dangerous Theory").answerAll();
  assert.equal(t.zoneKind(dangerous), "victoryDisplay");
  t.setExhausted(t.identity, false);
  const villain = t.villain;
  t.setStatus(villain, "tough");
  const before = t.damage(villain);
  t.basicAttack(t.identity, villain);
  t.answer("Brainstorm").answer("Rhino");
  assert.equal(t.damage(villain), before + 3);
});

test("Broad Theory in the Victory display: String Theory removes 3 threat", () => {
  const t = abilityTest(pack);
  const broad = t.hand("08");
  t.play(broad).answerAll();
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough").setDamage(m, 1);
  t.basicAttack(t.identity, m);
  t.answer("Brainstorm").answer("Hydra Mercenary").answer("Broad Theory").answerAll();
  assert.equal(t.zoneKind(broad), "victoryDisplay");
  t.setExhausted(t.identity, false);
  t.setThreat(t.mainScheme, 6);
  const m2 = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m2, "tough").setDamage(m2, 1);
  t.basicAttack(t.identity, m2);
  t.answer("Brainstorm").answer("Hydra Mercenary");
  t.answer(/./); // the main scheme is the only scheme
  assert.equal(t.threat(t.mainScheme), 3);
});

// ---------------------------------------------------------------------------------------------------------------------
// 01b Obviate
// ---------------------------------------------------------------------------------------------------------------------

test("Obviate: after you exhaust Valeria Richards (her recovery), give a character a tough status card", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.setDamage(t.identity, 2);
  t.basicRecover();
  assert.deepEqual(t.options(), ["Valeria Richards"]);
  t.answer("Valeria Richards").answer("Rhino");
  assert.equal(t.statuses(t.villain).tough, 1);
});

test("Obviate: a character already at its tough limit is not offered (review 4801845245)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.setStatus(t.villain, "tough");
  t.setDamage(t.identity, 2);
  t.basicRecover();
  t.answer("Valeria Richards"); // the response
  assert.deepEqual(t.options(), ["Valeria Richards"]); // Rhino, who has a tough card, is not offered
  t.answer("Valeria Richards");
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.prompt, null);
});

test("Obviate: not active in hero form (exhausting Brainstorm does not trigger it)", () => {
  const t = abilityTest(pack);
  t.basicAttack(t.identity, t.villain);
  assert.equal(t.prompt, null);
  assert.equal(t.statuses(t.villain).tough, 0);
});

// ---------------------------------------------------------------------------------------------------------------------
// 02 Doctor Doom
// ---------------------------------------------------------------------------------------------------------------------

test("Doctor Doom can defend when Brainstorm is the target of the attack", () => {
  const t = abilityTest(pack);
  t.inPlay("02");
  t.endTurn();
  t.answerAll(undefined, (s) => s.pendingChoice?.prompt.kind === "declareDefender");
  assert.ok(t.options().includes("Doctor Doom"));
});

test("Doctor Doom cannot defend when the attack's target is not Brainstorm", () => {
  const t = abilityTest(pack, { hero: "01001a" }); // Spider-Man, with Doom at his side
  t.inPlay("02");
  t.endTurn();
  t.answerAll(undefined, (s) => s.pendingChoice?.prompt.kind === "declareDefender");
  assert.equal(t.prompt?.prompt.kind, "declareDefender");
  assert.ok(!t.options().includes("Doctor Doom"));
});

test("Doctor Doom: discarded after the villain phase ends, not before", () => {
  const t = abilityTest(pack);
  const doom = t.inPlay("02");
  t.endTurn(); // stops in the villain phase, at Rhino's attack
  assert.equal(t.prompt?.prompt.kind, "declareDefender");
  assert.equal(t.zoneKind(doom), "playArea");
  t.answer("No defense").answerAll();
  assert.equal(t.zoneKind(doom), "discard");
});

// ---------------------------------------------------------------------------------------------------------------------
// 03 Bolster
// ---------------------------------------------------------------------------------------------------------------------

test("Bolster on a friendly character: search the top 10 encounter cards for a minion and reveal it", () => {
  const t = abilityTest(pack);
  const minion = t.encounterTop(HYDRA_MERCENARY);
  playWith(t, t.hand("03"), t.giveResources(2));
  t.answer("Brainstorm");
  t.answer("Hydra Mercenary");
  t.answerAll();
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.zoneKind(minion), "playArea"); // revealed: engaged with the player
  assert.equal(t.instance(minion).engagedWith, t.player);
});

test("Bolster on an enemy: find the Doctor Doom ally and put him into play", () => {
  const t = abilityTest(pack);
  const doom = t.deckTop("02");
  playWith(t, t.hand("03"), t.giveResources(2));
  t.answer("Rhino");
  t.answerAll();
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.zoneKind(doom), "playArea");
});

test("Bolster: a character already at its tough limit is not a valid target (review 4801845245)", () => {
  const t = abilityTest(pack);
  t.setStatus(t.villain, "tough");
  const doom = t.deckTop("02");
  const minion = t.encounterTop(HYDRA_MERCENARY);
  playWith(t, t.hand("03"), t.giveResources(2));
  assert.deepEqual(t.options(), ["Brainstorm"]); // Rhino, who has a tough card, is not offered
  t.answer("Brainstorm").answer("Hydra Mercenary").answerAll();
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.zoneKind(minion), "playArea");
  assert.equal(t.zoneKind(doom), "deck"); // the enemy branch never ran
});

test("Bolster and Inspire need a character that can take a tough card (review 4801845245)", () => {
  for (const code of ["03", "04"]) {
    const t = abilityTest(pack);
    t.setStatus(t.villain, "tough").setStatus(t.identity, "tough");
    const card = t.hand(code);
    t.giveResources(2);
    assert.equal(t.canPlay(card), false, code);
    t.setStatus(t.villain, "tough", 0);
    assert.equal(t.canPlay(card), true, code);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// 04 Inspire
// ---------------------------------------------------------------------------------------------------------------------

test("Inspire on a friendly character: a side scheme from the encounter deck is put into play (no When Revealed)", () => {
  const t = abilityTest(pack);
  const scheme = t.encounterTop("13"); // Mind Games, whose When Revealed must not resolve
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm");
  t.answer("Search the encounter deck for a side scheme");
  t.answer("Mind Games");
  assert.equal(t.zoneKind(scheme), "villainArea");
  assert.equal(t.prompt, null);
  assert.equal(t.threat(scheme), 3);
});

test("Inspire on a friendly character: a side scheme from a player's deck", () => {
  const t = abilityTest(pack);
  const scheme = t.deckTop("07");
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm");
  t.answer("Search a player's deck for a side scheme");
  t.answerAll();
  assert.equal(t.zoneKind(scheme), "villainArea");
});

// Review 4801845255: the player side scheme limit (1 in a one-player game), Universal Constant's exemption, the shuffle
// an empty search, and another player's deck (two seats).
const RHINO_SIDE_SCHEMES = ["01107", "01108", "01109"]; // Breakin' & Takin', Crowd Control, Bomb Scare
// The Protection deck's player side schemes: Universal Constant, Broad Theory, Dangerous Theory, Specialized Training,
// Establish Perimeter, Build Support, Superpower Training.
const PLAYER_SIDE_SCHEMES_IN_DECK = [
  "x.brainstorm-dh.07",
  "x.brainstorm-dh.08",
  "x.brainstorm-dh.09",
  "43021",
  "40020",
  "40027",
  "40059",
];
const shuffledZones = (t) => t.eventsOf("deckShuffled").map((e) => e.zone.kind);

test("Inspire at the player side scheme limit: the first player discards one, which may be the scheme just put into play", () => {
  for (const discarded of ["new", "old"]) {
    const t = abilityTest(pack);
    const broad = t.hand("08");
    t.play(broad).answerAll();
    const dangerous = t.deckTop("09");
    playWith(t, t.hand("04"), t.giveResources(2));
    t.answer("Brainstorm").answer("Search a player's deck for a side scheme").answer(dangerous);
    assert.deepEqual(shuffledZones(t), ["deck"]);
    assert.equal(t.prompt?.prompt.kind, "discardOverPlayerSideSchemeLimit");
    assert.equal(t.prompt.playerId, t.player);
    assert.deepEqual(t.options(), ["Broad Theory", "Dangerous Theory"]);
    const [gone, stays] = discarded === "new" ? [dangerous, broad] : [broad, dangerous];
    t.answer(gone);
    assert.equal(t.prompt, null);
    assert.equal(t.zoneKind(gone), "discard"); // discarded, not defeated: no Victory display
    assert.equal(t.zoneKind(stays), "villainArea");
    assert.equal(t.instance(stays).controllerId, t.player);
  }
});

test("Inspire: another player's deck: that deck alone is shuffled, the scheme enters under its owner's control and counts", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as("p2");
  const broad = t.hand("08");
  t.play(broad).answerAll();
  const dangerous = p2.deckTop("09");
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm").answer("Search a player's deck for a side scheme");
  assert.equal(t.prompt.prompt.kind, "choosePlayer");
  assert.deepEqual(t.options(), ["p1", "p2"]);
  t.answer("p2");
  assert.deepEqual(t.options(), ["Dangerous Theory"]); // p2's deck, not p1's
  t.answer(dangerous);
  assert.deepEqual(
    t.eventsOf("deckShuffled").map((e) => e.zone),
    [{ kind: "deck", playerId: "p2" }],
  );
  // Two players: the limit is 1, and every player side scheme counts whoever controls it. The first player chooses.
  assert.equal(t.prompt?.prompt.kind, "discardOverPlayerSideSchemeLimit");
  assert.equal(t.prompt.playerId, "p1");
  assert.deepEqual(t.options(), ["Broad Theory", "Dangerous Theory"]);
  t.answer(broad);
  assert.equal(t.prompt, null);
  assert.equal(t.zoneKind(dangerous), "villainArea");
  assert.equal(t.instance(dangerous).controllerId, "p2");
  assert.equal(t.zoneKind(broad), "discard");
});

test("Inspire: Universal Constant is not counted against the limit, either in play or put into play", () => {
  const t = abilityTest(pack);
  const uc = t.hand("07");
  t.play(uc).answerAll();
  const broad = t.hand("08");
  t.play(broad).answerAll();
  assert.equal(t.prompt, null);
  const dangerous = t.deckTop("09");
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm").answer("Search a player's deck for a side scheme").answer(dangerous);
  assert.deepEqual(t.options(), ["Broad Theory", "Dangerous Theory"]); // Universal Constant is not offered
  t.answer(broad);
  assert.equal(t.zoneKind(uc), "villainArea");
  assert.equal(t.zoneKind(dangerous), "villainArea");

  const u = abilityTest(pack);
  const broad2 = u.hand("08");
  u.play(broad2).answerAll();
  const uc2 = u.deckTop("07");
  playWith(u, u.hand("04"), u.giveResources(2));
  u.answer("Brainstorm").answer("Search a player's deck for a side scheme").answer(uc2);
  assert.equal(u.prompt, null); // no limit discard
  assert.equal(u.zoneKind(uc2), "villainArea");
  assert.equal(u.instance(uc2).controllerId, u.player);
  assert.equal(u.zoneKind(broad2), "villainArea");
});

test("Inspire: an encounter side scheme is not a player side scheme, so it never meets the limit; the encounter deck is shuffled", () => {
  const t = abilityTest(pack);
  const broad = t.hand("08");
  t.play(broad).answerAll();
  const scheme = t.encounterTop("01107"); // Breakin' & Takin'
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm").answer("Search the encounter deck for a side scheme").answer(scheme);
  assert.equal(t.prompt, null);
  assert.equal(t.zoneKind(scheme), "villainArea");
  assert.equal(t.zoneKind(broad), "villainArea");
  assert.deepEqual(shuffledZones(t), ["encounterDeck"]);
});

test("Inspire: a searched deck with no side scheme puts nothing into play, consumes no card and is still shuffled", () => {
  const t = abilityTest(pack);
  t.update((s) => ({
    ...s,
    encounterDecks: Object.fromEntries(
      Object.entries(s.encounterDecks).map(([id, pile]) => [
        id,
        { ...pile, deck: pile.deck.filter((x) => !RHINO_SIDE_SCHEMES.includes(s.instances[x].cardId)) },
      ]),
    ),
  }));
  const deckSizes = () => Object.values(t.state.encounterDecks).map((pile) => pile.deck.length);
  const before = deckSizes();
  const villainArea = [...t.state.villainArea];
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Brainstorm").answer("Search the encounter deck for a side scheme");
  assert.equal(t.prompt, null);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.deepEqual(deckSizes(), before);
  assert.deepEqual(t.state.villainArea, villainArea);
  assert.deepEqual(shuffledZones(t), ["encounterDeck"]);

  const u = abilityTest(pack);
  u.update((s) => ({
    ...s,
    players: s.players.map((p) => ({
      ...p,
      deck: p.deck.filter((x) => !PLAYER_SIDE_SCHEMES_IN_DECK.includes(s.instances[x].cardId)),
    })),
  }));
  const deckBefore = u.state.players[0].deck.length;
  const area = [...u.state.villainArea];
  playWith(u, u.hand("04"), u.giveResources(2));
  u.answer("Brainstorm").answer("Search a player's deck for a side scheme");
  assert.equal(u.prompt, null);
  assert.equal(u.state.players[0].deck.length, deckBefore);
  assert.deepEqual(u.state.villainArea, area);
  assert.deepEqual(shuffledZones(u), ["deck"]);
});

test("Inspire on an enemy: Brainstorm gets +1 THW, +1 ATK and +1 DEF", () => {
  const t = abilityTest(pack);
  playWith(t, t.hand("04"), t.giveResources(2));
  t.answer("Rhino");
  t.answerAll();
  t.setThreat(t.mainScheme, 10);
  t.basicThwart(t.identity, t.mainScheme).answerAll();
  assert.equal(t.threat(t.mainScheme), 6); // THW 3 + 1
});

// ---------------------------------------------------------------------------------------------------------------------
// 05 Leveraged Statistics
// ---------------------------------------------------------------------------------------------------------------------

test("Leveraged Statistics: X = THW + ATK + DEF (5), piercing", () => {
  const t = abilityTest(pack);
  t.setStatus(t.villain, "tough");
  playWith(t, t.hand("05"), t.giveResources(3));
  t.answerAll((s) => {
    const rhino = s.pendingChoice.options.find((o) => o.label === "Rhino");
    return rhino ? [rhino.optionId] : [];
  });
  assert.equal(t.statuses(t.villain).tough, 0);
  assert.equal(t.damage(t.villain), 5);
});

// ---------------------------------------------------------------------------------------------------------------------
// 06 Status Quotient
// ---------------------------------------------------------------------------------------------------------------------

test("Status Quotient: a tough card given to an enemy readies a friendly character", () => {
  const t = abilityTest(pack);
  t.setExhausted(t.identity);
  playWith(t, t.hand("06"), t.giveResources(2));
  t.answer("Rhino").answer("Tough");
  t.answer("Brainstorm");
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.exhausted(t.identity), false);
});

test("Status Quotient: a tough card given to a friendly character, or another status, readies nothing", () => {
  const t = abilityTest(pack);
  t.setExhausted(t.identity);
  playWith(t, t.hand("06"), t.giveResources(2));
  t.answer("Brainstorm").answer("Tough");
  assert.equal(t.prompt, null);
  assert.equal(t.exhausted(t.identity), true);

  const u = abilityTest(pack);
  u.setExhausted(u.identity);
  playWith(u, u.hand("06"), u.giveResources(2));
  u.answer("Rhino").answer("Stunned");
  assert.equal(u.prompt, null);
  assert.equal(u.statuses(u.villain).stunned, 1);
  assert.equal(u.exhausted(u.identity), true);
});

// Review 4806039200: the character must be able to take at least one status card, and each status is offered only if
// it can take that one (RRG 1.8 "Target", p. 43; "Status Cards", p. 41; "Stalwart", p. 40; "Choose (Option)", p. 12).
const KREE_LIEUTENANT = "16133"; // Galaxy's Most Wanted minion: guard, stalwart

test("Status Quotient: a Stalwart enemy at its tough limit is not offered; without a tough card it is offered Tough only", () => {
  const t = abilityTest(pack);
  const kree = t.encounterInPlay(KREE_LIEUTENANT);
  t.setStatus(kree, "tough");
  playWith(t, t.hand("06"), t.giveResources(2));
  assert.equal(t.prompt?.prompt.kind, "chooseTarget");
  assert.deepEqual([...t.options()].sort(), ["Brainstorm", "Rhino"]); // the Kree Lieutenant can take none of the three

  const u = abilityTest(pack);
  const kree2 = u.encounterInPlay(KREE_LIEUTENANT);
  u.setExhausted(u.identity);
  playWith(u, u.hand("06"), u.giveResources(2));
  assert.ok(u.options().includes("Kree Lieutenant"));
  u.answer("Kree Lieutenant");
  // Stalwart: it cannot be stunned or confused, so Tough is the only option and resolves without a choice; the
  // Tough-on-an-enemy branch then asks which friendly character to ready.
  assert.deepEqual(u.statuses(kree2), { stunned: 0, confused: 0, tough: 1 });
  assert.deepEqual(u.options(), ["Brainstorm"]);
  u.answer("Brainstorm");
  assert.deepEqual(u.statuses(kree2), { stunned: 0, confused: 0, tough: 1 });
  assert.equal(u.exhausted(u.identity), false);
  assert.equal(u.prompt, null);
});

test("Status Quotient: an already-stunned character is not offered a second stun", () => {
  const t = abilityTest(pack);
  t.setStatus(t.villain, "stunned");
  t.setExhausted(t.identity);
  playWith(t, t.hand("06"), t.giveResources(2));
  t.answer("Rhino");
  assert.deepEqual(t.options(), ["Confused", "Tough"]);
  t.answer("Tough").answer("Brainstorm");
  assert.deepEqual(t.statuses(t.villain), { stunned: 1, confused: 0, tough: 1 });
  assert.equal(t.exhausted(t.identity), false);
});

test("Status Quotient: a character holding all three status cards is not a target; with none able, it cannot be played", () => {
  const t = abilityTest(pack);
  for (const s of ["stunned", "confused", "tough"]) t.setStatus(t.villain, s);
  const card = t.hand("06");
  t.giveResources(2);
  playWith(t, card, t.hands.hand.filter((id) => id !== card));
  assert.deepEqual(t.options(), ["Brainstorm"]);

  const u = abilityTest(pack);
  for (const s of ["stunned", "confused", "tough"]) u.setStatus(u.villain, s).setStatus(u.identity, s);
  const card2 = u.hand("06");
  u.giveResources(2);
  assert.equal(u.canPlay(card2), false);
  u.setStatus(u.villain, "confused", 0);
  assert.equal(u.canPlay(card2), true);
});

// ---------------------------------------------------------------------------------------------------------------------
// 07 Universal Constant
// ---------------------------------------------------------------------------------------------------------------------

test("Universal Constant does not count against the player side scheme limit", () => {
  const t = abilityTest(pack);
  t.play(t.hand("07")).answerAll();
  t.play(t.hand("08"));
  assert.equal(t.prompt, null);
});

test("The player side scheme limit still applies to the other schemes", () => {
  const t = abilityTest(pack);
  t.play(t.hand("08")).answerAll();
  t.play(t.hand("09"));
  assert.equal(t.prompt?.prompt.kind, "discardOverPlayerSideSchemeLimit");
});

test("Universal Constant: when it would be defeated, 4 threat is placed instead and Brainstorm readies", () => {
  const t = abilityTest(pack);
  const uc = t.hand("07");
  t.play(uc).answerAll();
  t.basicThwart(t.identity, uc).answerAll();
  assert.equal(t.zoneKind(uc), "villainArea");
  assert.equal(t.threat(uc), 4);
  assert.equal(t.exhausted(t.identity), false);
});

test("Universal Constant in alter-ego form: 4 threat instead, but there is no Brainstorm to ready", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const uc = t.hand("07");
  t.play(uc).answerAll();
  t.setExhausted(t.identity);
  const doom = t.inPlay("02");
  t.basicThwart(doom, uc).answerAll();
  assert.equal(t.zoneKind(uc), "villainArea");
  assert.equal(t.threat(uc), 4);
  assert.equal(t.exhausted(t.identity), true);
});

// ---------------------------------------------------------------------------------------------------------------------
// 08 Broad Theory / 09 Dangerous Theory: threat lock
// ---------------------------------------------------------------------------------------------------------------------

for (const [code, name] of [
  ["08", "Broad Theory"],
  ["09", "Dangerous Theory"],
]) {
  test(`${name}: threat cannot be removed by a basic thwart, only by String Theory`, () => {
    const t = abilityTest(pack);
    const scheme = t.hand(code);
    t.play(scheme).answerAll();
    const refused = t.rejection({
      type: "basicThwart",
      playerId: t.player,
      thwarterInstanceId: t.identity,
      schemeInstanceId: scheme,
    });
    if (refused === null) {
      t.basicThwart(t.identity, scheme).answerAll();
    }
    assert.equal(t.threat(scheme), 2);
    // String Theory removes it (the positive case is above).
    t.setExhausted(t.identity, false);
    const m = engaged(t, HYDRA_MERCENARY);
    t.setStatus(m, "tough").setDamage(m, 1);
    t.basicAttack(t.identity, m);
    t.answer("Brainstorm").answer("Hydra Mercenary").answer(name).answerAll();
    assert.equal(t.zoneKind(scheme), "victoryDisplay");
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// 10 Battle Tactics
// ---------------------------------------------------------------------------------------------------------------------

test("Battle Tactics: draw a Tactic card, then choose one (ready your hero)", () => {
  const t = abilityTest(pack);
  const bt = t.inPlay("10");
  const drawn = t.deckTop("03"); // Bolster, Tactic
  engaged(t, HYDRA_MERCENARY);
  t.setExhausted(t.identity);
  t.useAbility(bt, "10.battle-tactics-action");
  assert.equal(t.zoneKind(drawn), "hand");
  assert.deepEqual(t.options(), ["Give a minion a tough status card", "Ready your hero"]);
  t.answer("Ready your hero");
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.exhausted(bt), true);
});

test("Battle Tactics: give a minion a tough card; in alter-ego form, change to hero form", () => {
  const t = abilityTest(pack);
  const bt = t.inPlay("10");
  t.deckTop("06");
  const m = engaged(t, HYDRA_MERCENARY);
  t.useAbility(bt, "10.battle-tactics-action").answer("Give a minion a tough status card").answerAll();
  assert.equal(t.statuses(m).tough, 1);

  const u = abilityTest(pack, { form: "alterEgo" });
  const bt2 = u.inPlay("10");
  u.deckTop("04");
  assert.equal(u.state.players[0].identity.form, "alterEgo");
  // No minion and no hero to ready: "Change to hero form" is the only option, so it resolves without a prompt.
  u.useAbility(bt2, "10.battle-tactics-action");
  assert.equal(u.state.players[0].identity.form, "hero");
});

test("Battle Tactics: a minion that already has a tough card is not offered the tough option (review 4801845245)", () => {
  const t = abilityTest(pack);
  const bt = t.inPlay("10");
  t.deckTop("03"); // Bolster, Tactic
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough");
  t.setExhausted(t.identity);
  // "Ready your hero" is then the only option, so it resolves without a prompt.
  t.useAbility(bt, "10.battle-tactics-action");
  assert.equal(t.prompt, null);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.statuses(m).tough, 1);
});

test("Battle Tactics: a drawn card without the Tactic trait gives no choice; once exhausted it cannot be used", () => {
  const t = abilityTest(pack);
  const bt = t.inPlay("10");
  const drawn = t.deckTop("11"); // Brainstorming, Condition
  t.useAbility(bt, "10.battle-tactics-action");
  assert.equal(t.zoneKind(drawn), "hand");
  assert.equal(t.prompt, null);
  assert.equal(t.canUse(bt, "10.battle-tactics-action"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// 11 Brainstorming (Focus)
// ---------------------------------------------------------------------------------------------------------------------

test("Brainstorming: a Tactic card paid for with only Focus resources costs 1 less", () => {
  const t = abilityTest(pack);
  t.inPlay("11");
  const status = t.hand("06"); // Status Quotient, cost 2, Tactic
  const focusPayer = t.hand("03"); // Bolster, Tactic (1 resource): gains Focus in hand
  assert.equal(t.canPlay(status), true);
  playWith(t, status, [focusPayer]);
  assert.equal(t.zoneKind(focusPayer), "discard");
  assert.equal(t.prompt?.prompt.kind, "chooseTarget"); // Status Quotient resolves
});

test("Brainstorming: no reduction when a non-Focus resource pays, nor without Brainstorming", () => {
  const t = abilityTest(pack);
  t.inPlay("11");
  const status = t.hand("06");
  const condition = t.hand("11"); // Brainstorming in hand: Condition, 1 resource, no Focus
  assert.equal(t.canPlay(status), false);
  assert.match(t.rejection(t.playCommand(status, { pay: [condition] })) ?? "", /insufficient|resource/i);

  const u = abilityTest(pack);
  const status2 = u.hand("06");
  const tactic = u.hand("03");
  assert.equal(u.canPlay(status2), false);
  assert.match(u.rejection(u.playCommand(status2, { pay: [tactic] })) ?? "", /insufficient|resource/i);
});

// ---------------------------------------------------------------------------------------------------------------------
// 12 The Maker
// ---------------------------------------------------------------------------------------------------------------------

test("The Maker: an attack of 3 or less damage is prevented while he has a tough card, which he keeps", () => {
  const t = abilityTest(pack);
  const maker = engaged(t, "12");
  t.setStatus(maker, "tough");
  t.basicAttack(t.identity, maker).answerAll();
  assert.equal(t.damage(maker), 0);
  assert.equal(t.statuses(maker).tough, 1);

  const doom = t.inPlay("02"); // ATK 3
  t.basicAttack(doom, maker).answerAll();
  assert.equal(t.damage(maker), 0);
  assert.equal(t.statuses(maker).tough, 1);
});

test("The Maker: without a tough card the attack's damage is dealt", () => {
  const t = abilityTest(pack);
  const maker = engaged(t, "12");
  t.basicAttack(t.identity, maker).answerAll();
  assert.equal(t.damage(maker), 1);
});

test("The Maker: damage that is not from an attack is not prevented (String Theory's 2 damage uses his tough card)", () => {
  const t = abilityTest(pack);
  const maker = engaged(t, "12");
  t.setStatus(maker, "tough");
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough");
  t.basicAttack(t.identity, m);
  t.answer("Brainstorm").answer("The Maker");
  assert.equal(t.statuses(maker).tough, 0);
  assert.equal(t.damage(maker), 0);
});

test("The Maker: an attack of more than 3 damage is not prevented", () => {
  const t = abilityTest(pack);
  const maker = engaged(t, "12");
  t.setStatus(maker, "tough");
  playWith(t, t.hand("05"), t.giveResources(3)); // 5 damage (piercing discards the tough card first)
  t.answer("The Maker");
  t.answerAll();
  assert.notEqual(t.zoneKind(maker), "playArea"); // defeated, then shuffled back (below)
});

test("The Maker: when he would be discarded from play, he is shuffled into the encounter deck instead", () => {
  const t = abilityTest(pack);
  const maker = engaged(t, "12");
  t.setDamage(maker, 2);
  t.basicAttack(t.identity, maker).answerAll();
  assert.equal(t.zoneKind(maker), "encounterDeck");
});

test("The Maker: discarded as a boost card (not from play), he goes to the encounter discard pile", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const maker = t.encounterTop("12"); // Rhino's scheme deals him as its boost card
  t.endTurn();
  t.answerAll();
  assert.ok(t.eventsOf("boostCardDealt").some((e) => e.instanceId === maker));
  assert.equal(t.zoneKind(maker), "encounterDiscard");
});

// ---------------------------------------------------------------------------------------------------------------------
// 13 Mind Games
// ---------------------------------------------------------------------------------------------------------------------

test("Mind Games: Psionic and Tactic cards cost 1 additional resource; other cards do not", () => {
  const t = abilityTest(pack);
  t.encounterInPlay("13", 3);
  const bolster = t.hand("03"); // cost 2, Tactic
  const condition = t.hand("11"); // 1 resource
  const tactic = t.hand("04"); // 1 resource
  assert.equal(t.canPlay(bolster), false); // 2 + 1 = 3 needed, 2 in hand
  assert.match(t.rejection(t.playCommand(bolster, { pay: [condition, tactic] })) ?? "", /insufficient|resource/i);
  const third = t.hand("06");
  assert.equal(t.canPlay(bolster), true);
  playWith(t, bolster, [condition, tactic, third]);
  assert.notEqual(t.zoneKind(bolster), "hand");

  const u = abilityTest(pack);
  u.encounterInPlay("13", 3);
  const brainstorming = u.hand("11"); // cost 1, Condition: unchanged
  const payer = u.hand("04");
  assert.equal(u.rejection(u.playCommand(brainstorming, { pay: [payer] })), null);
});

/**
 * Ends the turn in alter-ego form with these cards drawn up (hand size 6), Mind Games under a boost card for Rhino's
 * scheme, and stops at its When Revealed.
 */
const revealMindGames = (drawCodes) => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const mg = t.encounterTop("13");
  t.encounterTop(HYDRA_MERCENARY); // Rhino's boost card
  for (const code of drawCodes) t.deckTop(code);
  t.endTurn();
  t.answerAll(undefined, (s) => s.pendingChoice?.options.some((o) => /Place 2 threat/.test(o.label)));
  return { t, mg };
};

test("Mind Games When Revealed: discard a basic or aspect card, or place 2 threat", () => {
  const { t, mg } = revealMindGames(["01088", "01088", "01088", "01088", "01088", "01088"]); // basic resources
  const opts = t.options();
  assert.ok(opts.includes("Place 2 threat here"), opts.join(" | "));
  assert.ok(opts.includes("Discard a basic or aspect card from your hand"), opts.join(" | "));
  const before = t.threat(mg);
  t.answer("Place 2 threat here");
  assert.equal(t.threat(mg), before + 2);
});

test("Mind Games When Revealed: without a basic or aspect card in hand, only the threat", () => {
  // Hand size 6 in alter-ego form: six hero cards on top of the deck are the whole hand.
  const { t, mg } = revealMindGames(["03", "04", "05", "06", "03", "04"]);
  // A single option resolves without a prompt.
  assert.equal(t.prompt, null);
  assert.equal(t.threat(mg), 3 + 2);
  assert.equal(t.hands.hand.length, 6);
});

// ---------------------------------------------------------------------------------------------------------------------
// 14 Mind Manipulation
// ---------------------------------------------------------------------------------------------------------------------

test("Mind Manipulation: with 2 cards in hand, choose; cancel the event's effects, then discard this card", () => {
  const t = abilityTest(pack);
  const mm = t.inPlay("14", { attachTo: t.identity });
  t.hand("03");
  t.hand("04");
  const ev = t.hand("06");
  const [payer] = t.giveResources(1);
  playWith(t, ev, [payer]);
  // The interrupt comes after the cost is paid (review 4799439365): the resource is already spent.
  assert.equal(t.zoneKind(payer), "discard");
  assert.deepEqual(t.options(), [
    "Cancel those effects, then discard this card",
    "Cancel those effects and discard 2 cards from your hand, then remove this card from the game",
  ]);
  t.answer("Cancel those effects, then discard this card");
  t.answerAll();
  assert.equal(t.zoneKind(ev), "discard");
  assert.equal(t.eventsOf("statusGiven").length, 0); // Status Quotient's effects were cancelled
  assert.equal(t.hands.hand.length, 2);
  assert.notEqual(t.hostOf(mm), t.identity);
  assert.notEqual(t.zoneKind(mm), "removedFromGame");
  assert.equal(t.zoneKind(payer), "discard"); // the payment is not refunded
  // Discarded exactly once.
  assert.equal(t.eventsOf("cardMoved").filter((e) => e.instanceId === mm).length, 1);
});

test("Mind Manipulation: the second option needs 2 cards in hand; it removes this card from the game", () => {
  const t = abilityTest(pack);
  const mm1 = t.inPlay("14", { attachTo: t.identity });
  const ev1 = t.hand("06");
  playWith(t, ev1, t.giveResources(1));
  // An empty hand: only the first option, which resolves without a prompt.
  assert.equal(t.prompt, null);
  assert.equal(t.eventsOf("statusGiven").length, 0);
  assert.notEqual(t.hostOf(mm1), t.identity);

  const u = abilityTest(pack);
  const mm = u.inPlay("14", { attachTo: u.identity });
  u.hand("03");
  u.hand("04");
  playWith(u, u.hand("06"), u.giveResources(1));
  u.answer(/discard 2 cards/);
  assert.equal(u.eventsOf("statusGiven").length, 0);
  u.answerAll();
  assert.equal(u.hands.hand.length, 0);
  assert.equal(u.zoneKind(mm), "removedFromGame");
});

// ---------------------------------------------------------------------------------------------------------------------
// 15b Strained Relationships
// ---------------------------------------------------------------------------------------------------------------------

test("Strained Relationships: the Doctor Doom ally cannot enter play (played or found)", () => {
  const t = abilityTest(pack);
  t.inPlay("15b");
  const doom = t.hand("02");
  t.giveResources(3);
  assert.equal(t.canPlay(doom), false);

  const u = abilityTest(pack);
  u.inPlay("15b");
  const doomInDeck = u.deckTop("02");
  playWith(u, u.hand("03"), u.giveResources(2));
  u.answer("Rhino").answerAll();
  assert.equal(u.zoneKind(doomInDeck), "deck");
});

test("Strained Relationships: Doctor Doom already in play is discarded when it enters play", () => {
  // Drawn during the player phase (Battle Tactics' draw), so Doom's own end-of-villain-phase discard is not involved.
  const t = abilityTest(pack);
  const doom = t.inPlay("02");
  const bt = t.inPlay("10");
  const ob = t.deckTop("15b");
  t.useAbility(bt, "10.battle-tactics-action").answerAll();
  assert.equal(t.zoneKind(ob), "playArea");
  assert.equal(t.zoneKind(doom), "discard");
});

test("Strained Relationships: revealed in the villain phase, it is given to the Valeria Richards player and stays", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const ob = t.encounterTop("15b");
  t.encounterTop(HYDRA_MERCENARY); // Rhino's boost card
  t.endTurn();
  t.answerAll();
  assert.ok(t.eventsOf("encounterCardRevealed").some((e) => e.instanceId === ob));
  assert.equal(t.zoneKind(ob), "playArea");
});

test("Strained Relationships: Alter-Ego Action, spend 3 Focus resources to discard it", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  t.inPlay("11"); // Brainstorming: Tactic cards in hand gain Focus
  const ob = t.inPlay("15b");
  const pay = [t.hand("03"), t.hand("04"), t.hand("06")];
  t.useAbility(ob, "15b.strained-relationships-action", pay).answerAll();
  assert.notEqual(t.zoneKind(ob), "playArea");
  assert.match(t.zoneKind(ob) ?? "", /discard/i);
});

test("Strained Relationships: not in hero form, and not with resources that are not Focus", () => {
  const t = abilityTest(pack);
  t.inPlay("11");
  const ob = t.inPlay("15b");
  t.hand("03");
  t.hand("04");
  t.hand("06");
  assert.equal(t.canUse(ob, "15b.strained-relationships-action"), false);

  const u = abilityTest(pack, { form: "alterEgo" });
  const ob2 = u.inPlay("15b"); // no Brainstorming: the Tactic cards have no Focus
  const pay = [u.hand("03"), u.hand("04"), u.hand("06")];
  assert.ok(
    u.rejection({
      type: "useAbility",
      playerId: u.player,
      cardInstanceId: ob2,
      abilityId: "x.brainstorm-dh.15b.strained-relationships-action",
      payment: pay.map((fromHand) => ({ fromHand })),
    }),
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Review follow-ups (PR #95)
// ---------------------------------------------------------------------------------------------------------------------

/** String Theory up to its scheme step: a 1-damage Hydra Mercenary with a tough card, killed by its 2 damage. */
const stringTheoryToScheme = (t) => {
  const m = engaged(t, HYDRA_MERCENARY);
  t.setStatus(m, "tough").setDamage(m, 1);
  t.basicAttack(t.identity, m);
  t.answer("Brainstorm").answer("Hydra Mercenary");
};

test("String Theory: a partial threat removal is not a defeat, so no cards are drawn (review 4799439360)", () => {
  const t = abilityTest(pack);
  const scheme = t.encounterInPlay("13", 3); // Mind Games, 3 threat
  stringTheoryToScheme(t);
  const before = handCount(t);
  t.answer("Mind Games").answerAll();
  assert.equal(t.threat(scheme), 1);
  assert.equal(handCount(t), before);
});

test("String Theory: an ordinary side scheme defeated this way draws 2 (review 4799439360)", () => {
  const t = abilityTest(pack);
  const scheme = t.encounterInPlay("13", 2);
  stringTheoryToScheme(t);
  const before = handCount(t);
  t.answer("Mind Games").answerAll();
  assert.notEqual(t.zoneKind(scheme), "villainArea");
  assert.equal(handCount(t), before + 2);
});

test("String Theory: Universal Constant's replacement is not a defeat, so no cards are drawn (review 4799439360)", () => {
  const t = abilityTest(pack);
  const uc = t.hand("07");
  t.play(uc).answerAll(); // 2 threat
  stringTheoryToScheme(t);
  const before = handCount(t);
  t.answer("Universal Constant").answerAll();
  assert.equal(t.zoneKind(uc), "villainArea");
  assert.equal(t.threat(uc), 4);
  assert.equal(handCount(t), before);
});

test("String Theory: the main scheme at 0 threat is not defeated, so no cards are drawn", () => {
  const t = abilityTest(pack);
  t.setThreat(t.mainScheme, 2);
  stringTheoryToScheme(t);
  const before = handCount(t);
  t.answer(/./).answerAll(); // the main scheme is the only scheme
  assert.equal(t.threat(t.mainScheme), 0);
  assert.equal(handCount(t), before);
});

test("String Theory: a tough card discarded from an enemy by another character's attack triggers it (review 4799439347)", () => {
  // Custom ruling B3 (Quin, 2026-12-04): any discard of a tough card from an enemy, not only Brainstorm's own. Here
  // Rhino's tough card is lost to Doctor Doom's attack. (Rhino's attack discarding Brainstorm's own tough card is the
  // "character you control" test above.)
  const t = abilityTest(pack);
  t.setStatus(t.villain, "tough");
  const doom = t.inPlay("02");
  t.basicAttack(doom, t.villain);
  assert.ok(t.options().includes("Brainstorm"));
});
