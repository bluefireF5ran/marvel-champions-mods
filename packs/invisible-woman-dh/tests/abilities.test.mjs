// Targeted tests of every scripted ability of the pack (mod SDK 1.4.0 `abilityTest`). Run:
// node --test "packs/invisible-woman-dh/tests/*.test.mjs"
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
const packDir = new URL("../", import.meta.url);
const pack = assemblePack(await loadPackSource(fileURLToPath(packDir), { importModule }));
const abilities = (await importModule(fileURLToPath(new URL("../abilities/index.ts", import.meta.url)))).default;

const PREFIX = "x.invisible-woman-dh.";
const INVISIBLE = { heroForm: 0 };
const PSIONIC = { heroForm: 1 };
const HULK_ALLY = "01050"; // Core ally, ATK 3
const ENERGY = "01088"; // Core basic resource cards
const GENIUS = "01089";
const STRENGTH = "01090";
const HYDRA_MERCENARY = "01101"; // Core minion, ATK 1
const WHIPLASH = "01172"; // Core minion, ATK 3, HP 4, Retaliate 1
const SUPERSONIC_PUNCH = "01032"; // Core event: 4 damage, 8 if you have the Aerial trait
const FILLER = "01105"; // "I'm Tough", a Core treachery: a harmless encounter card to mill or reveal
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
function engage(t, id) {
  return t.update((s) => ({
    ...s,
    villainArea: s.villainArea.filter((x) => x !== id),
    players: s.players.map((p) => (p.playerId === t.player ? { ...p, playArea: [...p.playArea.filter((x) => x !== id), id] } : p)),
    instances: { ...s.instances, [id]: { ...s.instances[id], engagedWith: t.player } },
  }));
}
/** A minion in play, engaged with the player. */
function minion(t, code) {
  const id = t.encounterInPlay(code);
  engage(t, id);
  return id;
}

const optionIds = (t) => (t.prompt?.options ?? []).map((o) => o.optionId);
const offers = (t, slug) => optionIds(t).some((id) => id.endsWith(`${PREFIX}${slug}`));
function respond(t, slug) {
  const hit = optionIds(t).find((id) => id.endsWith(`${PREFIX}${slug}`));
  assert.ok(hit, `expected ${slug} to be offered; offered: ${optionIds(t).join(", ") || "(no prompt)"}`);
  return t.answer(hit);
}
const pick = (t, id) => t.answer(String(id));
const settle = (t) => t.answerAll();
const identityState = (t) => t.state.players.find((p) => p.playerId === t.player).identity;
const heroForm = (t) => (identityState(t).form === "alterEgo" ? "alterEgo" : identityState(t).heroFormIndex);
const handSize = (t) => t.hands.hand.length;
const useWith = (t, card, slug, costChoices, payment = []) =>
  t.do({
    type: "useAbility",
    playerId: t.player,
    cardInstanceId: card,
    abilityId: t.abilityIdOf(slug),
    payment: payment.map((fromHand) => ({ fromHand })),
    costChoices,
  });
/** Answers every prompt of the villain phase with `picker` (default: the first option, which declines defense). */
function villainPhase(t, picker) {
  t.endTurn();
  return picker ? t.answerAll(picker) : settle(t);
}
const formChanges = (t) => t.eventsOf("formChanged").length;

// -- 01a Invisible Woman (Invisible hero): Boo! -----------------------------------------------------------------------

test("01a Boo!: after she attacks an enemy in Invisible form, she changes to Psionic form", () => {
  const t = setup({ form: INVISIBLE });
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(heroForm(t), 1, "Invisible -> Psionic");
  assert.equal(identityState(t).changedFormThisRound, false, "not her voluntary change");
});

test("01a Boo!: printed on the Invisible face only, so a Psionic attack changes nothing", () => {
  const u = setup({ form: PSIONIC });
  u.basicAttack(u.identity, u.villain);
  settle(u);
  assert.equal(heroForm(u), 1);
});

test("01a Boo!: a thwart, or an ally's attack, does not change her form", () => {
  const t = setup({ form: INVISIBLE });
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(t.identity, t.mainScheme);
  settle(t);
  assert.equal(heroForm(t), 0);
  const hulk = t.inPlay(HULK_ALLY);
  t.basicAttack(hulk, t.villain);
  settle(t);
  assert.equal(heroForm(t), 0);
});

// -- 01b Sue Storm: Great Minds ---------------------------------------------------------------------------------------

function payWithGreatMinds(t, card, extra = []) {
  return t.do({
    type: "playCard",
    playerId: t.player,
    cardInstanceId: card,
    payment: [{ ability: { instanceId: t.identity, abilityId: t.abilityIdOf("01b.great-minds") } }, ...extra.map((fromHand) => ({ fromHand }))],
    attachToInstanceId: null,
  });
}

test("01b Great Minds: 1 [mental]; paying for a Tech card (Unstable Uniform) readies Sue Storm", () => {
  const t = setup({ form: "alterEgo" });
  const uniform = t.hand("04");
  const genius = t.hand(GENIUS); // 2 resources
  payWithGreatMinds(t, uniform, [genius]);
  settle(t);
  assert.equal(t.hostOf(uniform), t.identity);
  assert.equal(t.exhausted(t.identity), false, "readied: the Uniform is Tech");
});

test("01b Great Minds: paying for a non-Tech card leaves Sue Storm exhausted; once per round", () => {
  const t = setup({ form: "alterEgo" });
  const shields = t.hand("07"); // cost 1, not Tech
  payWithGreatMinds(t, shields);
  settle(t);
  assert.equal(t.hostOf(shields), t.identity);
  assert.equal(t.exhausted(t.identity), true);

  const u = setup({ form: "alterEgo" });
  payWithGreatMinds(u, u.hand("04"), [u.hand(GENIUS)]);
  settle(u);
  assert.equal(u.exhausted(u.identity), false);
  const again = u.hand("07");
  assert.ok(
    u.rejection({
      type: "playCard",
      playerId: u.player,
      cardInstanceId: again,
      payment: [{ ability: { instanceId: u.identity, abilityId: u.abilityIdOf("01b.great-minds") } }],
      attachToInstanceId: null,
    }),
    "limit once per round",
  );
});

