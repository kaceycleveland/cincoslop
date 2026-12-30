import { z } from "zod";
import { heroes, deck, origin } from "./rules.ts";
const point = z.strictObject({
  x: z.number().min(-1).max(1),
  z: z.number().min(-1).max(1),
});
const common = { epoch: z.int().nonnegative(), seq: z.int().nonnegative() };
const schema = z.discriminatedUnion("type", [
  z.strictObject({
    ...common,
    type: z.literal("select"),
    hero: z.enum(heroes),
  }),
  z.strictObject({ ...common, type: z.literal("ready"), value: z.boolean() }),
  z.strictObject({ ...common, type: z.literal("pick"), card: z.enum(deck) }),
  z.strictObject({ ...common, type: z.literal("lobby") }),
  z.strictObject({
    ...common,
    type: z.literal("input"),
    move: point,
    aim: point,
    basic: z.boolean(),
    press: z.enum(["q", "e", "dodge"]).nullable(),
  }),
]);
export type Action = z.infer<typeof schema>;
export type Input = Extract<Action, { type: "input" }>;
export const empty = (): Input => ({
  type: "input",
  seq: 0,
  epoch: 0,
  move: origin(),
  aim: origin(),
  basic: false,
  press: null,
});
export function parse(raw: string) {
  if (Buffer.byteLength(raw) > 512) return;
  try {
    return schema.safeParse(JSON.parse(raw)).data;
  } catch {
    return;
  }
}
export class Limits {
  inputs: number[] = [];
  menus: number[] = [];
  credit = 10;
  last = 0;
  accept(input: boolean, now: number) {
    const list = input ? this.inputs : this.menus;
    while (list.length && list[0] <= now - 1000) list.shift();
    this.credit = Math.min(10, this.credit + (now - this.last) * 0.03);
    this.last = now;
    if (list.length >= (input ? 30 : 5) || (input && this.credit < 1))
      return false;
    if (input) this.credit--;
    list.push(now);
    return true;
  }
}
