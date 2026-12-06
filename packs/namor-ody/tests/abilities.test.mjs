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
// the text has a condition (Deep, form, payment, "another friendly character"). Run with
// `node --test "packs/namor-ody/tests/*.test.mjs"`.

// Base cards: Energy (01088, 2 [energy]), Genius (01089, 2 [mental]), Strength (01090, 2 [physical]), First Aid (01086, event,
// "Heal 2 damage from any character"), Med Team (01080, support), Mantis (19002, ally, "Action: Exhaust Mantis and deal
// 1 damage to her → heal 3 damage from an identity"), Hydra Mercenary (01101, minion), Ever Vigilant (17030, "Play only
// if your identity has the aerial trait").
const ENERGY = "01088";
const MENTAL = "01089";
const PHYSICAL = "01090";
const FIRST_AID = "01086";
const MED_TEAM = "01080";
const MANTIS = "19002";
const HYDRA_MERCENARY = "01101";
const EVER_VIGILANT = "17030";
const WILD = "46023"; // The Power in All of Us: a basic [wild] resource

const me = (t) => t.state.players.find((p) => p.playerId === t.player);
const handCount = (t) => me(t).hand.length;
const deckCount = (t) => me(t).deck.length;
const promptKind = (t) => t.prompt?.prompt.kind;

/** Leaves exactly `n` cards in the player's deck (the rest set aside by surgery). Deep: 15 or fewer. */
const setDeck = (t, n) =>
  t.update((s) => ({
    ...s,
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, deck: p.deck.slice(0, n) } : p)),
  }));

/** A minion engaged with the player (surgery: no reveal, no When Revealed). */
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

/** Answers prompts until `stop` says so (or none is left): `pick` names an option (null declines), else a default. */
function drive(t, pick = () => undefined, stop = () => false) {
  for (let i = 0; i < 80 && t.prompt && !stop(t) && !t.state.outcome; i++) {
    if (process.env.TRACE)
      console.log("PROMPT", promptKind(t), JSON.stringify(t.prompt.prompt).slice(0, 200), "|", t.options().join(" | "));
    const want = pick(t);
    if (want === null) t.decline();
    else if (Array.isArray(want)) t.answer(...want);
    else if (want !== undefined) t.answer(want);
    else if (promptKind(t) === "declareDefender") t.answer("No defense");
    else if (t.prompt.minSelections === 0) t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
}

/**
 * Uses a base card's ability. The harness's `useAbility` prefixes every dotted id with the pack's own prefix
 * (`abilityIdOf`), so a base ability ("19002.mantis-action") goes through `do`.
 */
const useBase = (t, card, abilityId, pay = []) =>
  t.do({ type: "useAbility", playerId: t.player, cardInstanceId: card, abilityId, payment: pay.map((fromHand) => ({ fromHand })) });

/** Stacks `code` to be dealt and revealed this villain phase (a filler on top is Rhino's boost card). */
function dealNext(t, code, boost = HYDRA_MERCENARY) {
  const card = t.encounterTop(code);
  t.encounterTop(boost);
  return card;
}

// ===========================================================================================================
// 01a Namor: Deep constant, Arrogance
// ===========================================================================================================

test("01a Deep: Namor gets +1 THW and +1 ATK with 15 cards in the deck", () => {
  const t = abilityTest(pack);
  setDeck(t, 15);
  t.setThreat(t.mainScheme, 10);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 7, "THW 2 + 1");
  const u = abilityTest(pack);
  setDeck(u, 15);
  const before = u.damage(u.villain);
  u.basicAttack(u.identity, u.villain);
  drive(u);
  assert.equal(u.damage(u.villain), before + 3, "ATK 2 + 1");
});

test("01a Deep: inactive with 16 cards in the deck", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  t.setThreat(t.mainScheme, 10);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 8, "printed THW 2");
});

test("01a Arrogance: another friendly character's Action targeting Namor (Mantis) discards 1 card from the hand", () => {
  const t = abilityTest(pack);
  const mantis = t.inPlay(MANTIS);
  t.setDamage(t.identity, 5);
  const kept = [t.hand(ENERGY), t.hand(MENTAL)];
  useBase(t, mantis, "19002.mantis-action");
  drive(t, (x) => (x.options().includes("Namor") ? "Namor" : undefined));
  assert.equal(t.damage(t.identity), 2, "healed 3");
  assert.equal(handCount(t), 1, "one card discarded");
  assert.equal(kept.filter((id) => t.zoneKind(id) === "discard").length, 1);
});

test("01a Arrogance: not Namor's own event (First Aid), not a support (Med Team), not in alter-ego form", () => {
  const t = abilityTest(pack);
  t.setDamage(t.identity, 5);
  const aid = t.hand(FIRST_AID);
  const pay = t.giveResources(1);
  t.hand(MENTAL);
  t.play(aid, { pay });
  drive(t, (x) => (x.options().includes("Namor") ? "Namor" : undefined));
  assert.equal(t.damage(t.identity), 3, "First Aid healed Namor");
  assert.equal(handCount(t), 1, "nothing discarded: Namor performed his own event");

  const u = abilityTest(pack);
  u.setDamage(u.identity, 5);
  const med = u.inPlay(MED_TEAM);
  u.setCounter(med, "medical", 3);
  u.hand(MENTAL);
  useBase(u, med, "01080.med-team-action");
  drive(u, (x) => (x.options().includes("Namor") ? "Namor" : undefined));
  assert.equal(u.damage(u.identity), 3, "Med Team healed Namor");
  assert.equal(handCount(u), 1, "a support performs nothing");

  const v = abilityTest(pack, { form: "alterEgo" });
  const mantis = v.inPlay(MANTIS);
  v.setDamage(v.identity, 5);
  v.hand(MENTAL);
  useBase(v, mantis, "19002.mantis-action");
  drive(v, (x) => (x.options().includes("Namor McKenzie") ? "Namor McKenzie" : undefined));
  assert.equal(v.damage(v.identity), 2);
  assert.equal(handCount(v), 1, "Arrogance is on the hero face");
});


// Arrogance is heard once per resolution of an ability, before its effect (game PR #1204, #1177, RRG 1.8 "Target",
// p. 42). Base cards: Wong (09002, ally, "Action: Exhaust Wong → choose to either heal 1 damage from your identity or
// …"), Tenacity (01093, upgrade, "Hero Action: Spend a [physical] resource and discard this card → ready your hero"),
// Adrenal Stims (04155, upgrade, "Hero Action: … → ready your hero and heal 5 damage from them").
const WONG = "09002";
const TENACITY = "01093";
const ADRENAL_STIMS = "04155";