test("01b Great Minds: 2 [mental] with Reed Richards (Mister Fantastic) in play, 1 without", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay("02");
  const estate = t.hand("03"); // cost 2
  payWithGreatMinds(t, estate);
  settle(t);
  assert.equal(t.zoneKind(estate), "playArea", "2 resources pay a cost of 2");

  const u = setup({ form: "alterEgo" });
  const estate2 = u.hand("03");
  assert.ok(
    u.rejection({
      type: "playCard",
      playerId: u.player,
      cardInstanceId: estate2,
      payment: [{ ability: { instanceId: u.identity, abilityId: u.abilityIdOf("01b.great-minds") } }],
      attachToInstanceId: null,
    }),
    "1 resource does not pay a cost of 2",
  );
});

test("01b Great Minds: Reed Richards under another player's control counts; another player's own identity does not", () => {
  // "Reed Richards" is a title (`titled`, as Mister Fantastic's reciprocal Great Minds reads "Sue Storm"): the Mister
  // Fantastic ally by its subtitle, whoever controls it. p2's Core identity is not Reed Richards.
  const t = setup({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  const p2 = t.as("p2");
  const ally = p2.inPlay("02");
  assert.deepEqual(t.zone(ally), { kind: "playArea", playerId: "p2" }, "the ally is p2's");
  const estate = t.hand("03"); // cost 2
  payWithGreatMinds(t, estate);
  settle(t);
  assert.equal(t.zoneKind(estate), "playArea", "2 resources: p2's Mister Fantastic (Reed Richards) is in play");

  const u = setup({ form: "alterEgo", players: [{ form: "alterEgo" }] });
  assert.ok(
    u.rejection({
      type: "playCard",
      playerId: u.player,
      cardInstanceId: u.hand("03"),
      payment: [{ ability: { instanceId: u.identity, abilityId: u.abilityIdOf("01b.great-minds") } }],
      attachToInstanceId: null,
    }),
    "1 resource: p2's identity (alter-ego or hero) is not Reed Richards",
  );
});

// TEST FIXTURE, not a shipped pack and not the real Mister Fantastic pack. The registry builds and tests each pack on
// its own branch, and packs that need another pack (`requires.packs`) are refused (AGENTS.md), so this test cannot load
// `packs/mister-fantastic-dh`. It seats instead a stand-in pack under that pack's id holding only Mister Fantastic's
// identity card as printed (x.mister-fantastic-dh.01a: hero side Mister Fantastic, alter-ego side Reed Richards), with
// no abilities, through `abilityTest`'s `extraPacks`. Its obligation and nemesis are a Core hero's (Captain Marvel's),
// only so the table can be set up; nothing here reads them.
const MISTER_FANTASTIC_FIXTURE = {
  manifest: { ...pack.manifest, id: "mister-fantastic-dh", name: "Mister Fantastic (test fixture)" },
  files: new Map(),
  cards: [
    {
      id: "x.mister-fantastic-dh.01a",
      name: "Mister Fantastic",
      setCode: "mister-fantastic-dh",
      cycleId: "mister-fantastic-dh",
      collectorNumber: "1A/1B",
      quantityInSet: 1,
      unique: true,
      type: "hero_identity",
      hp: 12,
      hero: {
        faceName: "Mister Fantastic",
        traits: ["FANTASTIC FOUR", "GENIUS"],
        atk: 1,
        thw: 3,
        def: 2,
        handSize: 4,
        keywords: [],
        text: { printed: "", current: "" },
        abilities: [],
      },
      alterEgo: {
        faceName: "Reed Richards",
        traits: ["GENIUS", "SCIENTIST"],
        rec: 4,
        handSize: 5,
        keywords: [],
        text: { printed: "", current: "" },
        abilities: [],
      },
      obligationCardId: "01175",
      nemesisEncounterSetId: "captain_marvel_nemesis",
    },
  ],
  decks: [],
  abilities: {},
};
const REED_IDENTITY = "x.mister-fantastic-dh.01a";

test("01b Great Minds: p2's Mister Fantastic identity counts as Reed Richards only in alter-ego form (fixture pack)", () => {
  // M1 (README "Great Minds"): the identity names Reed Richards only while its alter-ego side is faceup (RRG 1.8
  // "Identity", p. 23). Sue Storm (p1, alter-ego) pays for Central City Estate (cost 2) with Great Minds alone.
  const t = setup({ form: "alterEgo", extraPacks: [MISTER_FANTASTIC_FIXTURE], players: [{ hero: REED_IDENTITY, form: "alterEgo" }] });
  assert.equal(String(t.instance(t.identityOf("p2")).cardId), REED_IDENTITY);
  assert.equal(t.state.players[1].identity.form, "alterEgo");
  const estate = t.hand("03"); // cost 2
  payWithGreatMinds(t, estate);
  settle(t);
  assert.equal(t.zoneKind(estate), "playArea", "2 resources: p2's Reed Richards is in play");
  assert.equal(t.exhausted(t.identity), true, "Central City Estate is not Tech");

  const u = setup({ form: "alterEgo", extraPacks: [MISTER_FANTASTIC_FIXTURE], players: [{ hero: REED_IDENTITY, form: "hero" }] });
  assert.equal(u.state.players[1].identity.form, "hero");
  const estate2 = u.hand("03");
  assert.ok(
    u.rejection({
      type: "playCard",
      playerId: u.player,
      cardInstanceId: estate2,
      payment: [{ ability: { instanceId: u.identity, abilityId: u.abilityIdOf("01b.great-minds") } }],
      attachToInstanceId: null,
    }),
    "1 resource: p2's identity in hero form (Mister Fantastic) is not Reed Richards",
  );
  assert.equal(u.zoneKind(estate2), "hand");
  assert.equal(u.exhausted(u.identity), false, "the rejected payment did not use Great Minds");
});

// -- 01c Invisible Woman (Psionic hero): Invisible Barrier ------------------------------------------------------------

test("01c Invisible Barrier: an enemy with 2+ ATK attacking her takes 1 damage", () => {
  const t = setup({ form: PSIONIC });
  t.endTurn();
  assert.ok(offers(t, "01a.invisible-barrier") || offers(t, "01c.invisible-barrier"), "offered on Rhino's attack");
  respond(t, offers(t, "01c.invisible-barrier") ? "01c.invisible-barrier" : "01a.invisible-barrier");
  settle(t);
  assert.equal(t.damage(t.villain), 1);
});

test("01c Invisible Barrier: not on an ATK 1 enemy, nor in Invisible hero form", () => {
  const t = setup({ form: PSIONIC });
  t.setStatus(t.villain, "stunned", 1);
  const merc = minion(t, HYDRA_MERCENARY);
  t.endTurn();
  let seen = false;
  t.answerAll((s) => {
    const choice = s.pendingChoice;
    if (choice.options.some((o) => o.optionId.includes("invisible-barrier"))) seen = true;
    return choice.minSelections > 0 ? [choice.options[0].optionId] : [];
  });
  assert.equal(seen, false);
  assert.equal(t.damage(merc), 0);

  const u = setup({ form: INVISIBLE });
  u.endTurn();
  assert.equal(offers(u, "01c.invisible-barrier") || offers(u, "01a.invisible-barrier"), false);
});

// -- 02 Mister Fantastic ----------------------------------------------------------------------------------------------

test("02 Mister Fantastic: enters play -> remove 1 threat from each scheme", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const side = t.encounterInPlay("14", 3);
  t.giveResources(2);
  t.play(t.hand("02"));
  respond(t, "02.mister-fantastic-response");
  t.answer(/Remove 1 threat/);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 2);
});

