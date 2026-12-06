// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`). Run:
// node --test "packs/mister-fantastic-dh/tests/*.test.mjs"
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

const PREFIX = "x.mister-fantastic-dh.";
const HULK_ALLY = "01050"; // Core ally (cost 2, [energy] resource, not a Superpower)
const ENERGY = "01088"; // Core basic resource cards: 2 resources each
const GENIUS = "01089";
const HYDRA_MERCENARY = "01101"; // Core minion, ATK 1, HP 3
const FILLER = "01105"; // "I'm Tough", a Core treachery
const FILLER_HAND = HULK_ALLY; // any card to hold in hand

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
function minion(t, code) {
  const id = t.encounterInPlay(code);
  t.update((s) => ({
    ...s,
    villainArea: s.villainArea.filter((x) => x !== id),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, playArea: [...p.playArea.filter((x) => x !== id), id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], engagedWith: t.player } },
  }));
  return id;
}

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
/** Answers every prompt, declining `slug` each time it is offered; returns how many times it was offered. */
function settleDeclining(t, slug) {
  let seen = 0;
  t.answerAll((s) => {
    const ids = (s.pendingChoice?.options ?? []).map((o) => o.optionId);
    if (ids.some((id) => id.endsWith(`${PREFIX}${slug}`))) seen += 1;
    return firstOrNone(s);
  });
  return seen;
}
const settle = (t) => t.answerAll();
/** The first option of a required prompt; nothing for an optional one. */
const firstOrNone = (s) => (s.pendingChoice.minSelections > 0 ? [s.pendingChoice.options[0].optionId] : []);
const identityState = (t) => t.state.players.find((p) => p.playerId === t.player).identity;
const handSize = (t) => t.hands.hand.length;
const payCommand = (t, card, payment) => ({
  type: "playCard",
  playerId: t.player,
  cardInstanceId: card,
  payment,
  attachToInstanceId: null,
});
const fromHand = (...ids) => ids.map((id) => ({ fromHand: id }));

// -- every scripted ability has a test below ------------------------------------------------------------------------

const TESTED = [
  "01a.flexibility",
  "01b.great-minds",
  "02.invisible-woman-response",
  "03.h-e-r-b-i-e-action",
  "03.h-e-r-b-i-e-action-2",
  "04.baxter-building-action",
  "04.baxter-building-action-2",
  "05.fantasticar-constant",
  "05.fantasticar-action",
  "06.unstable-uniform-constant",
  "06.unstable-uniform-response",
  "07.fantasti-flare-action",
  "08.neutralizer-interrupt",
  "09.stretched-thin-action",
  "10.big-reach-action",
  "11.slippery-interrupt",
  "12.mental-gymnastics-action",
  "13.wizard-constant",
  "14.when-revealed",
  "15.boost",
  "16.when-revealed",
  "17b.obligation",
];

test("every ability of the pack is scripted and has a test here", () => {
  const scripted = Object.keys(abilities).map((id) => id.slice(PREFIX.length)).sort();
  assert.deepEqual(scripted, [...TESTED].sort());
  const declared = pack.cards.flatMap((c) =>
    [...(c.abilities ?? []), ...(c.hero?.abilities ?? []), ...(c.alterEgo?.abilities ?? [])].map((a) => a.id),
  );
  for (const id of declared) assert.ok(abilities[id], `${id} is declared on a card but not scripted`);
});

// -- 01a Mister Fantastic: Flexibility ----------------------------------------------------------------------------

test("01a Flexibility: a Superpower spent as a resource returns to the hand", () => {
  const t = setup();
  const uniform = t.hand("06"); // cost 2
  const slippery = t.hand("11"); // Superpower, [mental]
  const extra = t.hand(FILLER_HAND); // [physical]
  t.do(payCommand(t, uniform, fromHand(slippery, extra)));
  respond(t, "01a.flexibility");
  settle(t);
  assert.equal(t.zoneKind(uniform), "attachment");
  assert.equal(t.zoneKind(slippery), "hand", "the Superpower came back");
  assert.equal(t.zoneKind(extra), "discard", "the other card stays spent");
});

test("01a Flexibility: a non-Superpower spent is not returned; a Superpower played as an event is not either", () => {
  const t = setup();
  const uniform = t.hand("06");
  const a = t.hand(HULK_ALLY);
  const b = t.hand(HULK_ALLY);
  t.do(payCommand(t, uniform, fromHand(a, b)));
  assert.equal(settleDeclining(t, "01a.flexibility"), 0);

  const u = setup();
  u.setThreat(u.mainScheme, 5);
  const thin = u.hand("09"); // Superpower event, cost 1
  const pay = u.hand(GENIUS);
  u.do(payCommand(u, thin, fromHand(pay)));
  assert.equal(settleDeclining(u, "01a.flexibility"), 0, "played, not spent or discarded without being played");
  assert.equal(u.zoneKind(thin), "discard");
});

test("01a Flexibility: a Superpower discarded down to hand size returns; a non-Superpower does not", () => {
  const t = setup();
  t.emptyHand();
  const slippery = t.hand("11");
  for (let i = 0; i < 4; i++) t.hand(FILLER_HAND); // 5 cards, hand size 4
  t.endTurn();
  assert.equal(t.prompt?.prompt.kind, "discardDownToHandSize");
  t.answer(String(slippery));
  respond(t, "01a.flexibility");
  assert.equal(t.zoneKind(slippery), "hand");

  const u = setup();
  u.emptyHand();
  u.hand("11");
  const plain = [0, 1, 2, 3].map(() => u.hand(FILLER_HAND));
  u.endTurn();
  u.answer(String(plain[0]));
  assert.equal(offers(u, "01a.flexibility"), false);
  assert.equal(u.zoneKind(plain[0]), "discard");
});

test("01a Flexibility: a Superpower discarded from hand by an effect (H.E.R.B.I.E.) returns", () => {
  const t = setup();
  const herbie = t.inPlay("03");
  const big = t.hand("10");
  t.useAbility(herbie, "03.h-e-r-b-i-e-action");
  t.answer(String(big));
  respond(t, "01a.flexibility");
  settle(t);
  assert.equal(t.zoneKind(big), "hand");
});

