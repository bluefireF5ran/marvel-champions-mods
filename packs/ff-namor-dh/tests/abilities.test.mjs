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

// One test (or more) per scripted ability, against the printed text, in the Namor scenario itself (The Deep enters play
// at setup; the encounter deck starts with 35 cards, so Namor is not Deep until it is cut to 15 or fewer).
// Run with `node --test "packs/ff-namor-dh/tests/*.test.mjs"`.
//
// The default hero is Spider-Man (01001a: ATK 2, HP 10). Fillers: Piranha Guards (14: no boost icon, no star; Guard
// only while not Deep) as a blank boost card; War Sharks (13: 1 boost icon). Ally: Black Cat (01002: HP 2).

const SCENARIO = "ff-namor-dh-namor";
const PIRANHA = "14";
const SHARKS = "13";
/** A dealt card with no When Revealed and no quickstrike: Giganto (16) only engages. */
const QUIET = "16";
/** Another quiet dealt card, for when Giganto is already in play: Defense Network (01125, a core side scheme). */
const QUIET2 = "01125";
const start = (opts = {}) => abilityTest(pack, { scenario: SCENARIO, ...opts });
const promptKind = (t) => t.prompt?.prompt.kind;
const deck = (t) => t.state.encounterDecks.e1.deck;
const discarded = (t) => t.state.encounterDecks.e1.discard;
const dug = (t, id) => discarded(t).includes(id);

/** Puts these cards on top of the encounter deck, the first listed on top. Returns their ids in the same order. */
function stack(t, ...codes) {
  const ids = [];
  for (const c of [...codes].reverse()) ids.unshift(t.encounterTop(c));
  return ids;
}

/**
 * Namor is Deep: cuts the encounter deck to its top `keep` cards, the rest to the discard pile. `stack` afterwards may
 * take its cards back from the discard pile, so keep 8 leaves room for 7 stacked cards (15 at most).
 */
function deepen(t, keep = 8) {
  t.update((s) => {
    const pile = s.encounterDecks.e1;
    return {
      ...s,
      encounterDecks: {
        ...s.encounterDecks,
        e1: { ...pile, deck: pile.deck.slice(0, keep), discard: [...pile.discard, ...pile.deck.slice(keep)] },
      },
    };
  });
  assert.ok(deck(t).length <= 15);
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

const setStage = (t, stageIndex) =>
  t.update((s) => ({ ...s, villains: s.villains.map((v) => ({ ...v, stageIndex, lastStageIndex: Math.max(v.lastStageIndex, stageIndex) })) }));

/** Runs the villain phase to its end (the next round's player phase). */
const villainPhase = (t, pick) => {
  t.endTurn();
  drive(t, pick);
  return t;
};

// ===========================================================================================================
// Setup (1A) and The Deep (17)
// ===========================================================================================================

test("04a Setup: 1B with 2[per_hero] threat; The Deep in play; outside a campaign Atlantis stays in the deck and nothing is discarded", () => {
  const t = start();
  assert.equal(t.threat(t.mainScheme), 2);
  assert.equal(t.zoneKind(t.instancesOf("17")[0]), "villainArea");
  assert.equal(t.zoneKind(t.instancesOf("10")[0]), "encounterDeck");
  assert.equal(discarded(t).length, 0);
  assert.equal(deck(t).length, 35);
  for (const g of t.instancesOf(PIRANHA)) assert.equal(t.zoneKind(g), "encounterDeck");
});

// ===========================================================================================================
// 01 Namor: Deep stats
// ===========================================================================================================

test("01 Namor I: not Deep, he attacks for 2 (ATK 2, a blank boost card)", () => {
  const t = start();
  stack(t, PIRANHA, PIRANHA);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2);
});

test("01 Namor I: Deep, +1 ATK: he attacks for 3", () => {
  const t = start();
  deepen(t);
  stack(t, PIRANHA, QUIET);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 3);
});