test("02 Mister Fantastic: or the top card of your discard pile to your hand", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  const top = t.discard(HULK_ALLY);
  t.giveResources(2);
  t.play(t.hand("02"));
  respond(t, "02.mister-fantastic-response");
  const discardBefore = t.state.players[0].discard.length; // Hulk, then the 2 resource cards paid
  const handBefore = handSize(t);
  t.answer(/top card of your discard pile/);
  settle(t);
  assert.equal(handSize(t), handBefore + 1);
  assert.equal(t.state.players[0].discard.length, discardBefore - 1);
  assert.equal(t.zoneKind(top), "discard", "Hulk is under the resources paid, not the top card");
});

/** Empties the player's discard pile (the resources paid for Mister Fantastic land there before his response). */
const emptyDiscard = (t) =>
  t.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === t.player ? { ...p, discard: [] } : p)) }));

test("02 Mister Fantastic: with an empty discard pile, only the threat option can be chosen", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 5);
  t.giveResources(2);
  t.play(t.hand("02"));
  emptyDiscard(t);
  const hand = handSize(t);
  respond(t, "02.mister-fantastic-response");
  // An option that cannot be at least partially resolved cannot be chosen (RRG 1.8 "Choose (Option)", p. 12): the
  // threat option is the only one, so no choice is asked.
  assert.equal(t.prompt, null, `offered: ${t.options().join(" | ")}`);
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(handSize(t), hand);
});

test("02 Mister Fantastic: with no threat to remove, the top card of the discard pile comes back", () => {
  const t = setup();
  t.setThreat(t.mainScheme, 0);
  t.giveResources(2);
  t.play(t.hand("02"));
  const [top, under] = t.state.players.find((p) => p.playerId === t.player).discard; // the top card is the first
  respond(t, "02.mister-fantastic-response");
  // A player card's option that cannot be at least partially resolved cannot be chosen (RRG 1.8 "Choose (Option)",
  // p. 12): with no threat on any scheme the discard option is the only one, so no choice is asked.
  assert.equal(t.prompt, null, `offered: ${t.options().join(" | ")}`);
  assert.equal(t.zoneKind(top), "hand");
  assert.equal(t.zoneKind(under), "discard");
  assert.equal(t.threat(t.mainScheme), 0);
});

// -- 03 Central City Estate -------------------------------------------------------------------------------------------

test("03 Central City Estate: +1 REC (Sue Storm recovers 4)", () => {
  const t = setup({ form: "alterEgo" });
  t.inPlay("03");
  t.setDamage(t.identity, 6);
  t.basicRecover();
  settle(t);
  assert.equal(t.damage(t.identity), 2);
});

test("03 Central City Estate: alter-ego action readies Sue Storm; not in hero form", () => {
  const t = setup({ form: "alterEgo" });
  const estate = t.inPlay("03");
  t.setExhausted(t.identity, true);
  t.useAbility(estate, "03.central-city-estate-action");
  settle(t);
  assert.equal(t.exhausted(t.identity), false);
  assert.equal(t.exhausted(estate), true);

  const u = setup({ form: INVISIBLE });
  const estate2 = u.inPlay("03");
  u.setExhausted(u.identity, true);
  assert.equal(u.canUse(estate2, "03.central-city-estate-action"), false);
});

// -- 04 Unstable Uniform ----------------------------------------------------------------------------------------------

/** Rhino attacks with a boost of 3 (Psycho-Man's boost icons): ATK 5, defended by the identity. */
function defendRhino(t) {
  t.encounterTop("13");
  t.endTurn();
  t.answer(String(t.identity));
  return settle(t);
}

test("04 Unstable Uniform: +1 DEF (defending a 5-damage attack takes 2, not 3)", () => {
  const t = setup({ form: INVISIBLE });
  t.inPlay("04", { attachTo: t.identity });
  defendRhino(t);
  assert.equal(t.damage(t.identity), 2);

  const u = setup({ form: INVISIBLE });
  defendRhino(u);
  assert.equal(u.damage(u.identity), 3, "without it, DEF 2");
});

test("04 Unstable Uniform: after changing to Invisible, +1 THW this turn", () => {
  const t = setup({ form: PSIONIC });
  t.inPlay("04", { attachTo: t.identity });
  t.setThreat(t.mainScheme, 6);
  t.changeForm(INVISIBLE);
  assert.equal(offers(t, "04.unstable-uniform-response-2"), false, "the Psionic half is not offered");
  respond(t, "04.unstable-uniform-response");
  settle(t);
  t.basicThwart(t.identity, t.mainScheme);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 3, "THW 2 + 1");
});

test("04 Unstable Uniform: after changing to Psionic, +1 ATK this turn", () => {
  const t = setup({ form: INVISIBLE });
  t.inPlay("04", { attachTo: t.identity });
  t.changeForm(PSIONIC);
  assert.equal(offers(t, "04.unstable-uniform-response"), false, "the Invisible half is not offered");
  respond(t, "04.unstable-uniform-response-2");
  settle(t);
  t.basicAttack(t.identity, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 3, "ATK 2 + 1");
});

