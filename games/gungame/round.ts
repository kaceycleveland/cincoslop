// Game-world units and abstract fictional gun parameters only.
export const TICKS = 30,
  COUNTDOWN = 90,
  DURATION = 240 * TICKS,
  RESULT = 120,
  RESPAWN = 30,
  GRACE = 30;
export const HALF_X = 12,
  HALF_Z = 10,
  RADIUS = 0.42,
  EYE = 1.55,
  MAX_HP = 100;
export const WALLS = [
  { x: -4, z: 0, w: 2.4, d: 5, h: 3.3 },
  { x: 4, z: 0, w: 2.4, d: 5, h: 3.3 },
  { x: 0, z: -5, w: 3, d: 1.5, h: 3.3 },
  { x: 0, z: 4, w: 2.6, d: 1.2, h: 3.3 },
] as const;
export const PADS = [
  [-5, 7],
  [5, 7],
  [-9, -7],
  [9, -7],
  [-9, 0],
  [9, 0],
  [-4, -8],
  [4, -8],
  [-9, 8],
  [9, 8],
] as const;
export const GUNS = [
  ["Warden", "Handgun", "line", 22, 0.065, 50, 10, 0xd8a462],
  ["Vesper", "Twinburst", "pair", 18, 0.085, 47, 8, 0x8dc0ca],
  ["Morrow", "Scattergun", "fan", 9, 0.19, 72, 15, 0xba8c6f],
  ["Lancer", "Longshot", "line", 24, 0.035, 80, 20, 0xc9d0ca],
  ["Rook", "Compact", "line", 15, 0.08, 34, 5, 0x9ab9a0],
  ["Comet", "Heavy", "line", 20, 0.055, 100, 26, 0xe19355],
  ["Ribbon", "Carbine", "fan", 14, 0.11, 48, 9, 0x8eb5d7],
  ["Flicker", "Repeater", "pair", 16, 0.08, 39, 6, 0xe0c374],
  ["Lantern", "Sweeper", "fan", 8, 0.23, 84, 16, 0xd5b0a0],
  ["Prism", "Precision", "line", 24, 0.038, 70, 14, 0x9ac5c3],
  ["Popper", "Shortgun", "fan", 7, 0.27, 100, 19, 0xe09377],
  ["Spark", "Rapid", "line", 13, 0.095, 27, 4, 0xa4bb8c],
  ["Beacon", "Marksman", "line", 23, 0.032, 100, 25, 0xe2c98b],
  ["Ripple", "Burst", "pair", 14, 0.12, 62, 10, 0x9ba6cd],
  ["Last Word", "Finisher", "fan", 3.6, 0.37, 100, 13, 0xffcc65],
] as const;
export type Phase = "practice" | "countdown" | "playing" | "result";
export type Intent = {
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  fire: boolean;
  round: number;
};
export type Player = {
  seat: number;
  serial: number;
  name: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  rung: number;
  active: boolean;
  alive: boolean;
  respawnAt: number;
  shieldUntil: number;
  readyAt: number;
  input: Intent;
  inputTick: number;
  wins: number;
};
export type ViewPlayer = Omit<
  Player,
  "input" | "inputTick" | "readyAt" | "respawnAt" | "shieldUntil"
