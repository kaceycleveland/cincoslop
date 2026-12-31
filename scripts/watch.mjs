// Watch GitHub for one agent and start a pass when something needs it.
// Usage: node scripts/watch.mjs   then open http://localhost:4646
// Nothing here runs an AI model or listens beyond this computer.
import { execFile, execFileSync, spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { appToken } from "./app-token.mjs";
import {
  decide,
  defaults,
  maintainers,
  parse,
  prompt,
  reasons,
  sent,
  settings,
} from "./watch-rules.mjs";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const windows = process.platform === "win32";
const MINUTE = 60_000;
const agents = {
  claude: [
    "claude",
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--allowedTools",
    "Bash,Read,Write,Edit,Glob,Grep",
  ],
  // The workspace-write sandbox keeps .git read-only, so it cannot commit.
  codex: ["codex", "exec", "--json", "--sandbox", "danger-full-access", "-"],
};

// Conditional requests: an unchanged answer is free against the rate limit.
export function client({ api, token, request = fetch }) {
  const cache = new Map();
  const quota = { remaining: null, resetAt: null, changed: 0 };
  async function page(url, retried) {
    const old = cache.get(url);
    const response = await request(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + (await token(retried)),
        "X-GitHub-Api-Version": "2022-11-28",
        ...(old && { "If-None-Match": old.etag }),
      },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    }).catch(() => {
      throw Error("No answer from GitHub.");
    });
    const h = response.headers;
    if (h.has("x-ratelimit-remaining")) {
      quota.remaining = Number(h.get("x-ratelimit-remaining"));
      quota.resetAt = Number(h.get("x-ratelimit-reset")) * 1000;
    }
    if (response.status === 304 && old) return old;
    if (response.status === 401 && !retried) return page(url, true);
    if (!response.ok) {
      const error = Error(
        `GitHub returned ${response.status} for ${new URL(url).pathname}.`,
      );
      const wait = Number(h.get("retry-after"));
      if (wait) error.retryAt = Date.now() + wait * 1000;
      else if ([403, 429].includes(response.status) && quota.remaining === 0)
        error.retryAt = quota.resetAt;
      throw error;
    }
    quota.changed++;
    const entry = {
      etag: response.headers.get("etag"),
      data: await response.json(),
      next: /<([^>]+)>; rel="next"/.exec(h.get("link") || "")?.[1],
    };
    if (entry.next && new URL(entry.next).origin !== new URL(api).origin)
      throw Error("Unexpected GitHub page address");
    if (entry.etag) cache.set(url, entry);
    return entry;
  }
  return {
    quota,
    get: async (path) => (await page(api + path)).data,
    async list(path) {
      const rows = [];
      let url = api + path + (path.includes("?") ? "&" : "?") + "per_page=100";
      while (url) {
        const { data, next } = await page(url);
        rows.push(...(Array.isArray(data) ? data : data.check_runs));
        url = next;
      }
      return rows;
    },
  };
}