test("04 Unstable Uniform: changing to alter-ego triggers neither half", () => {
  const t = setup({ form: INVISIBLE });
  t.inPlay("04", { attachTo: t.identity });
  t.changeForm("alterEgo");
  assert.equal(offers(t, "04.unstable-uniform-response") || offers(t, "04.unstable-uniform-response-2"), false);
});

// -- 05 Flying Disk ---------------------------------------------------------------------------------------------------

test("05 Flying Disk: in Psionic form she is Aerial (Supersonic Punch deals 8) and her attacks are ranged", () => {
  const t = setup({ form: PSIONIC });
  t.inPlay("05", { attachTo: t.identity });
  t.giveResources(2);
  t.play(t.hand(SUPERSONIC_PUNCH));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 8);

  const r = setup({ form: PSIONIC });
  r.inPlay("05", { attachTo: r.identity });
  const whip = minion(r, WHIPLASH);
  r.basicAttack(r.identity, whip);
  settle(r);
  assert.equal(r.damage(r.identity), 0, "ranged: no retaliate");
});

test("05 Flying Disk: not in Invisible form (no Aerial, retaliate applies)", () => {
  const t = setup({ form: INVISIBLE });
  t.inPlay("05", { attachTo: t.identity });
  t.giveResources(2);
  t.play(t.hand(SUPERSONIC_PUNCH));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 4);

  const r = setup({ form: INVISIBLE });
  r.inPlay("05", { attachTo: r.identity });
  const whip = minion(r, WHIPLASH);
  r.basicAttack(r.identity, whip);
  settle(r);
  assert.equal(r.damage(r.identity), 1, "retaliate 1");
});

test("05 Flying Disk: discard it -> 4 damage to an enemy (not an attack)", () => {
  const t = setup({ form: INVISIBLE });
  const disk = t.inPlay("05", { attachTo: t.identity });
  t.useAbility(disk, "05.flying-disk-action");
  pick(t, t.villain);
  settle(t);
  assert.equal(t.damage(t.villain), 4);
  assert.equal(t.zoneKind(disk), "discard");
  assert.equal(heroForm(t), 0, "Boo! does not hear it: no attack");
});

// -- 06 Vanishing Act -------------------------------------------------------------------------------------------------

test("06 Vanishing Act: Invisible, exhaust + [mental][energy] -> confuse an enemy", () => {
  const t = setup({ form: INVISIBLE });
  const act = t.inPlay("06", { attachTo: t.identity });
  const pay = [t.hand(GENIUS), t.hand(ENERGY)];
  t.useAbility(act, "06.vanishing-act-action", pay);
  pick(t, t.villain);
  settle(t);
  assert.equal(t.statuses(t.villain).confused, 1);
  assert.equal(t.exhausted(act), true);
});

test("06 Vanishing Act: not in Psionic form", () => {
  const t = setup({ form: PSIONIC });
  const act = t.inPlay("06", { attachTo: t.identity });
  t.hand(GENIUS);
  t.hand(ENERGY);
  assert.equal(t.canUse(act, "06.vanishing-act-action"), false);
});

// -- 07 Force Shields -------------------------------------------------------------------------------------------------

test("07 Force Shields: X = 2 discarded [physical] cards give 2 friendly characters a tough card", () => {
  const t = setup({ form: PSIONIC });
  const shields = t.inPlay("07", { attachTo: t.identity });
  const hulk = t.inPlay(HULK_ALLY);
  const a = t.hand(STRENGTH);
  const b = t.hand(STRENGTH);
  const c = t.hand(STRENGTH);
  useWith(t, shields, "07.force-shields-action", { discard: [a, b] });
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.statuses(hulk).tough, 1);
  assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(c), "hand", "only X cards discarded");
  assert.equal(t.exhausted(shields), true);
});

test("07 Force Shields: X = 1 gives exactly one character a tough card", () => {
  const t = setup({ form: PSIONIC });
  const shields = t.inPlay("07", { attachTo: t.identity });
  const hulk = t.inPlay(HULK_ALLY);
  const a = t.hand(STRENGTH);
  useWith(t, shields, "07.force-shields-action", { discard: [a] });
  pick(t, hulk);
  settle(t);
  assert.equal(t.statuses(hulk).tough, 1);
  assert.equal(t.statuses(t.identity).tough, 0);
});

test("07 Force Shields: X larger than the characters that can take a tough card gives each one card", () => {
  const t = setup({ form: PSIONIC });
  const shields = t.inPlay("07", { attachTo: t.identity });
  const hulk = t.inPlay(HULK_ALLY);
  t.setStatus(hulk, "tough", 1);
  const cards = [t.hand(STRENGTH), t.hand(STRENGTH)];
  useWith(t, shields, "07.force-shields-action", { discard: cards });
  assert.ok(!t.prompt || !optionIds(t).includes(String(hulk)), "a character already tough is no target");
  settle(t);
  assert.equal(t.statuses(t.identity).tough, 1);
  assert.equal(t.statuses(hulk).tough, 1);
});

test("07 Force Shields: only cards with a printed [physical] resource pay; not in Invisible form", () => {
  const t = setup({ form: PSIONIC });
  const shields = t.inPlay("07", { attachTo: t.identity });
  const genius = t.hand(GENIUS);
  assert.equal(t.canUse(shields, "07.force-shields-action"), false, "no [physical] card in hand");
  assert.ok(
    t.rejection({
      type: "useAbility",
      playerId: t.player,
      cardInstanceId: shields,
      abilityId: t.abilityIdOf("07.force-shields-action"),
      payment: [],
      costChoices: { discard: [genius] },
    }),
  );

  const u = setup({ form: INVISIBLE });
  const shields2 = u.inPlay("07", { attachTo: u.identity });
  u.hand(STRENGTH);
  assert.equal(u.canUse(shields2, "07.force-shields-action"), false);
});

