import { readFileSync } from "node:fs";
import type { Game } from "./shared.ts";
export const catalog: Game[] = JSON.parse(
  readFileSync("dist/catalog.json", "utf8"),
);
export function required(key: string) {
  const value = process.env[key];
  if (!value) throw Error("Missing " + key);
  return value;
}
export const findGame = (slug: string) => catalog.find((g) => g.slug === slug);