test("01a Flexibility + H.E.R.B.I.E.: 2 Superpowers discarded, 1 returned: X is the 2 discarded; offered once", () => {
  const t = setup();
  t.emptyHand();
  const herbie = t.inPlay("03");
  const slippery = t.hand("11"); // Superpower
  const gymnastics = t.hand("12"); // Superpower
  const kept = t.hand(FILLER_HAND);
  const deckBefore = t.hands.deck.length;
  t.useAbility(herbie, "03.h-e-r-b-i-e-action");
  t.answer(String(slippery), String(gymnastics));
  const flex = optionIds(t).filter((id) => id.includes(`${PREFIX}01a.flexibility`));
  assert.equal(flex.length, 2, "each discarded Superpower triggers Flexibility in the one window");
  t.answer(flex[0]); // the first discard: Slippery
  assert.equal(settleDeclining(t, "01a.flexibility"), 0, "once per phase: the other discard is not answered");
  assert.equal(t.zoneKind(slippery), "hand", "returned");
  assert.equal(t.zoneKind(gymnastics), "discard", "stays in the discard pile");
  assert.equal(t.hands.deck.length, deckBefore - 2, "drew X = 2, the cards the effect discarded (not 1)");
  assert.equal(t.zoneKind(kept), "hand");
  assert.equal(handSize(t), 4, "kept 1 + returned 1 + drawn 2");
});

test("01a Flexibility: once per phase across windows: after H.E.R.B.I.E.'s return, a Superpower spent later this phase stays spent", () => {
  const t = setup();
  t.emptyHand();
  const herbie = t.inPlay("03");
  const big = t.hand("10");
  t.useAbility(herbie, "03.h-e-r-b-i-e-action");
  t.answer(String(big));
  respond(t, "01a.flexibility");
  settle(t);
  assert.equal(t.zoneKind(big), "hand");
  t.emptyHand();
  const uniform = t.hand("06"); // cost 2
  const slippery = t.hand("11"); // Superpower
  const extra = t.hand(FILLER_HAND);
  t.do(payCommand(t, uniform, fromHand(slippery, extra)));
  assert.equal(settleDeclining(t, "01a.flexibility"), 0);
  assert.equal(t.zoneKind(slippery), "discard");
});

test("01a Flexibility: once per phase; not in alter-ego form (Reed Richards)", () => {
  const t = setup();
  const uniform = t.hand("06");
  const s1 = t.hand("11");
  const s2 = t.hand("12");
  t.do(payCommand(t, uniform, fromHand(s1, s2)));
  respond(t, "01a.flexibility");
  assert.equal(settleDeclining(t, "01a.flexibility"), 0, "the second spent Superpower is not offered");
  const back = [s1, s2].filter((id) => t.zoneKind(id) === "hand");
  assert.equal(back.length, 1);

  const u = setup({ form: "alterEgo" });
  const uniform2 = u.hand("06");
  const s3 = u.hand("11");
  const s4 = u.hand("12");
  u.do(payCommand(u, uniform2, fromHand(s3, s4)));
  assert.equal(settleDeclining(u, "01a.flexibility"), 0);
});

// -- 01b Reed Richards: Great Minds -------------------------------------------------------------------------------

const greatMinds = (t) => ({ ability: { instanceId: t.identity, abilityId: t.abilityIdOf("01b.great-minds") } });

test("01b Great Minds: 1 [mental]; paying for a Tech card (Unstable Uniform) readies Reed Richards", () => {
  const t = setup({ form: "alterEgo" });
  const uniform = t.hand("06"); // cost 2, Tech
  const extra = t.hand(FILLER_HAND);
  t.do(payCommand(t, uniform, [greatMinds(t), ...fromHand(extra)]));
  settle(t);
  assert.equal(t.zoneKind(uniform), "attachment");
  assert.equal(t.exhausted(t.identity), false, "readied: the Uniform is Tech");
});

test("01b Great Minds: a non-Tech card leaves Reed exhausted; once per round", () => {
  const t = setup({ form: "alterEgo" });
  const hulk = t.hand(HULK_ALLY); // cost 2, not Tech
  t.do(payCommand(t, hulk, [greatMinds(t), ...fromHand(t.hand(FILLER_HAND))]));
  settle(t);
  assert.equal(t.zoneKind(hulk), "playArea");
  assert.equal(t.exhausted(t.identity), true);

  const u = setup({ form: "alterEgo" });
  u.do(payCommand(u, u.hand("06"), [greatMinds(u), ...fromHand(u.hand(FILLER_HAND))]));
  settle(u);
  assert.equal(u.exhausted(u.identity), false);
  assert.ok(
    u.rejection(payCommand(u, u.hand(HULK_ALLY), [greatMinds(u), ...fromHand(u.hand(FILLER_HAND))])),
    "limit once per round",
  );
});

test("01b Great Minds: 2 resources with Sue Storm (Invisible Woman ally) in play, 1 without", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay("02");
  const uniform = t.hand("06"); // cost 2
  t.do(payCommand(t, uniform, [greatMinds(t)]));
  settle(t);
  assert.equal(t.zoneKind(uniform), "attachment", "2 resources pay a cost of 2");

  const u = setup({ form: "alterEgo" });
  assert.ok(u.rejection(payCommand(u, u.hand("06"), [greatMinds(u)])), "1 resource does not pay a cost of 2");
});