/** Each hand card's discard and each heal of the identity, in order, from the events. */
const discardsAndHeals = (t, handCards) =>
  t.events
    .filter((e) => (e.type === "cardMoved" && handCards.includes(e.instanceId)) || (e.type === "damageHealed" && e.targetInstanceId === t.identity))
    .map((e) => (e.type === "cardMoved" ? "discard" : "heal"));

test("01a Arrogance: two separate Actions (Mantis used twice, then Wong) discard one card each, each before its heal", () => {
  const t = abilityTest(pack);
  const mantis = t.inPlay(MANTIS);
  const wong = t.inPlay(WONG);
  t.setDamage(t.identity, 9);
  const hand = [t.hand(ENERGY), t.hand(MENTAL), t.hand(PHYSICAL), t.hand(ENERGY)];
  const toNamor = (x) => (x.options().includes("Namor") ? "Namor" : undefined);
  useBase(t, mantis, "19002.mantis-action");
  drive(t, toNamor);
  assert.equal(handCount(t), 3);
  t.setExhausted(mantis, false);
  useBase(t, mantis, "19002.mantis-action");
  drive(t, toNamor);
  assert.equal(handCount(t), 2, "a second use of the same Action is a second resolution: a second discard");
  useBase(t, wong, "09002.wong-action");
  drive(t, (x) => (x.options().includes("Heal 1 damage from your identity") ? "Heal 1 damage from your identity" : undefined));
  assert.equal(handCount(t), 1);
  assert.equal(t.damage(t.identity), 9 - 3 - 3 - 1);
  assert.equal(hand.filter((id) => t.zoneKind(id) === "discard").length, 3);
  assert.deepEqual(discardsAndHeals(t, hand), ["discard", "heal", "discard", "heal", "discard", "heal"]);
});

test("01a Arrogance: an upgrade's Hero Action on your hero is Namor's own (Tenacity; Adrenal Stims readies and heals him: no discard)", () => {
  for (const code of [TENACITY, ADRENAL_STIMS]) {
    const t = abilityTest(pack);
    const upgrade = t.inPlay(code);
    t.setDamage(t.identity, 8);
    t.setExhausted(t.identity);
    const hand = [t.hand(MENTAL), t.hand(MENTAL)];
    const pay = code === TENACITY ? [t.hand(PHYSICAL)] : [];
    useBase(t, upgrade, code === TENACITY ? "01093.tenacity-action" : t.legal().map((a) => a.action).find((a) => a.instanceId === upgrade).abilityId, pay);
    drive(t);
    assert.equal(t.exhausted(t.identity), false, `${code}: Namor readied`);
    assert.equal(t.damage(t.identity), code === TENACITY ? 8 : 3);
    assert.deepEqual(hand.map((id) => t.zoneKind(id)), ["hand", "hand"], `${code}: nothing discarded`);
  }
});


// Two seats (SDK 1.4.0-pr1204.5 `players`): p2 plays Spider-Man (the first Core precon). Base cards: Morale Boost
// (29019, "Hero Action: Choose a hero. … that hero gets +1 THW, +1 ATK, and +1 DEF"), Cargo Hold (16170, upgrade, "Hero
// Action: Exhaust Cargo Hold → heal 1 damage from a friendly character. …"), Lead from the Front (01070, "Hero Action:
// Choose a player. Each character that player controls gets +1 THW and +1 ATK until the end of the phase").
const MORALE_BOOST = "29019";
const CARGO_HOLD = "16170";
const LEAD_FROM_THE_FRONT = "01070";
const pickNamor = (x) => (x.options().includes("Namor") ? "Namor" : x.options().includes("p1") ? "p1" : undefined);

test("01a Arrogance (two seats): another player's event (First Aid) on Namor: one discard, before the heal", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as(2);
  t.setDamage(t.identity, 5);
  const hand = [t.hand(MENTAL), t.hand(MENTAL)];
  const aid = p2.hand(FIRST_AID);
  p2.play(aid, { pay: p2.giveResources(1) });
  drive(t, pickNamor);
  assert.equal(t.damage(t.identity), 3);
  assert.equal(hand.filter((id) => t.zoneKind(id) === "discard").length, 1);
  assert.deepEqual(discardsAndHeals(t, hand), ["discard", "heal"]);
  assert.equal(t.zoneKind(aid), "discard");
});

test("01a Arrogance (two seats): one ability naming Namor in three effects (Morale Boost) discards once; two of them, twice", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as(2);
  const hand = [t.hand(MENTAL), t.hand(MENTAL), t.hand(MENTAL)];
  p2.play(p2.hand(MORALE_BOOST), { pay: p2.giveResources(1) });
  drive(t, pickNamor);
  assert.equal(handCount(t), 2, "targeted once per resolution");
  t.setThreat(t.mainScheme, 10);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 7, "THW 2 + 1: the boost resolved on Namor");
  p2.play(p2.hand(MORALE_BOOST), { pay: p2.giveResources(1) });
  drive(t, pickNamor);
  assert.equal(handCount(t), 1, "a second Morale Boost is a separate resolution");
  assert.equal(hand.filter((id) => t.zoneKind(id) === "discard").length, 2);
});

test("01a Arrogance (two seats): another player's upgrade's Hero Action (Cargo Hold, performed by their hero) on Namor discards", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as(2);
  t.setDamage(t.identity, 5);
  const hand = [t.hand(MENTAL), t.hand(MENTAL)];
  const hold = p2.inPlay(CARGO_HOLD);
  p2.do({ type: "useAbility", playerId: "p2", cardInstanceId: hold, abilityId: "16170.cargo-hold-action", payment: [] });
  drive(t, pickNamor);
  assert.equal(t.damage(t.identity), 4);
  assert.deepEqual(discardsAndHeals(t, hand), ["discard", "heal"]);
});

test("01a Arrogance (two seats): another player's support's Action on Namor is no character's (Med Team): no discard", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as(2);
  t.setDamage(t.identity, 5);
  const hand = [t.hand(MENTAL), t.hand(MENTAL)];
  const med = p2.inPlay(MED_TEAM);
  p2.setCounter(med, "medical", 3);
  p2.do({ type: "useAbility", playerId: "p2", cardInstanceId: med, abilityId: "01080.med-team-action", payment: [] });
  drive(t, pickNamor);
  assert.equal(t.damage(t.identity), 3);
  assert.deepEqual(hand.map((id) => t.zoneKind(id)), ["hand", "hand"]);
});

// Lead from the Front (01070) targets only the chosen player. Its +1 THW and +1 ATK is a lasting effect over "each
// character that player controls", not something aimed at those characters (RRG 1.8 p. 26; FFG Jubilee ruling,
// 2026-06-02; FFG ruling #26, 2023-06-15; confirmed by the game PR #1204 SDK thread), so Arrogance is not heard.
test("01a Arrogance (two seats): Lead from the Front choosing Namor's player does not target Namor: no discard", () => {
  const t = abilityTest(pack, { players: [{}] });
  const p2 = t.as(2);
  const hand = [t.hand(MENTAL), t.hand(MENTAL)];
  p2.play(p2.hand(LEAD_FROM_THE_FRONT), { pay: p2.giveResources(2) });
  drive(t, pickNamor);
  assert.equal(hand.filter((id) => t.zoneKind(id) === "discard").length, 0);
});