> & { protected: boolean };
export type Event = {
  seq: number;
  kind: "shot" | "elimination" | "respawn";
  seat: number;
  serial: number;
  target?: number;
  x: number;
  z: number;
  endX?: number;
  endY?: number;
  endZ?: number;
  rung: number;
};
export type Frame = {
  tick: number;
  round: number;
  phase: Phase;
  remaining: number;
  winner: string;
  players: ViewPlayer[];
  events: Event[];
  target: { x: number; z: number; hp: number } | null;
};
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const neutral = (round: number, yaw = 0, pitch = 0): Intent => ({
  moveX: 0,
  moveZ: 0,
  yaw,
  pitch,
  fire: false,
  round,
});
export function parseIntent(raw: string): Intent | undefined {
  try {
    const q = JSON.parse(raw);
    if (
      !q ||
      typeof q !== "object" ||
      Array.isArray(q) ||
      Object.keys(q).sort().join(",") !== "fire,moveX,moveZ,pitch,round,yaw"
    )
      return;
    if (
      ![q.moveX, q.moveZ, q.pitch, q.yaw].every(Number.isFinite) ||
      Math.abs(q.moveX) > 1 ||
      Math.abs(q.moveZ) > 1 ||
      Math.abs(q.pitch) > 1.2 ||
      Math.abs(q.yaw) > Math.PI ||
      typeof q.fire !== "boolean" ||
      !Number.isSafeInteger(q.round) ||
      q.round < 0
    )
      return;
    const n = Math.max(1, Math.hypot(q.moveX, q.moveZ));
    return {
      moveX: q.moveX / n,
      moveZ: q.moveZ / n,
      yaw: q.yaw,
      pitch: q.pitch,
      fire: q.fire,
      round: q.round,
    };
  } catch {
    return;
  }
}
export function legal(x: number, z: number) {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= HALF_X - RADIUS &&
    Math.abs(z) <= HALF_Z - RADIUS &&
    !WALLS.some(
      (b) =>
        Math.abs(x - b.x) < b.w / 2 + RADIUS &&
        Math.abs(z - b.z) < b.d / 2 + RADIUS,
    )
  );
}
// Segment vs rectangular game obstacles, all gameplay walls are visible and full avatar height.
export function blocked(x: number, z: number, ex: number, ez: number) {
  const dx = ex - x,
    dz = ez - z;
  return WALLS.some((b) => {
    let lo = 0,
      hi = 1;
    for (const [p, d, min, max] of [
      [x, dx, b.x - b.w / 2, b.x + b.w / 2],
      [z, dz, b.z - b.d / 2, b.z + b.d / 2],
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (p < min || p > max) return false;
        continue;
      }
      const a = (min - p) / d,
        c = (max - p) / d;
      lo = Math.max(lo, Math.min(a, c));
      hi = Math.min(hi, Math.max(a, c));
      if (lo > hi) return false;
    }
    return hi >= 0 && lo < 1;
  });
}
export function direction(yaw: number, pitch: number) {
  return {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch),
  };
}
function aimAt(x: number, z: number, ex = 0, ez = 0) {
  return Math.atan2(ex - x, -(ez - z));
}
type Body = { x: number; z: number };
function targetDistance(p: Player, q: Body, gun: (typeof GUNS)[number]) {
  const d = direction(p.yaw, p.pitch),
    dx = q.x - p.x,
    dz = q.z - p.z,
    dy = 1.15 - EYE;
  const len = Math.hypot(dx, dy, dz);
  if (len > gun[3] || len < 0.01 || blocked(p.x, p.z, q.x, q.z))
    return Infinity;
  const forward = dx * d.x + dy * d.y + dz * d.z;
  if (forward <= 0) return Infinity;
  const perp = Math.sqrt(Math.max(0, len * len - forward * forward));
  if (gun[2] === "pair") {
    // Two offset visual lanes, still at most one game target per intent.
    const side = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
    const vertical = Math.sqrt(Math.max(0, perp * perp - side * side));
    return Math.hypot(
      Math.abs(side) - Math.min(0.34, forward * gun[4]),
      vertical,
    ) <= 0.76
      ? len
      : Infinity;
  }
  return perp <= 0.66 + forward * gun[4] ? len : Infinity;
}
export class Lobby {
  readonly players = new Map<string, Player>();
  phase: Phase = "practice";
  tick = 0;
  round = 0;
  elapsed = 0;
  winner = "";
  private serial = 0;
  private seq = 0;
  private events: Event[] = [];
  target = { x: 0, z: 7, hp: MAX_HP };
  readonly maxPlayers: number;
  constructor(maxPlayers = 10) {
    this.maxPlayers = maxPlayers;
  }
  add(id: string, name: string) {
    if (this.players.has(id) || this.players.size >= this.maxPlayers) return;
    const seat = Array.from({ length: this.maxPlayers }, (_, i) => i).find(
      (i) => ![...this.players.values()].some((p) => p.seat === i),
    )!;
    const p: Player = {
      seat,
      serial: ++this.serial,
      name: name.slice(0, 24) || "Player",
      x: 0,
      z: 7,
      yaw: 0,
      pitch: 0,
      hp: MAX_HP,
      rung: 0,
      active: false,
      alive: false,
      respawnAt: 0,
      shieldUntil: 0,
      readyAt: 0,
      input: neutral(this.round),
      inputTick: this.tick,
      wins: 0,
    };
    this.players.set(id, p);
    if (this.phase === "practice") {
      p.active = true;
      this.spawn(p, seat);
    }
    return p;
  }
  remove(id: string) {
    this.players.delete(id);
  }
  setIntent(id: string, q: Intent) {
    const p = this.players.get(id);
    if (!p || q.round !== this.round) return false;
    p.input = { ...q };
    p.inputTick = this.tick;
    return true;
  }
  clearIntent(id: string) {
    const p = this.players.get(id);
    if (p) p.input = neutral(this.round, p.yaw, p.pitch);
  }
  private emit(kind: Event["kind"], p: Player, extra: Partial<Event> = {}) {
    this.events.push({
      seq: ++this.seq,
      kind,
      seat: p.seat,
      serial: p.serial,
      x: p.x,
      z: p.z,
      rung: p.rung,
      ...extra,
    });
    if (this.events.length > 32) this.events.shift();
  }
  private spawn(p: Player, initial?: number) {
    const all = [...this.players.values()].filter(
      (q) => q !== p && q.active && q.alive,
    );
    const free = PADS.map((pad, i) => ({
      pad,
      i,
      dist: Math.min(
        100,
        ...all.map((q) => Math.hypot(pad[0] - q.x, pad[1] - q.z)),
      ),
    })).filter((q) => q.dist > 1.5 && legal(q.pad[0], q.pad[1]));
    if (!free.length) {
      p.alive = false;
      p.respawnAt = this.tick + 1;
      return;
    }
    const pad =
      free.find((q) => q.i === initial)?.pad ??
      free.sort((a, b) => b.dist - a.dist || a.i - b.i)[0].pad;
    p.x = pad[0];
    p.z = pad[1];
    p.yaw =
      initial === 0
        ? Math.PI / 2
        : initial === 1
          ? -Math.PI / 2
          : aimAt(p.x, p.z);
    p.pitch = 0;
    p.hp = MAX_HP;
    p.alive = true;
    p.readyAt = this.tick;
    p.respawnAt = 0;
    p.shieldUntil = this.tick + (initial === undefined ? GRACE : 0);
    p.input = neutral(this.round, p.yaw, p.pitch);
    p.inputTick = this.tick;
    this.emit("respawn", p);
  }
  private reset(phase: Phase) {
    this.phase = phase;
    this.elapsed = 0;
    this.winner = "";
    this.round++;
    this.target.hp = MAX_HP;
    this.events = [];
    const players = [...this.players.values()].sort((a, b) => a.seat - b.seat);
    for (const p of players) {
      p.active = phase === "practice" || phase === "countdown";
      p.alive = false;
      p.rung = 0;
      p.hp = MAX_HP;
      p.respawnAt = 0;
      p.shieldUntil = 0;
      p.readyAt = 0;
      p.input = neutral(this.round);
      p.inputTick = this.tick;
    }
    for (let i = 0; i < players.length; i++)
      if (players[i].active) this.spawn(players[i], i);
  }
  private finish(winner: string, winningSeats: number[] = []) {
    this.phase = "result";
    this.elapsed = 0;
    this.winner = winner;
    for (const p of this.players.values()) {
      if (winningSeats.includes(p.seat)) p.wins++;
      p.input = neutral(this.round, p.yaw, p.pitch);
    }
  }
  private move(p: Player) {
    const q = p.input;
    if (this.tick - p.inputTick > 30) {
      p.input = neutral(this.round, p.yaw, p.pitch);
      return;
    }
    p.yaw = q.yaw;
    p.pitch = q.pitch;
    const rate = 5.5 / TICKS;
    const dx = (Math.cos(p.yaw) * q.moveX + Math.sin(p.yaw) * q.moveZ) * rate,
      dz = (Math.sin(p.yaw) * q.moveX - Math.cos(p.yaw) * q.moveZ) * rate;
    const nx = clamp(p.x + dx, -HALF_X + RADIUS, HALF_X - RADIUS),
      nz = clamp(p.z + dz, -HALF_Z + RADIUS, HALF_Z - RADIUS);
    if (legal(nx, p.z)) p.x = nx;
    if (legal(p.x, nz)) p.z = nz;
  }
  step() {
    this.tick++;
    this.elapsed++;
    this.events = this.events.filter((e) => e.seq > this.seq - 24);
    if (!this.players.size) {
      if (this.phase !== "practice") this.reset("practice");
      return;
    }
    if (this.phase === "practice" && this.players.size >= 2) {
      this.reset("countdown");
      return;
    }
    if (this.phase === "countdown") {
      if (this.players.size < 2) {
        this.reset("practice");
        return;
      }
      // include new spectators before the playing boundary, all start at rung one
      if (this.elapsed >= COUNTDOWN) {
        for (const p of this.players.values())
          if (!p.active) {
            p.active = true;
            p.rung = 0;
            this.spawn(p, p.seat);
          }
        this.phase = "playing";
        this.elapsed = 0;
        for (const p of this.players.values()) {
          p.readyAt = this.tick;
          p.shieldUntil = 0;
          p.input = neutral(this.round, p.yaw, p.pitch);
        }
      }
      return;
    }
    if (this.phase === "result") {
      if (this.elapsed >= RESULT)
        this.reset(this.players.size >= 2 ? "countdown" : "practice");
      return;
    }
    const active = [...this.players.values()]
      .filter((p) => p.active)
      .sort((a, b) => a.seat - b.seat);
    if (this.phase === "playing" && active.length < 2) {
      this.finish("Round aborted · player left");
      return;
    }
    if (this.phase === "playing" && this.elapsed > DURATION) {
      const high = Math.max(...active.map((p) => p.rung));
      const winners = active.filter((p) => p.rung === high);
      this.finish(
        winners.length === 1
          ? winners[0].name + " wins on time"
          : "Draw · time expired",
        winners.length === 1 ? [winners[0].seat] : [],
      );
      return;
    }
    for (const p of active) {
      if (!p.alive && this.tick >= p.respawnAt) this.spawn(p);
      if (p.alive) this.move(p);
    }
    const alive = active.filter((p) => p.alive);
    const ordered = [...alive].sort(
      (a, b) =>
        ((a.seat - (this.tick % 10) + 10) % 10) -
        ((b.seat - (this.tick % 10) + 10) % 10),
    );
    // Capture eligible shots at start of tick. Cancel protection BEFORE targeting.
    const firing = ordered.filter(
      (p) =>
        p.input.fire &&
        this.tick - p.inputTick <= 30 &&
        this.tick >= p.readyAt &&
        p.rung < GUNS.length,
    );
    for (const p of firing) p.shieldUntil = 0;
    const impacts: { p: Player; q: Player; damage: number }[] = [];
    for (const p of firing) {
      const gun = GUNS[p.rung];
      p.readyAt = this.tick + gun[6];
      if (this.phase === "practice") {
        const hit = targetDistance(p, this.target, gun) !== Infinity;
        this.emit(
          "shot",
          p,
          hit ? { endX: this.target.x, endY: 1.15, endZ: this.target.z } : {},
        );
        if (hit) {
          this.target.hp -= gun[5];
          if (this.target.hp <= 0) {
            this.target.hp = MAX_HP;
            p.rung = (p.rung + 1) % GUNS.length;
            this.emit("elimination", p);
          }
        }
        continue;
      }
      const eligible = alive
        .filter((q) => q !== p && this.tick >= q.shieldUntil)
        .map((q) => ({ q, d: targetDistance(p, q, gun) }))
        .filter((a) => a.d !== Infinity)
        .sort((a, b) => a.d - b.d || a.q.seat - b.q.seat)[0];
      this.emit(
        "shot",
        p,
        eligible
          ? {
              target: eligible.q.seat,
              endX: eligible.q.x,
              endY: 1.15,
              endZ: eligible.q.z,
            }
          : {},
      );
      if (eligible) impacts.push({ p, q: eligible.q, damage: gun[5] });
    }
    const promoted = new Set<Player>();
    for (const { p, q, damage } of impacts) {
      if (!q.alive) continue;
      q.hp = Math.max(0, q.hp - damage);
      if (q.hp === 0) {
        q.alive = false;
        q.respawnAt = this.tick + RESPAWN;
        q.input = neutral(this.round, q.yaw, q.pitch);
        if (!promoted.has(p)) {
          p.rung++;
          promoted.add(p);
          this.emit("elimination", p, { target: q.seat });
        }
      }
    }
    const done = active.filter((p) => p.rung === GUNS.length);
    if (done.length)
      this.finish(
        done.length === 1
          ? done[0].name + " wins!"
          : "Draw · simultaneous finish",
        done.length === 1 ? [done[0].seat] : [],
      );
    else if (this.phase === "playing" && this.elapsed === DURATION) {
      const high = Math.max(...active.map((p) => p.rung));
      const w = active.filter((p) => p.rung === high);
      this.finish(
        w.length === 1 ? w[0].name + " wins on time" : "Draw · time expired",
        w.length === 1 ? [w[0].seat] : [],
      );
    }
  }
  frame(): Frame {
    const players = [...this.players.values()].map(
      ({ input, inputTick, readyAt, respawnAt, shieldUntil, ...p }) => ({
        ...p,
        protected: this.tick < shieldUntil,
      }),
    );
    return {
      tick: this.tick,
      round: this.round,
      phase: this.phase,
      remaining:
        Math.max(
          0,
          (this.phase === "playing"
            ? DURATION
            : this.phase === "countdown"
              ? COUNTDOWN
              : this.phase === "result"
                ? RESULT
                : 0) - this.elapsed,
        ) / TICKS,
      winner: this.winner,
      players,
      events: this.events.map((e) => ({ ...e })),
      target: this.phase === "practice" ? { ...this.target } : null,
    };
  }
}
