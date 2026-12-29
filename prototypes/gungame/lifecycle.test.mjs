import test from "node:test";
import assert from "node:assert/strict";
import {
  Lobby,
  parseIntent,
  GUNS,
  COUNTDOWN,
  DURATION,
  RESULT,
  MAX_HP,
  legal,
} from "./round.ts";
const advance = (l, n) => {
  for (let i = 0; i < n; i++) l.step();
};
function playing(n = 2) {
  const l = new Lobby();
  for (let i = 0; i < n; i++) assert.ok(l.add("id" + i, "Player " + i));
  l.step();
  advance(l, COUNTDOWN);
  assert.equal(l.phase, "playing");
  return l;
}
function command(l, id, fields = {}) {
  const p = l.players.get(id);
  return l.setIntent(id, {
    moveX: 0,
    moveZ: 0,
    yaw: p?.yaw ?? 0,
    pitch: p?.pitch ?? 0,
    fire: false,
    round: l.round,
    ...fields,
  });
}
function aim(l, id, q) {
  const p = l.players.get(id),
    d = Math.hypot(q.x - p.x, q.z - p.z);
  return command(l, id, {
    yaw: Math.atan2(q.x - p.x, -(q.z - p.z)),
    pitch: Math.atan2(-0.4, d),
    fire: true,
  });
}
test("three complete ten-seat virtual timeout rounds, bounded snapshots and reset", () => {
  const l = playing(10);
  for (let r = 0; r < 3; r++) {
    const round = l.round;
    assert.equal(l.frame().players.length, 10);
    const seats = l.frame().players;
    assert.equal(new Set(seats.map((p) => p.seat)).size, 10);
    assert.ok(
      seats.every(
        (p) => p.active && p.alive && legal(p.x, p.z) && p.rung === 0,
      ),
    );
    advance(l, DURATION - 1);
    assert.equal(l.phase, "playing");
    l.step();
    assert.equal(l.phase, "result");
    assert.equal(l.winner, "Draw · time expired");
    assert.ok(l.frame().players.every((p) => p.wins === 0));
    advance(l, RESULT);
    assert.equal(l.phase, "countdown");
    assert.equal(l.round, round + 1);
    assert.ok(
      l
        .frame()
        .players.every((p) => p.hp === MAX_HP && p.rung === 0 && p.alive),
    );
    advance(l, COUNTDOWN);
    assert.equal(l.phase, "playing");
  }
});
test("reconnection cannot revive old score or compete until next round", () => {
  const l = playing(3),
    old = l.players.get("id1"),
    serial = old.serial;
  old.rung = 8;
  old.hp = 1;
  old.wins = 3;
  command(l, "id1", { fire: true, moveZ: 1 });
  l.remove("id1");
  const p = l.add("id1", "Player 1");
  assert.ok(p);
  assert.equal(p.seat, old.seat);
  assert.notEqual(p.serial, serial);
  assert.equal(p.rung, 0);
  assert.equal(p.wins, 0);
  assert.equal(p.active, false);
  command(l, "id1", { fire: true, moveZ: 1 });
  advance(l, 10);
  assert.equal(p.rung, 0);
  assert.equal(p.active, false);
  const round = l.round;
  advance(l, DURATION - 10);
  assert.equal(l.phase, "result");
  advance(l, RESULT);
  assert.equal(l.round, round + 1);
  assert.equal(p.active, true);
  assert.equal(p.rung, 0);
  assert.equal(command(l, "id1", { round, fire: true, moveZ: 1 }), false);
  advance(l, COUNTDOWN);
  assert.equal(p.input.fire, false);
  assert.equal(p.hp, MAX_HP);
});
test("two competing pulses on one rival promote exactly one; no assist promotion", () => {
  const l = playing(3),
    a = l.players.get("id0"),
    b = l.players.get("id1"),
    q = l.players.get("id2");
  a.x = -3;
  a.z = 7;
  b.x = 3;
  b.z = 7;
  q.x = 0;
  q.z = 7;
  q.hp = 100;
  aim(l, "id0", q);
  aim(l, "id1", q);
  l.step();
  assert.equal(q.alive, false);
  assert.equal(a.rung + b.rung, 1);
  assert.equal(
    l.frame().events.filter((x) => x.kind === "elimination").length,
    1,
  );
});
test("virtual line/paired/fan patterns cannot eliminate two aligned rivals with one intent", () => {
  for (const index of [0, 1, 2, 6, 14]) {
    const l = playing(3),
      a = l.players.get("id0"),
      b = l.players.get("id1"),
      c = l.players.get("id2");
    a.x = -1.5;
    a.z = 7;
    b.x = 0;
    b.z = 7;
    c.x = 1.5;
    c.z = 7;
    a.rung = index;
    b.hp = c.hp = 1;
    aim(l, "id0", c);
    l.step();
    assert.equal(b.alive, false);
    assert.equal(c.alive, true);
    assert.equal(a.rung, index + 1);
  }
});
test("no phantom finish after a final-rung competitor leaves before scoring", () => {
  const l = playing(2),
    a = l.players.get("id0"),
    b = l.players.get("id1");
  a.rung = 14;
  b.hp = 1;
  aim(l, "id0", b);
  l.elapsed = DURATION - 1;
  l.remove("id0");
  l.step();
  assert.equal(l.winner, "Round aborted · player left");
  assert.equal(b.wins, 0);
  assert.equal(
    l.frame().events.some((e) => e.kind === "elimination"),
    false,
  );
});
test("bounded seeded ten-client movement and event retention", () => {
  const l = playing(10);
  let s = 0x13579bdf;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  for (let tick = 0; tick < 1800; tick++) {
    for (const [id, p] of l.players) {
      const q = parseIntent(
        JSON.stringify({
          moveX: rnd() * 2 - 1,
          moveZ: rnd() * 2 - 1,
          yaw: (rnd() * 2 - 1) * Math.PI,
          pitch: (rnd() * 2 - 1) * 1.2,
          fire: rnd() < 0.5,
          round: l.round,
        }),
      );
      assert.ok(q);
      l.setIntent(id, q);
    }
    l.step();
    const f = l.frame();
    assert.equal(f.players.length, 10);
    assert.ok(f.events.length <= 32);
    assert.ok(
      f.players.every(
        (p) =>
          legal(p.x, p.z) &&
          p.hp >= 0 &&
          p.hp <= MAX_HP &&
          p.rung >= 0 &&
          p.rung <= GUNS.length,
      ),
    );
  }
});
test("result frames and event objects are detached from authority", () => {
  const l = playing(),
    p = l.players.get("id0"),
    q = l.players.get("id1");
  p.x = -1;
  q.x = 1;
  p.z = q.z = 7;
  q.hp = 1;
  aim(l, "id0", q);
  l.step();
  const f = l.frame();
  f.players[0].rung = 15;
  f.players[0].x = 99;
  f.events[0].kind = "injected";
  f.players.length = 0;
  const next = l.frame();
  assert.equal(next.players.length, 2);
  assert.equal(next.players[0].rung, 1);
  assert.ok(legal(next.players[0].x, next.players[0].z));
  assert.ok(!next.events.some((e) => e.kind === "injected"));
});
