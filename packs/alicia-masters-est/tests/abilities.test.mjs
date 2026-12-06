/**
 * Targeted ability tests for every scripted ability of the Alicia Masters pack (SDK 1.4.0, game PR #1204's
 * `abilityTest`). Each test stages a situation and runs real engine commands. Run: `node --test packs/alicia-masters-est/tests/*.test.mjs`.
 */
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

// Base cards used: Maria Hill (01067, ally THW 2 ATK 1 HP 2), Hellcat (01020, ally ATK 1 THW 2 HP 3), Haymaker
// (01087, Attack event), First Aid (01086, plain event), Hydra Mercenary (01101, minion ATK 1 SCH 0 HP 3), Hydra Bomber
// (01110, minion ATK 1 SCH 1 HP 2), Shocker (01103, minion ATK 2 SCH 1 HP 3).
const MARIA_HILL = "01067";
const HELLCAT = "01020";
const HAYMAKER = "01087";
const FIRST_AID = "01086";
const HYDRA_MERCENARY = "01101";
const HYDRA_BOMBER = "01110";
const SHOCKER = "01103";

/** A minion engaged with the player (surgery, as the engine's own `minionEngagedWith`): no reveal, no When Revealed. */
function engagedMinion(t, code) {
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

/** Answers prompts until `stop` says so (or none is left), taking the option `pick` names, else the first. */
function drive(t, pick = () => undefined, stop = () => false) {
  const healAlicia = (x) =>
    promptKind(x) === "chooseTarget" && x.prompt.prompt.slot === "character"
      ? x.prompt.options.find((o) => o.ref?.instanceId === x.identity)?.optionId
      : undefined;
  for (let i = 0; i < 60 && t.prompt && !stop(t); i++) {
    if (!t.prompt) break;
    if (process.env.TRACE)
      console.log("PROMPT", JSON.stringify(t.prompt.prompt).slice(0, 300), t.prompt.minSelections, t.prompt.maxSelections, labels(t));
    const want = pick(t) ?? healAlicia(t);
    if (want === null) t.decline();
    else if (Array.isArray(want)) t.answer(...want);
    else if (want !== undefined) t.answer(want);
    else if (promptKind(t) === "payForCard") t.answer(t.prompt.options[0].optionId);
    else if (t.prompt.minSelections === 0) t.decline();
    else t.answer(t.prompt.options[0].optionId);
  }
}
const promptKind = (t) => t.prompt?.prompt.kind;
const labels = (t) => t.options().join(" | ");

// ===========================================================================================================
// 01a Alicia Masters (hero)
// ===========================================================================================================

test("01a constant: in hero form Alicia cannot play an Attack event, and still plays other events", () => {
  const t = abilityTest(pack);
  t.giveResources(3);
  const haymaker = t.hand(HAYMAKER);
  const firstAid = t.hand(FIRST_AID);
  t.setDamage(t.identity, 2);
  assert.equal(t.canPlay(haymaker), false, "Haymaker (Attack) is not offered");
  assert.notEqual(t.whyNot(haymaker)?.reason, "insufficient_resources", "refused for the rule, not the cost");
  assert.equal(t.canPlay(firstAid), true, "First Aid (no Attack/Defense trait) is offered");
});

test("01a interrupt: when an enemy attacks her, the first ally discarded off the deck enters play and defends, ready", () => {
  const t = abilityTest(pack);
  t.endTurn();
  assert.equal(promptKind(t), "chooseTriggers");
  assert.match(labels(t), /Alicia Masters/);
  t.deckTop(HELLCAT);
  t.deckTop(FIRST_AID); // a non-ally on top: discarded on the way
  const [firstAid, hellcat] = t.hands.deck;
  t.answer(/Alicia Masters/);
  drive(t, () => undefined, (x) => x.eventsOf("attackResolved").length > 0);
  assert.equal(t.zoneKind(firstAid), "discard", "the non-ally was discarded");
  const defended = t.eventsOf("defenderDeclared")[0];
  assert.equal(defended?.defenderInstanceId, hellcat, "Hellcat was declared the defender");
  assert.equal(t.zoneKind(hellcat), "playArea");
  assert.equal(t.instance(hellcat).controllerId, t.player);
  assert.equal(t.exhausted(hellcat), false, "declared without exhausting");
  assert.equal(t.damage(t.identity), 0, "Alicia took nothing");
});

test("01a interrupt: limit once per round (a minion's attack after the villain's offers it no more)", () => {
  const t = abilityTest(pack);
  engagedMinion(t, HYDRA_MERCENARY);
  t.endTurn();
  t.deckTop(HELLCAT);
  t.answer(/Alicia Masters/);
  let offeredAgain = false;
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers" && /Alicia Masters/.test(labels(x))) offeredAgain = true;
    if (promptKind(x) === "declareDefender") return "No defense";
    return undefined;
  });
  assert.equal(t.eventsOf("attackResolved").length >= 2, true, "both the villain and the minion attacked");
  assert.equal(offeredAgain, false);
});

// ===========================================================================================================
// 01b Alicia Masters (alter-ego)
// ===========================================================================================================

test("01b action: shuffles a chosen Alicia Masters card from the discard pile into the deck, once per round", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const care = t.discard("05");
  const firstAid = t.discard(FIRST_AID);
  assert.equal(t.canUse(t.identity, "01b.alicia-masters-action"), true);
  t.useAbility(t.identity, "01b.alicia-masters-action");
  assert.doesNotMatch(labels(t), /First Aid/, "a base card is not an Alicia Masters card");
  t.answer(/Reed's Care/);
  drive(t);
  assert.equal(t.zoneKind(care), "deck");
  assert.equal(t.zoneKind(firstAid), "discard");
  t.discard("06");
  assert.equal(t.canUse(t.identity, "01b.alicia-masters-action"), false, "limit once per round");
});

test("01b action: not offered in hero form", () => {
  const t = abilityTest(pack);
  t.discard("05");
  assert.equal(t.canUse(t.identity, "01b.alicia-masters-action"), false);
});

// ===========================================================================================================
// 02 Jo-Venn / 03 N'Kalla: Fragile
// ===========================================================================================================

/** Villain attack defended by `defender` (declined Alicia's interrupt); the identity's damage afterwards. */
function defendVillainAttack(t, defender) {
  t.endTurn();
  drive(
    t,
    (x) => {
      if (promptKind(x) === "chooseTriggers") return null;
      if (promptKind(x) === "declareDefender") return x.prompt.options.find((o) => o.ref?.instanceId === defender).optionId;
      return undefined;
    },
    (x) => x.eventsOf("attackResolved").length > 0,
  );
  return t.eventsOf("attackResolved")[0];
}

for (const [code, name, hp] of [
  ["02", "Jo-Venn", 3],
  ["03", "N'Kalla", 2],
]) {
  test(`${code} ${name} (Fragile): an enemy attack against her gains overkill, the excess goes to the hero`, () => {
    const t = abilityTest(pack);
    const ally = t.inPlay(code);
    t.setDamage(ally, hp - 1); // 1 hit point left
    const attack = defendVillainAttack(t, ally);
    assert.ok(attack.damageDealt >= 2, `the attack dealt ${attack.damageDealt}`);
    assert.equal(t.zoneKind(ally), "discard", `${name} was defeated`);
    assert.equal(t.damage(t.identity), attack.damageDealt - 1, "the excess went to Alicia");
  });
}

test("02/03 Fragile control: a base ally without Fragile defends and no excess reaches the hero", () => {
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  t.setDamage(hellcat, 2);
  const attack = defendVillainAttack(t, hellcat);
  assert.ok(attack.damageDealt >= 2);
  assert.equal(t.damage(t.identity), 0);
});