test("01 Namor I: Deep, +1 SCH: he schemes for 2 (+1 acceleration)", () => {
  const t = start({ form: "alterEgo" });
  const before = t.threat(t.mainScheme);
  deepen(t);
  stack(t, PIRANHA, PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 1 + 2);
  const u = start({ form: "alterEgo" });
  stack(u, PIRANHA, PIRANHA);
  villainPhase(u);
  assert.equal(u.threat(u.mainScheme) - before, 1 + 1, "not Deep: SCH 1");
});

test("01 Namor III: Deep, +1 SCH and +2 ATK: he attacks for 4; II Deep attacks for 3", () => {
  const t = start();
  setStage(t, 2);
  deepen(t);
  stack(t, PIRANHA, QUIET);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 4);
  const u = start();
  setStage(u, 1);
  deepen(u);
  stack(u, PIRANHA, QUIET);
  villainPhase(u);
  assert.equal(u.damage(u.identity), 3);
});

test("01 Namor III: Deep +1 SCH: he schemes for 3 (+1 acceleration); II: 3 too (SCH 2 +1)", () => {
  for (const stage of [1, 2]) {
    const t = start({ form: "alterEgo" });
    setStage(t, stage);
    deepen(t);
    const before = t.threat(t.mainScheme);
    stack(t, PIRANHA, PIRANHA);
    villainPhase(t);
    assert.equal(t.threat(t.mainScheme) - before, 1 + 3, `stage index ${stage}`);
  }
});

// ===========================================================================================================
// 01 Namor: "When a minion activates, discard the top card of the encounter deck unless Namor is Deep."
// ===========================================================================================================

test("01 Namor I-III: a minion activates: the top card is discarded (not Deep)", () => {
  for (const stage of [0, 1, 2]) {
    const t = start();
    setStage(t, stage);
    t.encounterInPlay("01101");
    const [boostCard, top, dealt] = stack(t, PIRANHA, PIRANHA, QUIET);
    villainPhase(t);
    assert.ok(dug(t, top), `stage index ${stage}: the top card after Namor's boost card was discarded`);
    assert.equal(t.zoneKind(dealt), "playArea", "the next card was dealt and revealed");
    void boostCard;
  }
});

test("01 Namor: while Deep, a minion's activation discards nothing", () => {
  const t = start();
  deepen(t);
  t.encounterInPlay("01101");
  const [, next] = stack(t, PIRANHA, QUIET, PIRANHA);
  const before = discarded(t).length;
  villainPhase(t);
  assert.equal(t.zoneKind(next), "playArea", "the card under the boost card was dealt, not discarded");
  assert.equal(discarded(t).length - before, 1, "only Namor's boost card");
});

// ===========================================================================================================
// 01 Namor II: When Revealed: Summon Neptune's Trident
// ===========================================================================================================

test("01 Namor II When Revealed: Neptune's Trident is summoned from the deck and attached to Namor", () => {
  const t = start();
  const [trident] = t.instancesOf("12");
  t.setDamage(t.villain, 11);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.state.villains[0].stageIndex, 1, "stage II");
  assert.equal(t.hostOf(trident), t.villain);
});

test("01 Namor II When Revealed: Summon also finds the Trident in the encounter discard pile", () => {
  const t = start();
  const [trident] = t.instancesOf("12");
  t.update((s) => ({
    ...s,
    encounterDecks: {
      ...s.encounterDecks,
      e1: { ...s.encounterDecks.e1, deck: s.encounterDecks.e1.deck.filter((x) => x !== trident), discard: [trident] },
    },
  }));
  t.setDamage(t.villain, 11);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.hostOf(trident), t.villain);
});

// ===========================================================================================================
// 05 Atlantean Skin
// ===========================================================================================================

test("05 Atlantean Skin: heals 3 from Namor; 3 healed, no surge; not Deep, no tough", () => {
  const t = start({ form: "alterEgo" });
  t.setDamage(t.villain, 5);
  const [, skin, next] = stack(t, PIRANHA, "05", PIRANHA);
  villainPhase(t);
  assert.equal(t.damage(t.villain), 2);
  assert.ok(dug(t, skin));
  assert.equal(t.zoneKind(next), "encounterDeck", "no surge");
  assert.equal(t.statuses(t.villain).tough ?? 0, 0);
});

