// Targeted tests of the abilities scripted on SDK 1.4.0 (mod SDK `abilityTest`): Mister Fantastic (04), Afterburn
// (14) and Force Majeure (20). Run: node --test "packs/ff-player-cards-dh/tests/*.test.mjs"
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
const abilities = (await importModule(fileURLToPath(new URL("../abilities/index.ts", import.meta.url)))).default;

const PREFIX = "x.ff-player-cards-dh.";
// Base cards used to stage the tests (the default seat is the Core Spider-Man, 01001a).
const SWINGING_WEB_KICK = "01005"; // Spider-Man event, cost 3, AERIAL: "Deal 8 damage to an enemy" (attack)
const HAYMAKER = "01087"; // Basic event, cost 2, no Aerial or Fire trait: "Deal 3 damage to an enemy" (attack)
const FOR_JUSTICE = "01060"; // Justice event, cost 2: "Remove 3 threat from a scheme"
const EVEN_THE_ODDS = "30014"; // Justice event, cost 2, requires [energy]: "Remove 1 threat from each side scheme"
const HULK = "01050"; // Aggression ally, cost 2 ([energy] resource; no printed [mental])
const ENERGY = "01088"; // Basic resource cards
const GENIUS = "01089"; // printed [mental]
const STRENGTH = "01090";
const DAREDEVIL = "01058"; // Justice ally
const TIGRA = "01051"; // Aggression ally
const BREAKIN_AND_TAKIN = "01107"; // Rhino side schemes
const BOMB_SCARE = "01109";

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
/** Answers every prompt with its first option (none for an optional one), counting the offers of `slug`. */
function settleDeclining(t, slug) {
  let seen = 0;
  t.answerAll((s) => {
    const ids = (s.pendingChoice?.options ?? []).map((o) => o.optionId);
    if (ids.some((id) => id.endsWith(`${PREFIX}${slug}`))) seen += 1;
    return s.pendingChoice.minSelections > 0 ? [s.pendingChoice.options[0].optionId] : [];
  });
  return seen;
}
const pay = (t, card, ...cards) =>
  t.do({
    type: "playCard",
    playerId: t.player,
    cardInstanceId: card,
    payment: cards.map((id) => ({ fromHand: id })),
    attachToInstanceId: null,
  });

test("every ability is scripted", () => {
  const declared = pack.cards.flatMap((c) => (c.abilities ?? []).map((a) => a.id));
  assert.deepEqual(declared.filter((id) => !abilities[id]), []);
});

// -- 02 Human Torch -------------------------------------------------------------------------------------------------

test("02 Human Torch: exhaust him to make an attack of his own: 1 damage to the villain, the ally is the attacker", () => {
  const t = abilityTest(pack);
  const torch = t.inPlay("02");
  t.useAbility(torch, "02.human-torch-action");
  t.answerAll();
  assert.equal(t.exhausted(torch), true, "Human Torch exhausted");
  assert.equal(t.damage(t.villain), 1, "1 damage to the villain");
  assert.equal(t.damage(torch), 1, "the ability is his attack: 1 consequential damage to Human Torch");
  const hits = t.events
    .filter((e) => e.type === "triggerEvent" && e.phase === "resolved" && e.event.kind === "attack" && e.event.amount > 0)
    .map((e) => [e.event.attackerInstanceId, e.event.targetInstanceId, e.event.amount]);
  assert.deepEqual(hits, [[torch, t.villain, 1]], "the ally attacks the villain for 1");
  assert.equal(t.canUse(torch, "02.human-torch-action"), false, "not again while exhausted");
});

// -- 04 Mister Fantastic --------------------------------------------------------------------------------------------

test("04 Mister Fantastic: a [mental] card spent on an event comes back to the hand; he takes 1 damage", () => {
  const t = abilityTest(pack);
  const reed = t.inPlay("04");
  const haymaker = t.hand(HAYMAKER);
  const genius = t.hand(GENIUS);
  pay(t, haymaker, genius);
  respond(t, "04.mister-fantastic-response");
  t.answerAll();
  assert.equal(t.damage(reed), 1, "the cost: 1 damage to Mister Fantastic");
  assert.equal(t.zoneKind(genius), "hand", "the [mental] card came back");
  assert.equal(t.zoneKind(haymaker), "discard", "the event resolved");
  assert.equal(t.damage(t.villain), 3, "Haymaker still dealt its 3 damage");
});

test("04 Mister Fantastic: with a [mental] and a non-[mental] card spent, only the [mental] one comes back", () => {
  const t = abilityTest(pack);
  t.inPlay("04");
  const kick = t.hand(SWINGING_WEB_KICK);
  const genius = t.hand(GENIUS);
  const hulk = t.hand(HULK);
  pay(t, kick, genius, hulk);
  respond(t, "04.mister-fantastic-response");
  t.answerAll();
  assert.equal(t.zoneKind(genius), "hand");
  assert.equal(t.zoneKind(hulk), "discard");
});