// ===========================================================================================================
// 04 Sculpture Studio
// ===========================================================================================================

test("04 alter-ego action: exhaust → shuffle a chosen Clay card from the discard pile into the deck", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const studio = t.inPlay("04");
  const plans = t.discard("06"); // Change of Plans: Clay
  t.discard("05"); // Reed's Care: no Clay trait
  t.useAbility(studio, "04.sculpture-studio-action");
  assert.doesNotMatch(labels(t), /Reed's Care/, "only Clay cards are offered");
  t.answer(/Change of Plans/);
  drive(t);
  assert.equal(t.zoneKind(plans), "deck");
  assert.equal(t.exhausted(studio), true);
  assert.equal(t.canUse(studio, "04.sculpture-studio-action"), false, "exhausted");
});

test("04 alter-ego action: not offered in hero form", () => {
  const t = abilityTest(pack);
  const studio = t.inPlay("04");
  t.discard("06");
  assert.equal(t.canUse(studio, "04.sculpture-studio-action"), false);
});

test("04 hero action: exhaust → ready an ally you control; not in alter-ego form", () => {
  const t = abilityTest(pack);
  const studio = t.inPlay("04");
  const hellcat = t.inPlay(HELLCAT);
  t.setExhausted(hellcat);
  t.useAbility(studio, "04.sculpture-studio-action-2");
  drive(t);
  assert.equal(t.exhausted(hellcat), false);
  assert.equal(t.exhausted(studio), true);

  const u = abilityTest(pack, { form: "alterEgo" });
  const studio2 = u.inPlay("04");
  u.setExhausted(u.inPlay(HELLCAT));
  assert.equal(u.canUse(studio2, "04.sculpture-studio-action-2"), false);
});

// ===========================================================================================================
// 05 Reed's Care
// ===========================================================================================================

test("05 Reed's Care: heals 2 from Alicia or an ally you control (no enemy offered)", () => {
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  t.setDamage(t.identity, 3);
  t.setDamage(hellcat, 2);
  t.setDamage(t.villain, 4);
  const care = t.hand("05");
  t.play(care);
  assert.doesNotMatch(labels(t), /Rhino/, "the villain is not a choice");
  t.answer(t.prompt.options.find((o) => o.ref?.instanceId === hellcat).optionId);
  drive(t);
  assert.equal(t.damage(hellcat), 0);
  assert.equal(t.damage(t.identity), 3);

  const u = abilityTest(pack);
  u.setDamage(u.identity, 3);
  u.play(u.hand("05"));
  drive(u);
  assert.equal(u.damage(u.identity), 1, "Alicia healed 2");
});

// ===========================================================================================================
// 06 Change of Plans
// ===========================================================================================================

test("06 option 1: when a minion attacks, the attack moves onto the villain; still an enemy attack (defendable)", () => {
  const t = abilityTest(pack);
  const merc = engagedMinion(t, HYDRA_MERCENARY);
  t.giveResources(1);
  const plans = t.hand("06");
  t.endTurn();
  let offeredOnVillainAttack = false;
  let defendOffered = false;
  drive(
    t,
    (x) => {
      if (promptKind(x) === "chooseTriggers") {
        const attacker = x.prompt.prompt.event?.enemyInstanceId;
        if (attacker === x.villain) {
          if (/Change of Plans/.test(labels(x))) offeredOnVillainAttack = true;
          return null;
        }
        if (attacker === merc && /Change of Plans/.test(labels(x))) return /Change of Plans/;
        return null;
      }
      if (promptKind(x) === "declareDefender") {
        if (x.eventsOf("attackResolved").length === 1) {
          defendOffered = true;
        }
        return "No defense";
      }
      // the new target
      const villainOption = x.prompt.options.find((o) => o.ref?.instanceId === x.villain);
      if (villainOption && x.eventsOf("attackResolved").length === 1) return villainOption.optionId;
      return undefined;
    },
  );
  assert.equal(offeredOnVillainAttack, false, "not offered on the villain's own attack");
  assert.equal(t.zoneKind(plans), "discard", "Change of Plans was played");
  const minionAttack = t.eventsOf("attackResolved").find((e) => e.enemyInstanceId === merc);
  assert.equal(minionAttack?.targetInstanceId, t.villain, "the minion attacked the villain");
  assert.equal(t.damage(t.villain), minionAttack.damageDealt, "Rhino took the damage");
  assert.equal(defendOffered, true, "the player could still defend the moved attack");
});

test("06 option 2: when a minion would scheme, cancel that activation (and not the villain's scheme)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const bomber = engagedMinion(t, HYDRA_BOMBER);
  t.giveResources(1);
  const plans = t.hand("06");
  let offeredOnVillain = false;
  t.endTurn();
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers" && /Change of Plans/.test(labels(x))) {
      const source = x.prompt.prompt.event?.enemyInstanceId ?? x.prompt.prompt.event?.instanceId;
      if (source === bomber) return /Change of Plans/;
      offeredOnVillain = true;
      return null;
    }
    return undefined;
  });
  assert.equal(offeredOnVillain, false, "not offered on the villain's scheme");
  assert.equal(t.zoneKind(plans), "discard", "Change of Plans was played");
  const schemes = t.eventsOf("schemeResolved");
  assert.equal(schemes.some((e) => e.enemyInstanceId === bomber), false, "the minion's scheme was cancelled");
  assert.equal(schemes.some((e) => e.enemyInstanceId === t.villain), true, "the villain still schemed");
});

// ===========================================================================================================
// 07 Call in the Cavalry
// ===========================================================================================================

function cavalry(t, choice) {
  const hellcat = t.inPlay(HELLCAT); // ATK 1 THW 2
  const maria = t.inPlay(MARIA_HILL); // ATK 1 THW 2
  t.giveResources(1);
  const card = t.hand("07");
  // The cost's choice ("exhaust any number of allies") travels in the play command, as the client sends it.
  t.do({ ...t.playCommand(card), costChoices: { allies: [hellcat, maria] } });
  drive(t, (x) => (x.options().some((l) => /total ATK/.test(l)) ? choice : undefined));
  return { hellcat, maria, card };
}

test("07 option 1: exhaust allies → deal damage equal to their total ATK to an enemy", () => {
  const t = abilityTest(pack);
  const { hellcat, maria } = cavalry(t, /total ATK/);
  assert.equal(t.exhausted(hellcat) && t.exhausted(maria), true, "both allies exhausted");
  assert.equal(t.damage(t.villain), 2, "1 + 1 ATK");
});

test("07 option 2: exhaust allies → remove threat equal to their total THW from a scheme", () => {
  const t = abilityTest(pack);
  t.setThreat(t.mainScheme, 6);
  const { hellcat, maria } = cavalry(t, /total THW/);
  assert.equal(t.exhausted(hellcat) && t.exhausted(maria), true);
  assert.equal(t.threat(t.mainScheme), 2, "2 + 2 THW removed");
});

test("07 cost: with no ready ally you control it cannot be played", () => {
  const t = abilityTest(pack);
  t.giveResources(1);
  t.setExhausted(t.inPlay(HELLCAT));
  assert.equal(t.canPlay(t.hand("07")), false);
});

// ===========================================================================================================
// 08 Clay
// ===========================================================================================================

/** Plays First Aid (cost 1, "heal 2 damage from any character": Alicia) paying with Clay; returns the instances. */
function spendClay(t) {
  const clay = t.hand("08");
  const firstAid = t.hand(FIRST_AID);
  t.setDamage(t.identity, 2);
  t.play(firstAid, { pay: [clay] });
  return { clay, firstAid };
}