test("07 Force Shields: targets any friendly character (FRIENDLY_CHARACTER), not only yours", () => {
  // The harness has one seat, so another player's character cannot be staged; the target query is read instead.
  const def = abilities["x.invisible-woman-dh.07.force-shields-action"];
  const choose = def.effects.find((e) => e.kind === "chooseTarget");
  const { canTakeStatus: _cap, ...rest } = choose.query;
  assert.deepEqual(rest, sdk.FRIENDLY_CHARACTER);
  assert.equal(choose.query.controller, undefined, "no controller filter");
});

// -- 08 Incognito -----------------------------------------------------------------------------------------------------

test("08 Incognito: draws 1 for each star icon among the top 4 encounter cards, which stay", () => {
  const t = setup({ form: INVISIBLE });
  const cardsOnTop = [t.encounterTop(FILLER), t.encounterTop("16"), t.encounterTop(FILLER), t.encounterTop("15")];
  const before = handSize(t);
  t.play(t.hand("08"));
  settle(t);
  assert.equal(handSize(t) - before, 2, "Microversal Maneuvers and Titanic Terror print a star");
  for (const id of cardsOnTop) assert.equal(t.zoneKind(id), "encounterDeck");
});

test("08 Incognito: no star, no draw; Invisible form only", () => {
  const t = setup({ form: INVISIBLE });
  for (let i = 0; i < 4; i++) t.encounterTop(FILLER);
  const before = handSize(t);
  t.play(t.hand("08"));
  settle(t);
  assert.equal(handSize(t), before);

  const u = setup({ form: PSIONIC });
  assert.equal(u.canPlay(u.hand("08")), false);
});

// -- 09 Infiltrate ----------------------------------------------------------------------------------------------------

test("09 Infiltrate: remove up to 4 threat from one scheme", () => {
  const t = setup({ form: INVISIBLE });
  t.setThreat(t.mainScheme, 6);
  const side = t.encounterInPlay("14", 3);
  t.giveResources(1);
  t.play(t.hand("09"));
  t.answer(/up to 4/);
  pick(t, t.mainScheme);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 2);
  assert.equal(t.threat(side), 3);
});

test("09 Infiltrate: or up to 2 threat from each scheme; Invisible form only", () => {
  const t = setup({ form: INVISIBLE });
  t.setThreat(t.mainScheme, 6);
  const side = t.encounterInPlay("14", 3);
  t.giveResources(1);
  t.play(t.hand("09"));
  t.answer(/each scheme/);
  settle(t);
  assert.equal(t.threat(t.mainScheme), 4);
  assert.equal(t.threat(side), 1);

  const u = setup({ form: PSIONIC });
  u.giveResources(1);
  assert.equal(u.canPlay(u.hand("09")), false);
});

// -- 10 Forceful ------------------------------------------------------------------------------------------------------

test("10 Forceful: discard 2 tough cards (identity, ally) -> one attack of 6 on the villain", () => {
  const t = setup({ form: PSIONIC });
  const hulk = t.inPlay(HULK_ALLY);
  t.setStatus(t.identity, "tough", 1);
  t.setStatus(hulk, "tough", 1);
  const card = t.hand("10");
  t.do({ ...t.playCommand(card), costChoices: { discarded: [t.identity, hulk] } });
  settle(t);
  assert.equal(t.damage(t.villain), 6);
  assert.equal(t.statuses(t.identity).tough, 0);
  assert.equal(t.statuses(hulk).tough, 0);
  assert.ok(t.eventsOf("attackResolved").length + t.eventsOf("damageDealt").length > 0);
});

test("10 Forceful: discard 1 of 2 -> 3 damage, the other tough card stays", () => {
  const t = setup({ form: PSIONIC });
  const hulk = t.inPlay(HULK_ALLY);
  t.setStatus(t.identity, "tough", 1);
  t.setStatus(hulk, "tough", 1);
  t.do({ ...t.playCommand(t.hand("10")), costChoices: { discarded: [hulk] } });
  settle(t);
  assert.equal(t.damage(t.villain), 3);
  assert.equal(t.statuses(t.identity).tough, 1);
});

test("10 Forceful: not without a tough card you control, nor in Invisible form", () => {
  const t = setup({ form: PSIONIC });
  assert.equal(t.canPlay(t.hand("10")), false, "at least one tough card (RRG Cost)");
  const u = setup({ form: INVISIBLE });
  u.setStatus(u.identity, "tough", 1);
  assert.equal(u.canPlay(u.hand("10")), false);
});

// -- 11 Psionic Fields ------------------------------------------------------------------------------------------------

const BLACK_WIDOW = "50148"; // aos minion, HP 14, Retaliate 1

/**
 * The two options are picked together, in order (`chooseOptions` with `allowRepeat`: each option is offered twice, as
 * `<index>#1` and `<index>#2`), and resolve in the order picked.
 */
const DAMAGE_TWICE = ["0#1", "0#2"];
const STUN_TWICE = ["1#1", "1#2"];
const DAMAGE_THEN_STUN = ["0#1", "1#1"];
const STUN_THEN_DAMAGE = ["1#1", "0#1"];

function psionicFields(t, choice, target1, target2) {
  t.giveResources(2);
  t.play(t.hand("11"));
  t.answer(...choice);
  pick(t, target1);
  pick(t, target2);
  return settle(t);
}

test("11 Psionic Fields: 4 damage twice to the villain (8)", () => {
  const t = setup({ form: PSIONIC });
  psionicFields(t, DAMAGE_TWICE, t.villain, t.villain);
  assert.equal(t.damage(t.villain), 8);
});

test("11 Psionic Fields: damage twice on a retaliate enemy is one attack: retaliate deals 1, not 2", () => {
  const t = setup({ form: PSIONIC });
  const widow = minion(t, BLACK_WIDOW);
  psionicFields(t, DAMAGE_TWICE, widow, widow);
  assert.equal(t.damage(widow), 8);
  assert.equal(t.damage(t.identity), 1);
});

test("11 Psionic Fields: stun twice (two enemies); damage + stun", () => {
  const t = setup({ form: PSIONIC });
  const whip = minion(t, WHIPLASH);
  psionicFields(t, STUN_TWICE, t.villain, whip);
  assert.equal(t.statuses(t.villain).stunned, 1);
  assert.equal(t.statuses(whip).stunned, 1);
  assert.equal(t.damage(t.villain), 0);

  const u = setup({ form: PSIONIC });
  const widow = minion(u, BLACK_WIDOW);
  psionicFields(u, DAMAGE_THEN_STUN, widow, u.villain);
  assert.equal(u.damage(widow), 4);
  assert.equal(u.statuses(u.villain).stunned, 1);
});

