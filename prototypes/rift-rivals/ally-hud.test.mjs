import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.ts";
import { teammateHud } from "./ally-hud.ts";

function match(n = 4) {
  const m = new Match();
  const seats = Array.from({ length: n }, (_, i) =>
    m.join("p" + i, "Player " + i),
  );
  seats.forEach((p, i) =>
    m.act(p, {
      type: "select",
      hero: ["Cairn", "Slip", "Lumen", "Glint"][i],
      epoch: m.epoch,
      seq: 1,
    }),
  );
  return { m, seats };
}
function ready(m, seats) {
  for (const p of seats)
    m.act(p, { type: "ready", value: true, epoch: m.epoch, seq: 2 });
}
function fight(m) {
  for (let i = 0; i < 60; i++) m.step();
  assert.equal(m.phase, "fight");
}

test("only the active teammate is shown, never self, enemy, spectator or duel", () => {
  for (const n of [1, 2, 3, 4]) {
    const { m, seats } = match(n);
    assert.equal(teammateHud(m.frame(seats[0])), undefined);
    if (n !== 2 && n !== 4) continue;
    ready(m, seats);
    if (n === 2) {
      fight(m);
      assert.equal(teammateHud(m.frame(seats[0])), undefined);
      const watcher = m.join("late", "Watcher");
      assert(watcher);
      assert.equal(teammateHud(m.frame(watcher)), undefined);
      continue;
    }
    const start = teammateHud(m.frame(seats[0]));
    assert.equal(start.seat, seats[2].seat);
    assert.equal(start.status, "Starting");
    assert(start.abilities.every((a) => a.state === "blocked"));
    fight(m);
    for (const [i, partner] of [
      [0, 2],
      [1, 3],
      [2, 0],
      [3, 1],
    ]) {
      const v = teammateHud(m.frame(seats[i]));
      assert.equal(v.seat, seats[partner].seat);
      assert(v.abilities.every((a) => a.state === "ready"));
    }
  }
});

test("reads actual cooldown ticks, health and blocking state without changing the frame", () => {
  const { m, seats } = match();
  ready(m, seats);
  fight(m);
  const b = m.battle.bodies.find((x) => x.seat === seats[2].seat);
  m.act(seats[2], {
    type: "input",
    epoch: m.epoch,
    seq: 3,
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    basic: false,
    press: "e",
  });
  m.step();
  let f = m.frame(seats[0]),
    old = JSON.stringify(f);
  let v = teammateHud(f);
  assert.equal(v.hero, "Lumen");
  assert.deepEqual(
    v.abilities.map((a) => [a.name, a.text]),
    [
      ["Beacon", "Ready"],
      ["Shelter", "12s"],
      ["Dodge", "Ready"],
    ],
  );
  assert.equal(JSON.stringify(f), old);
  b.cd.e = m.battle.t + 1;
  b.hp = 5001;
  v = teammateHud(m.frame(seats[0]));
  assert.equal(v.hp, 51);
  assert.equal(v.max, 105);
  assert.equal(v.abilities[1].text, "<1s");
  m.step();
  assert.equal(teammateHud(m.frame(seats[0])).abilities[1].text, "Ready");
  b.invulnerable = m.battle.t + 4;
  v = teammateHud(m.frame(seats[0]));
  assert.equal(v.status, "Dodging");
  assert(v.abilities.every((a) => a.state === "blocked"));
  b.invulnerable = 0;
  b.cast = { kind: "Faultline", at: m.battle.t + 5, pos: b.pos, aim: b.aim };
  v = teammateHud(m.frame(seats[0]));
  assert.equal(v.status, "Casting");
  assert(v.abilities.every((a) => a.state === "blocked"));
  b.cast = null;
  m.disconnect(seats[2]);
  v = teammateHud(m.frame(seats[0]));
  assert.equal(v.status, "Rejoining");
  assert(v.abilities.every((a) => a.state === "blocked"));
  assert(m.join(seats[2].id, seats[2].name));
  assert.equal(teammateHud(m.frame(seats[0])).status, "");
  b.hp = 0;
  v = teammateHud(m.frame(seats[0]));
  assert.equal(v.status, "KO");
  assert(v.abilities.every((a) => a.state === "blocked"));
  m.enter("draft", 200);
  assert.equal(teammateHud(m.frame(seats[0])), undefined);
  m.lobby();
  assert.equal(teammateHud(m.frame(seats[0])), undefined);
});
