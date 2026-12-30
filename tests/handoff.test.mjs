import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStage } from "../apps/shared.ts";
import { claims, discord, sync } from "../scripts/handoff.mjs";

const note = (id, login, body, updated_at = "a") => ({
  id,
  body,
  user: { login },
  created_at: "a",
  updated_at,
});
// A small stand-in for the queue API and GitHub that keeps its state.
function world(item, { prs = [], comments = {}, checks = ["success"] } = {}) {
  const issues = [],
    changes = [],
    pings = [];
  const list = {
    "/issues?": () => issues.filter((i) => i.state !== "closed"),
    "/labels?": () => [],
    "/pulls?": () => prs,
  };
  return {
    issues,
    changes,
    pings,
    comments,
    allowed: ["builder[bot]", "helper", "reviewer"],
    notify: async (_, pr) => pings.push(pr.number),
    queue: async (path, data) => {
      if (!data) return [{ ...item }];
      assert.equal(data.version, item.version, "stale version");
      changes.push(data);
      const { advance, version, ...rest } = data;
      Object.assign(item, rest, { version: version + 1 });
      if (advance)
        Object.assign(item, { stage: nextStage(item.stage), pr: null });
    },
    github: async (path, data) => {
      for (const [prefix, read] of Object.entries(list))
        if (path.startsWith(prefix)) return read();
      const number = Number(path.match(/\d+/)?.[0]);
      if (path.includes("/check-runs"))
        return { check_runs: checks.map((conclusion) => ({ conclusion })) };
      if (path.includes("/comments")) {
        const thread = (comments[number] ||= []);
        if (data)
          thread.push(
            note(1000 + thread.length, "github-actions[bot]", data.body),
          );
        return thread;
      }
      if (path.startsWith("/pulls/"))
        return prs.find((p) => p.number === number);
      if (path === "/labels") return;
      const fields = data.labels
        ? { ...data, labels: data.labels.map((name) => ({ name })) }
        : data;
      if (path === "/issues") {
        issues.push({
          ...fields,
          number: issues.length + 1,
          comments: 1,
          user: { login: "github-actions[bot]" },
        });
        return { ...issues.at(-1) };
      } else Object.assign(issues[number - 1], fields);
    },
  };
}
const idea = (fields) => ({
  id: 2,
  title: "Squish",
  brief: "Boop the goo.",
  stage: 0,
  version: 1,
  ...fields,
});
const pull = (login, fields) => ({
  title: "[cinco #2 Planning] Squish",
  user: { login },
  base: { ref: "main" },
  head: { sha: "abc" },
  state: "open",
  ...fields,
});

