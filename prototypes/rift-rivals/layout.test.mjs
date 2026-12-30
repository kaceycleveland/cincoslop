import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.ts";
import { Battle, fighter } from "./combat.ts";
import { empty } from "./protocol.ts";
import { layouts, layoutForRound, slide, travel, visible } from "./rules.ts";

const advance = (m, n) => {
  while (n-- > 0) m.step();
};
const near = (x, y) => assert(Math.abs(x - y) < 1e-7, x + " vs " + y);
const ready = (m) =>
  m.seats.forEach((p) =>
    assert(m.act(p, { type: "ready", value: true, epoch: m.epoch, seq: 1 })),
  );
const input = (battle, p, action) => {
  p.last = battle.t;
  p.input = { ...empty(), ...action };
};

test("both diagonals are symmetric, deterministic, and all spawn and center routes clear", () => {
  assert.equal(layouts.length, 2);
  assert.deepEqual(
    layouts[0].map((p) => ({ x: p.x, z: -p.z })),
    layouts[1],
  );
  for (const seed of [0, 1, 104729, 209458, 0xffffffff]) {
    let prior;
    for (let round = 1; round <= 7; round++) {
      const k = layoutForRound(seed, round);
      assert([0, 1].includes(k));
      assert.equal(k, layoutForRound(seed, round));
      if (prior !== undefined) assert.notEqual(k, prior);
      prior = k;
    }
  }
  for (const walls of layouts) {
    assert.deepEqual(walls.map((p) => ({ x: -p.x, z: -p.z })).reverse(), walls);
    for (const x of [-8, 8])
      for (const z of [-2, 0, 2])
        for (const w of walls)
          assert(
            Math.abs(x - w.x) > 1.1 || Math.abs(z - w.z) > 1.9,
            "spawn outside expanded pillar",
          );
    near(travel({ x: -8, z: 0 }, { x: 1, z: 0 }, 16, 0.4, walls), 16);
    for (const z of [-5, 5])
      assert(visible({ x: 0, z: 0 }, { x: 0, z }, walls));
  }
});

test("round switch, countdown, reconnect, both client views and rematch preserve one server-selected layout", () => {
  for (const count of [2, 4]) {
    const m = new Match();
    for (let i = 0; i < count; i++) m.join("id" + i, "Player");
    ready(m);
    for (let round = 1; round <= 7; round++) {
      const expected = layouts[layoutForRound(m.seed, round)];
      assert.equal(m.round, round);
      assert.equal(m.phase, "countdown");
      assert.deepEqual(m.battle.walls, expected);
      for (const p of m.seats) assert.deepEqual(m.frame(p).walls, expected);
      // A caller cannot change the next frame or layout template by retaining
      // and modifying its own snapshot.
      const f = m.frame(m.seats[0]);
      f.walls[0].x = 99;
      assert.deepEqual(m.battle.walls, expected);
      const current = [...m.battle.walls.map((p) => ({ ...p }))];
      const member = m.seats[0];
      m.disconnect(member);
      assert.equal(m.join(member.id, member.name), member);
      assert.deepEqual(m.frame(member).walls, current);
      advance(m, 60);
      assert.equal(m.phase, "fight");
      assert.deepEqual(m.battle.walls, current);
      // Deliberately draw to exercise the maximum seven rounds.
      for (const body of m.battle.bodies) body.hp = 0;
      m.step();
      assert.deepEqual(m.frame(member).walls, current);
      if (round === 7) break;
      for (const p of m.active)
        assert(
          m.act(p, { type: "pick", epoch: m.epoch, seq: 2, card: p.offer[0] }),
        );
      m.step();
    }
    assert.equal(m.phase, "end");
    const originalFirst = layoutForRound(m.seed, 1);
    assert(m.act(m.seats[0], { type: "lobby", epoch: m.epoch, seq: 3 }));
    assert.deepEqual(m.battle.walls, layouts[0]); // lobby/practice fixed.
    ready(m);
    assert.notEqual(layoutForRound(m.seed, 1), originalFirst);
    assert.deepEqual(m.battle.walls, layouts[layoutForRound(m.seed, 1)]);
  }
  const a = new Battle(0);
  a.walls[0].z = 99;
  assert.equal(new Battle(0).walls[0].z, 2.5);
});

test("each selected diagonal clips movement, dodge, line of sight, bolts and ability dash; the opposite lane stays clear", () => {
  for (const k of [0, 1]) {
    const z = layouts[k][0].z;
    const w = new Battle(k).walls;
    const from = { x: 2, z };
    const dir = { x: 1, z: 0 };
    near(travel(from, dir, 4, 0.4, w), 0.9);
    assert(!visible(from, { x: 6, z }, w));
    assert(visible({ x: 2, z: -z }, { x: 6, z: -z }, w));
    const p = { ...from };
    slide(p, dir, 4, w);
    near(p.x, 2.9);
    const dodge = new Battle(k);
    dodge.bodies = [fighter(1, 0, "Cairn", { ...from })];
    input(dodge, dodge.bodies[0], { move: dir, aim: dir, press: "dodge" });
    advance(dodge, 4);
    near(dodge.bodies[0].pos.x, 2.9);

    const flick = new Battle(k);
    flick.bodies = [fighter(1, 0, "Slip", { ...from })];
    input(flick, flick.bodies[0], { aim: dir, press: "q" });
    advance(flick, 6);
    near(flick.bodies[0].pos.x, 2.9);

    const pulse = new Battle(k);
    pulse.bodies = [
      fighter(1, 0, "Cairn", { x: 1, z }),
      fighter(2, 1, "Cairn", { x: 2.7, z }),
    ];
    input(pulse, pulse.bodies[0], { aim: dir, press: "q" });
    advance(pulse, 8);
    assert.equal(pulse.bodies[1].hp, 10700);
    near(pulse.bodies[1].pos.x, 2.9);

    for (const blocked of [true, false]) {
      const lane = blocked ? z : -z;
      const b = new Battle(k);
      b.bodies = [
        fighter(1, 0, "Glint", { x: 2, z: lane }),
        fighter(2, 1, "Cairn", { x: 6, z: lane }),
      ];
      input(b, b.bodies[0], { aim: dir, basic: true });
      advance(b, 12);
      assert.equal(b.bodies[1].hp, blocked ? 12500 : 11600);
      assert.equal(b.bolts.length, 0);
    }
  }
});