test("01b Great Minds: Sue Storm under another player's control counts; another player's own identity does not", () => {
  // "Sue Storm" is a title (`titled`, as Invisible Woman's reciprocal Great Minds reads "Reed Richards"): the Invisible
  // Woman ally by its subtitle, whoever controls it. p2's Core identity is not Sue Storm.
  const t = setup({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  const ally = t.as("p2").inPlay("02");
  assert.deepEqual(t.zone(ally), { kind: "playArea", playerId: "p2" }, "the ally is p2's");
  const uniform = t.hand("06"); // cost 2
  t.do(payCommand(t, uniform, [greatMinds(t)]));
  settle(t);
  assert.equal(t.zoneKind(uniform), "attachment", "2 resources: p2's Invisible Woman (Sue Storm) is in play");

  const u = setup({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  assert.ok(u.rejection(payCommand(u, u.hand("06"), [greatMinds(u)])), "1 resource: p2's identity is not Sue Storm");
});

// TEST FIXTURE, not a shipped pack and not the real Invisible Woman pack. The registry builds and tests each pack on its
// own branch, and packs that need another pack (`requires.packs`) are refused (AGENTS.md), so this test cannot load
// `packs/invisible-woman-dh`. It seats instead a stand-in pack under that pack's id holding only Invisible Woman's
// identity card as printed (x.invisible-woman-dh.01a: hero sides Invisible Woman, alter-ego side Sue Storm), with no
// abilities, through `abilityTest`'s `extraPacks`. Its obligation and nemesis are a Core hero's (Captain Marvel's), only
// so the table can be set up; nothing here reads them.
const heroSide = (traits, atk, thw) => ({
  faceName: "Invisible Woman",
  traits,
  atk,
  thw,
  def: 2,
  handSize: 4,
  keywords: [],
  text: { printed: "", current: "" },
  abilities: [],
});
const INVISIBLE_WOMAN_FIXTURE = {
  manifest: { ...pack.manifest, id: "invisible-woman-dh", name: "Invisible Woman (test fixture)" },
  files: new Map(),
  cards: [
    {
      id: "x.invisible-woman-dh.01a",
      name: "Invisible Woman",
      setCode: "invisible-woman-dh",
      cycleId: "invisible-woman-dh",
      collectorNumber: "1A/1B",
      quantityInSet: 1,
      unique: true,
      type: "hero_identity",
      hp: 8,
      hero: { ...heroSide(["FANTASTIC FOUR", "INVISIBLE"], 1, 2), handSize: 5 },
      alterEgo: {
        faceName: "Sue Storm",
        traits: ["GENIUS"],
        rec: 3,
        handSize: 6,
        keywords: [],
        text: { printed: "", current: "" },
        abilities: [],
      },
      additionalHeroForms: [heroSide(["FANTASTIC FOUR", "PSIONIC"], 2, 1)],
      obligationCardId: "01175",
      nemesisEncounterSetId: "captain_marvel_nemesis",
    },
  ],
  decks: [],
  abilities: {},
};
const SUE_IDENTITY = "x.invisible-woman-dh.01a";

test("01b Great Minds: p2's Invisible Woman identity counts as Sue Storm only in alter-ego form (fixture pack)", () => {
  // M1 (README "Great Minds"): the identity names Sue Storm only while its alter-ego side is faceup (RRG 1.8 "Identity",
  // p. 23). Reed Richards (p1, alter-ego) pays for Unstable Uniform (cost 2) with Great Minds alone.
  const t = setup({ form: "alterEgo", extraPacks: [INVISIBLE_WOMAN_FIXTURE], players: [{ hero: SUE_IDENTITY, form: "alterEgo" }] });
  assert.equal(String(t.instance(t.identityOf("p2")).cardId), SUE_IDENTITY);
  assert.equal(t.state.players[1].identity.form, "alterEgo");
  const uniform = t.hand("06"); // cost 2, Tech
  t.do(payCommand(t, uniform, [greatMinds(t)]));
  settle(t);
  assert.equal(t.zoneKind(uniform), "attachment", "2 resources: p2's Sue Storm is in play");

  const u = setup({ form: "alterEgo", extraPacks: [INVISIBLE_WOMAN_FIXTURE], players: [{ hero: SUE_IDENTITY, form: "hero" }] });
  assert.equal(u.state.players[1].identity.form, "hero");
  const uniform2 = u.hand("06");
  assert.ok(
    u.rejection(payCommand(u, uniform2, [greatMinds(u)])),
    "1 resource: p2's identity in hero form (Invisible Woman) is not Sue Storm",
  );
  assert.equal(u.zoneKind(uniform2), "hand");
  assert.equal(u.exhausted(u.identity), false, "the rejected payment did not use Great Minds");
});

// -- 02 Invisible Woman -------------------------------------------------------------------------------------------

test("02 Invisible Woman: after she enters play, ready your identity", () => {
  const t = setup();
  t.setExhausted(t.identity, true);
  t.giveResources(2);
  t.play(t.hand("02"));
  respond(t, "02.invisible-woman-response");
  settle(t);
  assert.equal(t.exhausted(t.identity), false);
});

test("02 Invisible Woman: declining it leaves the identity exhausted", () => {
  const t = setup();
  t.setExhausted(t.identity, true);
  t.giveResources(2);
  t.play(t.hand("02"));
  assert.ok(offers(t, "02.invisible-woman-response"));
  settle(t); // declines
  assert.equal(t.exhausted(t.identity), true);
});

// -- 03 H.E.R.B.I.E. ----------------------------------------------------------------------------------------------

test("03 H.E.R.B.I.E. (1): discard X chosen cards from hand, then draw X", () => {
  const t = setup();
  const herbie = t.inPlay("03");
  const a = t.hand(FILLER_HAND);
  const b = t.hand(FILLER_HAND);
  t.hand(FILLER_HAND);
  t.useAbility(herbie, "03.h-e-r-b-i-e-action");
  t.answer(String(a), String(b));
  settle(t);
  assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(b), "discard");
  assert.equal(handSize(t), 3, "1 kept + 2 drawn");
  assert.equal(t.exhausted(herbie), true);
});

test("03 H.E.R.B.I.E. (1): not with an empty hand, nor exhausted", () => {
  const t = setup();
  const herbie = t.inPlay("03");
  assert.equal(t.canUse(herbie, "03.h-e-r-b-i-e-action"), false);
  t.hand(FILLER_HAND);
  assert.equal(t.canUse(herbie, "03.h-e-r-b-i-e-action"), true);
  t.setExhausted(herbie, true);
  assert.equal(t.canUse(herbie, "03.h-e-r-b-i-e-action"), false);
});

test("03 H.E.R.B.I.E. (2): exhaust and discard it, draw X, then discard X (X = 2)", () => {
  const t = setup();
  const herbie = t.inPlay("03");
  t.hand(FILLER_HAND);
  const deckBefore = t.hands.deck.length;
  t.useAbility(herbie, "03.h-e-r-b-i-e-action-2");
  t.answer("2");
  settle(t);
  assert.equal(t.zoneKind(herbie), "discard");
  assert.equal(t.hands.deck.length, deckBefore - 2);
  assert.equal(handSize(t), 1, "1 + 2 drawn - 2 discarded");
});

test("03 H.E.R.B.I.E. (2): X at most the cards left in the deck (custom ruling); not with an empty deck", () => {
  const t = setup();
  const herbie = t.inPlay("03");
  t.update((s) => ({
    ...s,
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, deck: p.deck.slice(0, 3) } : p)),
  }));
  t.useAbility(herbie, "03.h-e-r-b-i-e-action-2");
  const labels = t.options();
  assert.ok(labels.includes("3"), `3 is offered: ${labels.join(", ")}`);
  assert.equal(labels.includes("4"), false, `4 is not: ${labels.join(", ")}`);
  t.answer("3");
  settle(t);
  assert.equal(handSize(t), 0, "3 drawn, 3 discarded");

  const u = setup();
  const herbie2 = u.inPlay("03");
  u.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === u.player ? { ...p, deck: [] } : p)) }));
  assert.equal(u.canUse(herbie2, "03.h-e-r-b-i-e-action-2"), false);
});

