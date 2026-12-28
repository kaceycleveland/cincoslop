// All crawl positions are on one of five closed rectangles, in world units.
// Axes and basis vectors are exact cardinal directions; no integrated rotation.
export type Vec = [number, number, number];
export type Face = "floor" | "north" | "south" | "east" | "west";
export const FACES: Face[] = ["floor", "north", "south", "east", "west"];
export const LOW: Vec = [-7, 0, -5];
export const HIGH: Vec = [7, 6, 5];
export const NORMAL: Record<Face, Vec> = {
  floor: [0, 1, 0],
  north: [0, 0, 1],
  south: [0, 0, -1],
  east: [-1, 0, 0],
  west: [1, 0, 0],
};
const axis = (v: Vec) => v.findIndex((x) => x !== 0);
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: Vec, b: Vec): Vec => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec, b: Vec): Vec => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
export const length = (v: Vec) => Math.hypot(...v);
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const EPS = 1e-9;
export type Pose = {
  face: Face;
  position: Vec;
  right: Vec;
  forward: Vec;
  heading: Vec;
};
export type Segment = {
  face: Face;
  from: Vec;
  to: Vec;
  start: number;
  end: number;
};
export function floorPose(x = 0, z = 0): Pose {
  return {
    face: "floor",
    position: [x, 0, z],
    right: [1, 0, 0],
    forward: [0, 0, -1],
    heading: [0, 0, -1],
  };
}
export function clonePose(p: Pose): Pose {
  return {
    face: p.face,
    position: [...p.position],
    right: [...p.right],
    forward: [...p.forward],
    heading: [...p.heading],
  };
}
function boundary(face: Face): number {
  const n = NORMAL[face],
    i = axis(n);
  return n[i] > 0 ? LOW[i] : HIGH[i];
}
function neighbor(i: number, sign: number): Face | undefined {
  if (i === 0) return sign > 0 ? "east" : "west";
  if (i === 2) return sign > 0 ? "south" : "north";
  return sign < 0 ? "floor" : undefined;
}
function rotateAcross(v: Vec, from: Face, to: Face): Vec {
  const outgoing = scale(NORMAL[to], -1),
    amount = dot(v, outgoing);
  return add(sub(v, scale(outgoing, amount)), scale(NORMAL[from], amount));
}
export function renderPosition(p: Pose): Vec {
  return add(p.position, scale(NORMAL[p.face], 0.24));
}
export function legalPose(p: Pose): boolean {
  const n = NORMAL[p.face],
    i = axis(n);
  return (
    Math.abs(p.position[i] - boundary(p.face)) < EPS &&
    p.position.every(
      (v, j) => Number.isFinite(v) && v >= LOW[j] - EPS && v <= HIGH[j] + EPS,
    ) &&
    Math.abs(dot(p.right, n)) < EPS &&
    Math.abs(dot(p.forward, n)) < EPS &&
    Math.abs(dot(p.heading, n)) < EPS &&
    Math.abs(length(p.right) - 1) < EPS &&
    Math.abs(length(p.forward) - 1) < EPS &&
    Math.abs(length(p.heading) - 1) < EPS &&
    dot(cross(p.right, p.forward), n) > 1 - EPS
  );
}
// x/z are normalized screen-space intent; z positive = screen down.
export function normalizedIntent(x: number, z: number): [number, number] {
  const n = Math.max(1, Math.hypot(x, z));
  return [x / n, z / n];
}
export function crawl(
  pose: Pose,
  x: number,
  z: number,
  distance: number,
): { pose: Pose; segments: Segment[] } {
  const p = clonePose(pose),
    segments: Segment[] = [];
  [x, z] = normalizedIntent(x, z);
  let d = scale(add(scale(p.right, x), scale(p.forward, -z)), distance),
    t = 0;
  if (length(d) > EPS) p.heading = scale(d, 1 / length(d));
  const push = (to: Vec, end: number) => {
    segments.push({
      face: p.face,
      from: [...p.position],
      to: [...to],
      start: t,
      end,
    });
    p.position = to;
    t = end;
  };
  // A normal tick travels <0.2 units. At most 8 edge events also bounds
  // exact vertex ties and unusual deterministic test trajectories.
  for (let k = 0; k < 8 && length(d) > EPS; k++) {
    const fixed = axis(NORMAL[p.face]);
    let fraction = 1,
      edge = -1,
      edgeSign = 0;
    for (let i = 0; i < 3; i++) {
      if (i === fixed || Math.abs(d[i]) < EPS) continue;
      const sign = Math.sign(d[i]),
        target = sign > 0 ? HIGH[i] : LOW[i],
        f = Math.max(0, (target - p.position[i]) / d[i]);
      // Sort seam ties by world axis x,y,z, then by deterministic face.
      if (f <= 1 + EPS && (edge < 0 || f < fraction - EPS)) {
        fraction = Math.min(1, f);
        edge = i;
        edgeSign = sign;
      }
    }
    const end = add(p.position, scale(d, fraction));
    if (edge >= 0) end[edge] = edgeSign > 0 ? HIGH[edge] : LOW[edge];
    for (let i = 0; i < 3; i++)
      end[i] = Math.max(LOW[i], Math.min(HIGH[i], end[i]));
    push(end, t + (1 - t) * fraction);
    d = scale(d, 1 - fraction);
    if (edge < 0) break;
    const next = neighbor(edge, edgeSign);
    if (!next) {
      // Top edge: lose blocked motion only; allow tangent sliding.
      d[edge] = 0;
      const h = [...p.heading] as Vec;
      h[edge] = 0;
      if (length(h) > EPS) p.heading = scale(h, 1 / length(h));
      continue;
    }
    const from = p.face;
    p.face = next;
    p.right = rotateAcross(p.right, from, next);
    p.forward = rotateAcross(p.forward, from, next);
    p.heading = rotateAcross(p.heading, from, next);
    d = rotateAcross(d, from, next);
  }
  if (t < 1 || segments.length === 0) push([...p.position], 1);
  return { pose: p, segments };
}
export function adjacent(a: Face, b: Face): boolean {
  return a !== b && dot(NORMAL[a], NORMAL[b]) === 0;
}
// Unfold b across the shared seam into a's plane. Distances are symmetric.
// The crossing coordinate along the seam is a convex interpolation of two
// legal coordinates, so lies inside that edge; no blocker colliders in v1.
function unfolded(a: Face, b: Face, pos: Vec): Vec {
  if (a === b) return [...pos];
  const n = NORMAL[a],
    i = axis(n),
    j = axis(NORMAL[b]),
    dst = [...pos] as Vec;
  const away = Math.abs(pos[i] - boundary(a));
  dst[i] = boundary(a);
  dst[j] = boundary(b) - NORMAL[b][j] * away;
  return dst;
}
export function surfaceDistance(a: Pose, b: Pose): number {
  return a.face === b.face || adjacent(a.face, b.face)
    ? length(sub(a.position, unfolded(a.face, b.face, b.position)))
    : Infinity;
}
function at(s: Segment, t: number): Vec {
  return add(
    s.from,
    scale(
      sub(s.to, s.from),
      s.end - s.start > EPS ? (t - s.start) / (s.end - s.start) : 0,
    ),
  );
}
// Exact synchronous closest approach on each overlapping piece of tick path.
// Unlike a world-space radius this rejects opposite walls and corner shortcuts.
export function sweptContact(
  a: Segment[],
  b: Segment[],
  radius = 0.85,
): boolean {
  for (const u of a)
    for (const v of b) {
      if (u.face !== v.face && !adjacent(u.face, v.face)) continue;
      const lo = Math.max(u.start, v.start),
        hi = Math.min(u.end, v.end);
      if (hi < lo - EPS) continue;
      const r0 = sub(at(u, lo), unfolded(u.face, v.face, at(v, lo)));
      const r1 = sub(at(u, hi), unfolded(u.face, v.face, at(v, hi)));
      const d = sub(r1, r0),
        den = dot(d, d);
      const f = den > EPS ? Math.max(0, Math.min(1, -dot(r0, d) / den)) : 0;
      if (length(add(r0, scale(d, f))) <= radius + EPS) return true;
    }
  return false;
}