test("05 Atlantean Skin: fewer than 3 healed: surge", () => {
  const t = start({ form: "alterEgo" });
  t.setDamage(t.villain, 1);
  const [, , next] = stack(t, PIRANHA, "05", PIRANHA);
  villainPhase(t);
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.zoneKind(next), "playArea", "surge revealed the next card");
});

test("05 Atlantean Skin: Deep: Namor also gets a tough status card", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  t.setDamage(t.villain, 4);
  stack(t, PIRANHA, "05", PIRANHA);
  villainPhase(t);
  assert.equal(t.statuses(t.villain).tough, 1);
  assert.equal(t.damage(t.villain), 1);
});

test("05 Atlantean Skin Boost: heals 3 from Namor", () => {
  const t = start();
  t.setDamage(t.villain, 4);
  stack(t, "05", QUIET);
  villainPhase(t);
  assert.equal(t.damage(t.villain), 1);
});

// ===========================================================================================================
// 06 Furious Strike
// ===========================================================================================================

const label = (t, re) => t.options().find((o) => re.test(o));

test("06 Furious Strike: take 2 indirect damage (no surge when not Deep)", () => {
  const t = start({ form: "alterEgo" });
  const [, strike, next] = stack(t, PIRANHA, "06", PIRANHA);
  villainPhase(t, (x) => (promptKind(x) === "chooseOne" || label(x, /indirect/) ? label(x, /indirect/) : undefined));
  assert.equal(t.damage(t.identity), 2);
  assert.ok(dug(t, strike));
  assert.equal(t.zoneKind(next), "encounterDeck", "no surge");
});

test("06 Furious Strike: discard 2 cards from your hand and the top 2 of the encounter deck", () => {
  const t = start({ form: "alterEgo" });
  const cards = [t.hand("01002"), t.hand("01003"), t.hand("01004")];
  const [, , a, b, c] = stack(t, PIRANHA, "06", PIRANHA, PIRANHA, PIRANHA);
  villainPhase(t, (x) => label(x, /^Discard 2 cards/));
  assert.equal(t.damage(t.identity), 0);
  assert.equal(cards.filter((id) => t.zoneKind(id) === "discard").length, 2, "2 hand cards discarded");
  assert.ok(dug(t, a) && dug(t, b), "the top 2 encounter cards discarded");
  assert.equal(t.zoneKind(c), "encounterDeck");
});

test("06 Furious Strike: Deep: surge", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  const [, , next] = stack(t, PIRANHA, "06", PIRANHA);
  villainPhase(t, (x) => label(x, /indirect/));
  assert.equal(t.damage(t.identity), 2);
  assert.equal(t.zoneKind(next), "playArea", "surge revealed the next card");
});

// ===========================================================================================================
// 07 Imperius Rex!
// ===========================================================================================================

const sideSchemes = (t, code) => t.instancesOf(code).filter((id) => t.zoneKind(id) === "villainArea");

test("07 Imperius Rex!: revealed when not Deep: 2 threat (no hinder)", () => {
  const t = start({ form: "alterEgo" });
  const [, rex] = stack(t, PIRANHA, "07", PIRANHA);
  villainPhase(t);
  assert.equal(t.zoneKind(rex), "villainArea");
  assert.equal(t.threat(rex), 2);
});

test("07 Imperius Rex!: revealed while Deep: hinder 1[per_hero], 3 threat", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  const [, rex] = stack(t, PIRANHA, "07", PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(rex), 3);
});

test("07 Imperius Rex!: Namor activates: 1 additional boost card, then (not Deep) the top 2 cards discarded", () => {
  const t = start({ form: "alterEgo" });
  t.encounterInPlay("07");
  const before = t.threat(t.mainScheme);
  // The owner's order (2026-12-05): the additional boost card (War Sharks, 1 icon) first, then the next 2 discarded
  // (Piranha Guards, no icon), then the activation's own boost card (War Sharks), then the fifth card is dealt.
  const top = stack(t, SHARKS, PIRANHA, PIRANHA, SHARKS, PIRANHA, PIRANHA);
  villainPhase(t);
  // Acceleration 1 + SCH 1 + 2 boost cards of 1 icon each (the discard first would leave a Piranha Guards boost: 1).
  assert.equal(t.threat(t.mainScheme) - before, 1 + 1 + 2);
  assert.deepEqual(top.map((id) => t.zoneKind(id)), ["encounterDiscard", "encounterDiscard", "encounterDiscard", "encounterDiscard", "playArea", "encounterDeck"]);
});