test("08 Clay: after you spend it, an ally you control attacks, and takes no consequential damage", () => {
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  spendClay(t);
  let offered = false;
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers" && /Clay/.test(labels(x))) {
      offered = true;
      return /Clay/;
    }
    const attack = x.options().find((l) => /attack/i.test(l));
    if (attack && x.options().some((l) => /thwart/i.test(l))) return attack;
    return undefined;
  });
  assert.equal(offered, true, "the response was offered");
  assert.equal(t.damage(t.villain), 1, "Hellcat (ATK 1) attacked Rhino");
  assert.equal(t.exhausted(hellcat), true, "the basic power exhausted her");
  assert.equal(t.damage(hellcat), 0, "no consequential damage for this use");
  assert.equal(t.exhausted(t.identity), false, "it was the ally's basic power, not Alicia's");
});

test("08 Clay: the thwart option, and the ally's next ordinary attack still takes its consequential damage", () => {
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  t.setThreat(t.mainScheme, 5);
  spendClay(t);
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers" && /Clay/.test(labels(x))) return /Clay/;
    const thwart = x.options().find((l) => /thwart/i.test(l));
    if (thwart && x.options().some((l) => /attack/i.test(l))) return thwart;
    return undefined;
  });
  assert.equal(t.threat(t.mainScheme), 3, "Hellcat (THW 2) thwarted");
  assert.equal(t.damage(hellcat), 0);
  t.setExhausted(hellcat, false);
  t.basicAttack(hellcat, t.villain);
  drive(t);
  assert.equal(t.damage(hellcat), 1, "an ordinary attack: 1 consequential damage");
});

test("08 Clay: not offered with no ally you control, nor in alter-ego form (Hero Response)", () => {
  const t = abilityTest(pack);
  spendClay(t);
  let offered = false;
  drive(t, (x) => {
    if (/Clay/.test(labels(x))) offered = true;
    return undefined;
  });
  assert.equal(offered, false, "no ally: not offered");

  const u = abilityTest(pack, { form: "alterEgo" });
  u.inPlay(HELLCAT);
  spendClay(u);
  let offeredAE = false;
  drive(u, (x) => {
    if (/Clay/.test(labels(x))) offeredAE = true;
    return undefined;
  });
  assert.equal(offeredAE, false, "alter-ego: not offered");
});

// ===========================================================================================================
// 09 Alicia's Figurine
// ===========================================================================================================

test("09 Figurine: take control of the minion as a Clay ally; THW = printed SCH, 1 consequential damage", () => {
  const t = abilityTest(pack);
  const shocker = engagedMinion(t, SHOCKER); // SCH 1, HP 3
  const pay = t.giveResources(2);
  const figurine = t.hand("09");
  t.play(figurine, { attachTo: shocker, pay });
  drive(t);
  assert.equal(t.hostOf(figurine), shocker);
  assert.equal(t.instance(shocker).controllerId, t.player, "you control it");
  t.setThreat(t.mainScheme, 5);
  t.basicThwart(shocker, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 4, "THW 1 (its printed SCH)");
  assert.equal(t.damage(shocker), 1, "1 consequential damage after it thwarts");
});

test("09 Figurine: max 1 per player", () => {
  const t = abilityTest(pack);
  const shocker = engagedMinion(t, SHOCKER);
  const bomber = engagedMinion(t, HYDRA_BOMBER);
  t.inPlay("09", { attachTo: shocker });
  const pay = t.giveResources(2);
  const second = t.hand("09");
  assert.match(String(t.rejection(t.playCommand(second, { attachTo: bomber, pay }))), /./);
  assert.equal(t.canPlay(second), false);
});

/** Three allies in play (the base limit), then the Figurine on an engaged Shocker; answers the limit prompt with `pick`. */
function figurineOverLimit(t, pick) {
  const allies = [t.inPlay(HELLCAT), t.inPlay(MARIA_HILL), t.inPlay("02")];
  const shocker = engagedMinion(t, SHOCKER);
  const pay = t.giveResources(2);
  const figurine = t.hand("09");
  t.play(figurine, { attachTo: shocker, pay });
  const offered = [];
  drive(t, (x) => {
    if (promptKind(x) !== "discardOverAllyLimit") return undefined;
    offered.push(x.prompt.options.map((o) => o.ref?.instanceId));
    return x.prompt.options.find((o) => o.ref?.instanceId === pick({ allies, shocker })).optionId;
  });
  return { allies, shocker, figurine, offered };
}

test("09 Figurine (review 4806040422): ally limit full, the converted minion chosen: it goes to the encounter discard, the Figurine to Alicia's discard", () => {
  const t = abilityTest(pack);
  const { allies, shocker, figurine, offered } = figurineOverLimit(t, ({ shocker }) => shocker);
  assert.equal(offered.length, 1, "asked once to discard down to the limit");
  assert.deepEqual([...offered[0]].sort(), [...allies, shocker].sort(), "the converted minion counts and is offered");
  assert.equal(t.zoneKind(shocker), "encounterDiscard", "the minion goes to its owner's (encounter) discard");
  assert.equal(t.zoneKind(figurine), "discard");
  assert.ok(t.hands.discard.includes(figurine), "the Figurine goes to Alicia's discard");
  assert.equal(t.hostOf(figurine), null);
  for (const ally of allies) assert.equal(t.zoneKind(ally), "playArea", "the three allies stay");
});

test("09 Figurine (review 4806040422): ally limit full, an existing ally chosen: it is discarded, the minion stays a controlled Clay ally", () => {
  const t = abilityTest(pack);
  const { allies, shocker, figurine } = figurineOverLimit(t, ({ allies }) => allies[0]);
  assert.ok(t.hands.discard.includes(allies[0]), "the Hellcat goes to Alicia's discard");
  assert.equal(t.zoneKind(allies[1]), "playArea");
  assert.equal(t.zoneKind(allies[2]), "playArea");
  assert.equal(t.zoneKind(shocker), "playArea");
  assert.equal(t.instance(shocker).controllerId, t.player, "still yours");
  assert.equal(t.instance(shocker).treatedAs?.kind, "ally");
  assert.equal(t.hostOf(figurine), shocker);
});

test("09 Figurine (review 4806040422): the Figurine leaves play: it goes to Alicia's discard, the minion is a minion engaged with her again", () => {
  const t = abilityTest(pack);
  const shocker = engagedMinion(t, SHOCKER);
  const pay = t.giveResources(2);
  const figurine = t.hand("09");
  t.play(figurine, { attachTo: shocker, pay });
  drive(t);
  assert.equal(t.instance(shocker).treatedAs?.kind, "ally");
  t.do({ type: "adjust", playerId: t.player, adjustment: { kind: "discardFromPlay", instanceId: figurine } });
  drive(t);
  assert.ok(t.hands.discard.includes(figurine), "the Figurine goes to Alicia's discard");
  assert.equal(t.instance(shocker).treatedAs ?? null, null, "no longer an ally");
  assert.equal(t.instance(shocker).controllerId ?? null, null, "no longer controlled by Alicia");
  assert.equal(t.instance(shocker).engagedWith, t.player, "engaged with Alicia again");
  assert.equal(t.zoneKind(shocker), "playArea");
});

// ===========================================================================================================
// Encounter cards: revealed in the villain phase. The villain's activation takes the top card as its boost card, so
// a filler goes on top and the card under test is dealt and revealed after it.
// ===========================================================================================================

/** Stacks `code` to be dealt this villain phase (with `boost` on top as the activation's boost card). */
function dealNext(t, code, boost = HYDRA_MERCENARY) {
  const card = t.encounterTop(code);
  t.encounterTop(boost);
  return card;
}

// ===========================================================================================================
// 10 Family Distraction
// ===========================================================================================================