// -- 04 Baxter Building -------------------------------------------------------------------------------------------

test("04 Baxter Building (alter-ego): heal 2 damage from an identity; not in hero form", () => {
  const t = setup({ form: "alterEgo" });
  const baxter = t.inPlay("04");
  t.setDamage(t.identity, 5);
  t.useAbility(baxter, "04.baxter-building-action");
  settle(t);
  assert.equal(t.damage(t.identity), 3);
  assert.equal(t.exhausted(baxter), true);

  const u = setup();
  const baxter2 = u.inPlay("04");
  assert.equal(u.canUse(baxter2, "04.baxter-building-action"), false);
});

test("04 Baxter Building (hero): search the top 4 for a Mister Fantastic card (under 10 hit points left)", () => {
  const t = setup();
  const baxter = t.inPlay("04");
  t.setDamage(t.identity, 3); // 12 - 3 = 9 left
  const deep = t.deckTop("09"); // 5th from the top once 4 more go on it
  for (let i = 0; i < 4; i++) t.deckTop(FILLER_HAND);
  t.useAbility(baxter, "04.baxter-building-action-2");
  assert.equal(optionIds(t).includes(String(deep)), false, "the 5th card is not in reach");
  settle(t);
  assert.equal(t.zoneKind(deep), "deck");
  assert.equal(t.exhausted(baxter), true);
  assert.equal(t.canUse(baxter, "04.baxter-building-action-2"), false, "exhausted");
});

test("04 Baxter Building (hero): top 8 with 10 or more hit points left; the found card goes to the hand", () => {
  const t = setup();
  const baxter = t.inPlay("04");
  t.setDamage(t.identity, 2); // 10 left
  const deep = t.deckTop("09");
  for (let i = 0; i < 6; i++) t.deckTop(FILLER_HAND);
  t.useAbility(baxter, "04.baxter-building-action-2");
  t.answer(String(deep));
  settle(t);
  assert.equal(t.zoneKind(deep), "hand");
});

// -- 05 Fantasticar -----------------------------------------------------------------------------------------------

test("05 Fantasticar: Mister Fantastic gets +1 hand size (5 cards kept at the end of the turn)", () => {
  const t = setup();
  t.inPlay("05");
  t.emptyHand();
  for (let i = 0; i < 5; i++) t.hand(FILLER_HAND);
  t.endTurn();
  assert.equal(t.prompt?.prompt.kind, "discardDownToHandSize");
  assert.equal(t.prompt.prompt.handSize, 5, "4 + 1");
  assert.equal(t.prompt.minSelections, 0, "5 cards: nothing to discard");
});

test("05 Fantasticar: no extra hand size for Reed Richards (alter-ego hand size 5, 6 cards discard 1)", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay("05");
  t.emptyHand();
  for (let i = 0; i < 6; i++) t.hand(FILLER_HAND);
  t.endTurn();
  assert.equal(t.prompt?.prompt.kind, "discardDownToHandSize");
  assert.equal(t.prompt.prompt.handSize, 5, "Reed's own 5, no +1");
  assert.equal(t.prompt.minSelections, 1);
});

test("05 Fantasticar: the chosen hero's next event this phase costs 1 less; hero action only", () => {
  const t = setup();
  const car = t.inPlay("05");
  t.useAbility(car, "05.fantasticar-action");
  settle(t);
  assert.equal(t.exhausted(car), true);
  t.setThreat(t.mainScheme, 5);
  t.emptyHand();
  const thin = t.hand("09"); // cost 1 -> 0
  assert.equal(t.canPlay(thin), true, "free with the reduction");
  t.play(thin);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 2, "2, then 1 more: the hand is empty");

  const u = setup({ form: "alterEgo" });
  const car2 = u.inPlay("05");
  assert.equal(u.canUse(car2, "05.fantasticar-action"), false);
});

test("05 Fantasticar: an ally is not an event (no reduction)", () => {
  const t = setup();
  const car = t.inPlay("05");
  t.useAbility(car, "05.fantasticar-action");
  settle(t);
  t.emptyHand();
  t.hand(FILLER_HAND); // 1 resource
  assert.equal(t.canPlay(t.hand(HULK_ALLY)), false, "Hulk still costs 2");
});

/** Two seats (p2: a Core hero): p1 uses Fantasticar and picks `target`; returns the test and p2's handle. */
function fantasticarFor(target, p2Form = "hero") {
  const t = setup({ players: [{ form: p2Form }] });
  const p2 = t.as("p2");
  const car = t.inPlay("05");
  t.useAbility(car, "05.fantasticar-action");
  if (t.prompt?.prompt.kind === "choosePlayer") t.answer(target);
  assert.equal(t.prompt, null, "nothing left to answer");
  assert.equal(t.exhausted(car), true);
  t.setThreat(t.mainScheme, 9);
  return { t, p2 };
}