test("11 Psionic Fields: guard: with a guard minion engaged, the villain is no damage target", () => {
  const t = setup({ form: PSIONIC });
  const merc = minion(t, HYDRA_MERCENARY);
  t.giveResources(2);
  t.play(t.hand("11"));
  t.answer(...DAMAGE_TWICE);
  assert.ok(!optionIds(t).includes(String(t.villain)));
  pick(t, merc); // defeated (HP 3): the villain is free for the second damage
  assert.ok(optionIds(t).includes(String(t.villain)));
  pick(t, t.villain);
  settle(t);
  assert.equal(t.zoneKind(merc), "encounterDiscard");
  assert.equal(t.damage(t.villain), 4);
});

/**
 * The resolved `attack` trigger event of this play: the attack's "after ... attacks" window. Per the #1204 attack
 * lifecycle (engine `resolve/attack-ability.ts`, RRG 1.8 "Attack (Player Ability Type)", p. 10; owner ruling Q47),
 * a later `dealDamage` of an "(attack)" ability to an enemy is that attack's damage, and the attack finishes after the
 * ability's last instruction.
 */
const attackAfter = (t) =>
  t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "attack" && e.phase === "resolved").at(-1);
const indexOf = (t, pred) => t.events.findIndex(pred);

test("11 Psionic Fields: a different second enemy is attacked by the same attack; each retaliates once, after both hits", () => {
  const t = setup({ form: PSIONIC });
  const first = minion(t, BLACK_WIDOW);
  const second = minion(t, BLACK_WIDOW);
  psionicFields(t, DAMAGE_TWICE, first, second);
  assert.equal(t.damage(first), 4);
  assert.equal(t.damage(second), 4);
  assert.equal(t.damage(t.identity), 2, "retaliate 1 from each enemy attacked");
  const hits = t.eventsOf("damageDealt").filter((e) => !e.retaliate);
  assert.deepEqual(hits.map((e) => e.targetInstanceId), [first, second]);
  const fromAttack = t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "dealDamage" && e.phase === "initiated" && !e.event.retaliate);
  assert.deepEqual(fromAttack.map((e) => e.event.fromAttack), [true, true], "both instances are the attack's damage");
  const after = attackAfter(t);
  assert.deepEqual(after.event.attacked, [first, second], "one attack, against both enemies");
  assert.equal(after.event.results.damage, 8, "its results read both instances");
  const secondHit = indexOf(t, (e) => e.type === "damageDealt" && e.targetInstanceId === second && !e.retaliate);
  const firstRetaliate = indexOf(t, (e) => e.type === "damageDealt" && e.retaliate);
  assert.ok(secondHit < firstRetaliate, "retaliate (RRG p. 10 step 7) comes after the second hit");
  assert.ok(secondHit < t.events.indexOf(after), "the after-attack window opens after the second hit, not after the first");
});

test("11 Psionic Fields: Flying Disk's ranged reaches the second hit too (no retaliate from either enemy)", () => {
  const t = setup({ form: PSIONIC });
  t.inPlay("05", { attachTo: t.identity });
  const first = minion(t, BLACK_WIDOW);
  const second = minion(t, BLACK_WIDOW);
  psionicFields(t, DAMAGE_TWICE, first, second);
  assert.equal(t.damage(first), 4);
  assert.equal(t.damage(second), 4);
  assert.equal(t.damage(t.identity), 0, "the attack is ranged: neither enemy retaliates");
});

test("11 Psionic Fields: an enemy defeated by the first hit does not retaliate; the second enemy does", () => {
  const t = setup({ form: PSIONIC });
  const whip = minion(t, WHIPLASH); // HP 4, Retaliate 1
  const widow = minion(t, BLACK_WIDOW);
  psionicFields(t, DAMAGE_TWICE, whip, widow);
  assert.equal(t.zoneKind(whip), "encounterDiscard");
  assert.equal(t.damage(widow), 4);
  assert.equal(t.damage(t.identity), 1, "only Black Widow, still in play after the attack, retaliates");
  assert.deepEqual(attackAfter(t).event.attacked, [whip, widow]);
});

test("11 Psionic Fields: the first hit prevented (tough) still attacks that enemy: it retaliates, the second hit lands", () => {
  const t = setup({ form: PSIONIC });
  const first = minion(t, BLACK_WIDOW);
  const second = minion(t, BLACK_WIDOW);
  t.setStatus(first, "tough", 1);
  psionicFields(t, DAMAGE_TWICE, first, second);
  assert.equal(t.damage(first), 0);
  assert.equal(t.statuses(first).tough, 0);
  assert.equal(t.damage(second), 4);
  assert.equal(t.damage(t.identity), 2, "both enemies were attacked");
  assert.equal(attackAfter(t).event.results.damage, 4);
});

test("11 Psionic Fields: an already-stunned enemy is no stun target; the second stun cannot pick the first one's enemy", () => {
  const t = setup({ form: PSIONIC });
  const whip = minion(t, WHIPLASH);
  const widow = minion(t, BLACK_WIDOW);
  t.setStatus(t.villain, "stunned", 1);
  t.giveResources(2);
  t.play(t.hand("11"));
  t.answer(...STUN_TWICE);
  assert.ok(!optionIds(t).includes(String(t.villain)), "the stunned villain is not offered");
  assert.deepEqual(new Set(optionIds(t)), new Set([String(whip), String(widow)]));
  pick(t, whip);
  assert.deepEqual(optionIds(t), [String(widow)], "Whiplash, stunned by the first, is not offered to the second");
  pick(t, widow);
  settle(t);
  assert.equal(t.statuses(t.villain).stunned, 1);
  assert.equal(t.statuses(whip).stunned, 1);
  assert.equal(t.statuses(widow).stunned, 1);
});

test("11 Psionic Fields: with every enemy stunned, the stun option is not offered", () => {
  const t = setup({ form: PSIONIC });
  t.setStatus(t.villain, "stunned", 1);
  t.giveResources(2);
  t.play(t.hand("11"));
  assert.deepEqual(t.options(), ["Deal 4 damage to an enemy", "Deal 4 damage to an enemy"]);
});

