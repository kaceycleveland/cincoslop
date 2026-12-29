import test from "node:test";
import assert from "node:assert/strict";
import {
  Lobby,
  parseIntent,
  GUNS,
  TICKS,
  COUNTDOWN,
  DURATION,
  RESULT,
  MAX_HP,
  legal,
  blocked,
} from "./round.ts";

function playing(n = 2) {
  const l = new Lobby();
  for (let i = 0; i < n; i++) l.add("p" + i, "P" + i);
  l.step();
  for (let i = 0; i < COUNTDOWN; i++) l.step();
  assert.equal(l.phase, "playing");
  return l;
}
function intent(l, p, extra = {}) {
  return {
    moveX: 0,
    moveZ: 0,
    yaw: p.yaw,
    pitch: 0,
    fire: false,
    round: l.round,
    ...extra,
  };
}
function face(p, q) {
  p.yaw = Math.atan2(q.x - p.x, -(q.z - p.z));
}
function fire(l, id, p, q) {
  face(p, q);
  l.setIntent(
    id,
    intent(l, p, {
      fire: true,
      pitch: Math.atan2(1.15 - 1.55, Math.hypot(q.x - p.x, q.z - p.z)),
    }),
  );
}
test("all 15 guns have distinct names and positive bounded virtual parameters", () => {
  assert.equal(GUNS.length, 15);
  assert.equal(new Set(GUNS.map((g) => g[0])).size, 15);
  for (const g of GUNS) assert.ok(g[3] > 0 && g[4] > 0 && g[5] > 0 && g[6] > 0);
});
test("strict intent shape and finite bounds; diagonals normalized", () => {
  const q = { moveX: 1, moveZ: 1, yaw: 0, pitch: 0, fire: true, round: 1 };
  assert.ok(
    Math.abs(
      Math.hypot(
        parseIntent(JSON.stringify(q)).moveX,
        parseIntent(JSON.stringify(q)).moveZ,
      ) - 1,
    ) < 1e-9,
  );
  for (const x of [
    null,
    [],
    { ...q, fire: 1 },
    { ...q, x: 1 },
    { ...q, moveX: 2 },
    { ...q, yaw: 4 },
    { ...q, pitch: 1.3 },
    { ...q, round: -1 },
    { ...q, round: 1.5 },
    { ...q, moveX: null },
  ])
    assert.equal(parseIntent(JSON.stringify(x)), undefined);
  assert.equal(parseIntent('{"moveX":Infinity}'), undefined);
});
test("seat caps and duplicate IDs; no account identifiers in snapshots", () => {
  const l = new Lobby();
  for (let i = 0; i < 10; i++) assert.ok(l.add("secret-" + i, "P" + i));
  assert.equal(l.add("secret-0", "again"), undefined);
  assert.equal(l.add("eleventh", "x"), undefined);
  assert.ok(!JSON.stringify(l.frame()).includes("secret-"));
});
test("practice target never awards a win; second player resets", () => {
  const l = new Lobby();
  const p = l.add("p0", "P0");
  p.x = -2;
  p.z = 7;
  p.yaw = Math.PI / 2;
  l.target.hp = 1;
  fire(l, "p0", p, l.target);
  l.step();
  assert.equal(p.rung, 1);
  assert.equal(p.wins, 0);
  l.add("p1", "P1");
  l.step();
  assert.equal(l.phase, "countdown");
  assert.equal(p.rung, 0);
});
test("movement bounded, wall cannot be crossed, diagonals bounded", () => {
  const l = playing();
  const p = l.players.get("p0");
  p.x = -6;
  p.z = 0;
  p.yaw = Math.PI / 2;
  for (let i = 0; i < 150; i++) {
    l.setIntent("p0", intent(l, p, { moveZ: 1 }));
    l.step();
    assert.ok(legal(p.x, p.z));
  }
  assert.ok(p.x < -5.5);
  assert.equal(blocked(-9, 0, 9, 0), true);
  assert.equal(blocked(-5, 7, 5, 7), false);
});
test("blocked shot and wrong round/expired input cannot advance", () => {
  const l = playing();
  const p = l.players.get("p0"),
    q = l.players.get("p1");
  p.x = -9;
  p.z = 0;
  q.x = 9;
  q.z = 0;
  q.hp = 1;
  fire(l, "p0", p, q);
  l.step();
  assert.equal(p.rung, 0);
  assert.equal(q.hp, 1);
  assert.equal(
    l.setIntent("p0", intent(l, p, { round: l.round - 1, fire: true })),
    false,
  );
  p.x = -5;
  p.z = 7;
  q.x = 5;
  q.z = 7;
  p.inputTick = l.tick - 31;
  p.readyAt = l.tick;
  l.step();
  assert.equal(q.hp, 1);
});
test("hold cannot exceed cooldown; one elimination, respawn keeps rung", () => {
  const l = playing();
  const p = l.players.get("p0"),
    q = l.players.get("p1");
  q.rung = 4;
  fire(l, "p0", p, q);
  l.step();
  assert.ok(q.hp < MAX_HP);
  const hp = q.hp;
  fire(l, "p0", p, q);
  l.step();
  assert.equal(q.hp, hp);
  for (let i = 0; i < 20 && q.alive; i++) {
    fire(l, "p0", p, q);
    l.step();
  }
  assert.equal(p.rung, 1);
  assert.equal(q.alive, false);
  l.clearIntent("p0");
  for (let i = 0; i < 31; i++) l.step();
  assert.equal(q.alive, true);
  assert.equal(q.rung, 4);
  assert.ok(l.frame().players.find((x) => x.seat === q.seat).protected);
});
test("protection cancels before outgoing shot; target protected until then", () => {
  const l = playing();
  const p = l.players.get("p0"),
    q = l.players.get("p1");
  q.shieldUntil = l.tick + 20;
  q.hp = 1;
  fire(l, "p0", p, q);
  l.step();
  assert.equal(q.hp, 1);
  const r = p.readyAt;
  l.clearIntent("p0");
  for (let i = l.tick; i < r - 1; i++) l.step();
  fire(l, "p0", p, q);
  fire(l, "p1", q, p);
  l.step();
  assert.equal(q.alive, false);
  assert.equal(p.rung, 1);
});
test("every rung advances exactly once; final wins; reset authoritative", () => {
  const l = playing();
  const p = l.players.get("p0"),
    q = l.players.get("p1");
  for (let i = 0; i < 15; i++) {
    p.x = -1;
    p.z = 7;
    q.x = 1;
    q.z = 7;
    q.alive = true;
    q.hp = 1;
    q.shieldUntil = 0;
    p.readyAt = l.tick;
    fire(l, "p0", p, q);
    l.step();
    assert.equal(p.rung, i + 1);
  }
  assert.equal(l.phase, "result");
  assert.equal(p.wins, 1);
  assert.equal(l.winner, "P0 wins!");
  for (let i = 0; i < RESULT; i++) l.step();
  assert.equal(l.phase, "countdown");
  assert.equal(p.rung, 0);
  assert.equal(q.rung, 0);
});
test("simultaneous finish draws; deadline highest progress or tie", () => {
  let l = playing(),
    p = l.players.get("p0"),
    q = l.players.get("p1");
  p.x = -1;
  p.z = 7;
  q.x = 1;
  q.z = 7;
  p.rung = q.rung = 14;
  p.hp = q.hp = 1;
  fire(l, "p0", p, q);
  fire(l, "p1", q, p);
  l.step();
  assert.equal(l.winner, "Draw · simultaneous finish");
  assert.equal(p.wins + q.wins, 0);
  l = playing();
  p = l.players.get("p0");
  p.rung = 8;
  l.elapsed = DURATION - 1;
  l.step();
  assert.equal(l.winner, "P0 wins on time");
  l = playing();
  l.elapsed = DURATION - 1;
  l.step();
  assert.equal(l.winner, "Draw · time expired");
});
test("active leave aborts despite spectator; departed and prior-round input ignored", () => {
  const l = playing();
  const a = l.players.get("p0");
  const oldRound = l.round;
  const spectator = l.add("p2", "P2");
  assert.equal(spectator.active, false);
  l.elapsed = DURATION - 1;
  l.remove("p1");
  assert.equal(l.setIntent("p1", intent(l, a, { fire: true })), false);
  l.step();
  assert.equal(l.winner, "Round aborted · player left");
  assert.equal(a.wins + spectator.wins, 0);
  for (let i = 0; i < RESULT; i++) l.step();
  assert.equal(l.phase, "countdown");
  assert.equal(spectator.active, true);
  assert.equal(spectator.rung, 0);
  assert.equal(a.rung, 0);
  assert.equal(
    l.setIntent("p0", intent(l, a, { round: oldRound, fire: true })),
    false,
  );
});
test("spectator input cannot affect active match; countdown join eligible", () => {
  const l = playing();
  const p = l.add("p2", "P2");
  assert.ok(p);
  l.setIntent("p2", intent(l, p, { moveX: 1, fire: true }));
  l.step();
  assert.equal(p.rung, 0);
  assert.equal(p.active, false);
  const l2 = new Lobby();
  l2.add("a", "A");
  l2.add("b", "B");
  l2.step();
  const c = l2.add("c", "C");
  for (let i = 0; i < COUNTDOWN; i++) l2.step();
  assert.equal(c.active, true);
  assert.equal(c.rung, 0);
});