test("10 Family Distraction: the player chooses to discard each event in hand", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const fd = dealNext(t, "10");
  const events = [t.hand(FIRST_AID), t.hand("05")];
  const ally = t.hand(HELLCAT);
  t.endTurn();
  drive(t, (x) => (x.options().some((l) => /Discard each event/.test(l)) ? /Discard each event/ : undefined));
  assert.equal(t.zoneKind(fd), "villainArea", "the side scheme is in play");
  for (const e of events) assert.equal(t.zoneKind(e), "discard", "each event was discarded");
  assert.notEqual(t.zoneKind(ally), "discard", "a non-event stays");
  assert.equal(t.threat(fd), 3, "no extra threat");
});

test("10 Family Distraction: or places 2 threat on it (events kept)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const fd = dealNext(t, "10");
  const aid = t.hand(FIRST_AID);
  t.endTurn();
  drive(t, (x) => (x.options().some((l) => /Place 2 threat/.test(l)) ? /Place 2 threat/ : undefined));
  assert.equal(t.threat(fd), 5, "3 starting + 2");
  assert.notEqual(t.zoneKind(aid), "discard");
});

// ===========================================================================================================
// 11 Puppet Master
// ===========================================================================================================

test("11 constant: Puppet Master cannot take damage while another minion is in play", () => {
  const t = abilityTest(pack);
  const puppet = engagedMinion(t, "11");
  const bomber = engagedMinion(t, HYDRA_BOMBER);
  const hellcat = t.inPlay(HELLCAT);
  // The engine does not offer an attack whose damage is blocked: "that enemy cannot take damage from this attack".
  assert.match(String(t.rejection({ type: "basicAttack", playerId: t.player, attackerInstanceId: hellcat, targetInstanceId: puppet })), /cannot take damage/);
  t.basicAttack(hellcat, bomber);
  drive(t);
  assert.equal(t.damage(puppet), 0, "no damage while Hydra Bomber is in play");

  const u = abilityTest(pack);
  const puppet2 = engagedMinion(u, "11");
  const hellcat2 = u.inPlay(HELLCAT);
  u.basicAttack(hellcat2, puppet2);
  drive(u);
  assert.equal(u.damage(puppet2), 1, "alone, he takes Hellcat's 1 damage");
});

test("11 constant 2: minions cannot have upgrades attached (Alicia's Figurine cannot be played)", () => {
  const t = abilityTest(pack);
  engagedMinion(t, "11");
  const bomber = engagedMinion(t, HYDRA_BOMBER);
  const pay = t.giveResources(2);
  const figurine = t.hand("09");
  assert.equal(t.canPlay(figurine), false);
  assert.notEqual(t.rejection(t.playCommand(figurine, { attachTo: bomber, pay })), null);

  const u = abilityTest(pack);
  engagedMinion(u, HYDRA_BOMBER);
  u.giveResources(2);
  assert.equal(u.canPlay(u.hand("09")), true, "without Puppet Master it can");
});

test("11 boost: as a boost card, Puppet Master is put into play engaged with the attacked player", () => {
  const t = abilityTest(pack);
  const puppet = t.encounterTop("11");
  t.endTurn();
  drive(t, (x) => (promptKind(x) === "declareDefender" ? "No defense" : undefined), (x) => x.eventsOf("attackResolved").length > 0);
  assert.equal(t.zoneKind(puppet), "playArea");
  assert.equal(t.instance(puppet).engagedWith, t.player);
});

// ===========================================================================================================
// 12 Bound
// ===========================================================================================================

/** Bound attached to Alicia (surgery: an encounter attachment in her play area). */
function bound(t) {
  const b = t.inPlay("12", { attachTo: t.identity });
  t.update((s) => ({ ...s, instances: { ...s.instances, [b]: { ...s.instances[b], ownerId: null, home: { kind: "activeEncounterDeck" } } } }));
  return b;
}

test("12 constant: the attached identity cannot make a basic thwart or attack, nor play events", () => {
  const t = abilityTest(pack);
  bound(t);
  t.setThreat(t.mainScheme, 5);
  assert.notEqual(t.rejection({ type: "basicThwart", playerId: t.player, thwarterInstanceId: t.identity, schemeInstanceId: t.mainScheme }), null);
  assert.notEqual(t.rejection({ type: "basicAttack", playerId: t.player, attackerInstanceId: t.identity, targetInstanceId: t.villain }), null);
  t.giveResources(1);
  assert.equal(t.canPlay(t.hand(FIRST_AID)), false, "no events");
  // Her allies are not attached: Hellcat still thwarts.
  const hellcat = t.inPlay(HELLCAT);
  t.basicThwart(hellcat, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 3);
  // And a non-event card is still played.
  t.giveResources(2);
  assert.equal(t.canPlay(t.hand("04")), true, "Sculpture Studio (a support) still");
});

test("12 constant: control: without Bound, the same basic thwart and event are legal", () => {
  const t = abilityTest(pack);
  t.setThreat(t.mainScheme, 5);
  t.giveResources(1);
  assert.equal(t.canPlay(t.hand(FIRST_AID)), true);
  t.basicThwart(t.identity, t.mainScheme);
  drive(t);
  assert.equal(t.threat(t.mainScheme), 3);
});

test("12 constant: the attached identity cannot defend, nor recover in alter-ego form", () => {
  const t = abilityTest(pack);
  bound(t);
  t.endTurn();
  let defendOptions = null;
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers") return null;
    if (promptKind(x) === "declareDefender") {
      defendOptions = labels(x);
      return "No defense";
    }
    return undefined;
  }, (x) => x.eventsOf("attackResolved").length > 0);
  assert.ok(defendOptions === null || !/Alicia Masters/.test(defendOptions), `defenders offered: ${defendOptions}`);
  assert.equal(t.eventsOf("defenderDeclared").length, 0, "nobody defended");
  assert.equal(t.eventsOf("attackResolved")[0]?.targetInstanceId, t.identity, "the attack went through to Alicia");

  const u = abilityTest(pack, { form: "alterEgo" });
  bound(u);
  u.setDamage(u.identity, 3);
  assert.notEqual(u.rejection({ type: "basicRecover", playerId: u.player }), null);
});

/**
 * Bound and a "(defense)" ability (review 4799717066 / 4805092669). Herc's Helm (59015, Hercules upgrade, attached to
 * Alicia by surgery): "Hero Interrupt (defense): When the villain attacks you, exhaust Herc's Helm → that attack gets
 * -1 ATK." RRG 1.8 "Defend, Defense" (p. 15): a defense-labeled ability makes the identity the defender ("considered to
 * have defended the attack"), and "Resolving a defense-labeled ability is not a basic defense". Bound stops basic powers
 * only, so the Helm's defense still makes Alicia the defender: Bound's defense half is the basic-only
 * `cannotMakeBasicDefenses()` (the engine's `cannotDefend` with `basicOnly`, PR #1204).
 */
function hercsHelmAgainstTheVillain(t) {
  const helm = t.inPlay("59015", { attachTo: t.identity });
  t.endTurn();
  drive(t, (x) => {
    if (promptKind(x) === "chooseTriggers")
      return x.prompt.options.find((o) => o.optionId.endsWith("59015.hercs-helm-interrupt"))?.optionId ?? null;
    if (promptKind(x) === "declareDefender") return "No defense";
    return undefined;
  }, (x) => x.eventsOf("attackResolved").length > 0);
  const defended = t.events.filter((e) => e.type === "triggerEvent" && e.event.kind === "defended" && e.phase === "resolved");
  return { helm, defended, attack: t.eventsOf("attackResolved")[0] };
}

