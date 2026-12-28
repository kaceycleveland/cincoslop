import { test } from "node:test";
import assert from "node:assert/strict";
import { Lobby, COUNTDOWN, DURATION, RESULT, GRACE } from "./round.ts";
import {
  crawl,
  floorPose,
  legalPose,
  surfaceDistance,
  sweptContact,
  FACES,
  NORMAL,
  LOW,
  HIGH,
  cross,
  adjacent,
} from "./surface.ts";

const advance = (lobby, count) => {
  for (let i = 0; i < count; i++) lobby.step();
};
const roster = (lobby) =>
  [...lobby.players.values()].sort((a, b) => a.seat - b.seat);
function start(count = 10) {
  const l = new Lobby();
  for (let i = 0; i < count; i++) assert.ok(l.add("p" + i, "Spider " + i));
  advance(l, 1 + COUNTDOWN);
  assert.equal(l.phase, "playing");
  return l;
}

test("Ten consecutive full 60-second virtual rounds rotate every seat and award only once at deadline", () => {
  const l = start(),
    seen = [];
  for (let round = 1; round <= 10; round++) {
    const ps = roster(l);
    assert.equal(l.round, round);
    seen.push(l.startingTagger);
    const tagger = ps.find((p) => p.role === "tagger");
    assert.equal(tagger.seat, round - 1);
    assert.ok(
      ps.every(
        (p) =>
          p.tags === 0 &&
          p.personal === null &&
          p.convertedAt === -1 &&
          p.lockUntil === 0,
      ),
    );
    const positions = ps.map((p) => structuredClone(p.pose));
    const before = ps.map((p) => p.wins);
    advance(l, DURATION - 1);
    assert.equal(l.phase, "playing");
    assert.equal(l.frame().remaining, 1);
    assert.deepEqual(
      ps.map((p) => p.pose),
      positions,
    );
    advance(l, 1);
    assert.equal(l.phase, "result");
    assert.equal(l.outcome, "runners");
    for (const [i, p] of ps.entries()) {
      assert.equal(p.personal, p === tagger ? "loss" : "win");
      assert.equal(p.wins, before[i] + Number(p !== tagger));
    }
    advance(l, RESULT - 1);
    assert.equal(l.phase, "result");
    assert.equal(l.frame().remaining, 1);
    assert.deepEqual(
      ps.map((p) => p.wins),
      before.map((w, i) => w + Number(ps[i] !== tagger)),
    );
    advance(l, 1 + COUNTDOWN);
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(roster(l).every((p) => p.wins === 9));
  assert.equal(l.startingTagger, 0);
});

test("Two simultaneous eligible taggers use ascending seat attribution once, even after reverse rejoin order", () => {
  const l = start(5);
  // Retire and rejoin seat 1, then begin a fresh round: map insertion order
  // differs from seat order. Both taggers contact runner 2 on the same tick.
  l.remove("p1");
  const joined = l.add("p1", "Rejoined");
  assert.equal(joined.seat, 1);
  advance(l, DURATION + RESULT + COUNTDOWN);
  const [a, b, c, d, e] = roster(l);
  assert.equal(b.role, "tagger");
  b.pose = floorPose(0, 0);
  a.pose = floorPose(0.7, 0);
  c.pose = floorPose(6, 3);
  d.pose = floorPose(-6, -3);
  e.pose = floorPose(-6, 3);
  l.step();
  assert.equal(a.role, "tagger");
  assert.equal(b.tags, 1);
  assert.equal(a.tags, 0);
  advance(l, GRACE);
  a.pose = floorPose(-0.4, 0);
  b.pose = floorPose(0.4, 0);
  c.pose = floorPose(0, 0);
  l.step();
  assert.equal(c.role, "tagger");
  assert.equal(a.tags, 1);
  assert.equal(b.tags, 1);
  assert.equal(c.tags, 0);
  assert.equal(l.phase, "playing");
  assert.equal(d.role, "runner");
  assert.equal(e.role, "runner");
});

test("Leaving during final result cannot award again; seat reuse resets identity, role, intent and counters", () => {
  const l = start(3);
  const [a, b, c] = roster(l);
  const oldSerial = b.serial;
  advance(l, DURATION);
  assert.equal(l.outcome, "runners");
  assert.equal(b.wins, 1);
  assert.equal(c.wins, 1);
  l.remove("p1");
  const next = l.add("p1", "New connection");
  assert.equal(next.seat, 1);
  assert.ok(next.serial > oldSerial);
  assert.equal(next.role, "spectator");
  assert.equal(next.wins, 0);
  assert.equal(next.personal, null);
  assert.ok(l.setIntent("p1", 1, -1));
  advance(l, RESULT - 1);
  assert.deepEqual(next.pose, floorPose());
  assert.equal(c.wins, 1);
  l.step();
  assert.equal(l.phase, "countdown");
  assert.deepEqual(next.intent, [0, 0]);
  assert.equal(next.tags, 0);
  advance(l, COUNTDOWN);
  assert.equal(l.phase, "playing");
  assert.equal(next.role, "tagger");
  assert.equal(a.personal, null);
  assert.equal(c.personal, null);
  assert.equal(c.wins, 1);
  const resetPoint = structuredClone(next.pose);
  advance(l, 30);
  assert.deepEqual(next.pose, resetPoint);
});

test("A departing last tagger with nine connected runners aborts without phantom scoring", () => {
  const l = start();
  const seat = l.startingTagger;
  l.remove("p" + seat);
  assert.equal(l.phase, "result");
  assert.equal(l.outcome, "aborted");
  assert.ok(
    roster(l).every((p) => p.personal === null && p.wins === 0 && p.tags === 0),
  );
  const replacement = l.add("p" + seat, "Rejoined");
  assert.equal(replacement.role, "spectator");
  advance(l, RESULT + COUNTDOWN);
  assert.equal(l.phase, "playing");
  assert.equal(l.players.size, 10);
  assert.equal(l.startingTagger, 1);
  assert.equal(roster(l).filter((p) => p.role === "runner").length, 9);
  assert.ok(
    roster(l).every((p) => p.personal === null && p.wins === 0 && p.tags === 0),
  );
});

test("Seeded edge-near trajectories stay legal and synchronous contact is symmetric", () => {
  let seed = 0x524f4f4d;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const pose = (face) => {
    const normal = NORMAL[face],
      fixed = normal.findIndex((v) => v);
    const position = LOW.map((v, i) =>
      i === fixed
        ? normal[i] > 0
          ? v
          : HIGH[i]
        : (rand() < 0.5 ? v : HIGH[i]) +
          (rand() < 0.5
            ? 0
            : (rand() < 0.5 ? 1 : -1) * Math.min(1e-8, (HIGH[i] - LOW[i]) / 2)),
    );
    for (let i = 0; i < 3; i++)
      position[i] = Math.max(LOW[i], Math.min(HIGH[i], position[i]));
    const forward = face === "floor" ? [0, 0, -1] : [0, 1, 0];
    return {
      face,
      position,
      right: cross(forward, normal),
      forward,
      heading: [...forward],
    };
  };
  for (let i = 0; i < 6000; i++) {
    const face = FACES[i % FACES.length],
      other = FACES[Math.floor(rand() * FACES.length)];
    const a = pose(face),
      b = pose(other);
    const move = (p) => crawl(p, rand() * 2 - 1, rand() * 2 - 1, 5.5 / 30);
    const am = move(a),
      bm = move(b);
    for (const m of [am, bm]) {
      assert.ok(legalPose(m.pose), JSON.stringify(m.pose));
      assert.ok(m.segments.length <= 9);
      assert.equal(m.segments[0].start, 0);
      assert.equal(m.segments.at(-1).end, 1);
      for (const [j, s] of m.segments.entries()) {
        assert.ok(s.end >= s.start);
        if (j) {
          assert.equal(s.start, m.segments[j - 1].end);
          assert.deepEqual(s.from, m.segments[j - 1].to);
        }
      }
    }
    assert.equal(
      sweptContact(am.segments, bm.segments),
      sweptContact(bm.segments, am.segments),
    );
    const ab = surfaceDistance(a, b),
      ba = surfaceDistance(b, a);
    assert.ok(ab === ba || Math.abs(ab - ba) < 1e-9);
    if (face !== other && !adjacent(face, other))
      assert.equal(surfaceDistance(a, b), Infinity);
  }
});