test("07 Imperius Rex!: while Deep, the additional boost card but no discard", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  t.encounterInPlay("07");
  const before = t.threat(t.mainScheme);
  const top = stack(t, SHARKS, SHARKS, PIRANHA, PIRANHA);
  villainPhase(t);
  // Acceleration 1 + SCH 2 (Deep) + 2 boost icons.
  assert.equal(t.threat(t.mainScheme) - before, 1 + 2 + 2);
  assert.deepEqual(top.map((id) => t.zoneKind(id)), ["encounterDiscard", "encounterDiscard", "playArea", "encounterDeck"], "2 boost cards, the third dealt");
});

test("07 Imperius Rex! Boost: reveal this card (the side scheme enters play)", () => {
  const t = start({ form: "alterEgo" });
  const [rex] = stack(t, "07", PIRANHA);
  villainPhase(t);
  assert.equal(t.zoneKind(rex), "villainArea");
  assert.equal(t.threat(rex), 2);
});

// ===========================================================================================================
// 08 Royal Authority
// ===========================================================================================================

test("08 Royal Authority: not Deep: 2 threat on the main scheme only", () => {
  const t = start({ form: "alterEgo" });
  const side = t.encounterInPlay("01125", 2); // Defense Network (crisis only)
  const before = t.threat(t.mainScheme);
  stack(t, PIRANHA, "08", PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 1 + 1 + 2);
  assert.equal(t.threat(side), 2);
});

test("08 Royal Authority: Deep: 2 threat on each scheme", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  const side = t.encounterInPlay("01125", 2); // Defense Network (crisis only)
  const before = t.threat(t.mainScheme);
  stack(t, PIRANHA, "08", PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 1 + 2 + 2);
  assert.equal(t.threat(side), 4);
});

// ===========================================================================================================
// 09 Wrath of the Sea
// ===========================================================================================================

test("09 Wrath of the Sea: 2 cards, both from the encounter deck: X = their boost icons (War Sharks 1 + Giganto 3)", () => {
  const t = start({ form: "alterEgo" });
  const [, , a, b, c] = stack(t, PIRANHA, "09", SHARKS, QUIET, PIRANHA);
  villainPhase(t, (x) => label(x, /encounter deck/));
  assert.ok(dug(t, a) && dug(t, b));
  assert.equal(t.zoneKind(c), "encounterDeck", "only 2");
  assert.equal(t.damage(t.identity), 4);
});

test("09 Wrath of the Sea: 1 from the hand, 1 from the deck: X counts only the encounter card (player cards print none)", () => {
  const t = start({ form: "alterEgo" });
  const hand = [t.hand("01002"), t.hand("01003")];
  const [, , a, b] = stack(t, PIRANHA, "09", QUIET, SHARKS);
  let n = 0;
  villainPhase(t, (x) => (label(x, /encounter deck/) ? (n++ === 0 ? label(x, /hand/) : label(x, /encounter deck/)) : undefined));
  assert.equal(hand.filter((id) => t.zoneKind(id) === "discard").length, 1);
  assert.ok(dug(t, a));
  assert.equal(t.zoneKind(b), "encounterDeck");
  assert.equal(t.damage(t.identity), 3);
});

test("09 Wrath of the Sea: Deep: 4 cards", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  const [, , ...rest] = stack(t, PIRANHA, "09", SHARKS, SHARKS, SHARKS, PIRANHA, PIRANHA);
  villainPhase(t, (x) => label(x, /encounter deck/));
  assert.deepEqual(rest.map((id) => dug(t, id)), [true, true, true, true, false]);
  assert.equal(t.damage(t.identity), 3);
});

// ===========================================================================================================
// 10 Atlantis
// ===========================================================================================================

