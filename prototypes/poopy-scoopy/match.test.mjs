import test from "node:test";
import assert from "node:assert/strict";
import { Lobby, DEADLINE, SQUAT, WINDUP, FRESH, whistlesFor } from "./round.ts";

const step = (lobby, count) => {
  for (let i = 0; i < count; i++) lobby.step();
};

function setup(count) {
  const lobby = new Lobby();
  const roster = Array.from({ length: count }, (_, i) =>
    lobby.add("fixture-" + i, "Player " + i),
  );
  step(lobby, 60);
  assert.equal(lobby.phase, "play");
  return { lobby, roster };
}

test("nearer planted circle beats earlier rotating seat; exact equal distance follows rotated order", () => {
  for (const tie of [false, true]) {
    const { lobby, roster } = setup(4);
    // Whistle one: rotate from seats 0,1 as dogs to seats 1,2.
    for (let i = 0; i < 200 && lobby.phase !== "reveal"; i++) lobby.step();
    assert.equal(lobby.phase, "reveal");
    step(lobby, 26);
    assert.equal(lobby.whistle, 1);
    const dogs = roster.filter((p) => p.role === "dog");
    const [earlier, later] = [roster[3], roster[0]];
    assert.equal(earlier.role, "scooper");
    assert.equal(later.role, "scooper");
    const pre = roster.map((p) => p.score);
    for (const dog of dogs) {
      dog.x = 0;
      dog.z = 0;
      dog.squat = lobby.tick - SQUAT + 1;
      dog.locked = true;
    }
    // Both circles are active on the same scoring tick. Current scooper
    // positions are deliberately irrelevant; only planted centers count.
    earlier.circle = {
      start: lobby.tick - WINDUP + 1,
      x: 1.5,
      z: 0,
      caught: 0,
    };
    later.circle = {
      start: lobby.tick - WINDUP + 1,
      x: tie ? -1.5 : -0.5,
      z: 0,
      caught: 0,
    };
    earlier.x = later.x = 7;
    earlier.z = later.z = 4;
    lobby.step();
    assert.equal(lobby.phase, "reveal");
    assert.equal(earlier.score - pre[earlier.seat], tie ? 2 : 0);
    assert.equal(later.score - pre[later.seat], tie ? 0 : 2);
    assert.equal(lobby.piles.length, 0);
  }
});

test("release on the compulsory deadline cannot bluff even within fake window", () => {
  for (const releaseAt of [DEADLINE - 1, DEADLINE]) {
    const {
      lobby,
      roster: [dog, scooper],
    } = setup(2);
    const origin = lobby.phaseAt;
    dog.x = dog.z = 0;
    dog.fx = 1;
    dog.fz = 0;
    step(lobby, DEADLINE - 6);
    lobby.setIntent(dog.id, { x: 0, z: 0, action: false });
    lobby.setIntent(dog.id, { x: 0, z: 0, action: true });
    lobby.step();
    const planted = dog.squat;
    while (lobby.tick < origin + releaseAt - 1) {
      lobby.setIntent(dog.id, { x: 0, z: 0, action: true });
      lobby.step();
    }
    lobby.setIntent(dog.id, { x: 0, z: 0, action: false });
    lobby.step();
    if (releaseAt === DEADLINE - 1) {
      assert.equal(dog.fake, false);
      assert.equal(dog.x, 3);
      assert.equal(dog.squat, null);
      lobby.step();
      assert.equal(dog.squat, origin + DEADLINE);
    } else {
      assert.equal(dog.fake, true);
      assert.equal(dog.x, 0);
      assert.equal(dog.squat, planted);
      assert.equal(dog.locked, true);
    }
    for (let i = 0; i < SQUAT + FRESH + 2 && lobby.phase === "play"; i++)
      lobby.step();
    assert.equal(lobby.phase, "reveal");
    assert.equal(dog.score, 1);
    assert.equal(scooper.score, 0);
  }
});

test("27 seeded active matches: exact score conservation per whistle, fair roles and bounded state", () => {
  // Fixed unsigned PRNG, real public input API; no position/time injection.
  let state = 0xa0134e2d;
  function roll() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  }
  const directions = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.6, 0.8],
  ];
  for (let n = 2; n <= 10; n++) {
    const { lobby, roster } = setup(n);
    for (let match = 0; match < 3; match++) {
      if (match) step(lobby, 60);
      assert.equal(lobby.phase, "play");
      const first = lobby.tick;
      const roles = new Map(roster.map((p) => [p.serial, [0, 0]]));
      const expected = Math.ceil(n / 2);
      let prevWhistle = -1,
        startScore = 0,
        completed = 0;
      let actions = new Map();
      while (
        lobby.phase !== "result" &&
        lobby.tick - first < whistlesFor(n) * 140
      ) {
        if (lobby.phase === "play") {
          if (lobby.whistle !== prevWhistle) {
            prevWhistle = lobby.whistle;
            startScore = roster.reduce((s, p) => s + p.score, 0);
            actions = new Map();
            for (const p of roster) {
              roles.get(p.serial)[p.role === "dog" ? 0 : 1]++;
              actions.set(p.serial, false);
              lobby.setIntent(p.id, { x: 0, z: 0, action: false });
            }
          }
          for (const p of roster) {
            const [x, z] = directions[Math.floor(roll() * directions.length)];
            let action = actions.get(p.serial);
            if (roll() < 0.12) action = !action;
            actions.set(p.serial, action);
            lobby.setIntent(p.id, { x, z, action });
          }
        }
        const phase = lobby.phase;
        const scores = roster.map((p) => p.score);
        lobby.step();
        assert.ok(lobby.events.length <= 20);
        assert.ok(lobby.piles.length <= expected);
        assert.equal(lobby.players.size, n);
        const frame = lobby.frame(roster[0].id);
        assert.equal(frame.players.length, n);
        assert.ok(frame.players.every((p) => !("id" in p) && !("fake" in p)));
        for (const p of roster) {
          assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
          assert.ok(Math.abs(p.x) <= 8 && Math.abs(p.z) <= 5);
          assert.ok(Number.isInteger(p.score) && p.score >= scores[p.seat]);
          assert.ok(p.edges.length <= 2);
        }
        if (phase === "play" && lobby.phase !== "play") {
          assert.equal(
            roster.reduce((s, p) => s + p.score, 0) - startScore,
            expected,
          );
          completed++;
          assert.equal(lobby.piles.length, 0);
        }
      }
      assert.equal(lobby.phase, "result");
      assert.equal(completed, whistlesFor(n));
      assert.equal(
        roster.reduce((s, p) => s + p.score, 0),
        completed * expected,
      );
      for (const [dog, person] of roles.values()) {
        assert.equal(dog, (completed * expected) / n);
        assert.equal(person, (completed * (n - expected)) / n);
      }
      const top = Math.max(...roster.map((p) => p.score));
      assert.deepEqual(
        lobby.winners,
        roster.filter((p) => p.score === top).map((p) => p.seat),
      );
      step(lobby, 100);
      assert.equal(lobby.phase, "countdown");
      assert.ok(
        roster.every(
          (p) => p.score === 0 && p.circle === null && p.squat === null,
        ),
      );
      assert.deepEqual(lobby.winners, []);
    }
  }
});