test("04 Mister Fantastic: not offered for a non-[mental] card on an event, nor a [mental] card on an ally", () => {
  const t = abilityTest(pack);
  t.inPlay("04");
  pay(t, t.hand(HAYMAKER), t.hand(STRENGTH));
  assert.equal(settleDeclining(t, "04.mister-fantastic-response"), 0, "Strength has no printed [mental]");

  const u = abilityTest(pack);
  u.inPlay("04");
  const genius = u.hand(GENIUS);
  pay(u, u.hand(HULK), genius);
  assert.equal(settleDeclining(u, "04.mister-fantastic-response"), 0, "paid for an ally, not an event");
  assert.equal(u.zoneKind(genius), "discard");
});

// -- 14 Afterburn ---------------------------------------------------------------------------------------------------

test("14 Afterburn: an Aerial event that damages the villain places 1 flame counter on it", () => {
  const t = abilityTest(pack);
  t.inPlay("14");
  t.giveResources(3);
  t.play(t.hand(SWINGING_WEB_KICK));
  t.answer(t.villain);
  respond(t, "14.afterburn-response");
  t.answerAll();
  assert.equal(t.damage(t.villain), 8, "only the event's damage");
  assert.equal(t.counter(t.villain, "flame"), 1);
});

test("14 Afterburn: at 3 flame counters, they are all removed and the enemy takes 3 more damage (an attack)", () => {
  const t = abilityTest(pack);
  t.inPlay("14");
  t.setCounter(t.villain, "flame", 2);
  t.giveResources(3);
  t.play(t.hand(SWINGING_WEB_KICK));
  t.answer(t.villain);
  respond(t, "14.afterburn-response");
  t.answerAll();
  assert.equal(t.counter(t.villain, "flame"), 0);
  assert.equal(t.damage(t.villain), 11, "8 from the event, then 3");
  const hits = t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "dealDamage");
  assert.deepEqual(
    [...new Set(hits.map((e) => JSON.stringify([e.event.targetInstanceId, e.event.amount, e.event.fromAttack])))],
    [JSON.stringify([t.villain, 8, true]), JSON.stringify([t.villain, 3, true])],
    "the event's 8, then Afterburn's 3, both attack damage (the (attack) label)",
  );
});

test("14 Afterburn: not offered for an event without the Aerial or Fire trait", () => {
  const t = abilityTest(pack);
  t.inPlay("14");
  t.giveResources(2);
  t.play(t.hand(HAYMAKER));
  assert.equal(settleDeclining(t, "14.afterburn-response"), 0);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.counter(t.villain, "flame"), 0);
});

// -- 20 Force Majeure -----------------------------------------------------------------------------------------------

test("20 Force Majeure: an event that removes threat from 2 schemes gives a Justice ally you control a tough card", () => {
  const t = abilityTest(pack);
  const majeure = t.inPlay("20");
  const daredevil = t.inPlay(DAREDEVIL);
  const tigra = t.inPlay(TIGRA);
  const a = t.encounterInPlay(BREAKIN_AND_TAKIN);
  const b = t.encounterInPlay(BOMB_SCARE);
  t.setThreat(a, 3);
  t.setThreat(b, 3);
  pay(t, t.hand(EVEN_THE_ODDS), t.hand(ENERGY));
  t.answerAll((s) => {
    const ids = (s.pendingChoice?.options ?? []).map((o) => o.optionId);
    const hit = ids.find((id) => id.endsWith(`${PREFIX}20.force-majeure-response`));
    if (hit) return [hit];
    return s.pendingChoice.minSelections > 0 ? [s.pendingChoice.options[0].optionId] : [];
  });
  assert.equal(t.threat(a), 2);
  assert.equal(t.threat(b), 2);
  assert.equal(t.exhausted(majeure), true, "the cost: exhaust Force Majeure");
  assert.equal(t.statuses(daredevil).tough ?? 0, 1, "Daredevil (Justice) got the tough card");
  assert.equal(t.statuses(tigra).tough ?? 0, 0, "Tigra (Aggression) did not");
});

test("20 Force Majeure: not offered for an event that removes threat from one scheme", () => {
  const t = abilityTest(pack);
  t.inPlay("20");
  t.inPlay(DAREDEVIL);
  t.setThreat(t.mainScheme, 5);
  t.giveResources(2);
  t.play(t.hand(FOR_JUSTICE));
  assert.equal(settleDeclining(t, "20.force-majeure-response"), 0);
  assert.equal(t.threat(t.mainScheme), 2);
});
