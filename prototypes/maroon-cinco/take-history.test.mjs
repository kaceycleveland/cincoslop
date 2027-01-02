import { test } from "node:test";
import assert from "node:assert/strict";
import { Band, BAR } from "./band.ts";
import { Take } from "./sound.ts";

// Use the actual authority and serialized per-client frames (as on the socket).
function setup() {
  const band = new Band();
  let seq = 0;
  for (const id of ["A", "B"]) assert(band.add(id, id, 0));
  function send(id, action, bar = 0, ms = 0, value = 0) {
    band.input(
      id,
      { action, seq: ++seq, take: band.take, bar, value },
      band.start + bar * BAR + ms,
    );
  }
  function step(bar, ms = 0) {
    band.step(band.start + bar * BAR + ms);
  }
  function frame(id) {
    return JSON.parse(JSON.stringify(band.frame(id, 0)));
  }
  function begin() {
    send("A", "mode", 0, 0, 2);
    for (const id of ["A", "B"]) {
      send(id, "consent", 0, 0, 1);
      send(id, "ready", 0, 0, 1);
    }
    assert.equal(band.state, "live");
    assert.equal(band.recording, true);
  }
  begin();
  return { band, send, step, frame, begin };
}

function playGap({ send, step, frame }, complete, gap) {
  for (let bar = 1; bar <= 24; bar++) {
    step(bar);
    // Jam replacement drafted in bar 2, locked in bar 3, applied in bar 4.
    const a = frame("A");
    complete.update(a);
    complete.update(frame("A")); // repeated snapshots, not extra bars
    if (bar !== 4) {
      gap.update(frame("B"));
      gap.update(frame("B"));
    }
    if (bar === 2) send("A", "pad", 2, 300, 2);
    if (bar === 3) {
      send("A", "lock", 3, 100);
      step(3, 1200);
      // Pending mix is not the committed current bar.
      assert.equal(frame("A").next.bar, 4);
      complete.update(frame("A"));
      gap.update(frame("B"));
      assert.equal(complete.bars.length, 3);
      assert.equal(gap.bars.length, 3);
    }
    if (bar === 4) assert.equal(a.current.parts[0][0].pad, 2);
    if (bar === 5) {
      assert.equal(frame("B").current.bar, 5);
      assert.equal(gap.missing, true);
      assert.equal(gap.bars.length, 0);
    }
  }
}

test("one missing effective Jam bar permanently blocks only that client's take; duplicate snapshots count once", () => {
  const game = setup(),
    complete = new Take(),
    gap = new Take();
  playGap(game, complete, gap);
  const { band, step, frame } = game;
  assert.equal(complete.bars.length, 24);
  assert.deepEqual(
    complete.bars.map((m) => m.bar),
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
  assert.equal(complete.confirmed, false);
  assert.throws(() => complete.render(), /Incomplete take/);
  step(24, 1200);
  assert.deepEqual(band.bow.pads, [-1, -1, -1, -1]);
  complete.update(frame("A"));
  gap.update(frame("B"));
  assert.equal(complete.confirmed, false);
  step(25);
  complete.update(frame("A"));
  gap.update(frame("B"));
  assert.equal(complete.confirmed, true);
  assert.equal(gap.confirmed, false);
  assert.throws(() => gap.render(), /Incomplete take/);
  assert.equal(complete.render().byteLength, 44 + 2764800 * 2);
  // Even delivery of the previously omitted bar cannot recover this take.
  gap.update({ ...frame("B"), current: complete.bars[3] });
  assert.equal(gap.missing, true);
  assert.throws(() => gap.render(), /Incomplete take/);
});

test("full bar history alone cannot save without a confirmed final event; an all-rest event is valid", () => {
  const { step, frame } = setup();
  const complete = new Take(),
    noFinal = new Take(),
    wrongBar = new Take();
  for (let bar = 1; bar <= 24; bar++) {
    step(bar);
    for (const take of [complete, noFinal, wrongBar]) take.update(frame("A"));
  }
  step(25);
  const result = frame("A");
  assert.equal(result.state, "result");
  noFinal.update({ ...result, bow: null });
  wrongBar.update({ ...result, bow: { ...result.bow, bar: 23 } });
  complete.update(result);
  assert.equal(complete.confirmed, true);
  assert.equal(noFinal.bars.length, 24);
  assert.equal(wrongBar.bars.length, 24);
  assert.equal(noFinal.confirmed, false);
  assert.equal(wrongBar.confirmed, false);
  assert.throws(() => noFinal.render(), /Incomplete take/);
  assert.throws(() => wrongBar.render(), /Incomplete take/);
});

test("withdrawal after missing effective bar discards both clients' histories, with no export in result", () => {
  const game = setup(),
    complete = new Take(),
    gap = new Take();
  playGap(game, complete, gap);
  const { band, send, step, frame } = game;
  send("B", "stop", 24, 100);
  for (const [id, take] of [
    ["A", complete],
    ["B", gap],
  ]) {
    assert.equal(frame(id).recording, false);
    take.update(frame(id));
    assert.equal(take.bars.length, 0);
    assert.equal(take.bow, null);
    assert.equal(take.confirmed, false);
    assert.throws(() => take.render(), /Incomplete take/);
  }
  step(25);
  assert.equal(band.state, "result");
  for (const [id, take] of [
    ["A", complete],
    ["B", gap],
  ]) {
    take.update(frame(id));
    assert.throws(() => take.render(), /Incomplete take/);
  }
  game.begin();
  step(1);
  for (const [id, take] of [
    ["A", complete],
    ["B", gap],
  ]) {
    take.update(frame(id));
    assert.equal(take.id, band.take);
    assert.equal(take.missing, false);
    assert.equal(take.bars.length, 1);
    assert.equal(take.confirmed, false);
  }
});