test("12 constant: control: without Bound, Herc's Helm's (defense) interrupt makes Alicia the defender (not a basic defense)", () => {
  const t = abilityTest(pack);
  const { helm, defended, attack } = hercsHelmAgainstTheVillain(t);
  assert.equal(t.instance(helm).exhausted, true, "the Helm was used");
  assert.deepEqual(defended.map((e) => [e.event.defenderInstanceId, e.event.basic]), [[t.identity, false]]);
  assert.equal(attack.targetInstanceId, t.identity);
});

test(
  "12 constant: Bound leaves a (defense) ability usable: Herc's Helm still makes Alicia the defender",
  () => {
    const t = abilityTest(pack);
    bound(t);
    const { helm, defended } = hercsHelmAgainstTheVillain(t);
    assert.equal(t.instance(helm).exhausted, true, "the Helm was used");
    assert.deepEqual(
      defended.map((e) => [e.event.defenderInstanceId, e.event.basic]),
      [[t.identity, false]],
      "a defense-labeled ability is not a basic power (RRG 1.8 p. 15): Alicia is the defender",
    );
  },
);

test("12 action: alter-ego, discard an ally you control → discard Bound; not without an ally, not in hero form", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const b = bound(t);
  assert.equal(t.canUse(b, "12.bound-action"), false, "no ally to discard");
  const hellcat = t.inPlay(HELLCAT);
  assert.equal(t.canUse(b, "12.bound-action"), true);
  t.useAbility(b, "12.bound-action");
  drive(t);
  assert.equal(t.zoneKind(hellcat), "discard");
  assert.notEqual(t.zoneKind(b), "playArea");
  assert.equal(t.hostOf(b), null, "Bound left Alicia");

  const u = abilityTest(pack);
  const b2 = bound(u);
  u.inPlay(HELLCAT);
  assert.equal(u.canUse(b2, "12.bound-action"), false, "hero form");
});

// ===========================================================================================================
// 13 Phillip's Clay
// ===========================================================================================================

function checkPhillipsClay(t, clay, hellcat, firstAid) {
  assert.equal(t.zoneKind(firstAid), "discard", "the non-ally above it was discarded");
  assert.equal(t.zoneKind(hellcat), "playArea", "the ally found was put into play");
  assert.equal(t.hostOf(clay), hellcat, "Phillip's Clay attached to it");
  assert.equal(t.instance(hellcat).engagedWith, t.player, "it engages its controller (RRG 1.8 'Card Types')");
  const treated = t.instance(hellcat).treatedAs;
  assert.equal(treated?.kind, "minion", "treated as a minion");
  assert.equal(treated?.keepPrintedTraits, true, "blank text box except for traits");
  assert.equal(treated?.schFromThw, true, "SCH is its printed THW");
}

test("13 When Revealed: discard until an ally, put it into play, attach; constant: a minion, SCH = printed THW", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const clay = dealNext(t, "13");
  t.giveResources(6); // a full hand (alter-ego hand size 6): nothing is drawn off the stacked deck at end of turn
  const hellcat = t.deckTop(HELLCAT);
  const firstAid = t.deckTop(FIRST_AID);
  t.endTurn();
  drive(t, () => undefined, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  if (t.zoneKind(clay) !== "playArea" && t.hostOf(clay) === null) assert.fail(`Phillip's Clay is in ${t.zoneKind(clay)}`);
  checkPhillipsClay(t, clay, hellcat, firstAid);
  // Next villain phase (alter-ego): the minion schemes with SCH 2 (Hellcat's printed THW) and takes no consequential
  // damage.
  const before = t.threat(t.mainScheme);
  t.endTurn();
  drive(t);
  const scheme = t.eventsOf("schemeResolved").find((e) => e.enemyInstanceId === hellcat);
  assert.ok(scheme, "the clay minion schemed");
  assert.equal(scheme.baseSch, 2, "SCH 2: Hellcat's printed THW");
  assert.equal(t.threat(t.mainScheme) >= before + 2, true);
  assert.equal(t.damage(hellcat), 0, "no consequential damage");
});

test("13 Boost: as a villain attack's boost card it resolves its When Revealed", () => {
  const t = abilityTest(pack);
  const clay = t.encounterTop("13");
  t.giveResources(5); // a full hand (hero hand size 5)
  const hellcat = t.deckTop(HELLCAT);
  const firstAid = t.deckTop(FIRST_AID);
  t.endTurn();
  drive(t, (x) => (promptKind(x) === "chooseTriggers" ? null : promptKind(x) === "declareDefender" ? "No defense" : undefined),
    (x) => x.eventsOf("attackResolved").length > 0);
  checkPhillipsClay(t, clay, hellcat, firstAid);
});

test("13 When Revealed: no ally left in the deck: nothing is attached, nothing engages", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const clay = dealNext(t, "13");
  t.giveResources(6);
  // A deck of three First Aids and no ally anywhere (the rest of the deck set aside by surgery).
  t.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === t.player ? { ...p, deck: [] } : p)) }));
  const aids = [t.deckTop(FIRST_AID), t.deckTop(FIRST_AID), t.deckTop(FIRST_AID)];
  t.endTurn();
  drive(t, () => undefined, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  assert.equal(t.hostOf(clay), null, "not attached");
  assert.equal(t.zoneKind(aids[0]) !== "hand", true);
  assert.equal(t.state.players[0].playArea.some((id) => t.instance(id).engagedWith === t.player && t.instance(id).treatedAs), false);
});

// ===========================================================================================================
// 14b Controlled (obligation)
// ===========================================================================================================

function revealControlled(t, pick) {
  const card = dealNext(t, "14b");
  t.endTurn();
  const seen = [];
  drive(t, (x) => {
    seen.push(labels(x));
    return pick(x);
  });
  return { card, seen };
}

test("14b option 1: exhaust Alicia Masters → remove Controlled from the game", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const { card } = revealControlled(t, (x) => (x.options().some((l) => /Exhaust/.test(l)) ? /Exhaust/ : undefined));
  assert.equal(t.zoneKind(card), "removedFromGame");
  assert.equal(t.eventsOf("surgeTriggered").length, 0);
});

test("14b option 2: discard each ally you control, then discard the obligation (no surge)", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const allies = [t.inPlay(HELLCAT), t.inPlay(MARIA_HILL)];
  const surgesBefore = t.eventsOf("surgeTriggered").length;
  const { card } = revealControlled(t, (x) => (x.options().some((l) => /Discard each ally/.test(l)) ? /Discard each ally/ : undefined));
  for (const a of allies) assert.equal(t.zoneKind(a), "discard");
  assert.equal(t.zoneKind(card), "encounterDiscard");
  assert.equal(t.eventsOf("surgeTriggered").length, surgesBefore, "an ally was discarded: no surge");
});

test("14b option 2 with no ally: the card gains surge", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const { card } = revealControlled(t, (x) => (x.options().some((l) => /Discard each ally/.test(l)) ? /Discard each ally/ : undefined));
  assert.equal(t.zoneKind(card), "encounterDiscard");
  assert.ok(t.eventsOf("surgeTriggered").length >= 1, "surge");
});

test("14b option 1 needs a ready Alicia (an exhausted Alicia cannot pay it)", () => {
  // Players ready at the end of their turn, so Alicia is exhausted mid-villain-phase: at the villain's attack, in
  // hero form; Controlled is then revealed and she flips (the obligation's "You may flip").
  const t = abilityTest(pack);
  const hellcat = t.inPlay(HELLCAT);
  const card = dealNext(t, "14b");
  t.endTurn();
  t.setExhausted(t.identity);
  const seen = [];
  drive(t, (x) => {
    seen.push(labels(x));
    if (promptKind(x) === "chooseTriggers") return null;
    if (promptKind(x) === "declareDefender") return "No defense";
    if (x.options().includes("Flip to alter-ego form")) return "Flip to alter-ego form";
    return undefined;
  });
  // With the exhaust option unpayable, the only option left resolves without a prompt.
  assert.equal(seen.some((l) => /Exhaust Alicia/.test(l)), false, `offered: ${seen.join(" / ")}`);
  assert.equal(t.zoneKind(hellcat), "discard", "the other option resolved: each ally discarded");
  assert.equal(t.zoneKind(card), "encounterDiscard");
});


