import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FACES,
  NORMAL,
  LOW,
  HIGH,
  adjacent,
  add,
  sub,
  scale,
  dot,
  cross,
  length,
  crawl,
  floorPose,
  legalPose,
  surfaceDistance,
  sweptContact,
} from "./surface.ts";
import {
  Lobby,
  COUNTDOWN,
  DURATION,
  RESULT,
  GRACE,
  parseIntent,
} from "./round.ts";
import { IntentCadence } from "./input.ts";
const eps = 1e-7,
  near = (a, b) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`),
  vec = (a, b) => a.forEach((v, i) => near(v, b[i]));
const axis = (n) => n.findIndex((x) => x !== 0),
  boundary = (f) =>
    NORMAL[f][axis(NORMAL[f])] > 0
      ? LOW[axis(NORMAL[f])]
      : HIGH[axis(NORMAL[f])];
function pose(face, position) {
  const forward = face === "floor" ? [0, 0, -1] : [0, 1, 0],
    right = cross(forward, NORMAL[face]);
  return { face, position, right, forward, heading: forward };
}
const move = (p, dir, d) =>
  crawl(p, dot(dir, p.right), -dot(dir, p.forward), d);
function seam(a, b, offset) {
  const p = [0, 3, 0];
  p[axis(NORMAL[a])] = boundary(a);
  p[axis(NORMAL[b])] = boundary(b);
  return pose(a, add(p, scale(NORMAL[b], offset)));
}
const staticPath = (p) => crawl(p, 0, 0, 0).segments;
test("Every directed floor/wall and wall/wall seam reverses exact tangent transport", () => {
  let count = 0;
  for (const a of FACES)
    for (const b of FACES)
      if (adjacent(a, b)) {
        count++;
        const original = seam(a, b, 0.1),
          dir = scale(NORMAL[b], -1);
        assert.ok(legalPose(original));
        const result = move(original, dir, 0.2);
        assert.equal(result.pose.face, b, a + "→" + b);
        assert.ok(legalPose(result.pose));
        near(
          result.segments.reduce((n, s) => n + length(sub(s.to, s.from)), 0),
          0.2,
        );
        vec(result.pose.heading, NORMAL[a]);
        const reverse = move(result.pose, scale(NORMAL[a], -1), 0.2);
        assert.equal(reverse.pose.face, a);
        vec(reverse.pose.position, original.position);
        vec(reverse.pose.right, original.right);
        vec(reverse.pose.forward, original.forward);
      }
  assert.equal(count, 16);
});
test("Wall circuit preserves basis, top stops, diagonal speed normalizes, vertex deterministic", () => {
  let p = pose("north", [0, 3, -5]),
    basis = [p.right, p.forward];
  for (let i = 0; i < 1000; i++) {
    p = crawl(p, -1, 0, 48).pose;
    assert.ok(legalPose(p));
    assert.equal(p.face, "north");
    vec(p.position, [0, 3, -5]);
    vec(p.right, basis[0]);
    vec(p.forward, basis[1]);
  }
  const up = crawl(p, 0, -1, 6).pose;
  assert.equal(up.face, "north");
  near(up.position[1], 6);
  assert.ok(legalPose(up));
  const slide = crawl(up, 1, -1, 1).pose;
  near(slide.position[1], 6);
  near(length(sub(slide.position, up.position)), Math.SQRT1_2);
  assert.ok(legalPose(slide));
  const diag = crawl(floorPose(), 1, -1, 1);
  near(length(diag.pose.position), 1);
  const corner = crawl(floorPose(6.95, -4.95), 1, -1, 0.2);
  assert.ok(legalPose(corner.pose));
  assert.deepEqual(crawl(floorPose(6.95, -4.95), 1, -1, 0.2), corner);
});
test("Surface contact is symmetric, swept and rejects shortcuts", () => {
  for (const a of FACES)
    for (const b of FACES)
      if (adjacent(a, b)) {
        const p = seam(a, b, 0.4),
          q = seam(b, a, 0.4);
        near(surfaceDistance(p, q), 0.8);
        near(surfaceDistance(q, p), 0.8);
        assert.ok(sweptContact(staticPath(p), staticPath(q)));
        assert.ok(sweptContact(staticPath(q), staticPath(p)));
        const far = seam(b, a, 0.6);
        assert.equal(sweptContact(staticPath(p), staticPath(far)), false);
      }
  const a = floorPose(-1, 0),
    b = floorPose(1, 0);
  assert.ok(
    sweptContact(crawl(a, 1, 0, 2).segments, crawl(b, -1, 0, 2).segments),
  );
  assert.equal(
    sweptContact(
      staticPath(pose("north", [0, 3, -5])),
      staticPath(pose("south", [0, 3, 5])),
      20,
    ),
    false,
  );
  const p = seam("floor", "north", 0.6),
    q = seam("north", "floor", 0.6);
  assert.ok(
    sweptContact(
      move(p, [0, 0, -1], 0.5).segments,
      move(q, [0, -1, 0], 0.5).segments,
    ),
  );
});
function start(n = 2) {
  const l = new Lobby();
  for (let i = 0; i < n; i++) assert.ok(l.add("id" + i, "name" + i));
  l.step();
  assert.equal(l.phase, "countdown");
  for (let i = 0; i < COUNTDOWN; i++) l.step();
  assert.equal(l.phase, "playing");
  return l;
}
const players = (l) => [...l.players.values()].sort((a, b) => a.seat - b.seat);
test("10 legal spaced spawns, seat limit, duplicate, strict inputs, immutable snapshot, solo expiry", () => {
  const l = start(10);
  assert.equal(l.add("eleven", "x"), undefined);
  assert.equal(l.add("id0", "x"), undefined);
  const ps = players(l);
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++)
      assert.ok(surfaceDistance(ps[i].pose, ps[j].pose) >= 3);
  assert.ok(ps.every((p) => legalPose(p.pose)));
  assert.equal(ps.filter((p) => p.role === "tagger").length, 1);
  const frame = l.frame();
  frame.players[0].pose.position[0] = 999;
  assert.notEqual(ps[0].pose.position[0], 999);
  assert.ok(!JSON.stringify(l.frame()).includes("id0"));
  for (const bad of [
    "{}",
    "null",
    "[]",
    '{"x":0,"z":0,"id":"forged"}',
    '{"x":1e999,"z":0}',
    '{"x":"1","z":0}',
    '{"x":2,"z":0}',
    "broken",
  ])
    assert.equal(parseIntent(bad), undefined);
  const intent = parseIntent('{"x":1,"z":1}');
  near(Math.hypot(...intent), 1);
  const solo = new Lobby();
  const p = solo.add("solo", "solo");
  solo.setIntent("solo", 1, 0);
  for (let i = 0; i < 32; i++) solo.step();
  const point = [...p.pose.position];
  for (let i = 0; i < 30; i++) solo.step();
  vec(p.pose.position, point);
  assert.equal(solo.phase, "practice");
});
test("Cascade lock, deadline order, attribution and personal results", () => {
  const l = start(4),
    [a, b, c, d] = players(l);
  a.pose = floorPose(0, 0);
  b.pose = floorPose(0.8, 0);
  c.pose = floorPose(1.5, 0);
  d.pose = floorPose(6, 2);
  l.step();
  assert.equal(b.role, "tagger");
  assert.equal(c.role, "runner");
  assert.equal(a.tags, 1);
  assert.equal(b.tags, 0);
  for (let i = 0; i < GRACE - 1; i++) l.step();
  assert.equal(c.role, "runner");
  l.step();
  assert.equal(c.role, "tagger");
  assert.equal(b.tags, 1);
  d.pose = floorPose(0.1, 0);
  l.elapsed = DURATION - 1;
  l.step();
  assert.equal(l.outcome, "taggers");
  assert.equal(l.phase, "result");
  assert.equal(a.tags, 2);
  assert.equal(b.tags, 1);
  assert.ok(players(l).every((p) => p.personal === "win"));
  const startSeat = l.startingTagger;
  for (let i = 0; i < RESULT + COUNTDOWN; i++) l.step();
  assert.equal(l.phase, "playing");
  assert.notEqual(l.startingTagger, startSeat);
  assert.equal(players(l).filter((p) => p.role === "tagger").length, 1);
  const timeout = start();
  timeout.elapsed = DURATION - 1;
  timeout.step();
  assert.equal(timeout.outcome, "runners");
  assert.equal(players(timeout)[1].personal, "win");
  const noLate = start();
  noLate.elapsed = DURATION;
  players(noLate)[1].pose = players(noLate)[0].pose;
  noLate.step();
  assert.equal(noLate.outcome, "runners");
});
test("Countdown join, active join spectator, reconnect, last runner/tagger leave abort", () => {
  const l = new Lobby();
  l.add("a", "a");
  l.add("b", "b");
  l.step();
  const c = l.add("c", "c");
  assert.equal(c.role, "spectator");
  for (let i = 0; i < COUNTDOWN; i++) l.step();
  assert.equal(c.role, "runner");
  const d = l.add("d", "d");
  assert.equal(d.role, "spectator");
  l.setIntent("d", 1, 1);
  l.step();
  vec(d.pose.position, [0, 0, 0]);
  l.remove("b");
  assert.equal(l.phase, "playing");
  l.remove("c");
  assert.equal(l.phase, "result");
  assert.equal(l.outcome, "aborted");
  assert.equal(players(l)[0].wins, 0);
  for (let i = 0; i < RESULT + COUNTDOWN; i++) l.step();
  assert.equal(l.phase, "playing");
  const tagger = [...l.players].find(([, p]) => p.role === "tagger")[0];
  l.remove(tagger);
  assert.equal(l.phase, "practice");
  assert.equal(l.frame().outcome, null);
  assert.equal(l.frame().interrupted, true);
  const rejoin = l.add(tagger, "back");
  assert.equal(rejoin.role, "practice");
  assert.equal(rejoin.wins, 0);
  for (const id of [...l.players.keys()]) l.remove(id);
  assert.equal(l.frame().interrupted, false);
  const newcomer = l.add("new", "new");
  assert.equal(newcomer.role, "practice");
  assert.equal(l.frame().interrupted, false);
});

test("Input cadence survives sustained pointer/keyboard and neutral-event pressure", () => {
  const limiter = new IntentCadence(),
    sent = [];
  for (let ms = 0; ms < 5000; ms++) {
    if ((ms % 8 === 0 || ms % 40 === 0 || ms % 17 === 0) && limiter.allow(ms))
      sent.push(ms);
  }
  for (const t of sent)
    assert.ok(sent.filter((v) => v >= t && v < t + 1000).length <= 30);
  assert.ok(sent.length >= 100);
});