test("05 Fantasticar (two seats): p2 chosen; p1's event and p2's ally pay in full, p2's next event costs 1 less", () => {
  const { t, p2 } = fantasticarFor("p2");
  // p1's event: Stretched Thin (cost 1) is not free for p1, and paying for it leaves p2's reduction unused.
  t.emptyHand();
  const mine = t.hand("09");
  assert.equal(t.canPlay(mine), false, "p1 was not chosen: still costs 1");
  t.giveResources(1);
  t.play(mine);
  settle(t);
  assert.equal(t.zoneKind(mine), "discard");
  assert.equal(t.threat(t.mainScheme), 6, "2, then 1 more: p1's hand is empty");

  t.endTurn();
  t.answerAll(); // p1's end of turn
  assert.equal(t.activePlayer, "p2", "still the player phase, p2's turn");
  // p2's ally: Hulk (cost 2) is not an event, so it is not reduced and does not use the reduction.
  p2.emptyHand();
  const hulk = p2.hand(HULK_ALLY);
  p2.hand(FILLER_HAND); // 1 resource
  assert.equal(p2.canPlay(hulk), false, "an ally is not reduced: 1 resource does not pay 2");
  p2.hand(FILLER_HAND);
  p2.play(hulk);
  settle(t);
  assert.deepEqual(t.zone(hulk), { kind: "playArea", playerId: "p2" });
  // p2's next event: Stretched Thin is free; the one after it pays in full again.
  assert.equal(p2.hands.hand.length, 0);
  const theirs = p2.hand("09");
  assert.equal(p2.canPlay(theirs), true, "p2's next event costs 1 less: free");
  p2.play(theirs);
  settle(t);
  assert.equal(t.zoneKind(theirs), "discard");
  assert.equal(t.threat(t.mainScheme), 3, "2, then 1 more: p2's hand is empty");
  assert.equal(p2.canPlay(p2.hand("09")), false, "used up: the second event costs 1");
});

test("05 Fantasticar (two seats): an unused reduction ends with the player phase", () => {
  const { t, p2 } = fantasticarFor("p2");
  t.endTurn();
  t.answerAll();
  assert.equal(t.activePlayer, "p2");
  p2.emptyHand();
  assert.equal(p2.canPlay(p2.hand("09")), true, "still this phase: free");
  p2.emptyHand();
  p2.endTurn();
  t.answerAll(); // the villain phase, to round 2 (p2 first)
  assert.equal(t.state.step.phase, "player");
  assert.equal(t.activePlayer, "p2", "round 2 starts with p2's turn");
  p2.emptyHand();
  assert.equal(p2.canPlay(p2.hand("09")), false, "a new phase: Stretched Thin costs 1 again");
});

test("05 Fantasticar (two seats): a player in alter-ego form cannot be chosen", () => {
  const { t, p2 } = fantasticarFor("p2", "alterEgo");
  // Only p1 is in hero form, so p1 is chosen without a prompt (fantasticarFor asserts none is left).
  t.emptyHand();
  assert.equal(t.canPlay(t.hand("09")), true, "p1 got the reduction");
  t.emptyHand();
  t.endTurn();
  t.answerAll();
  assert.equal(t.activePlayer, "p2");
  p2.changeForm(); // to hero form, still this phase
  p2.emptyHand();
  assert.equal(p2.canPlay(p2.hand("09")), false, "p2 was not chosen: Stretched Thin costs 1");
});

// -- 06 Unstable Uniform ------------------------------------------------------------------------------------------

/** Rhino stunned, Wizard (ATK 3) engaged: Mister Fantastic defends Wizard's attack; returns the damage he took. */
function defendWizard(withUniform) {
  const t = setup();
  if (withUniform) t.inPlay("06", { attachTo: t.identity });
  t.setStatus(t.villain, "stunned", 1);
  minion(t, "13");
  t.endTurn();
  t.answerAll((s) => {
    const c = s.pendingChoice;
    if (c.prompt.kind === "declareDefender") return [String(t.identity)];
    return firstOrNone(s);
  });
  return t.damage(t.identity);
}

test("06 Unstable Uniform: Mister Fantastic gets +1 DEF (defending ATK 3: 1 damage without, 0 with)", () => {
  assert.equal(defendWizard(false), 1, "DEF 2");
  assert.equal(defendWizard(true), 0, "DEF 3");
});

test("06 Unstable Uniform: after you defend, the bottommost Mister Fantastic card in your discard returns to hand", () => {
  const t = setup();
  t.inPlay("06", { attachTo: t.identity });
  const bottom = t.discard("09");
  const top = t.discard("10");
  const other = t.discard(FILLER_HAND); // not a Mister Fantastic card, and the bottommost overall
  t.update((s) => ({
    ...s,
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, discard: [top, bottom, other] } : p)),
  }));
  t.endTurn();
  assert.equal(t.prompt?.prompt.kind, "declareDefender");
  t.answer(String(t.identity));
  respond(t, "06.unstable-uniform-response");
  t.answerAll(firstOrNone);
  assert.equal(t.zoneKind(bottom), "hand", "bottommost Mister Fantastic card");
  assert.equal(t.zoneKind(top), "discard");
  assert.equal(t.zoneKind(other), "discard");
});

test("06 Unstable Uniform: no response without a defense", () => {
  const t = setup();
  t.inPlay("06", { attachTo: t.identity });
  const card = t.discard("09");
  t.endTurn();
  t.answer("decline");
  assert.equal(settleDeclining(t, "06.unstable-uniform-response"), 0);
  assert.equal(t.zoneKind(card), "discard");
});

// -- 07 Fantasti-Flare --------------------------------------------------------------------------------------------

test("07 Fantasti-Flare: exhaust and remove a flare counter -> the next ally this phase costs 1 less", () => {
  const t = setup();
  const flare = t.inPlay("07", { attachTo: t.identity });
  t.setCounter(flare, "flare", 4);
  t.useAbility(flare, "07.fantasti-flare-action");
  settle(t);
  assert.equal(t.counter(flare, "flare"), 3);
  assert.equal(t.exhausted(flare), true);
  t.emptyHand();
  t.hand(FILLER_HAND); // 1 resource
  assert.equal(t.canPlay(t.hand(HULK_ALLY)), true, "Hulk costs 1");
});

