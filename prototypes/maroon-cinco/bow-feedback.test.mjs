import { test } from "node:test";
import assert from "node:assert/strict";
import { BAR } from "./band.ts";
import { bowFeedback } from "./bow-feedback.ts";
const start = 500,
  beat = (ms) => start + 24 * BAR + ms;
const frame = (pads, state = "live", bar = 24) => ({
  state,
  bar,
  start,
  bow: { bar: 24, pads },
});
test("Bow reveals only confirmed choices during beat four and at result", () => {
  for (let mask = 0; mask < 16; mask++) {
    const pads = Array.from({ length: 4 }, (_, r) =>
      mask & (1 << r) ? r : -1,
    );
    const f = frame(pads);
    for (const ms of [-1, 0, 1199, 1200, 1799, 2400])
      assert.equal(bowFeedback(f, beat(ms)), null);
    for (const ms of [1800, 2100, 2399]) {
      const feedback = bowFeedback(f, beat(ms));
      assert.deepEqual(
        feedback.accents,
        pads.map((p) => p >= 0),
      );
      const count = pads.filter((p) => p >= 0).length;
      assert.equal(
        feedback.title,
        count >= 2 ? "Together!" : count === 1 ? "Solo finish" : "Quiet finish",
      );
      assert.deepEqual(
        bowFeedback(frame(pads, "result"), beat(9000)),
        feedback,
      );
    }
    assert.equal(bowFeedback(frame(pads, "lobby"), beat(1800)), null);
    assert.equal(bowFeedback(frame(pads, "live", 23), beat(1800)), null);
  }
  assert.equal(
    bowFeedback({ ...frame([0, 1, -1, -1]), bow: null }, beat(2000)),
    null,
  );
  assert.equal(
    bowFeedback(
      { ...frame([0, 1, -1, -1]), bow: { bar: 23, pads: [0, 1, -1, -1] } },
      beat(2000),
    ),
    null,
  );
});