// ===========================================================================================================
// Review follow-ups (PR #99): the found ally may not enter play, or may leave at once; zero events.
// ===========================================================================================================

/** Alicia's interrupt with `stage` run after the villain attack's trigger prompt opens; the attack's result. */
function aliciaInterrupt(t, stage, pick = () => undefined) {
  t.endTurn();
  const found = stage(t);
  t.answer(/Alicia Masters/);
  const defenders = [];
  drive(
    t,
    (x) => {
      if (promptKind(x) === "declareDefender") {
        defenders.push(labels(x));
        return "No defense";
      }
      return pick(x, found);
    },
    (x) => x.eventsOf("attackResolved").length > 0,
  );
  return { found, defenders, attack: t.eventsOf("attackResolved")[0] };
}

test("01a interrupt (review 4799441154): no ally in the deck: nothing defends, the attack goes on against Alicia", () => {
  const t = abilityTest(pack);
  const { defenders, attack } = aliciaInterrupt(t, (x) => {
    x.update((s) => ({ ...s, players: s.players.map((p) => (p.playerId === x.player ? { ...p, deck: [] } : p)) }));
    return [x.deckTop(FIRST_AID), x.deckTop(FIRST_AID)];
  });
  assert.equal(t.eventsOf("defenderDeclared").length, 0, "no ally declared");
  assert.equal(defenders.length, 1, "the normal defender choice is still asked");
  assert.equal(attack.targetInstanceId, t.identity);
  assert.equal(t.damage(t.identity), attack.damageDealt);
});

test("01a interrupt (review 4799441154): a unique ally already in play: the copy found stays discarded, no defender", () => {
  const t = abilityTest(pack);
  const mine = t.inPlay(HELLCAT);
  const { found, defenders, attack } = aliciaInterrupt(t, (x) => x.deckTop(HELLCAT));
  assert.equal(t.zoneKind(found), "discard", "the second Hellcat cannot enter play (unique)");
  assert.equal(t.eventsOf("defenderDeclared").length, 0, "nothing was declared the defender by the interrupt");
  assert.match(defenders[0], /Hellcat/, "the player may still defend with the Hellcat in play");
  assert.equal(attack.targetInstanceId, t.identity);
  assert.equal(t.zoneKind(mine), "playArea");
});

test("01a interrupt (review 4799441154): over the ally limit the player discards the new ally (A5): no defender", () => {
  const t = abilityTest(pack);
  t.inPlay(HELLCAT);
  t.inPlay(MARIA_HILL);
  t.inPlay("02");
  const { found, attack } = aliciaInterrupt(
    t,
    (x) => x.deckTop("03"),
    (x, nkalla) =>
      promptKind(x) === "discardOverAllyLimit" ? x.prompt.options.find((o) => o.ref?.instanceId === nkalla).optionId : undefined,
  );
  assert.equal(t.zoneKind(found), "discard", "N'Kalla entered, then was discarded for the ally limit");
  assert.equal(t.eventsOf("defenderDeclared").length, 0, "a discarded ally is not declared the defender");
  assert.equal(attack.targetInstanceId, t.identity, "the attack went on against Alicia");
});

test("13 When Revealed (review 4799441165): a unique ally already in play: nothing enters, attaches or engages", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const clay = dealNext(t, "13");
  const mine = t.inPlay(HELLCAT);
  t.giveResources(6);
  const found = t.deckTop(HELLCAT);
  t.endTurn();
  drive(t, () => undefined, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  assert.equal(t.zoneKind(found), "discard", "the copy found stays discarded");
  assert.equal(t.hostOf(clay), null, "Phillip's Clay attached to nothing");
  assert.equal(t.zoneKind(clay), "encounterDiscard");
  assert.equal(t.instance(mine).treatedAs ?? null, null, "the Hellcat in play is untouched");
  assert.equal(t.instance(mine).engagedWith, null);
});

