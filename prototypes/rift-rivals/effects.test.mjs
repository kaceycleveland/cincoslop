import assert from "node:assert/strict";
import test from "node:test";
import { effectStyle, effectDash } from "./effects.ts";

test("reduced effects lower overlay opacity and hatch density without removing cues", () => {
  const normal = effectStyle(false);
  const reduced = effectStyle(true);
  const alpha = (color) => parseInt(color.slice(-2), 16);
  for (const field of ["zoneFill", "poolFill", "castFill"]) {
    assert(alpha(reduced[field]) > 0);
    assert(alpha(reduced[field]) < alpha(normal[field]));
    assert.equal(reduced[field].slice(0, 7), normal[field].slice(0, 7));
  }
  assert.equal(reduced.hatchSpacing, 2 * normal.hatchSpacing);
  assert(alpha(reduced.hatchStroke) >= alpha(normal.hatchStroke));
  assert.equal(reduced.protectionFill, "transparent");
});

test("static cast, active, team and dodge strokes are distinct and isolated", () => {
  const kinds = ["team", "dodge", "cast", "active"];
  const patterns = kinds.map(effectDash);
  assert.equal(new Set(patterns.map(JSON.stringify)).size, kinds.length);
  assert.deepEqual(effectDash("active"), []);
  for (const pattern of patterns.slice(0, -1)) {
    assert.equal(pattern.length, 2);
    assert(pattern.every((n) => n > 0));
  }
  patterns[0][0] = 99;
  assert.deepEqual(effectDash("team"), [0.18, 0.11]);
});