const inPlayCount = (t, code) => t.instancesOf(code).filter((id) => ["playArea", "villainArea"].includes(t.zoneKind(id))).length;

test("10 Atlantis: not Deep, no hazard: 1 encounter card dealt", () => {
  const t = start({ form: "alterEgo" });
  t.encounterInPlay("10");
  stack(t, PIRANHA, PIRANHA, PIRANHA, PIRANHA);
  villainPhase(t);
  assert.equal(inPlayCount(t, PIRANHA), 1);
});

test("10 Atlantis: Deep, it gains [hazard]: 1 additional encounter card dealt", () => {
  const t = start({ form: "alterEgo" });
  deepen(t);
  t.encounterInPlay("10");
  stack(t, PIRANHA, PIRANHA, PIRANHA, PIRANHA);
  villainPhase(t);
  assert.equal(inPlayCount(t, PIRANHA), 2);
});

test("10 Atlantis: when Namor attacks, 1 additional boost card", () => {
  const t = start();
  t.encounterInPlay("10");
  stack(t, SHARKS, SHARKS, QUIET);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2 + 1 + 1, "ATK 2 and two boost cards of 1 icon");
});

test("10 Atlantis: not when Namor schemes", () => {
  const t = start({ form: "alterEgo" });
  t.encounterInPlay("10");
  const before = t.threat(t.mainScheme);
  const [, second] = stack(t, SHARKS, SHARKS, PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 1 + 1 + 1, "one boost card");
  assert.equal(t.zoneKind(second), "playArea", "the second card was dealt, not a boost card");
});

const handOf = (t, id = t.player) => t.state.players.find((p) => p.playerId === id).hand;
/** Empties a player's hand, then puts these player cards in it. */
function setHand(t, id, ...codes) {
  t.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === id ? { ...p, hand: [] } : p)) }));
  return codes.map((c) => t.as(id).hand(c));
}

test("10 Atlantis Hero Action: each hero discards 2 cards from hand, then Atlantis is discarded", () => {
  const t = start();
  const a = t.encounterInPlay("10");
  const cards = setHand(t, t.player, "01002", "01003", "01004");
  assert.ok(t.canUse(a, "10.hero-action"));
  t.useAbility(a, "10.hero-action");
  drive(t);
  assert.equal(cards.filter((id) => t.zoneKind(id) === "discard").length, 2);
  assert.equal(handOf(t).length, 1);
  assert.equal(t.zoneKind(a), "encounterDiscard");
});

test("10 Atlantis Hero Action: not with fewer than 2 cards in hand, not in alter-ego form", () => {
  const t = start();
  const a = t.encounterInPlay("10");
  setHand(t, t.player, "01002");
  assert.equal(t.canUse(a, "10.hero-action"), false, "1 card in hand");
  setHand(t, t.player, "01002", "01003");
  t.setForm("alterEgo");
  assert.equal(t.canUse(a, "10.hero-action"), false, "alter-ego form");
});

test("10 Atlantis Hero Action (two seats): both heroes discard 2; an alter-ego player neither pays nor blocks it", () => {
  for (const p2Form of ["hero", "alterEgo"]) {
    const t = start({ players: [{ form: p2Form }] });
    const a = t.encounterInPlay("10");
    setHand(t, "p1", "01002", "01003", "01004");
    setHand(t, "p2", ...(p2Form === "hero" ? ["01002", "01003", "01004"] : []));
    assert.ok(t.canUse(a, "10.hero-action"), p2Form);
    t.useAbility(a, "10.hero-action");
    drive(t);
    assert.equal(handOf(t, "p1").length, 1, p2Form);
    assert.equal(handOf(t, "p2").length, p2Form === "hero" ? 1 : 0, p2Form);
    assert.equal(t.zoneKind(a), "encounterDiscard", p2Form);
  }
});

// ===========================================================================================================
// 11 Ankle Wings
// ===========================================================================================================

/** Reveals Ankle Wings in a villain phase (it attaches to Namor); returns its id. */
function wings(t) {
  const [, w] = stack(t, PIRANHA, "11");
  villainPhase(t);
  assert.equal(t.hostOf(w), t.villain);
  return w;
}