test("13 (review 4799441165): the clay minion defeated goes to its owner's discard, Phillip's Clay to the encounter discard", () => {
  const t = abilityTest(pack, { form: "alterEgo" });
  const clay = dealNext(t, "13");
  t.giveResources(6);
  const hellcat = t.deckTop(HELLCAT);
  t.endTurn();
  drive(t, () => undefined, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  assert.equal(t.hostOf(clay), hellcat);
  const maria = t.inPlay(MARIA_HILL);
  t.setDamage(hellcat, 2); // HP 3: 1 left
  t.basicAttack(maria, hellcat);
  drive(t);
  assert.equal(t.zoneKind(hellcat), "discard", "Hellcat (player-owned) to its owner's discard pile");
  assert.equal(t.hands.discard.includes(hellcat), true);
  assert.equal(t.zoneKind(clay), "encounterDiscard", "the attachment to the encounter discard pile");
});

test("10 Family Distraction (review 4799441159): with no event in hand the discard option may still be chosen", () => {
  // RRG 1.8 "Choose (Option)": an encounter card bars only an option that requires targets with none valid; "each
  // event in their hand" chooses no target. Same as Nightcrawler's obligation (48026) in the base game.
  const t = abilityTest(pack, { form: "alterEgo" });
  const fd = dealNext(t, "10");
  t.giveResources(6); // a hand of resources, no event
  t.endTurn();
  let offered = "";
  drive(t, (x) => {
    if (x.options().some((l) => /Discard each event/.test(l))) {
      offered = labels(x);
      return /Discard each event/;
    }
    return undefined;
  });
  assert.match(offered, /Place 2 threat/);
  assert.equal(t.threat(fd), 3, "no threat placed");
  assert.equal(t.hands.hand.length >= 6, true, "nothing discarded");
});

// ===========================================================================================================
// Review follow-ups (PR #99, round 2): two seats (abilityTest `players`, SDK 1.4.0 #1204). p1 plays Alicia Masters,
// p2 the first free Core precon (Spider-Man, 01001a). Radioactive Man (01129, ATK 1 HP 7): "Forced Response: After
// Radioactive Man attacks you, discard 1 card at random from your hand"; Black Dwarf (21085, ATK 3 HP 6): "Black
// Dwarf's attack gain overkill".
// ===========================================================================================================

const RADIOACTIVE_MAN = "01129";
const BLACK_DWARF = "21085";

/** Two seats; the identities are given damage headroom so no hero is defeated in the villain phase. */
function twoSeats(opts = {}) {
  const t = abilityTest(pack, { ...opts, players: [{ ...(opts.p2 ?? {}) }] });
  return { t, p2: t.as("p2") };
}

/**
 * Runs the villain phase after both turns end. On `attacker`'s attack p1 plays Change of Plans and moves the attack onto
 * `newTarget`; `defend(labels)` picks the moved attack's defender label ("No defense" when absent). Every other trigger
 * is declined and every other attack is left undefended. Returns what was seen around the moved attack.
 */
function changeOfPlansGame(t, p2, attacker, newTarget, defend = () => "No defense") {
  const seen = { offered: false, targets: null, defendPrompt: null, before: null };
  t.endTurn();
  p2.endTurn();
  const snap = () => ({
    p1Hand: t.hands.hand.length,
    p1Discard: t.hands.discard.length,
    p2Hand: p2.hands.hand.length,
    p2Discard: p2.hands.discard.length,
    p1Damage: t.damage(t.identity),
    p2Damage: t.damage(p2.identity),
  });
  drive(t, (x) => {
    const kind = promptKind(x);
    if (kind === "discardDownToHandSize") return null;
    if (kind === "chooseTriggers") {
      if (x.prompt.prompt.event?.enemyInstanceId === attacker && /Change of Plans/.test(labels(x))) {
        seen.offered = true;
        seen.before = snap();
        return /Change of Plans/;
      }
      return null;
    }
    if (kind === "payForCard") return undefined;
    const moved = x.eventsOf("attackRetargeted").length > 0;
    if (kind === "chooseTarget" && seen.before && !moved) {
      seen.targets = x.prompt.options.map((o) => o.ref?.instanceId);
      return x.prompt.options.find((o) => o.ref?.instanceId === newTarget).optionId;
    }
    if (kind === "declareDefender") {
      const resolvedByAttacker = x.eventsOf("attackResolved").some((e) => e.enemyInstanceId === attacker);
      if (moved && !resolvedByAttacker) {
        seen.defendPrompt = { player: String(x.prompt.playerId), labels: x.options() };
        return defend(x.options());
      }
      return "No defense";
    }
    return undefined;
  }, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  seen.attack = t.eventsOf("attackResolved").find((e) => e.enemyInstanceId === attacker);
  seen.retarget = t.eventsOf("attackRetargeted")[0];
  return seen;
}

test("06 option 1 (review 4801847170, two seats): p2's minion's attack moved onto the villain, undefended", () => {
  const { t, p2 } = twoSeats();
  const rm = p2.encounterInPlay(RADIOACTIVE_MAN);
  assert.equal(t.instance(rm).engagedWith, "p2");
  t.giveResources(1);
  const plans = t.hand("06");
  p2.hand(FIRST_AID);
  p2.hand(FIRST_AID);
  const seen = changeOfPlansGame(t, p2, rm, t.villain);
  assert.equal(seen.offered, true, "p1 may play Change of Plans on another player's minion's attack");
  assert.equal(t.zoneKind(plans), "discard");
  assert.ok(!seen.targets.includes(rm), "the attacker is not a new target");
  assert.ok(!seen.targets.includes(p2.identity), "the attack's current target is not a new target");
  assert.ok(seen.targets.includes(t.villain) && seen.targets.includes(t.identity), `targets: ${seen.targets}`);
  assert.deepEqual(
    { enemy: seen.retarget.enemyInstanceId, target: seen.retarget.targetInstanceId, player: String(seen.retarget.playerId) },
    { enemy: rm, target: t.villain, player: "p2" },
    "moved onto the villain; still the attack p2 may defend",
  );
  assert.equal(seen.defendPrompt?.player, "p2", "the defend step is p2's");
  assert.equal(seen.attack.targetInstanceId, t.villain, "the villain was attacked");
  assert.equal(seen.attack.damageDealt, 1);
  assert.equal(t.damage(t.villain), 1, "Rhino took the damage");
  assert.equal(t.damage(p2.identity), seen.before.p2Damage, "Spider-Man took none of it");
  // Undefended and moved onto an enemy, the attack is against no player: "After Radioactive Man attacks you" hears nobody.
  assert.equal(p2.hands.hand.length, seen.before.p2Hand, "p2 discarded nothing");
  assert.equal(p2.hands.discard.length, seen.before.p2Discard);
  assert.equal(t.hands.hand.length, seen.before.p1Hand - 2, "p1 only spent Change of Plans and its resource");
  assert.equal(t.hands.discard.length, seen.before.p1Discard + 2);
});

test("06 option 1 (review 4801847170, two seats): control: unmoved, Radioactive Man's attack makes p2 discard 1", () => {
  const { t, p2 } = twoSeats();
  const rm = p2.encounterInPlay(RADIOACTIVE_MAN);
  p2.hand(FIRST_AID);
  p2.hand(FIRST_AID);
  t.endTurn();
  p2.endTurn();
  let before = null;
  drive(t, (x) => {
    // Radioactive Man's defend step comes after both villain attacks.
    if (promptKind(x) === "declareDefender" && x.eventsOf("attackResolved").length === 2 && !before)
      before = { hand: p2.hands.hand.length, discard: p2.hands.discard.length };
    return promptKind(x) === "chooseTriggers" || promptKind(x) === "discardDownToHandSize" ? null : undefined;
  }, (x) => x.state.step.phase === "player" && x.state.step.kind === "turn");
  assert.equal(t.eventsOf("attackResolved").find((e) => e.enemyInstanceId === rm)?.targetInstanceId, p2.identity);
  assert.equal(p2.hands.hand.length, before.hand - 1, "p2 discarded 1 at random");
  assert.equal(p2.hands.discard.length, before.discard + 1);
});

test("06 option 1 (review 4801847170, two seats): moved onto the villain, p2's ally defends: p2 is 'you'", () => {
  const { t, p2 } = twoSeats();
  const rm = p2.encounterInPlay(RADIOACTIVE_MAN);
  const hellcat = p2.inPlay(HELLCAT);
  t.giveResources(1);
  t.hand("06");
  p2.hand(FIRST_AID);
  p2.hand(FIRST_AID);
  const seen = changeOfPlansGame(t, p2, rm, t.villain, () => "Hellcat");
  assert.equal(seen.defendPrompt?.player, "p2");
  assert.ok(seen.defendPrompt.labels.includes("Hellcat"), `defenders: ${seen.defendPrompt.labels}`);
  assert.equal(seen.attack.targetInstanceId, hellcat, "a declared defender takes the attack");
  assert.equal(t.damage(hellcat), 1, "Hellcat took the damage");
  assert.equal(t.damage(t.villain), 0, "the villain took none");
  assert.equal(p2.hands.hand.length, seen.before.p2Hand - 1, "the attack is against p2 again: p2 discards 1");
  assert.equal(p2.hands.discard.length, seen.before.p2Discard + 1);
  assert.equal(t.hands.hand.length, seen.before.p1Hand - 2, "p1 discarded nothing more");
});

test("06 option 1 (review 4801847170, two seats): moved onto the villain, Alicia defends: p1 becomes 'you'", () => {
  const { t, p2 } = twoSeats();
  const rm = p2.encounterInPlay(RADIOACTIVE_MAN);
  t.giveResources(1);
  t.hand("06");
  t.hand(FIRST_AID);
  t.hand(FIRST_AID);
  p2.hand(FIRST_AID);
  p2.hand(FIRST_AID);
  const seen = changeOfPlansGame(t, p2, rm, t.villain, () => "Alicia Masters");
  assert.equal(seen.attack.targetInstanceId, t.identity, "Alicia took the attack");
  assert.equal(t.damage(t.villain), 0);
  assert.equal(p2.hands.hand.length, seen.before.p2Hand, "p2 discarded nothing");
  assert.equal(t.hands.hand.length, seen.before.p1Hand - 3, "p1 spent Change of Plans and its resource, then discarded 1");
  assert.equal(t.hands.discard.length, seen.before.p1Discard + 3);
});

test("06 option 1 (review 4801847170, two seats): an overkill attack moved onto p1's minion, undefended: excess to the villain", () => {
  const { t, p2 } = twoSeats();
  const dwarf = p2.encounterInPlay(BLACK_DWARF);
  const bomber = engagedMinion(t, HYDRA_BOMBER); // HP 2, engaged with p1
  t.giveResources(1);
  t.hand("06");
  const seen = changeOfPlansGame(t, p2, dwarf, bomber);
  assert.deepEqual(
    { target: seen.retarget.targetInstanceId, player: String(seen.retarget.playerId) },
    { target: bomber, player: "p1" },
    "the attack is now against the player the minion is engaged with (engine reading, apply-effect.ts retargetAttack)",
  );
  assert.equal(seen.defendPrompt?.player, "p1", "so p1 may defend it");
  assert.equal(seen.attack.targetInstanceId, bomber);
  assert.equal(seen.attack.damageDealt, 3);
  assert.equal(t.zoneKind(bomber), "encounterDiscard", "Hydra Bomber (HP 2) was defeated");
  assert.equal(t.damage(t.villain), 1, "the 1 excess went to the villain (overkill on a minion)");
  assert.equal(t.damage(t.identity), seen.before.p1Damage, "not to Alicia");
  assert.equal(t.damage(p2.identity), seen.before.p2Damage, "nor to Spider-Man");
});

test("06 option 1 (review 4801847170, two seats): an overkill attack moved onto p1's minion, p1's ally defends: excess to Alicia", () => {
  const { t, p2 } = twoSeats();
  const dwarf = p2.encounterInPlay(BLACK_DWARF);
  const bomber = engagedMinion(t, HYDRA_BOMBER);
  const maria = t.inPlay(MARIA_HILL); // HP 2
  t.giveResources(1);
  t.hand("06");
  const seen = changeOfPlansGame(t, p2, dwarf, bomber, () => "Maria Hill");
  assert.equal(seen.attack.targetInstanceId, maria);
  assert.equal(t.zoneKind(maria), "discard", "Maria Hill (HP 2) was defeated");
  assert.equal(t.damage(t.identity), seen.before.p1Damage + 1, "the 1 excess went to her controller's identity");
  assert.equal(t.damage(bomber), 0, "the minion took nothing");
  assert.equal(t.damage(t.villain), 0);
  assert.equal(t.damage(p2.identity), seen.before.p2Damage);
});

// --- Bound in a two-player game (review 4801847181) ---------------------------------------------------------

/** Bound attached to `seat`'s identity (surgery, as `bound`). */
function boundOn(seat) {
  const b = seat.inPlay("12", { attachTo: seat.identity });
  seat.update((s) => ({ ...s, instances: { ...s.instances, [b]: { ...s.instances[b], ownerId: null, home: { kind: "activeEncounterDeck" } } } }));
  return b;
}

const basicPowers = (seat, t) => ({
  thwart: seat.rejection({ type: "basicThwart", playerId: seat.player, thwarterInstanceId: seat.identity, schemeInstanceId: t.mainScheme }) === null,
  attack: seat.rejection({ type: "basicAttack", playerId: seat.player, attackerInstanceId: seat.identity, targetInstanceId: t.villain }) === null,
});

for (const host of ["p1", "p2"]) {
  test(`12 constant (review 4801847181, two seats): Bound on ${host}'s identity: only that identity loses thwart, attack, events and defense`, () => {
    const { t, p2 } = twoSeats();
    const seats = { p1: t, p2 };
    const bound = seats[host];
    const free = host === "p1" ? p2 : t;
    boundOn(bound);
    t.setThreat(t.mainScheme, 6);
    for (const s of [t, p2]) {
      s.setDamage(s.identity, 2);
      s.giveResources(1);
    }
    const aid1 = t.hand(FIRST_AID);
    const aid2 = p2.hand(FIRST_AID);
    const aids = { p1: aid1, p2: aid2 };
    // Events: on p1's turn p2 may play an Action event, so both are read now.
    assert.equal(bound.canPlay(aids[host]), false, "the attached identity's player plays no event");
    assert.equal(free.canPlay(aids[host === "p1" ? "p2" : "p1"]), true, "the other player still plays events");
    // Basic thwart and attack, each on its own turn.
    const check = (seat) => {
      const powers = basicPowers(seat, t);
      if (seat === bound) assert.deepEqual(powers, { thwart: false, attack: false }, `${host} is Bound`);
      else {
        assert.deepEqual(powers, { thwart: true, attack: true }, "the other identity keeps its basic powers");
        const threat = t.threat(t.mainScheme);
        seat.basicThwart(seat.identity, t.mainScheme);
        drive(t);
        assert.ok(t.threat(t.mainScheme) < threat, "and its basic thwart resolves");
      }
    };
    check(t);
    t.endTurn();
    drive(t, (x) => (promptKind(x) === "discardDownToHandSize" ? null : undefined), () => t.activePlayer === "p2");
    assert.equal(t.activePlayer, "p2");
    check(p2);
    // Defense: in the villain phase the Bound identity is never offered as a defender, the other one is.
    p2.endTurn();
    const defenders = [];
    drive(t, (x) => {
      if (promptKind(x) === "declareDefender") {
        defenders.push(x.options());
        return "No defense";
      }
      return promptKind(x) === "chooseTriggers" || promptKind(x) === "discardDownToHandSize" ? null : undefined;
    }, (x) => x.eventsOf("attackResolved").length >= 2);
    assert.equal(defenders.length, 2, "the villain attacked each player");
    const boundName = host === "p1" ? "Alicia Masters" : "Spider-Man";
    const freeName = host === "p1" ? "Spider-Man" : "Alicia Masters";
    for (const offered of defenders) {
      assert.ok(!offered.includes(boundName), `the Bound identity is not offered: ${offered}`);
      assert.ok(offered.includes(freeName), `the other identity is: ${offered}`);
    }
  });

  test(`12 constant (review 4801847181, two seats): Bound on ${host}'s identity: only that player cannot recover`, () => {
    const { t, p2 } = twoSeats({ form: "alterEgo", p2: { form: "alterEgo" } });
    const seats = { p1: t, p2 };
    boundOn(seats[host]);
    for (const s of [t, p2]) s.setDamage(s.identity, 3);
    assert.equal(t.rejection({ type: "basicRecover", playerId: t.player }) === null, host !== "p1", "p1's recovery");
    t.endTurn();
    drive(t, (x) => (promptKind(x) === "discardDownToHandSize" ? null : undefined), () => t.activePlayer === "p2");
    assert.equal(p2.rejection({ type: "basicRecover", playerId: p2.player }) === null, host !== "p2", "p2's recovery");
  });
}

test("12 (review 4801847181, two seats): removing Bound restores every restriction on Alicia; p2 was never limited", () => {
  const { t, p2 } = twoSeats({ form: "alterEgo" });
  const b = boundOn(t);
  t.setThreat(t.mainScheme, 6);
  t.setDamage(t.identity, 3);
  t.giveResources(1);
  const aid = t.hand(FIRST_AID);
  const hellcat = t.inPlay(HELLCAT);
  assert.notEqual(t.rejection({ type: "basicRecover", playerId: t.player }), null);
  assert.equal(t.canPlay(aid), false);
  t.useAbility(b, "12.bound-action");
  drive(t);
  assert.equal(t.zoneKind(hellcat), "discard");
  assert.equal(t.hostOf(b), null, "Bound left Alicia");
  assert.equal(t.rejection({ type: "basicRecover", playerId: t.player }), null, "recovery is legal again");
  assert.equal(t.canPlay(aid), true, "events are legal again");
  t.changeForm();
  drive(t);
  assert.deepEqual(basicPowers(t, t), { thwart: true, attack: true }, "basic thwart and attack are legal again");
  t.endTurn();
  drive(t, (x) => (promptKind(x) === "discardDownToHandSize" ? null : undefined), () => t.activePlayer === "p2");
  p2.endTurn();
  const defenders = [];
  drive(t, (x) => {
    if (promptKind(x) === "declareDefender") {
      defenders.push(x.options());
      return "No defense";
    }
    return promptKind(x) === "chooseTriggers" || promptKind(x) === "discardDownToHandSize" ? null : undefined;
  }, (x) => x.eventsOf("attackResolved").length >= 1);
  assert.ok(defenders[0]?.includes("Alicia Masters"), `Alicia may defend again: ${defenders[0]}`);
});
