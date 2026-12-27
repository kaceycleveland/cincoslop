import { test } from "node:test";
import assert from "node:assert/strict";
import { sync } from "../scripts/handoff.mjs";
test("Handoff publishes one stage issue and links an eligible merged PR for verification", async () => {
  const issues = [],
    changes = [];
  const item = {
    id: 2,
    title: "Squish",
    brief: "Boop the goo.",
    stage: 0,
    version: 1,
  };
  const config = {
    allowed: ["agent"],
    queue: async (path, data) => (data ? changes.push(data) : [item]),
    github: async (path, data) => {
      if (path === "/issues")
        return issues.push({
          ...data,
          number: 1,
          user: { login: "github-actions[bot]" },
        });
      if (path.startsWith("/issues?")) return issues;
      return ["outsider", "agent"].map((login, i) => ({
        title: "[cinco #2 Planning] Squish",
        user: { login },
        base: { ref: "main" },
        number: i + 10,
        merged_at: "today",
      }));
    },
  };
  await sync(config);
  assert.equal(issues.length, 1);
  assert.deepEqual(changes, [
    { version: 1, pr: 11 },
    { version: 2, advance: true },
  ]);
});