// ===========================================================================================================
// 01b Namor McKenzie: Deep +2 REC, Symbol of Royalty
// ===========================================================================================================

test("01b Deep: Namor McKenzie gets +2 REC (recovers 6) with 15 cards; 4 with 16", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  setDeck(t, 15);
  t.setDamage(t.identity, 10);
  t.basicRecover();
  drive(t);
  assert.equal(t.damage(t.identity), 4);
  const u = abilityTest(pack, { form: "alterEgo" });
  setDeck(u, 16);
  u.setDamage(u.identity, 10);
  u.basicRecover();
  drive(u);
  assert.equal(u.damage(u.identity), 6);
});

test("01b Symbol of Royalty: Setup puts Neptune's Trident in the opening hand, then the deck is shuffled", () => {
  const t = abilityTest(pack, { keepOpeningHand: true });
  const tridents = t.instancesOf("09");
  assert.equal(tridents.length, 1);
  assert.equal(t.zoneKind(tridents[0]), "hand");
  assert.equal(handCount(t), 7, "6 (alter-ego hand size) + the Trident");
});

// ===========================================================================================================
// 02 Atlantean Skin
// ===========================================================================================================

test("02 Atlantean Skin: a tough status card; Deep draws 1", () => {
  const t = abilityTest(pack);
  setDeck(t, 15);
  const pay = t.giveResources(1);
  t.play(t.hand("02"), { pay });
  drive(t);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(handCount(t), 1, "drew 1");
});

test("02 Atlantean Skin: no draw with 16 cards", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  const pay = t.giveResources(1);
  t.play(t.hand("02"), { pay });
  drive(t);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(handCount(t), 0);
});

// ===========================================================================================================
// 03 Furious Strike
// ===========================================================================================================

test("03 Furious Strike: 7 damage; Deep readies Namor", () => {
  const t = abilityTest(pack);
  setDeck(t, 15);
  t.setExhausted(t.identity);
  const before = t.damage(t.villain);
  const pay = t.giveResources(3);
  t.play(t.hand("03"), { pay });
  drive(t, (x) => (promptKind(x) === "chooseTarget" ? "Rhino" : undefined));
  assert.equal(t.damage(t.villain), before + 7);
  assert.equal(t.exhausted(t.identity), false);
});

test("03 Furious Strike: Namor stays exhausted with 16 cards; not playable in alter-ego form", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  t.setExhausted(t.identity);
  const pay = t.giveResources(3);
  t.play(t.hand("03"), { pay });
  drive(t, (x) => (promptKind(x) === "chooseTarget" ? "Rhino" : undefined));
  assert.equal(t.exhausted(t.identity), true);
  const u = abilityTest(pack, { form: "alterEgo" });
  u.giveResources(3);
  assert.equal(u.whyNot(u.hand("03"))?.reason, "wrong_form");
});

// ===========================================================================================================
// 04 Imperius Rex!
// ===========================================================================================================

test("04 Imperius Rex!: on a basic thwart, deal 1 damage to an enemy, then keep 1 of the top 2 cards and discard the other", () => {
  const t = abilityTest(pack);
  const rex = t.hand("04");
  const second = t.deckTop(FIRST_AID);
  const first = t.deckTop(MED_TEAM);
  t.setThreat(t.mainScheme, 10);
  const before = t.damage(t.villain);
  t.basicThwart(t.identity, t.mainScheme);
  assert.ok(t.options().includes("Imperius Rex!"), t.options().join(" | "));
  t.answer("Imperius Rex!");
  drive(t, (x) => {
    if (x.options().includes("Deal 1 damage to an enemy")) return "Deal 1 damage to an enemy";
    if (x.options().includes("Rhino")) return "Rhino";
    if (x.options().includes("Med Team")) return "Med Team";
    return undefined;
  });
  assert.equal(t.zoneKind(rex), "discard");
  assert.equal(t.damage(t.villain), before + 1);
  assert.equal(t.zoneKind(first), "hand", "kept");
  assert.equal(t.zoneKind(second), "discard", "the other is discarded");
});

test("04 Imperius Rex!: the other option removes 1 threat; not offered for a recovery in alter-ego form", () => {
  const t = abilityTest(pack);
  t.hand("04");
  t.setThreat(t.mainScheme, 10);
  const before = t.damage(t.villain);
  t.basicAttack(t.identity, t.villain);
  t.answer("Imperius Rex!");
  drive(t, (x) => (x.options().includes("Remove 1 threat from a scheme") ? "Remove 1 threat from a scheme" : undefined));
  assert.equal(t.threat(t.mainScheme), 9);
  assert.equal(t.damage(t.villain), before + 2, "only the attack's 2");

  const u = abilityTest(pack, { form: "alterEgo" });
  u.hand("04");
  u.setDamage(u.identity, 4);
  u.basicRecover();
  assert.ok(!u.options().includes("Imperius Rex!"), "a Hero Interrupt");
});


/** The order of these card moves and deck events: `<id>:<zone>`, `shuffle`, `dealt`. */
const moveOrder = (t, ids) =>
  t.events
    .filter((e) => (e.type === "cardMoved" && ids.includes(e.instanceId)) || e.type === "deckShuffled" || e.type === "encounterCardDealt")
    .map((e) => (e.type === "cardMoved" ? `${e.instanceId}:${e.to.kind}` : e.type === "deckShuffled" ? "shuffle" : "dealt"));

test("04 Imperius Rex!: one card left: it is added to hand, the deck resets, and nothing of the new deck is discarded", () => {
  const t = abilityTest(pack);
  const rex = t.hand("04");
  setDeck(t, 0);
  const last = t.deckTop(MED_TEAM);
  const pile = [t.discard(MENTAL), t.discard(PHYSICAL)];
  t.basicAttack(t.identity, t.villain);
  t.answer("Imperius Rex!");
  drive(t, (x) => (x.options().includes("Deal 1 damage to an enemy") ? "Deal 1 damage to an enemy" : x.options().includes("Rhino") ? "Rhino" : undefined));
  assert.equal(t.zoneKind(last), "hand");
  assert.deepEqual(pile.map((id) => t.zoneKind(id)), ["deck", "deck"], "the reset deck keeps both cards");
  assert.equal(deckCount(t), 2);
  assert.equal(t.zoneKind(rex), "discard", "the deck reset before Imperius Rex! entered the discard pile");
  assert.equal(t.eventsOf("encounterCardDealt").length, 1, "one encounter card for the reset");
  assert.deepEqual(moveOrder(t, [last, rex]), [`${rex}:resolving`, `${last}:hand`, "shuffle", "dealt", `${rex}:discard`]);
});