test("11 Ankle Wings: its [acceleration] icon adds 1 threat in step 1", () => {
  const t = start({ form: "alterEgo" });
  wings(t);
  const before = t.threat(t.mainScheme);
  stack(t, PIRANHA, PIRANHA);
  villainPhase(t);
  assert.equal(t.threat(t.mainScheme) - before, 1 + 1 + 1, "acceleration 1 + icon 1 + SCH 1");
});

test("11 Ankle Wings: Deep, it gains [amplify]: each boost card gets 1 more icon", () => {
  for (const [isDeep, expected] of [[false, 2], [true, 3 + 1]]) {
    const t = start();
    wings(t);
    if (isDeep) deepen(t);
    const hp = t.damage(t.identity);
    stack(t, PIRANHA, QUIET);
    villainPhase(t);
    assert.equal(t.damage(t.identity) - hp, expected, isDeep ? "Deep: ATK 3, blank boost + 1 amplify" : "ATK 2, blank boost");
  }
});

test("11 Ankle Wings Hero Action: Namor gets a facedown boost card, you are dealt 1 encounter card, it is discarded", () => {
  const t = start();
  const w = wings(t);
  assert.ok(t.canUse(w, "11.hero-action"));
  t.useAbility(w, "11.hero-action");
  drive(t);
  assert.equal(t.zoneKind(w), "encounterDiscard");
  assert.equal(t.state.instances[t.villain].boostCards.length, 1);
  assert.equal(t.state.players.find((p) => p.playerId === t.player).dealtEncounter.length, 1);
});

test("11 Ankle Wings Hero Action: not in alter-ego form", () => {
  const t = start();
  const w = wings(t);
  t.setForm("alterEgo");
  assert.equal(t.canUse(w, "11.hero-action"), false);
});

test("11 Ankle Wings Hero Action (two seats): the player who uses it is dealt the card", () => {
  const t = start({ players: [{}] });
  const p2 = t.as("p2");
  const [, , w] = stack(t, PIRANHA, PIRANHA, "11", PIRANHA);
  t.endTurn();
  drive(t);
  p2.endTurn();
  drive(t);
  assert.equal(t.hostOf(w), t.villain, "Ankle Wings attached");
  assert.equal(t.activePlayer, "p2", "round 2 starts with p2");
  const dealt = (id) => t.state.players.find((p) => p.playerId === id).dealtEncounter.length;
  const before1 = dealt("p1");
  p2.useAbility(w, "11.hero-action");
  drive(t);
  assert.equal(dealt("p2"), 1);
  assert.equal(dealt("p1"), before1);
});

// ===========================================================================================================
// 12 Neptune's Trident
// ===========================================================================================================

function trident(t) {
  const [, tr] = stack(t, PIRANHA, "12");
  villainPhase(t);
  assert.equal(t.hostOf(tr), t.villain);
  return tr;
}

test("12 Neptune's Trident: Namor gains retaliate 1 when not Deep", () => {
  const t = start();
  trident(t);
  const hp = t.damage(t.identity);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.damage(t.identity) - hp, 1);
});

test("12 Neptune's Trident: retaliate 2 while Deep: 15 cards is Deep, 16 is not", () => {
  for (const [keep, expected] of [[15, 2], [16, 1]]) {
    const t = start();
    trident(t);
    t.update((s) => {
      const pile = s.encounterDecks.e1;
      return { ...s, encounterDecks: { ...s.encounterDecks, e1: { ...pile, deck: pile.deck.slice(0, keep), discard: [...pile.discard, ...pile.deck.slice(keep)] } } };
    });
    assert.equal(deck(t).length, keep);
    const hp = t.damage(t.identity);
    t.basicAttack(t.identity, t.villain);
    drive(t);
    assert.equal(t.damage(t.identity) - hp, expected, `${keep} cards`);
  }
});