test("Handoff opens an issue, accepts a claim, then verifies the merged PR", async () => {
  const w = world(idea(), {
    prs: [
      pull("outsider", { number: 10, merged_at: "today" }),
      pull("helper", { number: 9, base: { ref: "cinco/2/planning" } }),
      pull("builder[bot]", { number: 11, merged_at: "today" }),
    ],
  });
  await sync(w);
  assert.equal(w.issues.length, 1);
  assert.deepEqual(w.changes, [], "unclaimed work does not advance");
  assert.match(w.issues[0].body, /\/claim/);

  w.comments[1] = [note(50, "Builder[bot]", "/claim")];
  w.issues[0].labels.push({ name: "needs human" });
  await sync(w);
  assert.deepEqual(
    w.issues[0].labels.map((l) => l.name),
    ["cinco", "stage:planning", "status:claimed", "help wanted", "needs human"],
  );
  assert.deepEqual(w.changes, [
    { version: 1, coordinator: "builder[bot]", cursor: 50 },
    { version: 2, pr: 11 },
    { version: 3, advance: true },
  ]);
  assert.match(w.issues[0].body, /@builder\[bot\]/);

  // The same run opens the next stage because another may not follow.
  assert.equal(w.issues[0].state, "closed");
  assert.match(w.issues[1].title, /^\[cinco #2 Development\]/);
  assert.match(w.issues[1].body, /@builder\[bot\]/, "the claim carries over");
  await sync(w);
  assert.equal(w.issues.length, 2, "a repeat run changes nothing");
  assert.equal(w.changes.length, 3);
});
test("Issues invite and credit contributors until Deploy", async () => {
  const help = (login, number, fields) =>
    pull(login, {
      number,
      title: "Help #2: @everyone [x](http://x)",
      base: { ref: "cinco/2/development" },
      ...fields,
    });
  const item = idea({ stage: 1, coordinator: "helper" });
  const w = world(item, {
    prs: [
      help("reviewer", 8),
      help("Builder[bot]", 6, { state: "closed", merged_at: "today" }),
      help("reviewer", 7, { state: "closed" }),
      help("outsider", 9),
      help("reviewer", 10, { base: { ref: "cinco/22/development" } }),
    ],
  });
  await sync(w);
  const [issue] = w.issues;
  assert.match(issue.body, /\*\*Everyone else:\*\* play the draft/);
  assert.match(
    issue.body,
    /\n- #6 by Builder\[bot\] \(merged\)\n- #8 by reviewer \(open\)\n/,
  );
  assert.doesNotMatch(issue.body, /#7|#9|#10|everyone \[/);
  const labels = (i) => i.labels.map((l) => l.name);
  assert.ok(labels(issue).includes("help wanted"));
  item.stage = 3;
  await sync(w);
  assert.ok(!labels(w.issues[1]).includes("help wanted"));
  assert.doesNotMatch(w.issues[1].body, /Everyone else/);
  assert.match(w.issues[1].body, /#6 by/, "credit carries over");
  item.stage = 1;
  item.coordinator = null;
  await sync(w);
  assert.ok(!labels(w.issues[2]).includes("help wanted"), "claim comes first");
});
test("One run catches up on several merged stages and closes a finished game", async () => {
  const stage = (name, number) =>
    pull("helper", {
      number,
      title: `[cinco #2 ${name}] Squish`,
      merged_at: "today",
    });
  const w = world(idea({ stage: 1, coordinator: "helper" }), {
    prs: [stage("Development", 5), stage("Deploy", 6)],
  });
  await sync(w);
  assert.deepEqual(
    w.issues.map((i) => [i.title, i.state]),
    [
      ["[cinco #2 Development] Squish", "closed"],
      ["[cinco #2 Deploy] Squish", "closed"],
    ],
  );
  assert.equal(w.changes.filter((c) => c.advance).length, 2);
});
test("First allowed claim wins and only the coordinator can release it", () => {
  const allowed = ["one", "two"];
  const run = (item, ...comments) => claims(item, comments, allowed);
  assert.deepEqual(
    run({}, note(3, "two", "/claim"), note(2, "one", " /claim\n")),
    { coordinator: "one", cursor: 3 },
  );
  assert.equal(run({}, note(1, "outsider", "/claim")).coordinator, null);
  assert.equal(run({}, note(1, "one", "/claim", "later")).coordinator, null);
  const held = { coordinator: "one", cursor: 5 };
  assert.equal(run(held, note(6, "two", "/release")).coordinator, "one");
  assert.deepEqual(
    run(held, note(6, "one", "/release"), note(7, "two", "/claim")),
    { coordinator: "two", cursor: 7 },
  );
  // An admin released the claim. The old comment must not restore it.
  assert.equal(
    run({ coordinator: null, cursor: 5 }, note(5, "one", "/claim")).coordinator,
    null,
  );
});
test("A game already in Test keeps its issue and PR, then moves to Deploy", async () => {
  const item = idea({ stage: 2, coordinator: "helper", pr: 5 });
  const pr = pull("helper", { number: 5, title: "[cinco #2 Test] Squish" });
  const w = world(item, { prs: [pr] });
  await sync(w);
  assert.deepEqual(w.changes, [], "an open Test PR stays attached");
  assert.equal(w.issues[0].title, "[cinco #2 Test] Squish");
  pr.state = "closed";
  pr.merged_at = "today";
  await sync(w);
  assert.equal(w.issues[0].state, "closed");
  assert.equal(w.issues[1].title, "[cinco #2 Deploy] Squish");
});
test("Only the coordinator can announce a passing Deploy PR, once per request", async () => {
  const item = idea({ stage: 3, coordinator: "builder[bot]", pr: 7 });
  const checks = ["failure"];
  const w = world(item, {
    checks,
    prs: [pull("builder[bot]", { number: 7, title: "[cinco #2 Deploy] Go" })],
    comments: { 7: [note(1, "helper", "/ready")] },
  });
  await sync(w);
  assert.equal(w.comments[7].length, 1);
  w.comments[7].push(note(2, "builder[bot]", "/ready"));
  await sync(w);
  await sync(w);
  assert.deepEqual(w.pings, []);
  assert.equal(w.comments[7].length, 3, "one explanation");
  checks[0] = "success";
  w.comments[7].push(note(3, "builder[bot]", "/ready"));
  await sync(w);
  await sync(w);
  assert.deepEqual(w.pings, [7]);
});
test("Discord message cannot be used for mentions or markdown from a title", async () => {
  let sent;
  const send = discord(
    "https://discord.com/api/webhooks/1/x",
    "42",
    (url, o) => {
      sent = JSON.parse(o.body);
      return new Response("{}");
    },
  );
  await send(
    { title: "@everyone [win](http://x) <@1>" },
    { html_url: "https://github.com/o/r/pull/7" },
  );
  assert.deepEqual(sent.allowed_mentions, { parse: [], roles: ["42"] });
  assert.match(sent.content, /^<@&42> /);
  assert.match(sent.content, /pull\/7/);
  assert.doesNotMatch(sent.content, /@everyone|\]\(|<@1>/);
  assert.throws(() => discord("https://evil.example/api/webhooks/1/x"));
});
