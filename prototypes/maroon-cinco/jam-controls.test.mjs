import { test } from "node:test";
import assert from "node:assert/strict";
import { BAR } from "./band.ts";
import { jamControls, sameDecision } from "./jam-controls.ts";
const base = {
  state: "live",
  mode: 2,
  start: 500,
  take: 3,
  from: 0,
  previous: [{ slot: 1, pad: 0 }],
  draft: [],
  choice: "",
};
test("Jam distinguishes current writable bars and previous-bar decision", () => {
  for (let bar = 0; bar <= 24; bar++) {
    const f = { ...base, bar };
    for (const ms of [-1, 0, 1199, 1200, 2399]) {
      const x = jamControls(f, f.start + bar * BAR + ms);
      assert(x.active);
      assert.equal(x.prior, bar >= 2 && bar <= 23 ? bar - 1 : null);
      assert.equal(x.canDecide, bar >= 2 && bar <= 23 && ms >= 0 && ms < 1200);
      assert.equal(x.draftText.includes("draft"), bar === 0 || bar <= 22);
      if (x.prior !== null)
        assert(x.decisionText.startsWith("Bar " + (bar - 1) + " · 1 hit"));
    }
  }
  const locked = jamControls(
    { ...base, bar: 2, choice: "lock", draft: [{ slot: 2, pad: 1 }] },
    500 + 2 * BAR + 1200,
  );
  assert(locked.decisionText.includes("Lock (closed)"));
  assert(locked.draftText.includes("Bar 2 draft · 1 hit"));
  assert(!jamControls({ ...base, bar: 2, from: 3 }, 500 + 2 * BAR).canDecide);
  assert(
    !jamControls({ ...base, state: "result", bar: 24 }, 500 + 25 * BAR).active,
  );
  assert(!jamControls({ ...base, mode: 0, bar: 3 }, 500 + 3 * BAR).active);
});
test("pointer release from another bar or another take cannot select a decision", () => {
  for (let take = 1; take <= 3; take++)
    for (let bar = 0; bar <= 24; bar++) {
      const current = { take, bar };
      assert(sameDecision({ ...current }, current));
      assert(!sameDecision({ take, bar: bar - 1 }, current));
      assert(!sameDecision({ take: take - 1, bar }, current));
      assert(!sameDecision(undefined, current));
    }
});