/** Namor gets a facedown boost card from each of `n` Ankle Wings' Hero Actions, then the villain phase runs. */
function boostedAttack(t, n, form) {
  const ws = [];
  for (let i = 0; i < n; i++) ws.push(wings(t));
  stack(t, PIRANHA, PIRANHA, PIRANHA, PIRANHA, PIRANHA, PIRANHA);
  for (const w of ws) {
    t.useAbility(w, "11.hero-action");
    drive(t);
  }
  assert.equal(t.state.instances[t.villain].boostCards.length, n);
  if (form) t.setForm(form);
  villainPhase(t);
}

test("12 Neptune's Trident Forced Interrupt: Namor attacks with 3 boost cards: the Trident is discarded", () => {
  const t = start();
  const tr = trident(t);
  boostedAttack(t, 2);
  assert.equal(t.zoneKind(tr), "encounterDiscard", "2 facedown + the attack's own = 3");
});

test("12 Neptune's Trident Forced Interrupt: with 2 boost cards it stays attached", () => {
  const t = start();
  const tr = trident(t);
  boostedAttack(t, 1);
  assert.equal(t.hostOf(tr), t.villain, "1 facedown + the attack's own = 2");
});

test("12 Neptune's Trident Forced Interrupt: not when Namor schemes", () => {
  const t = start();
  const tr = trident(t);
  boostedAttack(t, 2, "alterEgo");
  assert.equal(t.hostOf(tr), t.villain);
});

// ===========================================================================================================
// 13 War Sharks, 14 Piranha Guards
// ===========================================================================================================

test("13 War Sharks / 14 Piranha Guards: Deep: quickstrike (they attack as they engage)", () => {
  for (const [code, atk] of [[SHARKS, 2], ["14", 1]]) {
    const t = start();
    deepen(t);
    stack(t, PIRANHA, code);
    villainPhase(t);
    assert.equal(t.damage(t.identity), 3 + atk, `${code}: Namor 3 (Deep) + the minion's quickstrike attack`);
  }
});

test("13 War Sharks / 14 Piranha Guards: not Deep: no quickstrike", () => {
  for (const code of [SHARKS, "14"]) {
    const t = start();
    stack(t, PIRANHA, code);
    villainPhase(t);
    assert.equal(t.damage(t.identity), 2, `${code}: only Namor's attack`);
  }
});

test("13 War Sharks / 14 Piranha Guards: their attacks gain piercing (the tough card is discarded and damage dealt)", () => {
  for (const [code, atk] of [[SHARKS, 2], ["14", 1]]) {
    const t = start();
    t.encounterInPlay(code);
    stack(t, QUIET, PIRANHA, QUIET);
    t.setStatus(t.villain, "stunned");
    t.setStatus(t.identity, "tough");
    villainPhase(t);
    assert.equal(t.statuses(t.identity).tough ?? 0, 0, `${code}: tough discarded`);
    assert.equal(t.damage(t.identity), atk, `${code}: piercing dealt the damage`);
  }
});

test("Hydra Mercenary (no piercing) control: the tough card prevents its attack", () => {
  const t = start();
  t.encounterInPlay("01101");
  stack(t, QUIET, PIRANHA, QUIET);
  t.setStatus(t.villain, "stunned");
  t.setStatus(t.identity, "tough");
  villainPhase(t);
  assert.equal(t.damage(t.identity), 0);
});

// ===========================================================================================================
// 15 Octopus Warrior, 16 Giganto
// ===========================================================================================================

/** Black Cat in play defends against the first minion attack. */
function allyDefends(t) {
  const cat = t.inPlay("01002");
  const pick = (x) => {
    if (promptKind(x) !== "declareDefender") return undefined;
    const o = x.prompt.options.find((op) => op.optionId === cat || /Black Cat/.test(op.label ?? ""));
    return o ? o.optionId : "No defense";
  };
  return { cat, pick };
}

test("15 Octopus Warrior: after it defeats an ally, discard the top 8 cards (not Deep)", () => {
  const t = start();
  t.encounterInPlay("15");
  const { cat, pick } = allyDefends(t);
  t.setStatus(t.villain, "stunned");
  stack(t, PIRANHA, QUIET); // the first is discarded as the minion activates
  const before = deck(t).length;
  villainPhase(t, pick);
  assert.equal(t.zoneKind(cat), "discard", "Black Cat defeated");
  assert.equal(before - deck(t).length, 1 + 8 + 1, "1 (a minion activates) + 8 + 1 dealt");
});