test("04 Imperius Rex!: two cards left: the other is discarded, then the deck resets with it; nothing else is discarded", () => {
  const t = abilityTest(pack);
  const rex = t.hand("04");
  setDeck(t, 0);
  const second = t.deckTop(FIRST_AID);
  const first = t.deckTop(MED_TEAM);
  const pile = [t.discard(MENTAL)];
  t.basicAttack(t.identity, t.villain);
  t.answer("Imperius Rex!");
  drive(t, (x) => {
    if (x.options().includes("Deal 1 damage to an enemy")) return "Deal 1 damage to an enemy";
    if (x.options().includes("Rhino")) return "Rhino";
    if (promptKind(x) === "chooseCards") return "First Aid";
    return undefined;
  });
  assert.equal(t.zoneKind(second), "hand", "kept");
  assert.equal(t.zoneKind(first), "deck", "discarded, then shuffled into the new deck");
  assert.equal(t.zoneKind(pile[0]), "deck");
  assert.equal(deckCount(t), 2);
  assert.equal(t.zoneKind(rex), "discard");
  assert.equal(t.eventsOf("encounterCardDealt").length, 1);
  assert.deepEqual(moveOrder(t, [first, second, rex]), [
    `${rex}:resolving`,
    `${second}:hand`,
    `${first}:discard`,
    "shuffle",
    "dealt",
    `${rex}:discard`,
  ]);
});

test("04 Imperius Rex!: three or more cards: only the two looked at move; the third stays on top", () => {
  const t = abilityTest(pack);
  setDeck(t, 0);
  const third = t.deckTop(MED_TEAM);
  const second = t.deckTop(FIRST_AID);
  const first = t.deckTop(MANTIS);
  t.hand("04");
  t.basicAttack(t.identity, t.villain);
  t.answer("Imperius Rex!");
  drive(t, (x) => {
    if (x.options().includes("Deal 1 damage to an enemy")) return "Deal 1 damage to an enemy";
    if (x.options().includes("Rhino")) return "Rhino";
    if (promptKind(x) === "chooseCards") return "Mantis";
    return undefined;
  });
  assert.deepEqual([first, second, third].map((id) => t.zoneKind(id)), ["hand", "discard", "deck"]);
  assert.deepEqual(me(t).deck, [third]);
  assert.equal(t.eventsOf("encounterCardDealt").length, 0);
});

test("04 Imperius Rex!: with no threat on any scheme only the damage option is offered; damage a tough card prevents still lets the look resolve", () => {
  const t = abilityTest(pack);
  t.hand("04");
  t.setThreat(t.mainScheme, 0);
  t.setStatus(t.villain, "tough", 1);
  const second = t.deckTop(FIRST_AID);
  const first = t.deckTop(MED_TEAM);
  t.basicAttack(t.identity, t.villain);
  t.answer("Imperius Rex!");
  const kinds = [];
  drive(t, (x) => {
    kinds.push(promptKind(x));
    if (x.options().includes("Rhino")) return "Rhino";
    if (promptKind(x) === "chooseCards") return "Med Team";
    return undefined;
  });
  assert.ok(!kinds.includes("chooseOption"), "no choice: the threat option is not offered");
  assert.equal(t.statuses(t.villain).tough, 0, "the 1 damage was prevented by the tough card");
  assert.equal(t.damage(t.villain), 2, "only the basic attack's damage");
  assert.equal(t.eventsOf("thenSkipped").length, 0);
  assert.deepEqual([first, second].map((id) => t.zoneKind(id)), ["hand", "discard"]);
});

// ===========================================================================================================
// 05 Royal Authority
// ===========================================================================================================

test("05 Royal Authority: thwart 3; Deep removes 2 more from a scheme", () => {
  const t = abilityTest(pack);
  setDeck(t, 15);
  t.setThreat(t.mainScheme, 10);
  const pay = t.giveResources(2);
  t.play(t.hand("05"), { pay });
  drive(t);
  assert.equal(t.threat(t.mainScheme), 5);
  const u = abilityTest(pack);
  setDeck(u, 16);
  u.setThreat(u.mainScheme, 10);
  const pay2 = u.giveResources(2);
  u.play(u.hand("05"), { pay: pay2 });
  drive(u);
  assert.equal(u.threat(u.mainScheme), 7, "no Deep: 3 only");
});

// ===========================================================================================================
// 06 Wrath of the Sea
// ===========================================================================================================

test("06 Wrath of the Sea: 10 damage to one enemy without Deep", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  const m = engaged(t, HYDRA_MERCENARY);
  const before = t.damage(t.villain);
  const pay = t.giveResources(4);
  t.play(t.hand("06"), { pay });
  drive(t, (x) => (x.options().includes("Rhino") ? "Rhino" : undefined));
  assert.equal(t.damage(t.villain), before + 10);
  assert.equal(t.damage(m), 0);
});

test("06 Wrath of the Sea: Deep divides the 10 among enemies as you choose", () => {
  const t = abilityTest(pack);
  setDeck(t, 15);
  const m = engaged(t, HYDRA_MERCENARY);
  const before = t.damage(t.villain);
  t.play(t.hand("06"), { pay: t.giveResources(4) });
  assert.equal(t.prompt?.prompt.kind, "divide");
  const rhino = Array.from({ length: 8 }, (_, i) => `Rhino (${i + 1})`);
  t.answer(...rhino, "Hydra Mercenary (1)", "Hydra Mercenary (2)");
  drive(t);
  assert.equal(t.damage(t.villain), before + 8);
  assert.equal(t.damage(m), 2);
});

// ===========================================================================================================
// 07 Atlantis
// ===========================================================================================================

test("07 Atlantis: +1 hand size; +2 with Deep", () => {
  const base = abilityTest(pack);
  setDeck(base, 30);
  base.endTurn();
  assert.equal(handCount(base), 4, "Namor's printed hand size");
  const t = abilityTest(pack);
  setDeck(t, 30);
  t.inPlay("07");
  t.endTurn();
  assert.equal(handCount(t), 5, "4 + 1");
  const u = abilityTest(pack);
  setDeck(u, 15);
  u.inPlay("07");
  u.endTurn();
  assert.equal(handCount(u), 6, "4 + 2");
});

test("07 Atlantis: the end-of-turn draw that crosses into Deep keeps drawing to the new hand size", () => {
  // 20 cards: after the 5th draw the deck holds 15, Deep switches on and the hand size becomes 6 (the draw is
  // "until" the hand size, read as it goes).
  const t = abilityTest(pack);
  setDeck(t, 20);
  t.inPlay("07");
  t.endTurn();
  assert.equal(handCount(t), 6);
});

