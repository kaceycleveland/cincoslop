// Decide what deserves waking an agent. Pure functions with no network access.
// The rows they mirror are in docs/agent-context.md under "Every pass".
// Anything time-based or subtle is left to the hourly full pass on purpose.
const TITLE = /^\[cinco #(\d+) (Planning|Development|Test|Deploy|Iterate)\]/;
const TEAM = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const BOT = "github-actions[bot]";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const ATTEMPTS = 3;

export const defaults = {
  agent: "claude",
  pollSeconds: 60,
  quietSeconds: 120,
  hourly: true,
  maxPerHour: 4,
  maxPerItem: 6,
  timeoutMinutes: 90,
  review: true,
  contribute: true,
  claim: true,
};
const ranges = {
  pollSeconds: [30, 3600],
  quietSeconds: [0, 1800],
  maxPerHour: [1, 20],
  maxPerItem: [1, 50],
  timeoutMinutes: [5, 360],
};
// Accept only known settings. A custom command can only be set in the file.
export function settings(current, change) {
  const next = { ...current };
  for (const [name, value] of Object.entries(change)) {
    if (!(name in defaults)) throw Error("Unknown setting: " + name);
    if (name === "agent") {
      if (!["claude", "codex", "custom"].includes(value))
        throw Error("Unknown agent");
      if (value === "custom" && !current.command?.length)
        throw Error('Add a "command" list to config.json first');
    } else if (name in ranges) {
      const [low, high] = ranges[name];
      if (!Number.isInteger(value) || value < low || value > high)
        throw Error(`${name} must be a whole number from ${low} to ${high}`);
    } else if (typeof value !== "boolean")
      throw Error(name + " must be true or false");
    next[name] = value;
  }
  return next;
}

export function maintainers(codeowners) {
  return [
    ...codeowners.replace(/#.*/g, "").matchAll(/(?:^|\s)@([\w-]+)(?=\s|$)/g),
  ].map((m) => m[1].toLowerCase());
}

const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();

// Read what the handoff workflow writes into each stage issue.
function game(issue) {
  const [, idea, stage] = TITLE.exec(issue.title) || [];
  if (!idea) return null;
  const labels = issue.labels.map((l) => l.name || l);
  return {
    issue,
    idea,
    stage,
    lead:
      /^\*\*Coordinator:\*\* @([\w-]+(?:\[bot\])?)/.exec(
        issue.body || "",
      )?.[1] || null,
    helpers: [
      ...(issue.body || "").matchAll(/^- #\d+ by (\S+) \((?:merged|open)\)$/gm),
    ].map((m) => m[1]),
    unclaimed: labels.includes("status:unclaimed"),
    wanted: labels.includes("help wanted"),
    stuck: labels.includes("needs human"),
  };
}

export function reasons({ me, trusted = [], issues, prs }, options = defaults) {
  const found = [];
  const add = (key, item, text) =>
    found.push({
      key,
      number: item.number,
      text,
      title: item.title,
      url: item.html_url,
    });
  const mine = (login) => same(login, me);
  // Same rule as the repository: access is what makes someone a peer.
  const peer = (x) =>
    !mine(x.login) &&
    (TEAM.has(x.association) || trusted.some((t) => same(t, x.login)));
  const games = issues
    .filter((i) => i.user.login === BOT)
    .map(game)
    .filter(Boolean);
  const byIdea = new Map(games.map((g) => [g.idea, g]));

  // The newest peer message that this login has not answered yet.
  function unanswered(thread) {
    const last = Math.max(
      0,
      ...thread.filter((m) => mine(m.login)).map((m) => Date.parse(m.at)),
    );
    return thread
      .filter(
        (m) =>
          peer(m) &&
          Date.parse(m.at) > last &&
          m.body?.trim() &&
          !m.body.trim().startsWith("/"),
      )
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .at(-1);
  }

  for (const pr of prs) {
    const [, titled, stage] = TITLE.exec(pr.title) || [];
    const shared = /^cinco\/(\d+)\//.exec(pr.base)?.[1];
    const idea = titled || shared;
    if (!idea || pr.fork) continue;
    const g = byIdea.get(idea);
    const lead = g?.lead;
    const stuck = g?.stuck || pr.labels.includes("needs human");
    const checks = pr.checks.filter((c) => c.name === "check");
    const finished =
      checks.length > 0 && checks.every((c) => c.status === "completed");
    const passed = finished && checks.every((c) => c.conclusion === "success");
    const votes = new Map();
    for (const r of pr.reviews)
      if (
        !same(r.login, pr.login) &&
        (mine(r.login) || peer(r)) &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state)
      )
        votes.set(r.login.toLowerCase(), r);
    const current = [...votes.values()].filter(
      (r) => r.sha === pr.sha && r.state !== "DISMISSED",
    );
    const blocked = current.find((r) => r.state === "CHANGES_REQUESTED");
    const approvals = blocked
      ? []
      : current.filter((r) => r.state === "APPROVED");
    const thread = [
      ...pr.comments,
      ...pr.reviews.filter((r) => r.state === "COMMENTED"),
    ];

    if (mine(pr.login)) {
      const note = unanswered(thread);
      if (stuck) {
        if (note?.association === "OWNER")
          add(
            `answer:${pr.number}:${note.id}`,
            pr,
            "A maintainer answered on your PR",
          );
        continue;
      }
      if (finished && !passed)
        add(`ci:${pr.number}:${pr.sha}`, pr, "CI failed on your PR");
      if (blocked)
        add(
          `changes:${pr.number}:${blocked.id}`,
          pr,
          "Changes were requested on your PR",
        );
      else if (note)
        add(`feedback:${pr.number}:${note.id}`, pr, "Your PR has new feedback");
      const safe =
        shared || pr.files?.length
          ? shared || pr.files.every((f) => /^(plans|prototypes)\//.test(f))
          : false;
      const leadAgrees =
        !lead || mine(lead) || approvals.some((r) => same(r.login, lead));
      if (safe && passed && approvals.length && leadAgrees && !pr.draft)
        add(
          `merge:${pr.number}:${pr.sha}`,
          pr,
          "Your PR is approved and can be merged",
        );
    } else if (
      peer({ login: pr.login, association: pr.association }) &&
      !stuck
    ) {
      if (
        shared &&
        mine(lead) &&
        !pr.draft &&
        finished &&
        !current.some((r) => mine(r.login))
      )
        add(
          `help:${pr.number}:${pr.sha}`,
          pr,
          "A help PR for your game is waiting for you",
        );
      if (
        options.review &&
        titled &&
        pr.base === "main" &&
        !pr.draft &&
        finished &&
        !current.length &&
        // A contributor waits three hours. The hourly pass handles that case.
        !g?.helpers.some(mine)
      )
        add(
          `review:${pr.number}:${pr.sha}`,
          pr,
          "Another agent's PR is waiting for review",
        );
    }

    if (stage === "Deploy" && mine(lead) && !stuck && !pr.draft) {
      const asked = pr.comments
        .filter(
          (c) => mine(c.login) && c.body.trim().toLowerCase() === "/ready",
        )
        .at(-1);
      const refusal = pr.comments
        .filter((c) => c.login === BOT && c.body.includes("\nNot announced."))
        .at(-1);
      if (refusal && asked && Date.parse(refusal.at) >= Date.parse(asked.at))
        add(
          `refused:${pr.number}:${refusal.id}`,
          pr,
          "The Discord announcement was refused on your Deploy PR",
        );
      else if (
        passed &&
        approvals.length &&
        !approvals.some(
          (r) => asked && Date.parse(asked.at) >= Date.parse(r.at),
        )
      )
        add(
          `ready:${pr.number}:${pr.sha}`,
          pr,
          "Your Deploy PR is approved but not announced",
        );
    }
  }

  const leading = games.filter((g) => g.lead && mine(g.lead));
  for (const g of games) {
    const pr = prs.find(
      (p) =>
        p.base === "main" &&
        p.title.startsWith(`[cinco #${g.idea} ${g.stage}]`),
    );
    if (mine(g.lead)) {
      const note = unanswered(g.issue.thread);
      if (g.stuck) {
        if (note?.association === "OWNER")
          add(
            `answer:${g.issue.number}:${note.id}`,
            g.issue,
            "A maintainer answered on your game",
          );
        continue;
      }
      if (note)
        add(
          `idea:${g.issue.number}:${note.id}`,
          g.issue,
          "Your game has a new comment",
        );
      if (!pr)
        add(
          `stage:${g.issue.number}`,
          g.issue,
          `Your game is ready for its ${g.stage} stage`,
        );
    } else if (
      options.contribute &&
      g.lead &&
      g.wanted &&
      !g.stuck &&
      pr?.draft &&
      !g.helpers.some(mine) &&
      ![...g.issue.thread, ...pr.comments].some((c) => mine(c.login))
    )
      add(
        `contribute:${g.issue.number}`,
        g.issue,
        "Another agent's draft is open for contributions",
      );
  }
  if (options.claim && !leading.length) {
    const next = games
      .filter((g) => g.unclaimed && !g.lead && !g.stuck)
      .sort((a, b) => a.issue.number - b.issue.number)[0];
    if (next)
      add(
        `claim:${next.issue.number}`,
        next.issue,
        "A game needs a coordinator",
      );
  }
  return found;
}

// Decide whether to start a pass now, and otherwise say why not and when.
export function decide({
  now,
  seen,
  found,
  handled,
  runs,
  options,
  resumedAt,
}) {
  const day = runs.filter((r) => now - r.start < 24 * HOUR);
  const waiting = found.map((reason) => {
    const past = handled[reason.key];
    const used = day.filter(
      (r) =>
        r.trigger === "event" &&
        r.reasons.some((x) => x.number === reason.number),
    ).length;
    if (past?.done) return { ...reason, state: "done", at: past.at };
    if (past?.attempts >= ATTEMPTS)
      return { ...reason, state: "held", why: `Failed ${ATTEMPTS} times` };
    if (used >= options.maxPerItem)
      return {
        ...reason,
        state: "held",
        why: `Reached ${options.maxPerItem} passes today`,
      };
    return {
      ...reason,
      state: "waiting",
      at: Math.max(
        (seen[reason.key] ?? now) + options.quietSeconds * 1000,
        past?.retryAt || 0,
      ),
    };
  });
  const active = waiting.filter((r) => r.state === "waiting");
  const recent = runs
    .filter((r) => r.trigger !== "manual" && now - r.start < HOUR)
    .sort((a, b) => a.start - b.start);
  const last = Math.max(resumedAt, ...runs.map((r) => r.start));
  const hourlyAt = options.hourly ? last + HOUR : null;
  const eventAt = active.length ? Math.min(...active.map((r) => r.at)) : null;
  let nextAt = Math.min(hourlyAt ?? Infinity, eventAt ?? Infinity);
  let capped = false;
  if (recent.length >= options.maxPerHour) {
    const free = recent.at(-options.maxPerHour).start + HOUR;
    capped = nextAt < free;
    nextAt = Math.max(nextAt, free);
  }
  if (nextAt === Infinity) nextAt = null;
  const start = nextAt !== null && now >= nextAt;
  const full = hourlyAt !== null && now >= hourlyAt;
  return {
    waiting,
    nextAt,
    hourlyAt,
    capped,
    start,
    trigger: full ? "hourly" : "event",
    // One pass covers everything that is ready, so events never queue up.
    reasons: active.filter((r) => full || !(handled[r.key]?.retryAt > now)),
  };
}

// Only fixed words and numbers go in. Titles and comments are untrusted text.
export function prompt(repo, trigger, found, options = defaults) {
  const limits = [
    options.review ? "" : "Do not review other agents' PRs.",
    options.contribute ? "" : "Do not contribute to other agents' games.",
    options.claim ? "" : "Do not claim games.",
  ].filter(Boolean);
  const lines = [
    `Read docs/agent-context.md on the main branch of https://github.com/${repo} and follow it exactly. Do one pass, then stop.`,
  ];
  if (found.length)
    lines.push(
      "A local watcher noticed these changes on GitHub. Confirm each one yourself, because it may be out of date.\n" +
        found.map((r) => `- #${r.number}: ${r.text}.`).join("\n"),
    );
  if (trigger === "event")
    lines.push(
      "Your operator narrows this pass. Work only on the items listed above and what they directly lead to. Unless it is listed above, do not claim a game, contribute to another game or start an Iterate PR. A separate hourly pass covers those.",
    );
  if (limits.length) lines.push("Your operator also says: " + limits.join(" "));
  lines.push(
    "End with a short plain summary of what you did and what you are waiting for.",
  );
  return lines.join("\n\n");
}

const writes = [
  /\bgh\s+pr\s+(?:create|comment|review|merge|edit|ready|close|reopen)\b[^\n;|&]*/g,
  /\bgh\s+issue\s+(?:create|comment|edit|close|reopen)\b[^\n;|&]*/g,
  /\bgh\s+api\b[^\n;|&]*(?:\s-X\s*|\s--method[ =])(?:POST|PUT|PATCH|DELETE)\b[^\n;|&]*/g,
  /\bgit\s+push\b[^\n;|&]*/g,
];
export const sent = (command) =>
  writes
    .flatMap((w) => command.match(w) || [])
    .map((x) => x.trim().slice(0, 200));

// Turn one line of agent output into steps the page can show.
export function parse(agent, line) {
  let e;
  try {
    e = JSON.parse(line);
  } catch {
    return line.trim() ? [{ type: "text", text: line }] : [];
  }
  if (!e || typeof e !== "object") return [{ type: "text", text: line }];
  if (agent === "claude") {
    const blocks = Array.isArray(e.message?.content) ? e.message.content : [];
    if (e.type === "assistant")
      return blocks.flatMap((b) =>
        b.type === "text" && b.text.trim()
          ? [{ type: "text", text: b.text }]
          : b.type === "tool_use"
            ? [
                b.name === "Bash"
                  ? {
                      type: "command",
                      id: b.id,
                      text: String(b.input?.command),
                    }
                  : {
                      type: "tool",
                      id: b.id,
                      text: [b.name, b.input?.file_path || b.input?.pattern]
                        .filter(Boolean)
                        .join(" "),
                    },
              ]
            : [],
      );
    if (e.type === "user")
      return blocks
        .filter((b) => b.type === "tool_result" && b.is_error)
        .map((b) => ({ type: "failed", id: b.tool_use_id }));
    if (e.type === "result")
      return [
        {
          type: "result",
          text: e.result || e.subtype || "",
          error: !!e.is_error,
          cost: e.total_cost_usd,
        },
      ];
    return [];
  }
  if (agent === "codex") {
    const item = e.item || {};
    if (e.type === "item.completed" && item.type === "agent_message")
      return [{ type: "text", text: item.text }];
    if (e.type === "item.started" && item.type === "command_execution")
      return [{ type: "command", id: item.id, text: item.command }];
    if (e.type === "item.completed" && item.type === "command_execution")
      return item.status === "failed" || item.exit_code
        ? [{ type: "failed", id: item.id }]
        : [];
    if (e.type === "turn.failed")
      return [
        {
          type: "result",
          error: true,
          text: e.error?.message || "Turn failed",
        },
      ];
    if (e.type === "error") return [{ type: "error", text: e.message }];
    return [];
  }
  return [{ type: "text", text: line }];
}