test("15 Octopus Warrior: while Deep, nothing is discarded", () => {
  const t = start();
  deepen(t);
  t.encounterInPlay("15");
  const { cat, pick } = allyDefends(t);
  t.setStatus(t.villain, "stunned");
  stack(t, QUIET);
  const before = deck(t).length;
  villainPhase(t, pick);
  assert.equal(t.zoneKind(cat), "discard");
  assert.equal(before - deck(t).length, 1, "only the dealt card");
});

test("15 Octopus Warrior: no ally defeated (undefended), nothing more discarded", () => {
  const t = start();
  t.encounterInPlay("15");
  t.setStatus(t.villain, "stunned");
  stack(t, PIRANHA, QUIET);
  const before = deck(t).length;
  villainPhase(t);
  assert.equal(t.damage(t.identity), 2);
  assert.equal(before - deck(t).length, 1 + 1);
});

test("16 Giganto: Deep, his attacks gain overkill (1 excess damage past Black Cat to the hero)", () => {
  for (const [isDeep, expected] of [[true, 1], [false, 0]]) {
    const t = start();
    if (isDeep) deepen(t);
    t.encounterInPlay("16");
    const { cat, pick } = allyDefends(t);
    t.setStatus(t.villain, "stunned");
    // Not Deep, the top card is discarded as Giganto activates; then a quiet card is dealt.
    if (isDeep) stack(t, QUIET2);
    else stack(t, PIRANHA, QUIET2);
    villainPhase(t, pick);
    assert.equal(t.zoneKind(cat), "discard");
    assert.equal(t.damage(t.identity), expected, `Deep ${isDeep}`);
  }
});

// ===========================================================================================================
// More than one seat: "you" is the player the card is revealed to; [per_hero] counts both
// ===========================================================================================================

/** Two seats, both in alter-ego form (Namor schemes against each); runs p1's and p2's turns and the villain phase. */
function twoSeatRound(t, pick) {
  const p2 = t.as("p2");
  t.endTurn();
  drive(t, pick);
  p2.endTurn();
  drive(t, pick);
}

test("06 Furious Strike (two seats): revealed to p2, p2 discards from p2's hand; p1's hand is untouched", () => {
  const t = start({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  const p2 = t.as("p2");
  // Two boost cards (one per activation), then p1's dealt card, then p2's.
  const [, , , strike] = stack(t, PIRANHA, PIRANHA, PIRANHA, "06", PIRANHA, PIRANHA, PIRANHA);
  twoSeatRound(t, (x) => label(x, /^Discard 2 cards/));
  assert.ok(dug(t, strike));
  const handOf = (id) => t.state.players.find((p) => p.playerId === id).hand;
  const discardOf = (id) => t.state.players.find((p) => p.playerId === id).discard;
  assert.equal(discardOf("p2").length, 2, "p2 discarded 2");
  assert.equal(discardOf("p1").length, 0, "p1 discarded none");
  void handOf;
  void p2;
});

test("07 Imperius Rex! (two seats): revealed while Deep: hinder 1[per_hero] = 2, 4 threat", () => {
  const t = start({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  deepen(t);
  const [, , rex] = stack(t, PIRANHA, PIRANHA, "07", PIRANHA);
  twoSeatRound(t);
  assert.equal(t.zoneKind(rex), "villainArea");
  assert.equal(t.threat(rex), 2 + 2);
});

test("01 Namor II When Revealed: a Trident already on Namor stays attached", () => {
  const t = start();
  const tr = trident(t);
  t.setDamage(t.villain, 11);
  t.basicAttack(t.identity, t.villain);
  drive(t);
  assert.equal(t.state.villains[0].stageIndex, 1);
  assert.equal(t.hostOf(tr), t.villain);
  assert.equal(t.instancesOf("12").filter((id) => t.hostOf(id) === t.villain).length, 1, "one Trident on Namor");
});
