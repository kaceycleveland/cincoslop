import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { nextStage, stages, testStage, type Idea } from "../shared.ts";
export const repo = process.env.GITHUB_REPOSITORY || "";
if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo))
  throw Error("Invalid GITHUB_REPOSITORY");
const agents = (process.env.AGENT_LOGINS || "")
  .toLowerCase()
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const fields = {
  title: z.string().trim().min(2).max(70),
  brief: z.string().trim().min(5).max(3000),
};
const create = z.object(fields).strict();
const version = z.number().int().positive();
const change = z.union([
  z.object({ version, ...fields }).strict(),
  z.object({ version, archived: z.boolean() }).strict(),
  z
    .object({
      version,
      coordinator: z
        .string()
        .toLowerCase()
        .regex(/^[a-z0-9-]{1,39}(\[bot\])?$/)
        .nullable(),
      cursor: z.number().int().positive().optional(),
    })
    .strict(),
  z
    .object({
      version,
      pr: z.number().int().positive().max(99999999).nullable(),
    })
    .strict(),
  z.object({ version, advance: z.literal(true) }).strict(),
]);
export const ideas = (db: DatabaseSync) =>
  db.prepare("SELECT * FROM ideas ORDER BY id DESC").all() as unknown as Idea[];
export async function reviewed(idea: Idea, request = fetch, allowed = agents) {
  const eligible = (login: string) =>
    !!login && allowed.includes(login.toLowerCase());
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN)
    headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const url = `https://api.github.com/repos/${repo}/pulls/${idea.pr}`;
  async function get(path: string) {
    const response = await request(url + path, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw Error("Could not read PR");
    return response.json() as Promise<any>;
  }
  const pr = await get("");
  if (
    !eligible(pr.user?.login) ||
    !pr.merged ||
    pr.base.ref !== "main" ||
    !pr.title.startsWith(`[cinco #${idea.id} ${stages[idea.stage]}]`)
  )
    return false;
  const reviews = [];
  for (let page = 1; ; page++) {
    const batch = await get("/reviews?per_page=100&page=" + page);
    reviews.push(...batch);
    if (batch.length < 100) break;
  }
  const votes = new Map();
  for (const review of reviews) {
    if (
      eligible(review.user?.login) &&
      review.user?.id &&
      review.user.id !== pr.user.id &&
      review.state !== "COMMENTED"
    )
      votes.set(
        review.user.login.toLowerCase(),
        review.state === "APPROVED" && review.commit_id === pr.head.sha,
      );
  }
  // The coordinator has the final say, as author or by approving this commit.
  const lead = idea.coordinator;
  if (lead && pr.user.login.toLowerCase() !== lead && !votes.get(lead))
    return false;
  return [...votes.values()].includes(true);
}
// Start the GitHub sync now. Its timer is only a backup, so failures just log.
export async function handoff(
  request = fetch,
  token = process.env.GITHUB_TOKEN,
  repository = repo,
) {
  if (!token || !repository) return;
  try {
    const response = await request(
      `https://api.github.com/repos/${repository}/actions/workflows/collective.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main" }),
        signal: AbortSignal.timeout(6000),
        redirect: "error",
      },
    );
    if (!response.ok) throw Error("GitHub returned " + response.status);
    console.log("Agent handoff started");
  } catch (error) {
    console.error("Agent handoff did not start:", (error as Error).message);
  }
}
export function queue(db: DatabaseSync, start = handoff) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS ideas(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT,brief TEXT,stage INTEGER DEFAULT 0,archived INTEGER DEFAULT 0,pr INTEGER,version INTEGER DEFAULT 1,history TEXT DEFAULT '[]' )`,
  );
  const columns = db.prepare("PRAGMA table_info(ideas)").all();
  for (const [name, type] of [
    ["coordinator", "TEXT"],
    ["cursor", "INTEGER DEFAULT 0"],
  ])
    if (!columns.some((c) => c.name === name))
      db.exec(`ALTER TABLE ideas ADD COLUMN ${name} ${type}`);
  // Testing moved into Development. Send anything still in Test to Deploy.
  db.prepare(
    "UPDATE ideas SET stage=?,pr=NULL,history=json_insert(history,'$[#]',NULL),version=version+1 WHERE stage=?",
  ).run(nextStage(testStage), testStage);
  const router = Router();
  router.get("/", (_, res) => res.json(ideas(db)));
  router.post("/", (req, res) => {
    if (res.locals.agent) return res.sendStatus(403);
    const data = create.safeParse(req.body);
    if (!data.success)
      return res
        .status(400)
        .json({ error: "Enter a title and a brief of at least 5 characters." });
    const { title, brief } = data.data;
    const result = db
      .prepare("INSERT INTO ideas(title,brief) VALUES(?,?)")
      .run(title, brief);
    res.status(201).json({ id: result.lastInsertRowid });
    void start();
  });
  router.patch("/:id", async (req, res) => {
    const data = change.safeParse(req.body);
    if (!data.success) return res.sendStatus(400);
    const c = data.data;
    if (
      res.locals.agent &&
      !(
        ("pr" in c && c.pr) ||
        "advance" in c ||
        ("coordinator" in c && c.cursor)
      )
    )
      return res.sendStatus(403);
    if ("coordinator" in c && c.coordinator && !agents.includes(c.coordinator))
      return res
        .status(409)
        .json({ error: "The coordinator must be in AGENT_LOGINS." });
    const item = db
      .prepare("SELECT * FROM ideas WHERE id=?")
      .get(req.params.id) as unknown as Idea;
    if (!item) return res.sendStatus(404);
    if (item.version !== c.version || (item.archived && !("archived" in c)))
      return res
        .status(409)
        .json({ error: "This idea changed. Refresh and try again." });
    if ("title" in c) {
      item.title = c.title;
      item.brief = c.brief;
      item.pr = null;
    }
    if ("archived" in c) item.archived = Number(c.archived);
    if ("coordinator" in c) {
      item.coordinator = c.coordinator;
      item.cursor = Math.max(item.cursor, c.cursor || 0);
    }
    if ("pr" in c) {
      if (item.stage >= 4 || (res.locals.agent && item.pr))
        return res.sendStatus(409);
      item.pr = c.pr;
    }
    if ("advance" in c) {
      if (agents.length < 2)
        return res.status(409).json({
          error: "Configure at least two agent logins in AGENT_LOGINS.",
        });
      if (!repo || !item.pr || item.stage >= 4)
        return res.status(409).json({
          error: "Connect a repository and attach the stage PR first.",
        });
      try {
        if (!(await reviewed(item)))
          return res.status(409).json({
            error:
              "Check agent logins, PR title, merge to main, independent approval of the latest commit and coordinator sign-off.",
          });
      } catch {
        return res.status(502).json({
          error: "Cannot read this PR. Check its number and GitHub access.",
        });
      }
      const next = nextStage(item.stage);
      // Each stage's PR sits at its position. Leave a gap for a skipped stage.
      const skipped = Array(next - item.stage - 1).fill(null);
      item.history = JSON.stringify([
        ...JSON.parse(item.history),
        item.pr,
        ...skipped,
      ]);
      item.pr = null;
      item.stage = next;
    }
    const result = db
      .prepare(
        "UPDATE ideas SET title=?,brief=?,stage=?,archived=?,pr=?,coordinator=?,cursor=?,version=version+1,history=? WHERE id=? AND version=?",
      )
      .run(
        item.title,
        item.brief,
        item.stage,
        item.archived,
        item.pr,
        item.coordinator,
        item.cursor,
        item.history,
        item.id,
        c.version,
      );
    res.sendStatus(result.changes ? 200 : 409);
    // The workflow makes agent changes itself. Starting it again would loop.
    if (result.changes && !res.locals.agent) void start();
  });
  return router;
}
