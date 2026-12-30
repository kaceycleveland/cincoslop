import assert from "node:assert/strict";
import test from "node:test";
import { Lobby, layouts, TICKS } from "./round.ts";

const advance = (game, n) => {
  for (let i = 0; i < n; i++) game.step();
};
const send = (g, id, msg) => g.setIntent(id, { epoch: g.epoch, ...msg });
const call = (g, code) => send(g, g.other(), { type: "call", code });
function start() {
  const g = new Lobby(() => 0);
  assert(g.add("a", "First"));
  assert(g.add("b", "Second"));
  for (const id of ["a", "b"]) send(g, id, { type: "ready" });
  advance(g, TICKS * 3);
  return g;
}

test("solo controls stay unscored and two ready seats start from rest", () => {
  const g = new Lobby();
  g.add("a", "First");
  send(g, "a", { type: "ready" });
  for (let i = 0; i < 100; i++) {
    send(g, "a", { type: "drive", turn: 1, pedal: 1 });
    g.step();
  }
  assert.equal(g.frame("a").speed, 14);
  assert.equal(g.frame("a").wheel, 1);
  assert.equal(g.frame("a").road, null);
  assert.equal(g.gates, 0);
  assert.equal(g.elapsed, 0);
  g.add("b", "Second");
  send(g, "b", { type: "ready" });
  assert.equal(g.phase, "waiting");
  send(g, "a", { type: "ready" });
  assert.equal(g.phase, "countdown");
  assert.equal(g.frame("a").speed, 0);
  assert.equal(g.frame("a").wheel, 0);
  assert.equal(g.frame("b").road.z, 0);
});

test("NEXT expires exactly at 80 ticks, stale NOW is inert and fresh calls reach both seats", () => {
  for (const delay of [79, 80, 81]) {
    const g = start();
    call(g, "left");
    advance(g, delay);
    call(g, "now");
    for (const id of ["a", "b"]) {
      assert.equal(g.frame(id).active, delay === 79 ? "left" : "");
      assert.equal(g.frame(id).preview, "");
    }
    call(g, "straight");
    call(g, "right");
    for (const id of ["a", "b"]) {
      assert.equal(g.frame(id).preview, "right");
      assert.equal(g.frame(id).active, "straight");
    }
    call(g, "now");
    for (const id of ["a", "b"]) assert.equal(g.frame(id).active, "right");
  }
});

test("disconnect one tick before finish freezes scoring and preserves a single result", () => {
  const g = start();
  g.car.z = 239.9;
  g.car.speed = 12;
  g.gates = 5;
  g.elapsed = 799;
  call(g, "right");
  call(g, "now");
  call(g, "left");
  g.remove("b");
  advance(g, 299);
  assert.equal(g.frame("a").phase, "paused");
  assert.equal(g.frame("a").left, 1);
  assert.equal(g.frame("a").active, "");
  assert.equal(g.frame("a").preview, "");
  assert(!g.add("intruder", "Other"));
  assert(g.add("b", "Second"));
  advance(g, 60);
  assert.equal(g.results.length, 0);
  g.step();
  assert.equal(g.phase, "swap");
  assert.equal(g.frame("b").road, null);
  assert.deepEqual(g.results, [
    { name: "First", ticks: 800, hits: 0, gates: 5, finished: true },
  ]);
  g.remove("a");
  advance(g, 300);
  assert.equal(g.phase, "waiting");
  assert.equal(g.driver, "b");
  assert.deepEqual(g.frame("b").results, []);
  assert.equal(g.frame("b").road, null);
});

test("expiry of the first missing seat clears an abandoned run", () => {
  const g = start();
  g.remove("b");
  advance(g, 10);
  g.remove("a");
  advance(g, 290);
  assert.equal(g.players.size, 0);
  assert.equal(g.driver, "");
  assert.equal(g.phase, "waiting");
  assert(g.add("new", "New"));
  assert(g.frame("new").driving);
  assert.equal(g.frame("new").road, null);
});

test("timeouts during recovery and repeated rematches rotate drivers without carrying calls or scores", () => {
  const g = start();
  for (const first of ["a", "b", "a"]) {
    assert.equal(g.driver, first);
    assert.equal(g.frame(first).road, null);
    assert.equal(g.frame(first).active, "");
    assert.equal(g.frame(first).preview, "");
    assert.equal(g.results.length, 0);
    g.car.z = 39.99;
    g.car.speed = 10;
    g.elapsed = 795;
    g.step();
    assert.equal(g.phase, "recovery");
    advance(g, 4);
    assert.equal(g.phase, "swap");
    assert.equal(g.results[0].hits, 1);
    assert.equal(g.results[0].finished, false);
    advance(g, 160);
    call(g, "right");
    call(g, "now");
    call(g, "left");
    g.elapsed = 799;
    g.step();
    assert.equal(g.phase, "results");
    assert.deepEqual(g.frame("a").results, g.frame("b").results);
    assert.equal(g.results.length, 2);
    for (const id of ["a", "b"]) assert.equal(g.frame(id).road, null);
    send(g, "a", { type: "ready" });
    send(g, "a", { type: "ready" });
    assert.equal(g.phase, "results");
    send(g, "b", { type: "ready" });
    advance(g, 60);
  }
});

// Each controller reads only the view available to that seat. Delay the
// passenger's observation and the driver's reaction independently.
test("every route can be cleared using only delayed passenger calls", () => {
  for (const route of layouts) {
    const g = start();
    g.route = route;
    const passenger = [],
      driver = [];
    let earliest = 0;
    for (let tick = 0; tick < 800 && g.phase === "run"; tick++) {
      passenger.push(g.frame("b"));
      driver.push(g.frame("a"));
      const p = passenger.at(-3),
        d = driver.at(-3);
      if (p && tick >= earliest) {
        const delta = (p.road.gaps[p.gates] ?? p.road.x) - p.road.x;
        const desired =
          Math.abs(delta) < 1 ? "straight" : delta < 0 ? "left" : "right";
        if (desired !== p.active && !(desired === "straight" && !p.active)) {
          if (desired !== "straight") call(g, desired);
          call(g, desired === "straight" ? "straight" : "now");
          earliest = tick + 8;
        }
      }
      if (d) {
        assert.equal(d.road, null);
        const turn = d.active === "left" ? -1 : d.active === "right" ? 1 : 0;
        send(g, "a", { type: "drive", turn, pedal: 1 });
      }
      g.step();
    }
    assert.equal(g.results[0]?.finished, true, String(route));
    assert.equal(g.results[0].gates, 5);
    assert.equal(g.results[0].hits, 0);
  }
});