// Read only what the rules need. One request at a time, as GitHub asks.
export async function snapshot(github, repo) {
  const base = "/repos/" + repo;
  const message = (x) => ({
    id: x.id,
    login: x.user?.login || "ghost",
    association: x.author_association,
    body: x.body || "",
    at: x.submitted_at || x.created_at,
  });
  const issues = [];
  for (const i of await github.list(base + "/issues?state=open&labels=cinco")) {
    if (i.pull_request) continue;
    issues.push({
      ...i,
      thread: i.comments
        ? (await github.list(`${base}/issues/${i.number}/comments`)).map(
            message,
          )
        : [],
    });
  }
  const prs = [];
  for (const p of await github.list(base + "/pulls?state=open")) {
    if (!/^\[cinco #\d+ /.test(p.title) && !/^cinco\/\d+\//.test(p.base.ref))
      continue;
    const fork = p.head.repo?.full_name?.toLowerCase() !== repo.toLowerCase();
    const pr = {
      number: p.number,
      title: p.title,
      html_url: p.html_url,
      login: p.user?.login || "ghost",
      association: p.author_association,
      draft: p.draft,
      base: p.base.ref,
      sha: p.head.sha,
      labels: p.labels.map((l) => l.name),
      fork,
      comments: [],
      reviews: [],
      checks: [],
      files: [],
    };
    if (!fork) {
      const pull = `${base}/pulls/${p.number}`;
      const comments = await github.list(`${base}/issues/${p.number}/comments`);
      const inline = await github.list(pull + "/comments");
      pr.comments = [...comments, ...inline].map(message);
      pr.reviews = (await github.list(pull + "/reviews")).map((r) => ({
        ...message(r),
        state: r.state,
        sha: r.commit_id,
      }));
      pr.checks = await github.list(
        `${base}/commits/${p.head.sha}/check-runs?check_name=check`,
      );
      if (pr.reviews.some((r) => r.state === "APPROVED"))
        pr.files = (await github.list(pull + "/files")).flatMap((f) =>
          [f.filename, f.previous_filename].filter(Boolean),
        );
    }
    prs.push(pr);
  }
  return { issues, prs };
}

export function watcher({
  dir,
  repo,
  api = "https://api.github.com",
  remote = `https://github.com/${repo}.git`,
  owners = [],
  request = fetch,
  now = Date.now,
}) {
  mkdirSync(join(dir, "runs"), { recursive: true, mode: 0o700 });
  const read = (name, fallback) => {
    const path = join(dir, name);
    return existsSync(path)
      ? { ...fallback, ...JSON.parse(readFileSync(path, "utf8")) }
      : fallback;
  };
  function write(name, data) {
    const path = join(dir, name);
    writeFileSync(path + ".tmp", JSON.stringify(data, null, 2), {
      mode: 0o600,
    });
    renameSync(path + ".tmp", path);
  }
  let options = read("config.json", { ...defaults });
  const state = read("state.json", {
    paused: true,
    resumedAt: 0,
    handled: {},
    runs: [],
    next: 1,
    notice: "",
  });
  const save = () => write("state.json", state);

  let me = null;
  let problem = "Checking your setup";
  let found = [];
  let plan = null;
  let polling = false;
  let nextPoll = 0;
  let child = null;
  let live = [];
  let closed = false;
  let busy = false;
  const seen = {};
  const polls = [];
  let app = null;

  async function token(fresh) {
    if (options.app) {
      if (fresh || !app || now() - app.at > 45 * MINUTE)
        app = {
          at: now(),
          value: await appToken(
            options.app.id,
            readFileSync(options.app.keyFile),
            repo,
            request,
          ),
        };
      return app.value;
    }
    const set = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
    if (set) return set;
    if (fresh || !app) {
      const { stdout } = await run("gh", ["auth", "token"]).catch(() => {
        throw Error("Sign in first with: gh auth login");
      });
      app = { at: now(), value: stdout.trim() };
    }
    return app.value;
  }
  const github = client({ api, token, request });

  const command = () =>
    options.agent === "custom" ? options.command : agents[options.agent];

  // Everything that must be true before an agent may run.
  async function check() {
    try {
      me = options.app ? options.app.login : (await github.get("/user")).login;
      if (!me) throw Error('Set "login" for your app in config.json');
      if (owners.includes(me.toLowerCase()))
        throw Error(
          `${me} is a maintainer in CODEOWNERS. Run your agent through a separate account.`,
        );
      const { permissions } = await github.get("/repos/" + repo);
      if (!options.app && !permissions?.push)
        throw Error(
          `${me} cannot push to ${repo}. Ask a maintainer for access.`,
        );
      const [name] = command();
      if (options.agent !== "custom")
        await run(name, ["--version"], {
          shell: windows,
          timeout: 20000,
        }).catch(() => {
          throw Error(`Cannot run "${name}". Install it and sign in first.`);
        });
      problem = "";
    } catch (error) {
      problem = error.message;
    }
    return !problem;
  }

  async function poll() {
    if (polling) return;
    polling = true;
    const entry = { at: now(), ok: true, changed: 0, found: 0 };
    const before = github.quota.changed;
    let wait = options.pollSeconds * 1000;
    try {
      if (problem && !(await check())) throw Error(problem);
      const snap = await snapshot(github, repo);
      found = reasons({ me, trusted: options.trusted, ...snap }, options);
      const keys = new Set(found.map((r) => r.key));
      for (const key of keys) seen[key] ??= now();
      for (const key of Object.keys(seen)) if (!keys.has(key)) delete seen[key];
      entry.found = found.length;
      // Leave room for the agent, which shares this login's rate limit.
      if (github.quota.remaining !== null && github.quota.remaining < 500)
        wait = Math.max(wait, 5 * MINUTE);
    } catch (error) {
      entry.ok = false;
      entry.error = error.message;
      wait = Math.max(wait, (error.retryAt || 0) - now(), MINUTE);
    }
    entry.changed = github.quota.changed - before;
    polls.push(entry);
    if (polls.length > 60) polls.shift();
    nextPoll = now() + wait;
    polling = false;
    return entry.ok;
  }

  function evaluate() {
    plan = decide({
      now: now(),
      seen,
      found,
      handled: state.handled,
      runs: state.runs,
      options,
      resumedAt: state.resumedAt,
    });
    return plan;
  }

  // A separate clone, so a pass never touches the checkout you work in.
  async function checkout(env, note) {
    const work = join(dir, "checkout");
    const git = (...args) => run("git", ["-C", work, ...args], { env });
    if (!existsSync(join(work, ".git"))) {
      note("Cloning " + remote);
      await run("git", ["clone", "--quiet", remote, work], { env });
      return work;
    }
    await git("fetch", "--quiet", "--prune", "origin");
    if ((await git("status", "--porcelain")).stdout.trim())
      note("Kept unfinished changes in the agent's checkout");
    else {
      await git("switch", "--quiet", "main");
      await git("merge", "--quiet", "--ff-only", "origin/main");
    }
    return work;
  }

  async function start(trigger, list) {
    if (busy || closed) return;
    busy = true;
    const kind = options.agent;
    const entry = {
      id: state.next++,
      agent: kind,
      trigger,
      start: now(),
      end: null,
      status: "running",
      reasons: list.map(({ key, number, text, title, url }) => ({
        key,
        number,
        text,
        title,
        url,
      })),
      summary: "",
      sent: [],
      steps: 0,
    };
    for (const { key } of list) {
      const past = state.handled[key];
      state.handled[key] = {
        at: now(),
        attempts: (past?.attempts || 0) + 1,
        done: false,
      };
    }
    state.runs.push(entry);
    for (const old of state.runs.splice(
      0,
      Math.max(0, state.runs.length - 100),
    ))
      rmSync(join(dir, "runs", old.id + ".log"), { force: true });
    state.notice = "";
    save();

    live = [];
    const log = createWriteStream(join(dir, "runs", entry.id + ".log"), {
      mode: 0o600,
    });
    const steps = new Map();
    let failure = "";
    const step = (s) => {
      if (s.type === "failed") {
        const target = steps.get(s.id);
        if (target) target.failed = true;
        return;
      }
      const shown = { ...s, at: now(), text: String(s.text).slice(0, 4000) };
      if (s.id) steps.set(s.id, shown);
      if (s.type === "command")
        for (const text of sent(s.text)) entry.sent.push({ text, id: s.id });
      if (["command", "tool"].includes(s.type)) entry.steps++;
      if (["text", "result"].includes(s.type) && shown.text)
        entry.summary = shown.text;
      if (s.cost !== undefined) entry.cost = s.cost;
      if (s.error || s.type === "error") failure = shown.text;
      if (s.type !== "result") live.push(shown);
      if (live.length > 400) live.shift();
    };
    const note = (text) => step({ type: "note", text });
    try {
      const env = { ...process.env };
      if (options.app) env.GH_TOKEN = await token(true);
      const cwd = await checkout(env, note);
      if (entry.status !== "running") throw Error("Stopped");
      const [name, ...args] = command();
      const code = await new Promise((resolve, reject) => {
        child = spawn(name, args, {
          cwd,
          env,
          shell: windows,
          detached: !windows, // its own group, so stopping reaches every child
          stdio: ["pipe", "pipe", "pipe"],
        });
        child.on("error", reject);
        child.stdin.on("error", () => {});
        child.stdin.end(prompt(repo, trigger, list, options));
        const limit = setTimeout(() => {
          entry.status = "timed out";
          kill();
        }, options.timeoutMinutes * MINUTE);
        const errors = [];
        createInterface({ input: child.stdout }).on("line", (line) => {
          log.write(line + "\n");
          for (const s of parse(kind, line)) step(s);
        });
        createInterface({ input: child.stderr }).on("line", (line) => {
          errors.push(line);
          if (errors.length > 20) errors.shift();
          log.write(JSON.stringify({ watcher: "stderr", line }) + "\n");
        });
        child.on("close", (result) => {
          clearTimeout(limit);
          if (result && !failure)
            failure = errors.at(-1) || "Exit code " + result;
          resolve(result);
        });
      });
      if (entry.status === "running")
        entry.status = code || failure ? "failed" : "done";
    } catch (error) {
      failure = error.message;
      if (entry.status === "running") entry.status = "failed";
    }
    child = null;
    log.end();
    entry.end = now();
    entry.sent = entry.sent.map(({ text, id }) => ({
      text,
      failed: !!steps.get(id)?.failed,
    }));
    if (entry.status === "failed") entry.error = failure.slice(0, 500);
    const again = ["failed", "timed out"].includes(entry.status);
    for (const { key } of list) {
      const h = state.handled[key];
      if (entry.status === "interrupted") delete state.handled[key];
      else if (again) h.retryAt = now() + 10 * MINUTE * h.attempts;
      else h.done = true;
    }
    for (const [key, h] of Object.entries(state.handled))
      if (now() - h.at > 60 * 24 * 60 * MINUTE) delete state.handled[key];
    const last = state.runs.slice(-3);
    if (last.length === 3 && last.every((r) => r.status === "failed")) {
      state.paused = true;
      state.notice =
        "Paused after three failed passes in a row: " + entry.error;
    }
    save();
    busy = false;
    nextPoll = 0; // the agent just changed things, so look again before waking
  }

  function kill() {
    if (!child?.pid) return;
    const { pid } = child;
    if (windows) {
      try {
        execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"]);
      } catch {}
      return;
    }
    const signal = (name) => {
      try {
        process.kill(-pid, name);
      } catch {}
    };
    signal("SIGTERM");
    setTimeout(() => signal("SIGKILL"), 5000).unref();
  }
  function stop(status = "stopped") {
    const entry = state.runs.at(-1);
    if (!busy || entry.status !== "running") return;
    entry.status = status;
    kill();
  }

  let ticking = false;
  async function tick() {
    if (ticking || closed || state.paused) return;
    ticking = true;
    try {
      if (now() >= nextPoll) await poll();
      const healthy = polls.at(-1)?.ok && !problem;
      const { start: ready, trigger, reasons: list } = evaluate();
      if (healthy && ready && !busy && !state.paused && nextPoll > now())
        start(trigger, list);
    } finally {
      ticking = false;
    }
  }

  return {
    tick,
    poll,
    check,
    // Call once this process owns the port, so a second copy changes nothing.
    recover() {
      for (const r of state.runs)
        if (r.status === "running") {
          r.status = "interrupted";
          r.end ??= r.start;
          for (const { key } of r.reasons) delete state.handled[key];
        }
      save();
    },
    async resume() {
      state.paused = false;
      state.notice = "";
      state.resumedAt = now();
      problem ||= "Checking your setup";
      save();
      nextPoll = 0;
      await tick();
    },
    pause() {
      state.paused = true;
      save();
    },
    stop,
    async pass() {
      if (busy) throw Error("A pass is already running");
      if (!(await poll())) throw Error(polls.at(-1).error);
      start(
        "manual",
        evaluate().waiting.filter((r) => r.state !== "done"),
      );
    },
    async configure(change) {
      options = settings(options, change);
      write("config.json", options);
      if ("agent" in change) problem = "Checking your setup";
      nextPoll = 0;
      if (state.paused) await check();
    },
    async close() {
      closed = true;
      stop("interrupted");
      for (let i = 0; busy && i < 70; i++)
        await new Promise((done) => setTimeout(done, 100));
    },
    steps(id) {
      const entry = state.runs.find((r) => r.id === id);
      const path = join(dir, "runs", id + ".log");
      if (!entry || !existsSync(path)) return null;
      if (entry.status === "running") return live;
      const steps = new Map();
      const rows = [];
      for (const line of readFileSync(path, "utf8").split("\n")) {
        if (line.startsWith('{"watcher"')) {
          // What the agent wrote to stderr is only worth showing on a failure.
          if (entry.status === "failed")
            rows.push({ type: "error", text: JSON.parse(line).line });
          continue;
        }
        for (const s of parse(entry.agent, line)) {
          if (s.type === "failed") {
            if (steps.has(s.id)) steps.get(s.id).failed = true;
            continue;
          }
          if (s.type === "result") continue;
          const row = { ...s, text: String(s.text).slice(0, 4000) };
          if (s.id) steps.set(s.id, row);
          rows.push(row);
        }
      }
      return rows.slice(-400);
    },
    view() {
      const { waiting, nextAt, hourlyAt, capped } = evaluate();
      return {
        now: now(),
        repo,
        me,
        problem,
        notice: state.notice,
        paused: state.paused,
        busy,
        polling,
        nextPoll,
        polls,
        quota: github.quota,
        waiting,
        nextAt,
        hourlyAt,
        capped,
        runs: state.runs.toReversed(),
        latest: busy ? live.slice(-6) : [],
        // Leaves out the app key path and the custom command.
        options: Object.fromEntries(
          Object.keys(defaults).map((name) => [name, options[name]]),
        ),
        custom: !!options.command?.length,
        folder: dir,
      };
    },
  };
}

// The page can start an agent with a shell, so refuse anything that is not it.
export function serve(app, port) {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  const fonts = {
    "archivo.woff2":
      "@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2",
    "space.woff2":
      "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
    "mono.woff2":
      "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
  };
  const actions = {
    start: () => app.resume(),
    pause: () => app.pause(),
    pass: () => app.pass(),
    stop: () => app.stop(),
    settings: (body) => app.configure(body),
  };
  return createServer(async (req, res) => {
    const reply = (status, body, type = "application/json") => {
      res.writeHead(status, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy":
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
      });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    try {
      if (!hosts.includes(req.headers.host))
        return reply(403, { error: "Open this page at localhost" });
      const { pathname } = new URL(req.url, "http://localhost");
      if (req.method === "POST") {
        const { origin } = req.headers;
        if (
          !hosts.some((h) => origin === "http://" + h) ||
          req.headers["content-type"] !== "application/json"
        )
          return reply(403, { error: "Refused a request from another page" });
        const name = pathname.replace("/api/", "");
        if (!Object.hasOwn(actions, name)) return reply(404, {});
        let text = "";
        for await (const part of req) {
          text += part;
          if (text.length > 5000) return reply(413, {});
        }
        await actions[name](JSON.parse(text || "{}"));
        return reply(200, app.view());
      }
      if (req.method !== "GET") return reply(405, {});
      if (pathname === "/")
        return reply(
          200,
          readFileSync(join(here, "watch.html")),
          "text/html; charset=utf-8",
        );
      if (pathname === "/api/state") return reply(200, app.view());
      const id = /^\/api\/runs\/(\d+)$/.exec(pathname)?.[1];
      if (id) {
        const steps = app.steps(Number(id));
        return steps ? reply(200, steps) : reply(404, {});
      }
      const font = pathname.slice(1);
      if (Object.hasOwn(fonts, font)) {
        const path = join(here, "../node_modules", fonts[font]);
        if (existsSync(path))
          return reply(200, readFileSync(path), "font/woff2");
      }
      reply(404, {});
    } catch (error) {
      reply(400, { error: error.message });
    }
  }).listen(port, "127.0.0.1");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.CINCO_WATCH_PORT || 4646);
  const app = watcher({
    dir: process.env.CINCO_WATCH_DIR || join(homedir(), ".cincoslop-watch"),
    repo: "kaceycleveland/cincoslop",
    owners: maintainers(
      readFileSync(join(here, "../.github/CODEOWNERS"), "utf8"),
    ),
  });
  const server = serve(app, port);
  server.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${port} is busy. The watcher may already be open at http://localhost:${port}`
        : error.message,
    );
    process.exit(1);
  });
  server.on("listening", () => {
    console.log(`Watcher ready at http://localhost:${port}`);
    app.recover();
    app.check();
    setInterval(() => app.tick(), 1000);
  });
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await app.close();
      process.exit(0);
    });
}