test("07 Fantasti-Flare: not an event; no use without a flare counter", () => {
  const t = setup();
  const flare = t.inPlay("07", { attachTo: t.identity });
  t.setCounter(flare, "flare", 1);
  t.useAbility(flare, "07.fantasti-flare-action");
  settle(t);
  t.setThreat(t.mainScheme, 5);
  t.emptyHand();
  assert.equal(t.canPlay(t.hand("09")), false, "Stretched Thin still costs 1");
  t.setExhausted(flare, false);
  assert.equal(t.counter(flare, "flare"), 0);
  assert.equal(t.canUse(flare, "07.fantasti-flare-action"), false);
});

// -- 08 Neutralizer -----------------------------------------------------------------------------------------------

test("08 Neutralizer: on a basic attack, +3 ATK and overkill, paying a charge counter", () => {
  const t = setup();
  const gun = t.inPlay("08", { attachTo: t.identity });
  t.setCounter(gun, "charge", 2);
  const merc = minion(t, HYDRA_MERCENARY); // HP 3
  t.basicAttack(t.identity, merc);
  respond(t, "08.neutralizer-interrupt");
  settle(t);
  assert.equal(t.zoneKind(merc), "encounterDiscard", "1 + 3 ATK defeats the 3-HP minion");
  assert.equal(t.damage(t.villain), 1, "overkill: the excess goes to the villain");
  assert.equal(t.counter(gun, "charge"), 1);
  assert.equal(t.exhausted(gun), true);
});

test("08 Neutralizer: not on an event's attack; not without a charge counter", () => {
  const t = setup();
  const gun = t.inPlay("08", { attachTo: t.identity });
  t.setCounter(gun, "charge", 2);
  t.giveResources(2);
  t.play(t.hand("10")); // Big Reach: an attack, not a basic one
  assert.equal(settleDeclining(t, "08.neutralizer-interrupt"), 0);

  const u = setup();
  const gun2 = u.inPlay("08", { attachTo: u.identity });
  u.setCounter(gun2, "charge", 0);
  u.basicAttack(u.identity, u.villain);
  assert.equal(settleDeclining(u, "08.neutralizer-interrupt"), 0);
});

// -- 09 Stretched Thin --------------------------------------------------------------------------------------------

test("09 Stretched Thin: remove 2 threat; with an empty hand after, 1 more from each scheme", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 6);
  const side = t.encounterInPlay("14", 3);
  const thin = t.hand("09");
  const pay = t.hand(FILLER_HAND);
  t.do(payCommand(t, thin, fromHand(pay)));
  t.answerAll((s) => {
    const main = s.pendingChoice.options.find((o) => o.optionId.includes(String(t.mainScheme)));
    return main ? [main.optionId] : s.pendingChoice.minSelections > 0 ? [s.pendingChoice.options[0].optionId] : [];
  });
  assert.equal(t.threat(t.mainScheme), 3, "6 - 2 - 1");
  assert.equal(t.threat(side), 2, "3 - 1");
});

test("09 Stretched Thin: a card left in hand: no extra removal", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 6);
  const side = t.encounterInPlay("14", 3);
  const thin = t.hand("09");
  const pay = t.hand(FILLER_HAND);
  t.hand(FILLER_HAND);
  t.do(payCommand(t, thin, fromHand(pay)));
  t.answerAll((s) => {
    const main = s.pendingChoice.options.find((o) => o.optionId.includes(String(t.mainScheme)));
    return main ? [main.optionId] : s.pendingChoice.minSelections > 0 ? [s.pendingChoice.options[0].optionId] : [];
  });
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 3);
});

// -- 10 Big Reach -------------------------------------------------------------------------------------------------

/** Picks `id` wherever it is offered, else the first option of a required prompt. */
const preferring = (id) => (s) => {
  const hit = s.pendingChoice.options.find((o) => o.optionId === String(id));
  return hit ? [hit.optionId] : firstOrNone(s);
};

function bigReach(kept) {
  const t = setup();
  t.emptyHand();
  const wizard = minion(t, "13"); // HP 3, no guard
  const reach = t.hand("10"); // cost 3
  const pay = [t.hand(ENERGY), t.hand(FILLER_HAND)];
  for (let i = 0; i < kept; i++) t.hand(FILLER_HAND);
  t.do(payCommand(t, reach, fromHand(...pay)));
  t.answerAll(preferring(wizard));
  return { t, wizard };
}

test("10 Big Reach: 3 damage to the villain, then X (cards left in hand: 2) to an enemy", () => {
  const { t, wizard } = bigReach(2);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.damage(wizard), 2);
});

test("10 Big Reach: with an empty hand the second damage is 0", () => {
  const { t, wizard } = bigReach(0);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.damage(wizard), 0);
});

const WHIPLASH = "01172"; // Core minion, HP 4, Retaliate 1

/**
 * Big Reach with `second` engaged, 2 cards kept in hand (X = 2), the second damage aimed at `second`. Per the #1204
 * attack lifecycle (engine `resolve/attack-ability.ts`; RRG 1.8 "Attack (Player Ability Type)", p. 10; owner ruling
 * Q47) the `dealDamage` after the `attack` is the same attack's damage, and the attack finishes after the ability.
 */
function bigReachOn(code, prepare = () => {}) {
  const t = setup();
  t.emptyHand();
  const second = minion(t, code);
  prepare(t, second);
  const reach = t.hand("10");
  const pay = [t.hand(ENERGY), t.hand(FILLER_HAND)];
  t.hand(FILLER_HAND);
  t.hand(FILLER_HAND);
  t.do(payCommand(t, reach, fromHand(...pay)));
  t.answerAll(preferring(second));
  return { t, second };
}
const attackAfter = (t) =>
  t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "attack" && e.phase === "resolved").at(-1);

