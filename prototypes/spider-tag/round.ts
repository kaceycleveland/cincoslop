import {
  crawl,
  floorPose,
  clonePose,
  normalizedIntent,
  sweptContact,
  type Pose,
  type Segment,
} from "./surface.ts";
export const TICKS = 30,
  COUNTDOWN = 3 * TICKS,
  DURATION = 60 * TICKS,
  RESULT = 4 * TICKS,
  GRACE = 15;
export type Phase = "practice" | "countdown" | "playing" | "result";
export type Role = "practice" | "runner" | "tagger" | "spectator";
export type Outcome = "taggers" | "runners" | "aborted" | null;
export type Player = {
  seat: number;
  serial: number;
  name: string;
  role: Role;
  pose: Pose;
  tags: number;
  wins: number;
  convertedAt: number;
  lockUntil: number;
  intent: [number, number];
  inputTick: number;
  personal: "win" | "loss" | null;
};
export type ViewPlayer = Omit<Player, "intent" | "inputTick" | "lockUntil">;
export type Frame = {
  tick: number;
  round: number;
  phase: Phase;
  remaining: number;
  outcome: Outcome;
  interrupted: boolean;
  players: ViewPlayer[];
  startingTagger: number | null;
};
export class Lobby {
  readonly players = new Map<string, Player>();
  tick = 0;
  round = 0;
  phase: Phase = "practice";
  elapsed = 0;
  outcome: Outcome = null;
  interrupted = false;
  startingTagger: number | null = null;
  private previousSeat = -1;
  private serial = 0;
  readonly maxPlayers: number;
  constructor(maxPlayers = 10) {
    this.maxPlayers = maxPlayers;
  }
  add(id: string, name: string): Player | undefined {
    if (this.players.has(id) || this.players.size >= this.maxPlayers) return;
    const seat = Array.from({ length: this.maxPlayers }, (_, i) => i).find(
      (i) => ![...this.players.values()].some((p) => p.seat === i),
    )!;
    const p: Player = {
      seat,
      serial: ++this.serial,
      name,
      role: this.phase === "practice" ? "practice" : "spectator",
      pose: floorPose(),
      tags: 0,
      wins: 0,
      convertedAt: -1,
      lockUntil: 0,
      intent: [0, 0],
      inputTick: this.tick,
      personal: null,
    };
    this.players.set(id, p);
    return p;
  }
  remove(id: string) {
    const interrupted = this.phase === "playing" || this.phase === "countdown";
    this.players.delete(id);
    if (!this.players.size) {
      this.practice();
      this.previousSeat = -1;
      return;
    }
    if (this.phase === "playing") {
      const active = this.active();
      if (
        !active.some((p) => p.role === "tagger") ||
        !active.some((p) => p.role === "runner")
      )
        this.finish("aborted");
    }
    if (this.players.size < 2 && this.phase !== "practice")
      this.practice(interrupted);
  }
  setIntent(id: string, x: number, z: number): boolean {
    const p = this.players.get(id);
    if (
      !p ||
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      Math.abs(x) > 1 ||
      Math.abs(z) > 1
    )
      return false;
    p.intent = normalizedIntent(x, z);
    p.inputTick = this.tick;
    return true;
  }
  private ordered() {
    return [...this.players.values()].sort((a, b) => a.seat - b.seat);
  }
  private active() {
    return this.ordered().filter(
      (p) => p.role === "tagger" || p.role === "runner",
    );
  }
  private neutral(p: Player) {
    p.intent = [0, 0];
    p.inputTick = this.tick;
  }
  private practice(interrupted = false) {
    this.phase = "practice";
    this.elapsed = 0;
    this.outcome = null;
    this.interrupted = interrupted;
    this.startingTagger = null;
    for (const p of this.players.values()) {
      p.role = "practice";
      p.pose = floorPose();
      p.tags = 0;
      p.convertedAt = -1;
      p.lockUntil = 0;
      p.personal = null;
      this.neutral(p);
    }
  }
  private chooseTagger() {
    const players = this.ordered();
    return (
      players.find((p) => p.seat > this.previousSeat)?.seat ??
      players[0]?.seat ??
      null
    );
  }
  private spawn() {
    const ps = this.ordered();
    for (const [i, p] of ps.entries()) {
      const a = (2 * Math.PI * i) / ps.length;
      p.pose = floorPose(4.95 * Math.sin(a), 4.95 * Math.cos(a));
      p.role = p.seat === this.startingTagger ? "tagger" : "runner";
      p.tags = 0;
      p.convertedAt = -1;
      p.lockUntil = 0;
      p.personal = null;
      this.neutral(p);
    }
  }
  private countdown() {
    this.phase = "countdown";
    this.elapsed = 0;
    this.outcome = null;
    this.interrupted = false;
    this.round++;
    this.startingTagger = this.chooseTagger();
    this.spawn();
  }
  private finish(outcome: Outcome) {
    this.phase = "result";
    this.elapsed = 0;
    this.outcome = outcome;
    for (const p of this.active()) {
      p.personal =
        outcome === "aborted"
          ? null
          : (outcome === "taggers" && p.role === "tagger") ||
              (outcome === "runners" && p.role === "runner")
            ? "win"
            : "loss";
      if (p.personal === "win") p.wins++;
      this.neutral(p);
    }
  }
  step() {
    this.tick++;
    const count = this.players.size;
    if (count < 2 && this.phase !== "practice") {
      this.practice(this.phase === "playing" || this.phase === "countdown");
      return;
    }
    if (count >= 2 && this.phase === "practice") {
      this.countdown();
      return;
    }
    if (this.phase === "countdown") {
      if (++this.elapsed >= COUNTDOWN) {
        if (!this.ordered().some((p) => p.seat === this.startingTagger))
          this.startingTagger = this.chooseTagger();
        this.previousSeat = this.startingTagger ?? -1;
        this.spawn();
        this.phase = "playing";
        this.elapsed = 0;
      }
      return;
    }
    if (this.phase === "result") {
      if (++this.elapsed >= RESULT) this.countdown();
      return;
    }
    const ps = this.phase === "practice" ? this.ordered() : this.active();
    if (!ps.length) return;
    if (this.phase === "playing" && this.elapsed >= DURATION) {
      this.finish("runners");
      return;
    }
    // Snapshot beginning-of-tick roles and paths; conversion effects apply once,
    // after all movement, never cascade within this tick.
    const taggers = ps.filter(
      (p) => p.role === "tagger" && p.lockUntil <= this.tick,
    );
    const runners = ps.filter((p) => p.role === "runner");
    const paths = new Map<number, Segment[]>();
    for (const p of ps) {
      if (this.tick - p.inputTick > 30) this.neutral(p);
      const moved = crawl(
        p.pose,
        ...p.intent,
        (p.role === "tagger" ? 5.5 : 5) / TICKS,
      );
      p.pose = moved.pose;
      paths.set(p.seat, moved.segments);
    }
    if (this.phase !== "playing") return;
    for (const r of runners) {
      const tagger = taggers.find((t) =>
        sweptContact(paths.get(t.seat)!, paths.get(r.seat)!),
      );
      if (tagger) {
        r.role = "tagger";
        r.convertedAt = this.tick;
        r.lockUntil = this.tick + GRACE;
        tagger.tags++;
      }
    }
    if (!ps.some((p) => p.role === "runner")) {
      this.finish("taggers");
      return;
    }
    if (++this.elapsed >= DURATION) this.finish("runners");
  }
  frame(): Frame {
    const duration =
      this.phase === "countdown"
        ? COUNTDOWN
        : this.phase === "playing"
          ? DURATION
          : this.phase === "result"
            ? RESULT
            : 0;
    return {
      tick: this.tick,
      round: this.round,
      phase: this.phase,
      remaining: Math.max(0, duration - this.elapsed),
      outcome: this.outcome,
      interrupted: this.interrupted,
      startingTagger: this.startingTagger,
      players: this.ordered().map(({ intent, inputTick, lockUntil, ...p }) => ({
        ...p,
        pose: clonePose(p.pose),
      })),
    };
  }
}
// Exact message shape: never allow extra identity, role or coordinate fields.
export function parseIntent(raw: string): [number, number] | undefined {
  try {
    const v = JSON.parse(raw);
    if (
      !v ||
      Array.isArray(v) ||
      typeof v !== "object" ||
      Object.keys(v).length !== 2 ||
      !Object.hasOwn(v, "x") ||
      !Object.hasOwn(v, "z") ||
      typeof v.x !== "number" ||
      typeof v.z !== "number" ||
      !Number.isFinite(v.x) ||
      !Number.isFinite(v.z) ||
      Math.abs(v.x) > 1 ||
      Math.abs(v.z) > 1
    )
      return;
    return normalizedIntent(v.x, v.z);
  } catch {
    return;
  }
}
