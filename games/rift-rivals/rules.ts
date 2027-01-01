export const kits = {
  Cairn: {
    hp: 125,
    basic: 12,
    range: 1.7,
    delay: 13,
    arc: 100,
    q: "Faultline",
    e: "Bulwark",
    qTime: 140,
    eTime: 200,
    tip: "Shove in a lane • Shield yourself",
  },
  Glint: {
    hp: 90,
    basic: 9,
    range: 7,
    delay: 16,
    arc: 0,
    q: "Prism Pool",
    e: "Flareburst",
    qTime: 180,
    eTime: 160,
    tip: "Place a burning pool • Fire a wide bolt",
  },
  Slip: {
    hp: 90,
    basic: 11,
    range: 1.5,
    delay: 10,
    arc: 90,
    q: "Flicker",
    e: "Mark",
    qTime: 160,
    eTime: 180,
    tip: "Dash through rivals • Empower one hit",
  },
  Lumen: {
    hp: 105,
    basic: 8,
    range: 5,
    delay: 14,
    arc: 0,
    q: "Beacon",
    e: "Shelter",
    qTime: 200,
    eTime: 240,
    tip: "Heal a friend or self • Shield nearby allies",
  },
} as const;
export type Hero = keyof typeof kits;
export const heroes = Object.keys(kits) as Hero[];
export const cards = {
  Spark: "+10% basic damage",
  Swiftstep: "+5% move speed",
  "Deep Roots": "+8 maximum HP",
  Afterglow: "+10% ability damage",
  "Quick Cast": "−8% ability cooldown",
  Aegis: "+5 shield after dodging",
};
export type Card = keyof typeof cards;
export const deck = Object.keys(cards) as Card[];
export const teams = ["Jade", "Rose"];
export const colors = ["#36e2b4", "#ff6397"];
export type Point = { x: number; z: number };
export const origin = () => ({ x: 0, z: 0 });
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export function direction(v: Point, limit = false) {
  const m = Math.hypot(v.x, v.z);
  return m
    ? {
        x: v.x / (limit ? Math.max(1, m) : m),
        z: v.z / (limit ? Math.max(1, m) : m),
      }
    : origin();
}
export const offset = (a: Point, d: Point, n: number) => ({
  x: a.x + d.x * n,
  z: a.z + d.z * n,
});
export const layouts = [
  [
    { x: 4, z: 2.5 },
    { x: -4, z: -2.5 },
  ],
  [
    { x: 4, z: -2.5 },
    { x: -4, z: 2.5 },
  ],
];
// The server's match seed chooses the starting diagonal, then rounds
// alternate. Each layout is 180-degree symmetric for either team.
export function layoutForRound(seed: number, round: number): 0 | 1 {
  return (seed ^ round) & 1 ? 1 : 0;
}
export function zone(t: number) {
  const f = Math.max(0, Math.min(1, (t - 400) / 500));
  return { x: 12 - 10 * f, z: 9 - 7 * f, damage: Math.round(40 + 60 * f) };
}
// Distance along a unit ray to the nearest expanded wall or edge.
export function travel(
  a: Point,
  d: Point,
  length: number,
  r: number,
  walls: Point[],
) {
  for (const axis of ["x", "z"] as const) {
    const v = d[axis];
    if (v)
      length = Math.min(
        length,
        ((axis === "x" ? 12 : 9) - r - Math.sign(v) * a[axis]) / Math.abs(v),
      );
  }
  for (const wall of walls) {
    let near = -Infinity,
      far = Infinity;
    for (const axis of ["x", "z"] as const) {
      const h = (axis === "x" ? 0.7 : 1.5) + r,
        u = wall[axis] - a[axis],
        v = d[axis];
      if (Math.abs(v) < 1e-9) {
        if (Math.abs(u) >= h - 1e-8) {
          far = -Infinity;
          break;
        }
        continue;
      }
      near = Math.max(near, u / v - h / Math.abs(v));
      far = Math.min(far, u / v + h / Math.abs(v));
    }
    if (far > Math.max(near, 1e-8)) length = Math.min(length, near);
  }
  return Math.max(0, length);
}
export function visible(a: Point, b: Point, walls: Point[]) {
  const n = distance(a, b);
  return (
    travel(a, direction({ x: b.x - a.x, z: b.z - a.z }), n, 0, walls) >=
    n - 1e-7
  );
}
export function slide(a: Point, d: Point, n: number, walls: Point[]) {
  for (const axis of ["x", "z"] as const) {
    const v = { ...origin(), [axis]: Math.sign(d[axis]) };
    const k = travel(a, v, n * Math.abs(d[axis]), 0.4, walls);
    a[axis] += v[axis] * k;
  }
}
// First point of contact along a swept path, including a hit at the origin.
export function hit(a: Point, d: Point, b: Point, r: number) {
  const x = b.x - a.x,
    z = b.z - a.z,
    along = x * d.x + z * d.z,
    h = r * r - (x * d.z - z * d.x) ** 2;
  if (h < 0 || along + Math.sqrt(h) < 0) return Infinity;
  return Math.max(0, along - Math.sqrt(h));
}