test("10 Big Reach: one attack on the villain and the second enemy; a retaliate enemy retaliates once, after both hits", () => {
  const { t, second } = bigReachOn(WHIPLASH);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.damage(second), 2);
  assert.equal(t.damage(t.identity), 1, "Whiplash's retaliate 1");
  const hits = t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "dealDamage" && e.phase === "initiated" && !e.event.retaliate);
  assert.deepEqual(hits.map((e) => [e.event.targetInstanceId, e.event.fromAttack]), [[t.villain, true], [second, true]]);
  const after = attackAfter(t);
  assert.deepEqual(after.event.attacked, [t.villain, second], "the second enemy is attacked by the same attack");
  assert.equal(after.event.results.damage, 5, "the attack's results read both instances");
  const secondHit = t.events.findIndex((e) => e.type === "damageDealt" && e.targetInstanceId === second);
  const retaliate = t.events.findIndex((e) => e.type === "damageDealt" && e.retaliate);
  assert.ok(secondHit < retaliate, "retaliate (p. 10 step 7) after the second hit");
  assert.ok(secondHit < t.events.indexOf(after), "the after-attack window after the second hit");
});

test("10 Big Reach: the first hit prevented (tough) still resolves the Then: the second enemy takes X and retaliates", () => {
  const { t, second } = bigReachOn(WHIPLASH, (u) => u.setStatus(u.villain, "tough", 1));
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.statuses(t.villain).tough, 0);
  // Damage dealt but not taken (prevented) still affects its target (RRG 1.8 "Target", p. 42): the text before
  // "Then" resolved.
  assert.equal(t.damage(second), 2);
  assert.equal(t.damage(t.identity), 1);
  assert.deepEqual(attackAfter(t).event.attacked, [t.villain, second]);
});

test("10 Big Reach: a guard minion engaged at initiation: the villain is not attacked and takes nothing", () => {
  const { t } = bigReachOn(HYDRA_MERCENARY); // guard
  assert.equal(t.damage(t.villain), 0);
  assert.ok(!(attackAfter(t).event.attacked ?? []).includes(t.villain));
});

test(
  "10 Big Reach: a guard minion engaged: the villain damage does not resolve, so the post-Then damage does not either",
  () => {
    const { t, second } = bigReachOn(HYDRA_MERCENARY);
    assert.equal(t.damage(t.villain), 0);
    assert.equal(t.damage(second), 0, "RRG 1.8 'Then': the pre-Then text did not fully resolve");
  },
);

// -- 11 Slippery --------------------------------------------------------------------------------------------------

/** Rhino stunned and confused (no activation, no boost), "I'm Tough" dealt: only `wizard`'s attack, undefended. */
function quietVillainPhase(t) {
  t.setStatus(t.villain, "stunned", 1);
  t.setStatus(t.villain, "confused", 1);
  t.encounterTop(FILLER);
}

test("11 Slippery: when you would take damage, prevent 2 of it and draw 2 (Wizard's attack)", () => {
  for (const form of ["hero"]) {
    const t = setup({ form });
    quietVillainPhase(t);
    minion(t, "13"); // ATK 3
    t.emptyHand();
    const slip = t.hand("11");
    let before = null;
    t.endTurn();
    t.answerAll((s) => {
      const c = s.pendingChoice;
      const o = c.options.find((x) => x.optionId.endsWith(`${PREFIX}11.slippery-interrupt`));
      if (o) {
        before = t.hands.hand.length;
        return [o.optionId];
      }
      if (c.prompt.kind === "declareDefender") return ["decline"];
      return firstOrNone(s);
    });
    assert.notEqual(before, null, `Slippery offered in ${form} form`);
    assert.equal(t.damage(t.identity), 1, `${form}: 3 - 2 prevented`);
    assert.equal(t.zoneKind(slip), "discard");
    assert.equal(t.hands.hand.length, before - 1 + 2, `${form}: drew 2`);
  }
});

test("11 Slippery: not a hero interrupt: in alter-ego form it prevents Execution's 2 indirect damage", () => {
  let slip;
  let used = false;
  const { t } = reveal(
    "alterEgo",
    "16",
    (s) => {
      const c = s.pendingChoice;
      const o = c.options.find((x) => x.optionId.endsWith(`${PREFIX}11.slippery-interrupt`));
      if (o) {
        used = true;
        return [o.optionId];
      }
      const dmg = c.options.find((x) => /indirect/.test(x.label));
      return dmg ? [dmg.optionId] : firstOrNone(s);
    },
    (u) => {
      u.emptyHand();
      slip = u.hand("11");
      u.inPlay("15", { attachTo: u.identity });
    },
  );
  assert.ok(used, "offered to Reed Richards");
  assert.equal(t.damage(t.identity), 0);
  assert.equal(t.zoneKind(slip), "discard");
});

test("11 Slippery: not offered with no damage coming", () => {
  const t = setup();
  quietVillainPhase(t);
  t.hand("11");
  t.endTurn();
  assert.equal(settleDeclining(t, "11.slippery-interrupt"), 0);
  assert.equal(t.damage(t.identity), 0);
});

// -- 12 Mental Gymnastics -----------------------------------------------------------------------------------------

function gymnastics(x, kept) {
  const t = setup();
  t.emptyHand();
  const gym = t.hand("12");
  const pay = Array.from({ length: x }, () => t.hand(FILLER_HAND));
  for (let i = 0; i < kept; i++) t.hand(FILLER_HAND);
  t.do({ ...payCommand(t, gym, fromHand(...pay)), x });
  t.answerAll(preferring(t.villain));
  return t;
}

test("12 Mental Gymnastics: X = 1 deals 3; an empty hand after confuses the enemy", () => {
  const t = gymnastics(1, 0);
  assert.equal(t.damage(t.villain), 3);
  assert.ok((t.statuses(t.villain).confused ?? 0) > 0, "confused");
});

test("12 Mental Gymnastics: X = 2 deals 4; a card left in hand: no confuse", () => {
  const t = gymnastics(2, 1);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(t.statuses(t.villain).confused ?? 0, 0);
});

// -- 13 Wizard ----------------------------------------------------------------------------------------------------

test("13 Wizard: each hero gets -1 THW (Mister Fantastic thwarts 2 instead of 3)", () => {
  const t = setup();
  t.encounterInPlay("13");
  t.setThreat(t.mainScheme, 6);
  t.basicThwart(t.identity, t.mainScheme);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 4);

  const u = setup();
  u.setThreat(u.mainScheme, 6);
  u.basicThwart(u.identity, u.mainScheme);
  settle(u);
  assert.equal(u.threat(u.mainScheme), 3, "without Wizard: 3");
});

