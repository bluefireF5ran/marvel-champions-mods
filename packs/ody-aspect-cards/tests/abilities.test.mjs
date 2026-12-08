// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`). Run:
// node --test "packs/ody-aspect-cards/tests/*.test.mjs"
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

const PREFIX = "x.ody-aspect-cards.";
const ENERGY = "01088"; // Core basic resource cards (2 resources each)
const GENIUS = "01089";
const STRENGTH = "01090";

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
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

// Black Panther (01040a, hand size 5) is the seat: Spider-Man's Spider-Sense would add a prompt to every villain attack.
const HERO = { hero: "01040a" };
/** Answers prompts in order, picking the option `prefer` returns (else the first); stops when none is open. */
function run(t, prefer) {
  for (let k = 0; k < 20 && t.prompt; k++) {
    const ids = optionIds(t);
    t.answer(prefer(ids) ?? ids[0]);
  }
}
const damageEvents = (t, target) =>
  t.events
    .filter((e) => e.type === "triggerEvent" && e.event.kind === "dealDamage" && e.event.targetInstanceId === target)
    .map((e) => e.event.amount);
const emptyDeck = (t) =>
  t.update((s) => ({
    ...s,
    players: s.players.map((p) =>
      p.playerId === t.player ? { ...p, deck: [], discard: [...p.discard, ...p.deck] } : p,
    ),
  }));

test("every ability of the pack is scripted and has a test here", () => {
  assert.deepEqual(Object.keys(abilities).sort(), [
    `${PREFIX}01.captain-america-interrupt`,
    `${PREFIX}02.invisible-woman-response`,
    `${PREFIX}03.namora-response`,
    `${PREFIX}04.the-long-game-response`,
    `${PREFIX}04.the-long-game-response-2`,
  ]);
});

// -- 01 Captain America ---------------------------------------------------------------------------------------------

test("01 Captain America: defending the villain's attack, he takes half its damage rounded up (2 -> 1)", () => {
  const t = abilityTest(pack, HERO);
  const cap = t.inPlay("01");
  t.endTurn();
  t.answer(cap); // he defends Rhino's attack
  respond(t, "01.captain-america-interrupt");
  assert.equal(t.damage(cap), 1);
  assert.deepEqual(damageEvents(t, cap).slice(0, 2), [2, 1], "2 pending, 1 taken");
  assert.equal(t.damage(t.villain), 1, "Retaliate 1 (card data)");
});

test("01 Captain America: declined, he takes the full damage", () => {
  const t = abilityTest(pack, HERO);
  const cap = t.inPlay("01");
  t.endTurn();
  t.answer(cap);
  t.decline();
  assert.equal(t.damage(cap), 2);
});

// -- 02 Invisible Woman ---------------------------------------------------------------------------------------------

test("02 Invisible Woman: entering play, she gives a friendly character a tough status card", () => {
  const t = abilityTest(pack, HERO);
  const sue = t.hand("02");
  pay(t, sue, t.hand(ENERGY), t.hand(GENIUS));
  respond(t, "02.invisible-woman-response");
  t.answer(t.identity);
  assert.equal(t.zoneKind(sue), "playArea");
  assert.equal(t.statuses(t.identity).tough ?? 0, 1);
});

// -- 03 Namora ------------------------------------------------------------------------------------------------------

test("03 Namora: heals 3 when an [energy] resource paid for her, 2 otherwise", () => {
  const t = abilityTest(pack, HERO);
  t.setDamage(t.identity, 5);
  pay(t, t.hand("03"), t.hand(ENERGY), t.hand(GENIUS));
  respond(t, "03.namora-response");
  t.answer(t.identity);
  assert.equal(t.damage(t.identity), 2);

  const u = abilityTest(pack, HERO);
  u.setDamage(u.identity, 5);
  pay(u, u.hand("03"), u.hand(STRENGTH), u.hand(GENIUS));
  respond(u, "03.namora-response");
  u.answer(u.identity);
  assert.equal(u.damage(u.identity), 3);
});

// -- 04 The Long Game -----------------------------------------------------------------------------------------------

test("04 The Long Game: played while you control an Atlantis character (Namora), draw 1; without one, nothing", () => {
  const t = abilityTest(pack, HERO);
  t.inPlay("03");
  t.giveResources(1);
  t.play(t.hand("04"));
  respond(t, "04.the-long-game-response");
  t.answerAll();
  assert.equal(t.hands.hand.length, 1, "the resource was spent; 1 card drawn");

  const u = abilityTest(pack, HERO);
  u.giveResources(1);
  u.play(u.hand("04"));
  u.answerAll(); // offered or not, the "if" finds no Atlantis or King character
  assert.equal(u.hands.hand.length, 0, "nothing drawn");
});

test("04 The Long Game (errata A1): after your deck empties and is reshuffled, discard it to draw 3", () => {
  const t = abilityTest(pack, HERO);
  const lg = t.inPlay("04");
  emptyDeck(t);
  t.endTurn(); // draws up to 5 from an empty deck: it is reshuffled
  respond(t, "04.the-long-game-response-2");
  assert.equal(t.zoneKind(lg), "discard");
  assert.equal(t.hands.hand.length, 8, "5 drawn up to hand size, then 3");

  const u = abilityTest(pack, HERO);
  const lg2 = u.inPlay("04");
  emptyDeck(u);
  u.endTurn();
  u.decline();
  assert.equal(u.zoneKind(lg2), "playArea");
  assert.equal(u.hands.hand.length, 5);
});