test("07 Atlantis Action: exhaust → discard the top 4 cards of the deck", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const atlantis = t.inPlay("07");
  const top = [t.deckTop(FIRST_AID), t.deckTop(FIRST_AID), t.deckTop(FIRST_AID), t.deckTop(FIRST_AID)];
  const fifth = me(t).deck[4];
  t.useAbility(atlantis, "07.atlantis-action");
  drive(t, (x) => (x.options().some((l) => /^Discard the top 4/.test(l)) ? /^Discard the top 4/ : undefined));
  assert.equal(t.exhausted(atlantis), true);
  for (const id of top) assert.equal(t.zoneKind(id), "discard");
  assert.equal(t.zoneKind(fifth), "deck");
});

test("07 Atlantis Action: or shuffle the bottom-most 4 cards of the discard pile into the deck", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const atlantis = t.inPlay("07");
  // `discard` adds to the bottom of the pile: the first two are on top, the last four are the bottom-most.
  const topTwo = [t.discard(MED_TEAM), t.discard(MED_TEAM)];
  const bottomFour = [t.discard(FIRST_AID), t.discard(FIRST_AID), t.discard(FIRST_AID), t.discard(FIRST_AID)];
  const before = deckCount(t);
  t.useAbility(atlantis, "07.atlantis-action");
  drive(t, (x) => (x.options().some((l) => /^Shuffle the bottom-most/.test(l)) ? /^Shuffle the bottom-most/ : undefined));
  for (const id of bottomFour) assert.equal(t.zoneKind(id), "deck");
  for (const id of topTwo) assert.equal(t.zoneKind(id), "discard");
  assert.equal(deckCount(t), before + 4);
});

test("07 Atlantis Action: an Alter-Ego Action, once (exhaust cost)", () => {
  const t = abilityTest(pack);
  const atlantis = t.inPlay("07");
  assert.equal(t.canUse(atlantis, "07.atlantis-action"), false, "not in hero form");
  const u = abilityTest(pack, { form: "alterEgo" });
  const a2 = u.inPlay("07");
  u.setExhausted(a2);
  assert.equal(u.canUse(a2, "07.atlantis-action"), false, "exhausted");
});

// ===========================================================================================================
// 08 Ankle Wings
// ===========================================================================================================

test("08 Ankle Wings: with another copy in play your hero is Aerial (Ever Vigilant is playable)", () => {
  const t = abilityTest(pack);
  t.inPlay("08", { attachTo: t.identity });
  t.inPlay("08", { attachTo: t.identity });
  t.giveResources(3);
  const ev = t.hand(EVER_VIGILANT);
  assert.equal(t.canPlay(ev), true, JSON.stringify(t.whyNot(ev)));
});

test("08 Ankle Wings: a single copy gives no Aerial", () => {
  const t = abilityTest(pack);
  t.inPlay("08", { attachTo: t.identity });
  t.giveResources(3);
  const ev = t.hand(EVER_VIGILANT);
  assert.equal(t.canPlay(ev), false);
});

test("08 Ankle Wings Resource: exhaust it for an [energy] resource", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  const wings = t.inPlay("08", { attachTo: t.identity });
  t.giveResources(1);
  const strike = t.hand("03");
  const cmd = t.playCommand(strike);
  assert.ok(cmd.payment.some((p) => p.ability?.abilityId === "x.namor-ody.08.ankle-wings-resource"));
  t.do(cmd);
  drive(t, (x) => (x.options().includes("Rhino") ? "Rhino" : undefined));
  assert.equal(t.zoneKind(strike), "discard");
  assert.equal(t.exhausted(wings), true);
  assert.equal(t.canPlay(t.hand("03")), false, "exhausted: no second resource");
});

// ===========================================================================================================
// 09 Neptune's Trident
// ===========================================================================================================

test("09 Neptune's Trident: retaliate 1 in hero form", () => {
  const t = abilityTest(pack);
  t.inPlay("09", { attachTo: t.identity });
  const before = t.damage(t.villain);
  t.endTurn();
  drive(t, undefined, (x) => x.eventsOf("attackResolved").length > 0);
  assert.equal(t.damage(t.villain), before + 1);
});

test("09 Neptune's Trident: after an event paid with [energy], a Namor card on top goes to the hand", () => {
  const t = abilityTest(pack);
  setDeck(t, 20);
  t.inPlay("09", { attachTo: t.identity });
  const top = t.deckTop("05"); // Royal Authority: a Namor card
  const aid = t.hand(FIRST_AID);
  const energy = t.hand(ENERGY);
  t.play(aid, { pay: [energy] });
  assert.ok(t.options().includes("Neptune's Trident"), t.options().join(" | "));
  t.answer("Neptune's Trident");
  drive(t);
  assert.equal(t.zoneKind(top), "hand");
});

test("09 Neptune's Trident: a non-Namor card stays discarded; no trigger for a [physical] payment", () => {
  const t = abilityTest(pack);
  t.inPlay("09", { attachTo: t.identity });
  const top = t.deckTop(MED_TEAM);
  t.play(t.hand(FIRST_AID), { pay: [t.hand(ENERGY)] });
  t.answer("Neptune's Trident");
  drive(t);
  assert.equal(t.zoneKind(top), "discard");

  const u = abilityTest(pack);
  u.inPlay("09", { attachTo: u.identity });
  const top2 = u.deckTop("05");
  u.play(u.hand(FIRST_AID), { pay: [u.hand(PHYSICAL)] });
  assert.ok(!u.options().includes("Neptune's Trident"));
  drive(u);
  assert.equal(u.zoneKind(top2), "deck");
});

test("09 Neptune's Trident: a [wild] resource counts; a Hero Response, so not in alter-ego form", () => {
  const t = abilityTest(pack);
  t.inPlay("09", { attachTo: t.identity });
  const top = t.deckTop("05");
  t.play(t.hand(FIRST_AID), { pay: [t.hand(WILD)] });
  // The prompt asks the type each [wild] resource is spent as (RRG 1.8 "Wild Resource", p. 48; "wild counts as a type
  // only when spent", #717/#718): spent as [energy], it is "a [energy] resource".
  if (/Wild/.test(t.options()[0] ?? "")) t.answer(...t.options().filter((l) => /: energy$/.test(l)));
  assert.ok(t.options().includes("Neptune's Trident"), t.options().join(" | "));
  t.answer("Neptune's Trident");
  drive(t);
  assert.equal(t.zoneKind(top), "hand");

  const u = abilityTest(pack, { form: "alterEgo" });
  u.inPlay("09", { attachTo: u.identity });
  const top2 = u.deckTop("05");
  u.play(u.hand(FIRST_AID), { pay: [u.hand(ENERGY)] });
  assert.ok(!u.options().includes("Neptune's Trident"), u.options().join(" | "));
  drive(u);
  assert.equal(u.zoneKind(top2), "deck");
});