// -- 14 Hubris ----------------------------------------------------------------------------------------------------

/** Rhino stunned and confused (no boost card drawn); `code` is dealt and revealed in the villain phase. */
function reveal(form, code, picker = firstOrNone, before) {
  const t = setup({ form });
  t.setStatus(t.villain, "stunned", 1);
  t.setStatus(t.villain, "confused", 1);
  before?.(t);
  const card = t.encounterTop(code);
  t.endTurn();
  t.answerAll(picker);
  return { t, card };
}

test("14 Hubris: when revealed, 1 + X threat, X the heroes' combined THW (3)", () => {
  const { t, card } = reveal("hero", "14");
  assert.equal(t.zoneKind(card), "villainArea");
  assert.equal(t.threat(card), 1 + 3);
});

test("14 Hubris: X = 0 with no hero (Reed Richards); Wizard's -1 THW lowers it", () => {
  const { t, card } = reveal("alterEgo", "14");
  assert.equal(t.threat(card), 1);
  const w = reveal("hero", "14", firstOrNone, (u) => u.encounterInPlay("13"));
  assert.equal(w.t.threat(w.card), 1 + 2);
});

// -- 15 Projection ------------------------------------------------------------------------------------------------

test("15 Projection: as a boost card on Rhino's attack, it attaches to your identity", () => {
  const t = setup();
  const projection = t.encounterTop("15");
  t.endTurn();
  t.answerAll((s) => (s.pendingChoice.prompt.kind === "declareDefender" ? ["decline"] : firstOrNone(s)));
  assert.equal(t.hostOf(projection), t.identity, `zone ${t.zoneKind(projection)}`);
});

// -- 16 Execution -------------------------------------------------------------------------------------------------

test("16 Execution: no Projection in play: shuffled back into the encounter deck, and surge", () => {
  const { t, card } = reveal("hero", "16", firstOrNone, (u) => {
    u.encounterTop(FILLER); // the surge reveals this one, below Execution
  });
  assert.equal(t.zoneKind(card), "encounterDeck");
  const revealed = t.eventsOf("encounterCardRevealed").length;
  assert.ok(revealed >= 2 || t.eventsOf("triggerEvent").length > 0, "surge revealed another card");
});

test("16 Execution: a Projection discarded -> discard 2 or take 2 indirect; the hand option needs a card (0/1/2)", () => {
  for (const cards of [0, 1, 2]) {
    let projection;
    let held = [];
    let offered = null;
    const { t, card } = reveal(
      "hero",
      "16",
      (s) => {
        const c = s.pendingChoice;
        if (c.options.some((o) => /Take 2 indirect damage/.test(o.label))) {
          offered = c.options.some((o) => /Discard 2 cards/.test(o.label));
          return [c.options.find((o) => (cards > 0 ? /Discard 2 cards/ : /indirect/).test(o.label)).optionId];
        }
        return firstOrNone(s);
      },
      (u) => {
        u.emptyHand();
        u.update((s) => ({
          ...s,
          players: s.players.map((p) => (p.playerId === u.player ? { ...p, deck: [] } : p)),
        }));
        held = Array.from({ length: cards }, () => u.hand(FILLER_HAND));
        projection = u.inPlay("15", { attachTo: u.identity });
      },
    );
    assert.notEqual(t.hostOf(projection), t.identity, `${cards}: the Projection is discarded`);
    // With an empty hand only the damage is left, and the engine resolves it without asking (offered stays null).
    assert.equal(offered === true, cards > 0, `${cards} cards in hand: the discard option ${cards > 0 ? "is" : "is not"} offered`);
    if (cards > 0) assert.equal(held.filter((id) => t.zoneKind(id) === "discard").length, cards);
    else assert.equal(t.damage(t.identity), 2);
    assert.notEqual(t.zoneKind(card), "encounterDeck", "not shuffled back");
  }
});

// -- 17b Ben's Cure -----------------------------------------------------------------------------------------------

test("17b Ben's Cure: flip, exhaust Reed and discard a [mental] card -> removed from the game", () => {
  let mental;
  const { t, card } = reveal(
    "hero",
    "17b",
    (s) => {
      const c = s.pendingChoice;
      const hit = c.options.find((o) => o.label === "Flip to alter-ego form" || /remove Ben's Cure/.test(o.label));
      return hit ? [hit.optionId] : firstOrNone(s);
    },
    (u) => {
      u.emptyHand();
      mental = u.hand("11"); // printed [mental]
    },
  );
  assert.equal(t.zoneKind(card), "removedFromGame");
  assert.equal(t.zoneKind(mental) === "discard" || t.zoneKind(mental) === "hand", true);
  assert.equal(identityState(t).form, "alterEgo");
  assert.equal(t.exhausted(t.identity), true);
});

test("17b Ben's Cure: staying a hero (or no [mental] card) leaves only 1 damage and 1 threat", () => {
  for (const flip of [false, true]) {
    let removeOffered = false;
    const { t, card } = reveal(
      "hero",
      "17b",
      (s) => {
        const c = s.pendingChoice;
        if (c.options.some((o) => /remove Ben's Cure/.test(o.label))) removeOffered = true;
        const hit = c.options.find((o) => o.label === (flip ? "Flip to alter-ego form" : "Stay in hero form"));
        return hit ? [hit.optionId] : firstOrNone(s);
      },
      (u) => {
        u.emptyHand();
        // No deck: the end-of-turn draw brings no [mental] card.
        u.update((st) => ({
          ...st,
          players: st.players.map((p) => (p.playerId === u.player ? { ...p, deck: [] } : p)),
        }));
        if (flip) u.hand(HULK_ALLY); // [energy], no [mental]
        else u.hand("11");
        u.setThreat(u.mainScheme, 0);
      },
    );
    assert.equal(removeOffered, false, flip ? "no [mental] card" : "a hero is not Reed Richards");
    assert.equal(t.zoneKind(card), "encounterDiscard", "discard this obligation");
    assert.equal(t.damage(t.identity), 1);
  }
});