test("11 Psionic Fields: stun twice with one stunnable enemy stuns it once; the second stun has no target", () => {
  const t = setup({ form: PSIONIC });
  t.giveResources(2);
  t.play(t.hand("11"));
  t.answer(...STUN_TWICE);
  pick(t, t.villain);
  assert.ok(!optionIds(t).includes(String(t.villain)), "the villain is not offered to the second stun");
  settle(t);
  assert.equal(t.statuses(t.villain).stunned, 1);
});

test("11 Psionic Fields: the player orders the two options: stun first, then damage", () => {
  // Whiplash (HP 4, Retaliate 1). Stun first: Whiplash is stunned, then the 4 damage defeats it; the villain is never
  // stunned. Damage first: Whiplash is defeated before the stun, so the stun can only go to the villain.
  const t = setup({ form: PSIONIC });
  const whip = minion(t, WHIPLASH);
  psionicFields(t, STUN_THEN_DAMAGE, whip, whip);
  assert.equal(t.zoneKind(whip), "encounterDiscard");
  assert.equal(t.statuses(t.villain).stunned, 0);
  const stunAt = indexOf(t, (e) => e.type === "statusGiven" && e.instanceId === whip && e.status === "stunned");
  const hitAt = indexOf(t, (e) => e.type === "damageDealt" && e.targetInstanceId === whip);
  assert.ok(stunAt >= 0 && stunAt < hitAt, "the stun resolves before the damage");
  assert.equal(t.damage(t.identity), 0, "Whiplash was defeated by the attack: no retaliate");

  const u = setup({ form: PSIONIC });
  const whip2 = minion(u, WHIPLASH);
  u.giveResources(2);
  u.play(u.hand("11"));
  u.answer(...DAMAGE_THEN_STUN);
  pick(u, whip2);
  assert.deepEqual(optionIds(u), [String(u.villain)], "Whiplash is gone: only the villain can be stunned");
  pick(u, u.villain);
  settle(u);
  assert.equal(u.zoneKind(whip2), "encounterDiscard");
  assert.equal(u.statuses(u.villain).stunned, 1);
});

test("11 Psionic Fields: Psionic form only", () => {
  const t = setup({ form: INVISIBLE });
  t.giveResources(2);
  assert.equal(t.canPlay(t.hand("11")), false);
});

// -- 12 Spectral Shift ------------------------------------------------------------------------------------------------

function spectralShift(t, to) {
  const before = handSize(t);
  const card = t.hand("12");
  t.play(card);
  if (to) t.answer(to);
  settle(t);
  return handSize(t) - before; // the cards drawn (the event itself was added and left)
}

test("12 Spectral Shift: Invisible -> Psionic draws 1; Psionic -> Invisible draws 2", () => {
  const t = setup({ form: INVISIBLE });
  assert.equal(spectralShift(t, /PSIONIC/), 1);
  assert.equal(heroForm(t), 1);

  const u = setup({ form: PSIONIC });
  assert.equal(spectralShift(u, /INVISIBLE/), 2);
  assert.equal(heroForm(u), 0);
});

test("12 Spectral Shift: to alter-ego draws nothing; from alter-ego to Invisible draws 2", () => {
  const t = setup({ form: INVISIBLE });
  assert.equal(spectralShift(t, "Sue Storm"), 0);
  assert.equal(heroForm(t), "alterEgo");

  const u = setup({ form: "alterEgo" });
  assert.equal(spectralShift(u, /INVISIBLE/), 2);
  assert.equal(heroForm(u), 0);
});

test("12 Spectral Shift: no change (Emotional Masterplan) draws nothing, even in Invisible form", () => {
  const t = setup({ form: INVISIBLE });
  t.encounterInPlay("14", 2);
  const before = handSize(t);
  const card = t.hand("12");
  assert.equal(t.canPlay(card), true, "the change is an effect: the card may be played");
  t.play(card);
  settle(t);
  assert.equal(handSize(t), before, "played, nothing changed, nothing drawn");
  assert.equal(heroForm(t), 0);
});

// -- 13 Psycho-Man ----------------------------------------------------------------------------------------------------

test("13 Psycho-Man: after he activates, mill 4; the nemesis cards milled are revealed (here, attached to him)", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  const tiny = t.encounterTop("15");
  const fillers = [t.encounterTop(FILLER), t.encounterTop(FILLER), t.encounterTop(FILLER)];
  villainPhase(t);
  assert.equal(t.hostOf(tiny), psycho, "revealed: attached to Psycho-Man");
  for (const id of fillers) assert.equal(t.zoneKind(id), "encounterDiscard");
});

test("13 Psycho-Man: without nemesis cards milled, nothing is revealed", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  const milled = [0, 1, 2, 3].map(() => t.encounterTop(FILLER));
  villainPhase(t);
  assert.equal(t.instance(psycho).attachments.length, 0);
  for (const id of milled) assert.equal(t.zoneKind(id), "encounterDiscard", "milled, not revealed");
});

// -- 14 Emotional Masterplan ------------------------------------------------------------------------------------------

test("14 Emotional Masterplan: a hero cannot change form", () => {
  const t = setup({ form: INVISIBLE });
  t.encounterInPlay("14", 2);
  assert.ok(t.rejection({ type: "changeForm", playerId: t.player, to: "alterEgo" }));
  assert.ok(t.rejection({ type: "changeForm", playerId: t.player, to: PSIONIC }));
});

test("14 Emotional Masterplan: an alter-ego may flip to hero form, then is locked", () => {
  const t = setup({ form: "alterEgo" });
  t.encounterInPlay("14", 2);
  t.changeForm(INVISIBLE);
  settle(t);
  assert.equal(heroForm(t), 0);
  t.update((s) => ({
    ...s,
    players: s.players.map((p) => ({ ...p, identity: { ...p.identity, changedFormThisRound: false } })),
  }));
  assert.ok(t.rejection({ type: "changeForm", playerId: t.player, to: "alterEgo" }));
});

