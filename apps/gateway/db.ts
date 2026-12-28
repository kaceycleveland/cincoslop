import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { local } from "./servers.ts";

// Two gateways share this file while an update rolls out. Keep schema changes
// readable by the previous release.
mkdirSync("data", { recursive: true });
export const db = new DatabaseSync(
  local ? process.env.LOCAL_DB || "data/local.sqlite" : "data/cinco.sqlite",
);
db.exec("PRAGMA busy_timeout=3000");
db.exec("PRAGMA journal_mode=WAL");
db.exec(`CREATE TABLE IF NOT EXISTS maintenance (enabled INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, id TEXT, name TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS states (token TEXT PRIMARY KEY, slug TEXT, expires INTEGER);`);
