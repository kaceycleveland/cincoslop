import test from "node:test";
import assert from "node:assert/strict";
import { Lobby, parseIntent, layouts } from "./round.ts";
import { clears, drive, parked } from "./road.ts";
const wait = (g, n) => {
  while (n-- > 0) g.step();
};
function send(g, id, m) {
  g.setIntent(id, { epoch: g.epoch, ...m });
}
function pair() {
  const g = new Lobby(() => 0);
  g.add("a", "A");
  g.add("b", "B");
  for (const id of ["a", "b"]) send(g, id, { type: "ready" });
  wait(g, 60);
  return g;
}
const call = (g, code) => send(g, g.other(), { type: "call", code });
const gas = (g, turn = 0) =>
  send(g, g.driver, { type: "drive", turn, pedal: 1 });
function blind(g) {
  const a = g.frame(g.driver);
  assert.equal(a.road, null);
  const old = g.route;
  g.route = [99];
  g.car.x += 1;
  g.car.z += 1;
  assert.deepEqual(g.frame(g.driver), a);
  g.route = old;
  g.car.x -= 1;
  g.car.z -= 1;
}
test("all layouts are drivable, swap strips road, score and rematch agree", () => {
  assert.equal(new Set(layouts.map(String)).size, 24);
  for (const route of layouts) {
    const g = pair();
    g.route = route;
    for (let i = 0; i < 2; i++) {
      const oldDriver = g.driver,
        oldRoad = g.route;
      let since = 0;
      for (let j = 0; j < 800 && g.phase === "run"; j++) {
        const before = g.gates,
          gap = g.route[before] ?? 0,
          dx = gap - g.car.x;
        gas(g, since >= 8 && Math.abs(dx) > 0.48 ? Math.sign(dx) : 0);
        g.step();
        since = g.gates === before ? since + 1 : 0;
      }
      assert.deepEqual(g.results[i], {
        name: oldDriver.toUpperCase(),
        finished: true,
        gates: 5,
        hits: 0,
        ticks: 371,
      });
      if (!i) {
        assert.equal(g.phase, "swap");
        assert.notEqual(oldDriver, g.driver);
        assert.notDeepEqual(g.route, oldRoad);
        blind(g);
        g.remove("b");
        wait(g, 7);
        assert(g.add("b", "B"));
        blind(g);
        wait(g, 220);
        assert.equal(g.phase, "run");
        blind(g);
      }
    }
    assert.equal(g.phase, "results");
    assert.deepEqual(g.frame("a").results, g.frame("b").results);
    for (const id of ["a", "b"]) send(g, id, { type: "ready" });
    assert.equal(g.driver, "b");
    assert.equal(g.results.length, 0);
  }
});
test("server allows calls only for passenger and never turns them into motion", () => {
  let g = pair();
  for (const raw of [
    "{",
    "null",
    '{"type":"drive","turn":2,"pedal":1,"epoch":1}',
    JSON.stringify({ type: "ready", epoch: 2, id: "a" }),
    " ".repeat(513),
  ])
    assert.equal(parseIntent(raw), undefined);
  assert(parseIntent('{"epoch":0,"type":"drive","turn":-1,"pedal":0}'));
  send(g, "a", { type: "call", code: "left" });
  assert.equal(g.preview, "");
  send(g, "b", { type: "drive", turn: 1, pedal: 1 });
  call(g, "right");
  call(g, "now");
  call(g, "left");
  assert.equal(g.active, "right");
  assert.equal(g.preview, "left");
  call(g, "straight");
  assert.equal(g.preview, "left");
  call(g, "now");
  assert.equal(g.active, "left");
  assert.equal(g.preview, "");
  call(g, "left");
  call(g, "brake");
  assert.equal(g.preview, "left");
  wait(g, 20);
  call(g, "brake");
  assert.equal(g.preview, "");
  wait(g, 39);
  assert.equal(g.active, "brake");
  g.step();
  assert.equal(g.active, "");
  call(g, "right");
  wait(g, 80);
  call(g, "now");
  assert.equal(g.active, "");
  assert.deepEqual(g.car, parked());
  blind(g);
});
test("only the passenger sees the authoritative NEXT expiry, including reset and swap", () => {
  const g = pair();
  const ticks = () => g.frame(g.other()).previewTicks;
  const driverTicks = () => g.frame(g.driver).previewTicks;
  const empty = () => {
    assert.equal(ticks(), 0);
    assert.equal(driverTicks(), 0);
  };
  empty();
  call(g, "left");
  assert.equal(ticks(), 80);
  assert.equal(driverTicks(), 0);
  wait(g, 20);
  assert.equal(ticks(), 60);
  call(g, "straight");
  assert.equal(ticks(), 60); // STRAIGHT changes NOW, not the staged deadline.
  assert.equal(g.frame(g.other()).preview, "left");
  wait(g, 59);
  assert.equal(ticks(), 1);
  assert.equal(driverTicks(), 0);
  g.step();
  empty();
  assert.equal(g.frame(g.other()).preview, "");
  call(g, "now");
  assert.equal(g.active, ""); // An expired command cannot be committed.
  call(g, "right");
  wait(g, 20);
  call(g, "left"); // Re-staging restarts the full window.
  assert.equal(ticks(), 80);
  call(g, "now");
  empty();
  assert.equal(g.active, "left");
  call(g, "right");
  call(g, "brake");
  empty();
  wait(g, 20);
  call(g, "left");
  g.remove(g.driver);
  assert.equal(g.frame(g.other()).previewTicks, 0);
  assert(g.add(g.driver, "A"));
  empty();
  wait(g, 60);
  call(g, "left");
  assert.equal(ticks(), 80);
  const firstDriver = g.driver;
  g.finish(false);
  empty();
  assert.notEqual(g.driver, firstDriver);
  wait(g, 160);
  call(g, "right");
  assert.equal(ticks(), 80);
  assert.equal(driverTicks(), 0);
  g.finish(false);
  empty();
});
test("two seats, pause, reconnect, expiry and stale inputs", () => {
  let g = pair();
  assert(!g.add("a", "duplicate"));
  for (let i = 0; i < 8; i++) assert(!g.add(String(i), "extra"));
  gas(g, 1);
  wait(g, 5);
  assert.equal(g.car.speed, 1.25);
  g.step();
  assert.equal(g.input.pedal, 0);
  const epoch = g.epoch;
  call(g, "left");
  g.remove("a");
  assert.equal(g.preview, "");
  assert(!g.add("c", "C"));
  wait(g, 299);
  assert.equal(g.elapsed, 6);
  assert(g.add("a", "A"));
  blind(g);
  wait(g, 60);
  g.setIntent("a", { type: "drive", turn: 1, pedal: 1, epoch });
  assert.equal(g.input.pedal, 0);
  g.remove("a");
  wait(g, 300);
  assert.equal(g.phase, "waiting");
  assert.equal(g.driver, "b");
  assert(g.add("c", "C"));
});
test("exact clearance, miss, recovery and final tick precedence", () => {
  assert(clears(3.7, 2.4));
  assert(!clears(3.70001, 2.4));
  let g = pair();
  g.car.z = 39.9;
  g.car.speed = 14;
  gas(g);
  g.step();
  assert.equal(g.phase, "recovery");
  assert.equal(g.hits, 1);
  wait(g, 20);
  assert.equal(g.car.z, 18);
  assert.equal(g.input.pedal, 0);
  g.elapsed = 799;
  g.car.z = 239.8;
  g.car.speed = 14;
  g.gates = 5;
  g.step();
  assert.equal(g.results[0].finished, true);
  wait(g, 960);
  assert.equal(g.results[1].finished, false);
});
test("steering, rails, braking, coasting and crossing interpolation", () => {
  const car = parked();
  for (let i = 0; i < 100; i++) drive(car, { turn: 1, pedal: 1 });
  assert.equal(car.x, 4.5);
  assert.equal(car.speed, 14);
  drive(car, { turn: -1, pedal: 0 });
  assert.equal(car.wheel, 0.8);
  assert.equal(car.speed, 13.9);
  drive(car, { turn: 0, pedal: -1 });
  assert(Math.abs(car.speed - 13.45) < 1e-8);
  let g = pair();
  g.car = { x: -1.11, z: 39.999, speed: 14, wheel: 1 };
  gas(g, 1);
  g.step();
  assert.equal(g.gates, 1);
});