test("09 Neptune's Trident: the discard happens before the event resolves (16 → 15 switches Deep on for it)", () => {
  const t = abilityTest(pack);
  setDeck(t, 16);
  t.inPlay("09", { attachTo: t.identity });
  t.deckTop(MED_TEAM); // the deck is now 17 cards: the Trident discards 1 → 16, no Deep
  t.play(t.hand("02"), { pay: [t.hand(ENERGY)] });
  t.answer("Neptune's Trident");
  drive(t);
  assert.equal(handCount(t), 0, "16 cards: no Deep draw");

  const u = abilityTest(pack);
  setDeck(u, 16);
  u.inPlay("09", { attachTo: u.identity });
  u.play(u.hand("02"), { pay: [u.hand(ENERGY)] });
  u.answer("Neptune's Trident");
  drive(u);
  assert.equal(u.statuses(u.identity).tough, 1);
  assert.ok(handCount(u) >= 1, "15 cards once the Trident resolved: Atlantean Skin's Deep draws 1");
});

// ===========================================================================================================
// 10 Atlantis Attacks
// ===========================================================================================================

test("10 Atlantis Attacks: 3 additional threat when the Namor player has 15 or fewer cards, not 16", () => {
  const threatAt = (n) => {
    // Hero form: the villain phase stops at Rhino's attack, before the encounter card is dealt.
    const t = abilityTest(pack);
    const card = dealNext(t, "10");
    t.endTurn();
    assert.equal(promptKind(t), "declareDefender");
    setDeck(t, n);
    drive(t, undefined, (x) => x.zoneKind(card) === "villainArea");
    assert.equal(t.zoneKind(card), "villainArea");
    return t.threat(card);
  };
  const deep = threatAt(15);
  const shallow = threatAt(16);
  assert.equal(deep - shallow, 3);
});
test("10 Atlantis Attacks: the Namor McKenzie player's deck is read in either form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const card = dealNext(t, "10");
  setDeck(t, 21); // the end-of-turn draw takes 6 (alter-ego hand size): 15 left when the card is revealed
  t.endTurn();
  drive(t, undefined, (x) => x.zoneKind(card) === "villainArea");
  assert.equal(t.threat(card), 2 + 3, "1 player: 2 starting threat + 3");
});

// ===========================================================================================================
// 11 Attuma
// ===========================================================================================================

test("11 Attuma When Revealed: discard the top 5 cards of your deck", () => {
  const t = abilityTest(pack);
  const card = dealNext(t, "11");
  t.endTurn();
  const top = me(t).deck.slice(0, 6);
  drive(t, undefined, (x) => x.zoneKind(card) !== "encounterDeck" && x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.11.when-revealed"));
  for (const id of top.slice(0, 5)) assert.equal(t.zoneKind(id), "discard");
  assert.equal(t.zoneKind(top[5]), "deck", "only 5");
});

/** Attuma engaged with Namor; ends the turn and resolves Rhino's attack (undefended). Returns Attuma. */
function attumaAttacks(t) {
  const attuma = engaged(t, "11");
  t.encounterTop(HYDRA_MERCENARY); // Rhino's boost card
  t.endTurn();
  drive(t, undefined, (x) => x.eventsOf("attackResolved").length >= 1);
  return attuma;
}

test("11 Attuma Forced Response: after he attacks you, discard cards from the top of your deck equal to damage dealt", () => {
  const t = abilityTest(pack);
  attumaAttacks(t);
  const deck = deckCount(t);
  const hp = t.damage(t.identity);
  drive(t, undefined, (x) => x.eventsOf("attackResolved").length >= 2);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.11.attuma-forced-response"));
  const dealt = t.damage(t.identity) - hp;
  assert.ok(dealt >= 2, `Attuma (ATK 2) dealt ${dealt}`);
  assert.equal(deck - deckCount(t), dealt);
});

test("11 Attuma Forced Response: a defended attack that deals 0 damage discards nothing", () => {
  const t = abilityTest(pack);
  attumaAttacks(t);
  const mark = t.events.length;
  // Namor defends (DEF 2 against ATK 2): the attack deals no damage.
  drive(t, (x) => (promptKind(x) === "declareDefender" ? "Namor" : undefined), (x) => x.eventsOf("attackResolved").length >= 2);
  drive(t, undefined, (x) => x.state.step.phase === "player");
  const resolved = t.events.slice(mark).find((e) => e.type === "attackResolved");
  assert.equal(resolved.damageDealt, 0);
  const discarded = t.events.slice(mark).filter((e) => e.type === "cardDiscardedFromDeck" && e.by === resolved.enemyInstanceId).length;
  assert.equal(discarded, 0);
});

test("11 Attuma Forced Response: damage a tough status card prevents still counts as dealt (the engine's reading)", () => {
  // `attackDamageDealt` counts damage dealt, prevention included (its doc: RRG 1.8 "Damage", p. 14), as Bulldozer's
  // Helmet (07049) in the base game. Rules question for the owner (see the handoff): dealt (this) or taken.
  const t = abilityTest(pack);
  const attuma = attumaAttacks(t);
  t.setStatus(t.identity, "tough");
  const hp = t.damage(t.identity);
  const mark = t.events.length;
  drive(t, undefined, (x) => x.eventsOf("attackResolved").length >= 2);
  drive(t, undefined, (x) => x.state.step.phase === "player");
  assert.equal(t.damage(t.identity), hp, "no damage taken");
  assert.equal(t.statuses(t.identity).tough, 0);
  const discarded = t.events.slice(mark).filter((e) => e.type === "cardDiscardedFromDeck" && e.by === attuma).length;
  assert.equal(discarded, 2, "2 dealt (ATK 2), prevented by the tough status card");
});

test("11 Attuma Forced Response: an ally defending takes the damage, which is still the damage this attack dealt", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay("01076"); // Luke Cage, 5 hit points
  attumaAttacks(t);
  const deck = deckCount(t);
  drive(t, (x) => (promptKind(x) === "declareDefender" ? "Luke Cage" : undefined), (x) => x.eventsOf("attackResolved").length >= 2);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.11.attuma-forced-response"));
  const dealt = t.damage(luke);
  assert.ok(dealt >= 2);
  assert.equal(deck - deckCount(t), dealt);
});

test("11 Attuma Boost: discard cards from the top of your deck equal to cards in your hand", () => {
  const t = abilityTest(pack);
  const attuma = t.encounterTop("11"); // Rhino's boost card
  t.endTurn();
  t.emptyHand();
  t.giveResources(3);
  const deck = deckCount(t);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.11.boost"));
  assert.equal(deck - deckCount(t), 3);
  assert.notEqual(t.zoneKind(attuma), "encounterDeck");
});

