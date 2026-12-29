import test from "node:test";
import assert from "node:assert/strict";
import { Lobby, HALF_X, HALF_Z, SQUAT, FRESH, whistlesFor } from "./round.ts";

const neutral = { x: 0, z: 0, action: false };
const step = (lobby, n) => {
  for (let i = 0; i < n; i++) lobby.step();
};
const random = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

test("stale held input mid-squat commits without spending the fake", () => {
  const lobby = new Lobby();
  const dog = lobby.add("fixture-dog", "Dog");
  const scooper = lobby.add("fixture-human", "Human");
  step(lobby, 60);
  lobby.setIntent(dog.id, neutral);
  lobby.setIntent(dog.id, { x: 1, z: 0, action: true });
  lobby.step();
  const started = dog.squat;
  const position = [dog.x, dog.z];
  assert.notEqual(started, null);
  step(lobby, 10);
  assert.equal(dog.armed, false);
  assert.equal(dog.locked, true);
  assert.equal(dog.fake, true);
  assert.deepEqual([dog.x, dog.z], position);
  assert.equal(dog.squat, started);
  lobby.setIntent(dog.id, { ...neutral, action: true });
  lobby.step();
  assert.equal(dog.armed, false);
  lobby.setIntent(dog.id, neutral);
  lobby.step();
  assert.equal(dog.armed, true);
  while (lobby.tick < started + SQUAT + FRESH) lobby.step();
  assert.equal(lobby.phase, "reveal");
  assert.equal(dog.score, 1);
  assert.equal(scooper.score, 0);
  assert.ok(!lobby.events.some((event) => event.kind === "fake"));
});

for (const n of [2, 3, 10]) {
  test(`seeded active ${n}-seat matches have exact awards and bounded state`, () => {
    const lobby = new Lobby();
    const rand = random(20261229 + n);
    const players = Array.from({ length: n }, (_, i) =>
      lobby.add(`fixture-${i}`, `Player ${i}`),
    );
    const actions = new Map(players.map((p) => [p.id, false]));
    const seen = new Set();
    const matchLimit = 60 + 140 * whistlesFor(n) + 100;
    for (let match = 0; match < 3; match++) {
      let finished = false;
      let previousTotal = 0;
      for (let tick = 0; tick < matchLimit; tick++) {
        for (const p of players) {
          // Deliberately leave some input gaps while varying direction and action.
          if (rand() < 0.08) continue;
          if (rand() < 0.12) actions.set(p.id, !actions.get(p.id));
          const heading = rand() * 2 * Math.PI;
          lobby.setIntent(p.id, {
            x: Math.cos(heading),
            z: Math.sin(heading),
            action: actions.get(p.id),
          });
        }
        const phase = lobby.phase;
        const whistle = lobby.whistle;
        lobby.step();
        const frame = lobby.frame(players[0].id);
        const total = players.reduce((sum, p) => sum + p.score, 0);
        assert.equal(frame.players.length, n);
        assert.ok(frame.piles.length <= Math.ceil(n / 2));
        assert.ok(frame.events.length <= 20);
        assert.equal(
          new Set(frame.piles.map((pile) => pile.owner)).size,
          frame.piles.length,
        );
        for (const p of frame.players) {
          assert.ok(Number.isFinite(p.x) && Math.abs(p.x) <= HALF_X);
          assert.ok(Number.isFinite(p.z) && Math.abs(p.z) <= HALF_Z);
          assert.ok(Number.isInteger(p.score) && p.score >= 0);
        }
        for (const e of frame.events) seen.add(e.kind);
        assert.ok(total >= previousTotal);
        if (phase === "play" && frame.phase !== "play") {
          assert.equal(total, (whistle + 1) * Math.ceil(n / 2));
        }
        previousTotal = total;
        if (frame.phase === "result") {
          assert.equal(total, whistlesFor(n) * Math.ceil(n / 2));
          const high = Math.max(...players.map((p) => p.score));
          assert.deepEqual(
            frame.winners,
            players.filter((p) => p.score === high).map((p) => p.seat),
          );
          finished = true;
          break;
        }
      }
      assert.ok(finished, `match ${match + 1} exceeded its tick bound`);
      step(lobby, 100);
      assert.equal(lobby.phase, "countdown");
      assert.ok(players.every((p) => p.score === 0));
      assert.deepEqual(lobby.winners, []);
      assert.deepEqual(lobby.piles, []);
      assert.deepEqual(lobby.events, []);
    }
    assert.ok(seen.has("fake") && seen.has("escape") && seen.has("catch"));
  });
}
