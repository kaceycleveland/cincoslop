export const TICKS = 20,
  GAP = 2.2,
  EDGE = 5.4,
  CAR = 0.9,
  FINISH = 240;
export const gateAt = (index: number) => 40 * (index + 1);
export type Input = { turn: number; pedal: number };
export const idle = () => ({ turn: 0, pedal: 0 });
export const parked = () => ({ x: 0, z: 0, speed: 0, wheel: 0 });
export const clamp = (x: number, n: number) => Math.max(-n, Math.min(n, x));
export function drive(c: ReturnType<typeof parked>, input: Input) {
  const a = input.pedal === 1 ? 5 : input.pedal === -1 ? -9 : -2;
  c.speed = Math.min(14, Math.max(0, c.speed + a / TICKS));
  c.wheel += clamp(input.turn - c.wheel, 0.2);
  const d = c.speed / TICKS;
  c.z += d;
  c.x = clamp(c.x + d * 0.32 * c.wheel, EDGE - CAR);
}
export function clears(x: number, center: number) {
  return Math.abs(x - center) <= GAP - CAR + 1e-9;
}