// ===========================================================================================================
// 12 Atlantean Traitor
// ===========================================================================================================

test("12 Atlantean Traitor When Revealed: discard the top 3 cards of your deck", () => {
  const t = abilityTest(pack);
  const card = dealNext(t, "12");
  t.endTurn();
  const top = me(t).deck.slice(0, 4);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.12.when-revealed"));
  for (const id of top.slice(0, 3)) assert.equal(t.zoneKind(id), "discard");
  assert.equal(t.zoneKind(top[3]), "deck");
  assert.notEqual(t.zoneKind(card), "encounterDeck");
});

test("12 Atlantean Traitor Boost: discard the top 3 cards of your deck", () => {
  const t = abilityTest(pack);
  t.encounterTop("12");
  t.endTurn();
  const top = me(t).deck.slice(0, 4);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.12.boost"));
  for (const id of top.slice(0, 3)) assert.equal(t.zoneKind(id), "discard");
  assert.equal(t.zoneKind(top[3]), "deck");
});

// ===========================================================================================================
// 13 Incited Conflict
// ===========================================================================================================

const LUKE_CAGE = "01076"; // cost 4, 5 hit points
const MARIA_HILL = "01067"; // cost 2, 2 hit points
const HELLCAT = "01020"; // cost 3, 3 hit points
const GRANT_WARD = "50022"; // cost 0, 3 hit points
const PAY_ZERO = "Pay its resource cost (0)";
const DISCARD_IT = "Discard it";

/** Reveals Incited Conflict; at Rhino's attack (before the reveal) the hand is replaced by `resources` cards. */
function revealIncited(t, resources, pick) {
  const card = dealNext(t, "13");
  t.endTurn();
  t.emptyHand();
  t.giveResources(resources);
  const seen = [];
  drive(
    t,
    (x) => {
      seen.push(`${promptKind(x)}: ${x.options().join(" | ")}`);
      const want = pick(x);
      if (want !== undefined) return want;
      if (promptKind(x) === "spendResources") return x.prompt.options.map((o) => o.optionId);
      return undefined;
    },
    (x) => x.zoneKind(card) === "encounterDiscard" && x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.13.when-revealed") && promptKind(x) !== "spendResources",
  );
  return { card, seen };
}
const surged = (t) => t.eventsOf("surgeTriggered").length > 0;

test("13 Incited Conflict: pay the cost of the ally with the most remaining hit points: it stays, and the card surges", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  const maria = t.inPlay(MARIA_HILL);
  const { seen } = revealIncited(t, 4, () => undefined);
  assert.ok(seen.includes("chooseTarget: Luke Cage"), "Luke Cage (5 hit points) is the only candidate");
  assert.ok(seen.some((l) => l.startsWith("spendResources")), seen.join(" / "));
  assert.equal(t.zoneKind(luke), "playArea");
  assert.equal(t.zoneKind(maria), "playArea");
  assert.equal(handCount(t), 0, "4 resources spent");
  assert.ok(surged(t));
});

test("13 Incited Conflict: decline to pay, so discard it: no surge", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  const maria = t.inPlay(MARIA_HILL);
  revealIncited(t, 4, (x) => (promptKind(x) === "spendResources" ? null : undefined));
  assert.equal(t.zoneKind(luke), "discard");
  assert.equal(t.zoneKind(maria), "playArea");
  assert.equal(handCount(t), 4, "nothing spent");
  assert.ok(!surged(t));
});

test("13 Incited Conflict: an unaffordable cost is not a way to keep the ally: it is discarded, no surge", () => {
  for (const resources of [0, 1]) {
    const t = abilityTest(pack);
    const luke = t.inPlay(LUKE_CAGE); // cost 4
    const { seen } = revealIncited(t, resources, () => undefined);
    // With 0 cards no spend is offered; with 1 the engine still opens the spend prompt, and the 1 card (not enough)
    // pays nothing: either way the ally is discarded.
    if (resources === 0) assert.ok(!seen.some((l) => l.startsWith("spendResources")), seen.join(" / "));
    assert.equal(t.zoneKind(luke), "discard", `${resources} resource cards`);
    assert.equal(handCount(t), resources, "nothing spent");
    assert.ok(!surged(t));
  }
});

test("13 Incited Conflict: remaining hit points, not printed: a damaged Luke Cage loses to Hellcat", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  const hellcat = t.inPlay(HELLCAT);
  t.setDamage(luke, 4); // 1 remaining
  const { seen } = revealIncited(t, 0, () => undefined);
  assert.ok(seen.includes("chooseTarget: Hellcat"), seen.join(" / "));
  assert.equal(t.zoneKind(hellcat), "discard", "Hellcat (cost 3) cannot be paid for with an empty hand");
  assert.equal(t.zoneKind(luke), "playArea");
});

test("13 Incited Conflict: tied allies: the first player picks which one", () => {
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  const maria = t.inPlay(MARIA_HILL);
  t.setDamage(hellcat, 1); // both at 2 remaining hit points
  const { seen } = revealIncited(t, 0, (x) => (promptKind(x) === "chooseTarget" && x.options().includes("Maria Hill") ? "Maria Hill" : undefined));
  assert.ok(seen.includes("chooseTarget: Hellcat | Maria Hill") || seen.includes("chooseTarget: Maria Hill | Hellcat"), seen.join(" / "));
  assert.equal(t.zoneKind(maria), "discard");
  assert.equal(t.zoneKind(hellcat), "playArea");
});

test("13 Incited Conflict: a cost of 0 is paid with nothing: the ally stays and the card surges (or it may be discarded)", () => {
  const t = abilityTest(pack);
  const ward = t.inPlay(GRANT_WARD); // cost 0
  const { seen } = revealIncited(t, 0, (x) => (x.options().includes(PAY_ZERO) ? PAY_ZERO : undefined));
  assert.ok(seen.includes(`chooseOption: ${PAY_ZERO} | ${DISCARD_IT}`), seen.join(" / "));
  assert.ok(surged(t), "not discarded this way: surge");
  assert.notEqual(t.zoneKind(ward), "discard");

  const u = abilityTest(pack);
  const ward2 = u.inPlay(GRANT_WARD);
  revealIncited(u, 0, (x) => (x.options().includes(DISCARD_IT) ? DISCARD_IT : undefined));
  assert.equal(u.zoneKind(ward2), "discard");
  assert.ok(!surged(u));
});

