import { test } from "node:test";
import assert from "node:assert/strict";
import { Band, parse, targets, BAR } from "./band.ts";
import { Take, voice, notes } from "./sound.ts";

function session(count = 2, mode = 0, consent = true) {
  const band = new Band();
  let seq = 0;
  const send = (id, action, bar = 0, time = 0, value = 0) =>
    band.input(
      String(id),
      { seq: ++seq, take: band.take, action, bar, value },
      band.start + bar * BAR + time,
    );
  for (let i = 0; i < count; i++) assert(band.add(String(i), "p" + i, 0));
  send(0, "mode", 0, 0, mode);
  for (let i = 0; i < count; i++) {
    if (consent || i > 0) send(i, "consent", 0, 0, 1);
    send(i, "ready", 0, 0, 1);
  }
  const tick = (bar, time = 0) => band.step(band.start + bar * BAR + time);
  return { band, send, tick };
}
test("only a bounded numeric intent is accepted", () => {
  for (const v of [
    "null",
    "[]",
    "{}",
    '["pad",1,1,2,8]',
    '["score",1,1,2,1]',
    '["pad",1,0,0,0,1]',
    '["lock",1,1.5,2,1]',
    '["pad",1,1,25,0]',
    '["pad",-1,1,2,0]',
    '["pad",1,1,2,"4"]',
  ])
    assert.equal(parse(v), undefined);
  assert.equal(parse('["pad",4,1,1,0]').value, 0);
});
test("solo cannot start, duplicate or fifth through eleventh seats rejected", () => {
  const { band } = session(1);
  assert.equal(band.state, "lobby");
  assert.equal(band.add("0", "same", 0), false);
  for (let i = 1; i < 11; i++)
    assert.equal(band.add(String(i), "guest", 0), i < 4);
  assert.equal(band.seats.size, 4);
  assert.equal(band.frame("0", 0).seats[0].id, undefined);
});
test("authoritative cue, distinct-seat scoring, lock boundary and immutable answers", () => {
  const { band, send, tick } = session();
  send(1, "cue", 0, 100, 1);
  assert.equal(band.cue, 0);
  send(0, "cue", 0, 200, 1);
  send(0, "cue", 0, 1200, 0);
  tick(1);
  assert.equal(band.current.cue, 1);
  for (let i = 0; i < 8; i++)
    for (let r = 0; r < 2; r++) {
      if (targets(r, 1).includes(i)) {
        send(r, "pad", 2, i * 300, r);
        send(r, "pad", 2, i * 300 + 1, 3);
      }
    }
  send(0, "lock", 3, 50);
  send(1, "lock", 3, 60);
  assert.equal(band.score, 1);
  assert.deepEqual(band.current.parts[0], []);
  send(0, "clear", 3, 1200);
  tick(4);
  assert.deepEqual(
    band.current.parts[0].map((h) => h.pad),
    [0, 0],
  );
  assert.equal(band.leader, 1);
  send(0, "clear", 7, 200);
  tick(8);
  assert.equal(band.current.parts[0].length, 0);
  assert.equal(band.current.parts[1].length, 2);
  assert.equal(band.score, 1);
});
test("jam has two drafts, per-player offset, bounded slots, no score", () => {
  const { band, send, tick } = session(2, 2);
  for (let i = 0; i < 8; i++)
    for (let role = 0; role < 2; role++)
      send(role, "pad", 1, i * 300 + 45, role ? 5 : 0);
  send(0, "lock", 2, 30);
  send(1, "lock", 2, 70);
  send(0, "pad", 2, 200, 3);
  tick(3);
  assert.equal(band.current.parts[0].length, 8);
  assert.equal(band.current.parts[1][2].offset, 45);
  assert.equal(band.current.parts[0][2].offset, 0);
  assert.equal(band.current.cue, -1);
  assert.equal(band.previous[0][0].pad, 3);
  assert.ok(JSON.stringify(band.frame("0", 2000)).length < 4096);
  tick(24);
  assert.equal(band.score, 0);
});
test("rejoin before expiry cannot backfill, disconnect cancels and two-seat drop ends set", () => {
  const { band, send, tick } = session(3);
  assert(!band.add("new", "guest", 500));
  band.remove("1", band.start + 2 * BAR);
  assert(!band.recording);
  assert(band.add("1", "again", band.start + 2 * BAR + 100));
  send(1, "pad", 2, 300);
  assert.equal(band.drafts[1].length, 0);
  band.remove("1", band.start + 3 * BAR);
  tick(8);
  assert(!band.add("1", "late", band.start + 8 * BAR));
  band.remove("2", band.start + 8 * BAR);
  assert.equal(band.state, "lobby");
});
test("all must agree each time, withdrawal erases the local take", () => {
  assert(!session(2, 0, false).band.recording);
  const { band, send, tick } = session();
  const take = new Take();
  tick(1);
  take.update(band.frame("0", 0));
  assert.equal(take.bars.length, 1);
  send(1, "stop", 1, 1);
  take.update(band.frame("0", 0));
  assert.equal(take.bars.length, 0);
  assert.throws(() => take.render());
  tick(25);
  assert.equal(band.state, "result");
  for (const p of band.seats.values()) assert(!p.consent && !p.ready);
});
test("one accent per seat, silent seats, late choices, 60s end and 57.6s mono mix", () => {
  const { band, send, tick } = session(3);
  const take = new Take();
  for (let i = 1; i <= 24; i++) {
    tick(i);
    take.update(band.frame("0", 0));
  }
  send(0, "pad", 24, 100, 2);
  send(0, "pad", 24, 200, 3);
  send(1, "pad", 24, 1200, 1);
  assert.deepEqual(band.bow.pads, [2, -1, -1, -1]);
  tick(24, 2399);
  assert.equal(band.state, "live");
  tick(25);
  take.update(band.frame("0", 0));
  assert(take.confirmed);
  const data = new DataView(take.render());
  assert.equal(data.getUint32(24, true), 48000);
  assert.equal(data.byteLength, 44 + 2764800 * 2);
  assert.notEqual(data.getInt16(44 + (2736000 + 100) * 2, true), 0);
  assert.equal(band.score, 0);
});
test("four distinct finite voices and self-contained backing", () => {
  const waves = [0, 1, 2, 3].map((r) => voice(r, 0));
  for (const w of waves)
    assert(w.every((n) => Number.isFinite(n) && Math.abs(n) < 1));
  assert.equal(new Set(waves.map((w) => w[120])).size, 4);
  assert(notes({ bar: 1, parts: [], cue: 0 }).length > 0);
});
