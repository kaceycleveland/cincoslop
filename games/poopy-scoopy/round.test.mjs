import test from "node:test";
import assert from "node:assert/strict";
import {
  Lobby,
  parseIntent,
  SQUAT,
  FAKE_CUTOFF,
  DEADLINE,
  WINDUP,
  COVER,
  COOL,
  FRESH,
  RADIUS,
  whistlesFor,
} from "./round.ts";
const zero = { x: 0, z: 0, action: false };
const steps = (l, n) => {
  for (let i = 0; i < n; i++) l.step();
};
const input = (l, p, action, x = 0, z = 0) =>
  l.setIntent(p.id, { x, z, action });
function duel() {
  const l = new Lobby();
  const d = l.add("d", "Dog"),
    h = l.add("h", "Human");
  steps(l, 60);
  assert.equal(l.phase, "play");
  d.x = h.x = 0;
  d.z = h.z = 0;
  d.fx = 1;
  d.fz = 0;
  input(l, d, false);
  input(l, h, false);
  return { l, d, h };
}
const go = (l, p, action, n = 1, x = 0, z = 0) => {
  for (let i = 0; i < n; i++) {
    input(l, p, action, x, z);
    l.step();
  }
};
function activeScoop(l, h, t, x = 0, z = 0) {
  h.circle = { start: t, x, z, caught: 0 };
  h.cooldown = t + COOL;
}
test("intent validation is exact finite normalized and bounded", () => {
  for (const val of [
    null,
    [],
    {},
    { ...zero, score: 5 },
    { ...zero, x: 2 },
    { ...zero, z: 1, x: 1 },
    { ...zero, action: 1 },
    { ...zero, x: "0" },
    { ...zero, x: null },
  ])
    assert.equal(parseIntent(JSON.stringify(val)), undefined);
  assert.equal(parseIntent('{"x":1e999,"z":0,"action":false}'), undefined);
  assert.equal(parseIntent(" ".repeat(513)), undefined);
  assert.deepEqual(parseIntent(JSON.stringify(zero)), zero);
  assert.deepEqual(parseIntent('{"x":0.6,"z":0.8,"action":true}'), {
    x: 0.6,
    z: 0.8,
    action: true,
  });
});
test("real squat caught at exact first active tick, one point", () => {
  const { l, d, h } = duel();
  go(l, d, true);
  const start = d.squat;
  for (let i = 0; i < 11; i++) go(l, d, true);
  input(l, h, true);
  go(l, d, true);
  input(l, h, false);
  for (let i = 0; i < 30 && l.phase === "play"; i++) go(l, d, true);
  assert.equal(h.score, 1);
  assert.equal(d.score, 0);
  assert.equal(l.phase, "reveal");
  assert.ok(l.events.some((e) => e.kind === "catch"));
  assert.equal(l.tick, start + 12 + WINDUP);
});
test("bluff release before cutoff dashes, late release commits", () => {
  for (const elapsed of [FAKE_CUTOFF - 1, FAKE_CUTOFF]) {
    const { l, d } = duel();
    go(l, d, true);
    const start = d.squat;
    for (let i = 1; i < elapsed; i++) go(l, d, true);
    go(l, d, false);
    if (elapsed < FAKE_CUTOFF) {
      assert.equal(d.fake, false);
      assert.equal(d.squat, null);
      assert.equal(d.x, 3);
      assert.ok(l.events.some((e) => e.kind === "fake"));
    } else {
      assert.equal(d.fake, true);
      assert.equal(d.squat, start);
      assert.equal(d.locked, true);
      steps(l, SQUAT - elapsed);
      assert.equal(d.done, true);
    }
  }
});
test("one fake, fence clamp, no second cancel", () => {
  const { l, d } = duel();
  d.x = 7;
  go(l, d, true);
  go(l, d, false, 1, 1);
  assert.equal(d.x, 8);
  assert.equal(d.fake, false);
  go(l, d, true);
  go(l, d, false);
  assert.notEqual(d.squat, null);
  assert.equal(d.locked, true);
  steps(l, SQUAT);
  assert.equal(d.done, true);
  assert.equal(d.x, 8);
});
test("forced squat at 80, exclusive expiry and late swing loses", () => {
  const { l, d, h } = duel(),
    t = l.phaseAt;
  steps(l, DEADLINE - 1);
  assert.equal(d.squat, null);
  l.step();
  assert.equal(d.squat, t + DEADLINE);
  steps(l, SQUAT);
  assert.equal(l.piles.length, 1);
  const landed = l.tick;
  activeScoop(l, h, landed + FRESH - WINDUP);
  steps(l, FRESH);
  assert.equal(d.score, 1);
  assert.equal(h.score, 0);
  assert.equal(l.piles.length, 0);
});
test("last valid active tick, exact circle edge, planted circle", () => {
  const { l, d, h } = duel();
  go(l, d, true);
  const landed = d.squat + SQUAT;
  activeScoop(l, h, landed + FRESH - 1 - WINDUP, RADIUS, 0);
  h.x = 6;
  h.z = 4;
  for (let i = 0; i < 50 && l.phase === "play"; i++) go(l, d, true);
  assert.equal(h.score, 1);
  assert.equal(d.score, 0);
});
test("scoop cooldown and held repeat do not produce a second swing", () => {
  const { l, h } = duel();
  input(l, h, true);
  l.step();
  let start = h.circle.start;
  for (let i = 0; i < COOL; i++) go(l, h, true);
  assert.equal(h.circle, null);
  assert.equal(h.cooldown, start + COOL);
  go(l, h, false);
  go(l, h, true);
  assert.ok(h.circle);
  assert.ok(h.circle.start > start + COOL);
});
test("nearest qualifying circle then rotating order, multi-catch", () => {
  const l = new Lobby();
  for (let i = 0; i < 4; i++) l.add("p" + i, "P" + i);
  steps(l, 60);
  const [d1, d2, h1, h2] = l.roster;
  for (const p of l.roster) {
    p.x = p.z = 0;
    p.armed = true;
  }
  // same center: rotating order chooses h1 for both piles.
  for (const p of [d1, d2]) {
    p.squat = l.tick - SQUAT + 1;
    p.locked = true;
  }
  activeScoop(l, h1, l.tick - WINDUP + 1);
  activeScoop(l, h2, l.tick - WINDUP + 1);
  l.step();
  assert.equal(h1.score, 2);
  assert.equal(h2.score, 0);
  assert.equal(d1.score + d2.score, 0);
});
test("all roster sizes rotate fairly and finish bounded; one award per dog", () => {
  for (let n = 2; n <= 10; n++) {
    const l = new Lobby();
    for (let i = 0; i < n; i++) l.add("u" + i, "P" + i);
    steps(l, 60);
    const first = l.tick,
      nw = whistlesFor(n),
      dogCount = new Map();
    let prev = -1;
    while (l.phase !== "result" && l.tick - first < 140 * nw + 10) {
      if (l.phase === "play" && l.whistle !== prev) {
        prev = l.whistle;
        for (const p of l.roster.filter((p) => p.role === "dog"))
          dogCount.set(p.id, (dogCount.get(p.id) || 0) + 1);
      }
      l.step();
    }
    assert.equal(l.phase, "result");
    assert.equal(
      l.roster.reduce((n, p) => n + p.score, 0),
      nw * Math.ceil(n / 2),
    );
    assert.equal(new Set(dogCount.values()).size, 1);
    assert.equal(dogCount.size, n);
    assert.ok(l.winners.length > 0);
    steps(l, 100);
    assert.equal(l.phase, "countdown");
    assert.ok([...l.players.values()].every((p) => p.score === 0));
  }
});
test("late join watches, reconnect preserves seat and score, cap counts reservations", () => {
  const { l, d, h } = duel();
  d.score = 2;
  l.remove(d.id);
  assert.equal(l.players.size, 2);
  assert.equal(d.connected, false);
  for (let i = 0; i < 8; i++) assert.ok(l.add("w" + i, "W" + i));
  assert.equal(l.add("overflow", "Overflow"), undefined);
  const again = l.add(d.id, "Dog");
  assert.equal(again.serial, d.serial);
  assert.equal(again.score, 2);
  assert.equal(l.add(d.id, "Duplicate"), undefined);
  for (const p of l.players.values())
    if (!l.roster.includes(p)) assert.equal(p.role, "watch");
  const f = l.frame(h.id);
  assert.ok(f.players.every((p) => !("id" in p) && !("fake" in p)));
  assert.equal(f.own.fake, h.fake);
});
test("disconnect on scoring tick voids match; empty lobby resets", () => {
  const { l, d, h } = duel();
  d.squat = l.tick - SQUAT + 1;
  d.locked = true;
  l.remove(h.id);
  steps(l, FRESH + 2);
  assert.equal(l.phase, "waiting");
  assert.equal(l.players.size, 1);
  assert.equal(d.score, 0);
  assert.ok(l.status.includes("void"));
  l.remove(d.id);
  assert.equal(l.players.size, 0);
  assert.equal(l.piles.length, 0);
});
test("solo practice never scores, stale input stops movement, fresh press required", () => {
  const l = new Lobby();
  const h = l.add("one", "Solo");
  l.step();
  assert.equal(h.role, "scooper");
  assert.ok(l.training);
  input(l, h, true);
  l.step();
  assert.equal(h.circle, null);
  input(l, h, false);
  go(l, h, true, 1, 1, 0);
  assert.ok(h.circle);
  steps(l, 12);
  const x = h.x;
  steps(l, 8);
  assert.equal(h.x, x);
  steps(l, 200);
  assert.equal(h.score, 0);
  assert.equal(l.training.score, 0);
});
test("snapshot is detached", () => {
  const { l, d, h } = duel();
  activeScoop(l, h, l.tick);
  let f = l.frame(h.id);
  f.players[1].circle.x = 99;
  assert.equal(h.circle.x, 0);
  assert.equal(f.players[0].serial, d.serial);
});
test("result roster stays stable across winner departure, new spectator and rejoin", () => {
  const { l, d, h } = duel();
  for (let i = 0; i < 1000 && l.phase !== "result"; i++) l.step();
  assert.equal(l.phase, "result");
  assert.equal(d.score, 3);
  assert.equal(h.score, 3);
  const final = l.roster.map((p) => [p.seat, p.serial, p.name, p.score]);
  const winnerNames = (f) =>
    f.players
      .filter((p) => f.winners.includes(p.seat))
      .map((p) => [p.seat, p.serial, p.name, p.score]);
  assert.deepEqual(winnerNames(l.frame(h.id)), final);
  l.remove(d.id);
  assert.equal(l.players.get(d.id), d);
  assert.equal(d.connected, false);
  const newPlayer = l.add("new", "New spectator");
  assert.notEqual(newPlayer.seat, d.seat);
  assert.equal(newPlayer.role, "watch");
  assert.equal(newPlayer.score, 0);
  assert.deepEqual(winnerNames(l.frame(h.id)), final);
  const same = l.add(d.id, "Renamed during results");
  assert.equal(same.serial, d.serial);
  assert.deepEqual(winnerNames(l.frame(newPlayer.id)), final);
  l.remove(d.id);
  steps(l, 100);
  assert.equal(l.phase, "countdown");
  assert.equal(l.players.has(d.id), false);
  assert.equal(l.players.size, 2);
  assert.equal(l.winners.length, 0);
  assert.ok(l.connected().every((p) => p.score === 0));
});
test("result reservations enforce ten seats and empty reset removes all historical winners", () => {
  const l = new Lobby();
  for (let i = 0; i < 10; i++) l.add("p" + i, "P" + i);
  steps(l, 60);
  for (let i = 0; i < 1500 && l.phase !== "result"; i++) l.step();
  assert.equal(l.phase, "result");
  const roster = [...l.roster];
  l.remove(roster[0].id);
  assert.equal(l.add("new", "New"), undefined);
  const back = l.add(roster[0].id, roster[0].name);
  assert.equal(back.serial, roster[0].serial);
  for (const p of roster) l.remove(p.id);
  assert.equal(l.players.size, 0);
  assert.equal(l.phase, "waiting");
  assert.deepEqual(l.winners, []);
  const fresh = l.add("fresh", "Fresh");
  assert.equal(fresh.seat, 0);
  assert.equal(fresh.score, 0);
  assert.notEqual(fresh.serial, roster[0].serial);
});
test("disconnect during fake window commits squat without dash; rejoin requires neutral before fresh input", () => {
  const { l, d, h } = duel();
  go(l, d, true, 1, 1, 0);
  const start = d.squat,
    x = d.x,
    z = d.z;
  assert.ok(start !== null);
  assert.equal(d.fake, true);
  l.remove(d.id);
  assert.equal(d.connected, false);
  assert.equal(d.locked, true);
  input(l, d, false, -1, 0);
  l.step();
  assert.equal(d.squat, start);
  assert.equal(d.fake, true);
  assert.equal(d.x, x);
  assert.equal(d.z, z);
  const r = l.add(d.id, "Dog");
  assert.equal(r, d);
  assert.equal(d.armed, false);
  go(l, d, true);
  assert.equal(d.armed, false);
  assert.equal(d.squat, start);
  go(l, d, false);
  assert.equal(d.armed, true);
  assert.equal(d.fake, true);
  assert.equal(d.squat, start);
  assert.equal(d.x, x);
  for (let i = 0; i < 50 && l.phase === "play"; i++) l.step();
  assert.equal(l.phase, "reveal");
  assert.equal(d.score, 1);
  assert.equal(h.score, 0);
  assert.ok(!l.events.some((e) => e.kind === "fake"));
  steps(l, 26);
  assert.equal(l.phase, "play");
  assert.equal(d.role, "scooper");
  go(l, d, true);
  assert.equal(d.circle, null);
  go(l, d, false);
  go(l, d, true);
  assert.ok(d.circle);
});

test("rejoined winner name is deferred until the next match", () => {
  const { l, d, h } = duel();
  for (let i = 0; i < 1000 && l.phase !== "result"; i++) l.step();
  l.remove(d.id);
  l.add(d.id, "New display name");
  assert.equal(
    l.frame(h.id).players.find((p) => p.serial === d.serial).name,
    "Dog",
  );
  steps(l, 100);
  assert.equal(d.name, "New display name");
  assert.equal(d.score, 0);
  assert.equal(l.phase, "countdown");
});