// Review 4806040158: "If no ally was discarded this way" reads what this card's discard did. No card in the pool makes
// an ally leave play from inside this payment, so the nested effect is staged by surgery at the spend prompt: the
// selected ally returns to its owner's hand (as a "return to hand" effect would) before the payment resolves.
/** At the spend prompt, moves `ally` from play to the hand once; then answers with `pay` (true: every card, false: decline). */
const leavesDuringPayment = (ally, pay) => {
  let moved = false;
  return (x) => {
    if (promptKind(x) !== "spendResources") return undefined;
    if (!moved) {
      moved = true;
      x.update((s) => ({
        ...s,
        players: s.players.map((p) =>
          p.playerId === x.player ? { ...p, playArea: p.playArea.filter((id) => id !== ally), hand: [...p.hand, ally] } : p,
        ),
      }));
      assert.equal(x.zoneKind(ally), "hand");
    }
    return pay ? x.prompt.options.map((o) => o.optionId) : null;
  };
};

test("13 Incited Conflict: the cost paid while the ally left play another way: nothing was discarded this way, surge", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  revealIncited(t, 4, leavesDuringPayment(luke, true));
  assert.equal(t.zoneKind(luke), "hand");
  assert.ok(surged(t));
});

test("13 Incited Conflict: declined after the ally left play another way: it is not discarded (from hand), surge", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  revealIncited(t, 4, leavesDuringPayment(luke, false));
  assert.equal(t.zoneKind(luke), "hand");
  assert.equal(handCount(t), 5, "the 4 resources and Luke Cage");
  assert.ok(surged(t));
});

// A replaced discard is not a discard (RRG 1.8 "Replacement Effect", p. 37): Front Organization (50028, "When an
// encounter card effect would discard a card you control, discard Front Organization instead of discarding that card.")
// keeps the ally in play, so no ally was discarded this way (`discard`'s `bind` holds only cards that reached a discard
// pile): surge.
const FRONT_ORGANIZATION = "50028";

test("13 Incited Conflict: Front Organization replaces the ally's discard: the ally stays, no ally was discarded this way, surge", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE); // cost 4: unaffordable with an empty hand, so it is discarded
  const front = t.inPlay(FRONT_ORGANIZATION);
  const { seen } = revealIncited(t, 0, (x) => x.options().find((o) => /Front Organization/.test(o)));
  assert.ok(seen.some((l) => /Front Organization/.test(l)), `Front Organization is offered: ${seen.join(" / ")}`);
  assert.equal(t.zoneKind(luke), "playArea", "the discard was replaced");
  assert.equal(t.zoneKind(front), "discard");
  assert.ok(surged(t), "no ally was discarded this way");
});

test("13 Incited Conflict: Front Organization declined: the ally is discarded this way, no surge", () => {
  const t = abilityTest(pack);
  const luke = t.inPlay(LUKE_CAGE);
  const front = t.inPlay(FRONT_ORGANIZATION);
  const { seen } = revealIncited(t, 0, (x) => (x.options().some((o) => /Front Organization/.test(o)) ? null : undefined));
  assert.ok(seen.some((l) => /Front Organization/.test(l)), `Front Organization is offered: ${seen.join(" / ")}`);
  assert.equal(t.zoneKind(luke), "discard");
  assert.equal(t.zoneKind(front), "playArea");
  assert.ok(!surged(t));
});

const MIND_CONTROL = "34009"; // Legion upgrade: "Take control of attached minion and treat it as a CONTROLLED ally"

/**
 * A minion turned into an ally (Mind Control 34009, the same rule as Alicia's Figurine) is the ally Incited Conflict
 * discards. Once discarded it is a minion again (its temporary type ends as it leaves play), so "no ally was discarded
 * this way" must count what the discard took (`gone.count`), not read the discarded card's type afterward.
 */
test("13 Incited Conflict: a minion controlled as an ally (Mind Control) is discarded this way: no surge", () => {
  const t = abilityTest(pack);
  const merc = t.encounterInPlay(HYDRA_MERCENARY);
  const mind = t.hand(MIND_CONTROL);
  t.play(mind, { attachTo: merc, pay: t.giveResources(2) });
  assert.equal(t.hostOf(mind), merc, "Mind Control attached");
  // A minion has no printed cost: "Pay its resource cost (0)" is offered too; discard it instead.
  revealIncited(t, 0, (x) => (x.options().includes(DISCARD_IT) ? DISCARD_IT : undefined));
  assert.equal(t.zoneKind(merc), "encounterDiscard", "the converted minion was discarded (to its owner's discard pile)");
  assert.notEqual(t.zoneKind(mind), "playArea", "Mind Control left with it");
  assert.ok(!surged(t), "an ally was discarded this way, so no surge");
});

test("13 Incited Conflict: no ally: the card gains surge", () => {
  const t = abilityTest(pack);
  revealIncited(t, 0, () => undefined);
  assert.ok(surged(t));
});

test("13 Incited Conflict Boost: discard the top 3 cards of your deck", () => {
  const t = abilityTest(pack);
  t.encounterTop("13");
  t.endTurn();
  const top = me(t).deck.slice(0, 4);
  drive(t, undefined, (x) => x.eventsOf("abilityResolved").some((e) => e.abilityId === "x.namor-ody.13.boost"));
  for (const id of top.slice(0, 3)) assert.equal(t.zoneKind(id), "discard");
  assert.equal(t.zoneKind(top[3]), "deck");
});

// ===========================================================================================================
// 14b Atlantis in Peril (obligation)
// ===========================================================================================================

test("14b Atlantis in Peril: exhaust Namor McKenzie → remove it from the game", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const card = dealNext(t, "14b");
  t.endTurn();
  drive(t, (x) => (x.options().some((l) => /Exhaust/.test(l)) ? /Exhaust/ : undefined), (x) => x.zoneKind(card) === "removedFromGame");
  assert.equal(t.zoneKind(card), "removedFromGame");
});

test("14b Atlantis in Peril: shuffle the discard pile into the deck, deal an encounter card, discard the obligation", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const card = dealNext(t, "14b");
  const pile = [t.discard(FIRST_AID), t.discard(MED_TEAM)];
  t.endTurn();
  const dealtBefore = t.eventsOf("cardMoved").filter((e) => e.to?.kind === "dealtEncounter").length;
  drive(t, (x) => (x.options().some((l) => /^Shuffle your discard pile/.test(l)) ? /^Shuffle your discard pile/ : undefined), (x) => x.zoneKind(card) === "encounterDiscard");
  assert.equal(t.zoneKind(card), "encounterDiscard");
  for (const id of pile) assert.equal(t.zoneKind(id), "deck");
  assert.ok(t.eventsOf("cardMoved").filter((e) => e.to?.kind === "dealtEncounter").length > dealtBefore, "an encounter card dealt");
});

// ===========================================================================================================
// 15 The Deep
// ===========================================================================================================

test("15 The Deep: Setup, in play from the start; its text only defines the keyword (no ability to use)", () => {
  const t = abilityTest(pack);
  const [deep] = t.instancesOf("15");
  assert.equal(t.zoneKind(deep), "playArea");
  assert.ok(!t.legal().some((a) => a.action.instanceId === deep && a.action.kind === "useAbility"));
});