test("14 Emotional Masterplan: discard 2 cards -> its text is blank until the end of your turn", () => {
  const t = setup({ form: INVISIBLE });
  const plan = t.encounterInPlay("14", 2);
  const a = t.hand(FILLER_HAND);
  const b = t.hand(FILLER_HAND);
  useWith(t, plan, "14.emotional-masterplan-action", { discard: [a, b] });
  settle(t);
  assert.equal(t.zoneKind(a), "discard");
  t.changeForm(PSIONIC);
  settle(t);
  assert.equal(heroForm(t), 1, "blank: she may change form");
});

test("14 Emotional Masterplan: the action needs 2 cards in hand", () => {
  const t = setup({ form: INVISIBLE });
  const plan = t.encounterInPlay("14", 2);
  t.emptyHand();
  t.hand(FILLER_HAND);
  assert.equal(t.canUse(plan, "14.emotional-masterplan-action"), false);
});

// -- 15 Microversal Maneuvers / 16 Titanic Terror ---------------------------------------------------------------------

test("15/16: revealed with Psycho-Man in play, they attach to him; without him, they surge", () => {
  for (const code of ["15", "16"]) {
    const t = setup({ form: INVISIBLE });
    t.setStatus(t.villain, "stunned", 1);
    const psycho = minion(t, "13");
    t.setStatus(psycho, "stunned", 1);
    const card = t.encounterTop(code);
    villainPhase(t);
    assert.equal(t.hostOf(card), psycho, `${code} attached`);

    const u = setup({ form: INVISIBLE });
    u.setStatus(u.villain, "stunned", 1);
    u.encounterTop(FILLER);
    const lone = u.encounterTop(code);
    villainPhase(u);
    assert.equal(u.hostOf(lone), null);
    assert.ok(u.eventsOf("surge").length > 0 || u.instancesOf(FILLER).some((id) => u.zoneKind(id) !== "encounterDeck"), `${code} surges`);
  }
});

test("15 Microversal Maneuvers: after Psycho-Man schemes against you, 1 indirect damage to you", () => {
  const t = setup({ form: "alterEgo" });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  t.inPlay("15", { attachTo: psycho });
  villainPhase(t);
  assert.equal(t.damage(t.identity), 1);
});

test("15 Microversal Maneuvers: not when Psycho-Man attacks", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  t.inPlay("15", { attachTo: psycho });
  t.setThreat(t.mainScheme, 0);
  villainPhase(t);
  assert.equal(t.damage(t.identity), 0, "he attacks for 0, no indirect damage");
});

/** Threat on the main scheme after a villain phase with Psycho-Man engaged (Rhino stunned, a harmless reveal). */
function threatAfterPsychoMan(form, withTitanic) {
  const t = setup({ form });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  if (withTitanic) t.inPlay("16", { attachTo: psycho });
  t.setThreat(t.mainScheme, 0);
  t.encounterTop(FILLER);
  villainPhase(t);
  return t.threat(t.mainScheme);
}

test("16 Titanic Terror: after Psycho-Man attacks, 1 threat on the main scheme", () => {
  assert.equal(threatAfterPsychoMan(INVISIBLE, true), threatAfterPsychoMan(INVISIBLE, false) + 1);
});

test("16 Titanic Terror: not when he schemes (alter-ego)", () => {
  assert.equal(threatAfterPsychoMan("alterEgo", true), threatAfterPsychoMan("alterEgo", false));
});

test("15/16 boost: revealed when turned faceup as a boost card", () => {
  for (const code of ["15", "16"]) {
    const t = setup({ form: INVISIBLE });
    const psycho = minion(t, "13");
    t.setStatus(psycho, "stunned", 1);
    t.encounterTop(FILLER); // the card dealt to the player afterwards
    const boosted = t.encounterTop(code);
    villainPhase(t);
    assert.equal(t.hostOf(boosted), psycho, `${code}: Rhino's boost card is revealed and attaches to Psycho-Man`);
  }
});

// -- 17 End Of The Line -----------------------------------------------------------------------------------------------

test("17 End Of The Line: mills 8 and reveals Microversal Maneuvers and Titanic Terror milled", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const psycho = minion(t, "13");
  t.setStatus(psycho, "stunned", 1);
  for (let i = 0; i < 3; i++) t.encounterTop(FILLER);
  const giant = t.encounterTop("16");
  for (let i = 0; i < 3; i++) t.encounterTop(FILLER);
  const tiny = t.encounterTop("15");
  t.encounterTop(FILLER);
  const eol = t.encounterTop("17");
  villainPhase(t);
  assert.equal(t.hostOf(tiny), psycho);
  assert.equal(t.hostOf(giant), psycho);
  assert.equal(t.zoneKind(eol), "encounterDiscard");
});

test("17 End Of The Line: other cards milled are not revealed", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const milled = [0, 1, 2, 3, 4, 5, 6, 7].map(() => t.encounterTop(FILLER));
  const eol = t.encounterTop("17");
  villainPhase(t);
  assert.equal(t.zoneKind(eol), "encounterDiscard");
  for (const id of milled) assert.equal(t.zoneKind(id), "encounterDiscard", "milled, not revealed");
});

// -- 18b Family Time --------------------------------------------------------------------------------------------------

test("18b Family Time: flip to alter-ego, exhaust Sue Storm -> removed from the game", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const ft = t.encounterTop("18b");
  t.endTurn();
  t.answer(/Flip to alter-ego/);
  t.answer(/Exhaust Sue Storm/);
  settle(t);
  assert.equal(heroForm(t), "alterEgo");
  assert.equal(t.zoneKind(ft), "removedFromGame");
});

test("18b Family Time: stay, discard a card -> the obligation is discarded; no exhaust option in hero form", () => {
  const t = setup({ form: INVISIBLE });
  t.setStatus(t.villain, "stunned", 1);
  const ft = t.encounterTop("18b");
  const kept = t.hand(FILLER_HAND);
  t.endTurn();
  if (!t.options().some((l) => /Stay in hero form/.test(l))) t.decline(); // the end-of-turn discard: keep the card
  t.answer(/Stay in hero form/);
  assert.ok(!t.options().some((l) => /Exhaust Sue Storm/.test(l)), "Sue Storm is not in play in hero form");
  pick(t, kept); // the only option left (Sue Storm is not in play): straight to the discard
  settle(t);
  assert.equal(heroForm(t), 0);
  assert.equal(t.zoneKind(kept), "discard");
  assert.notEqual(t.zoneKind(ft), "removedFromGame");
});
