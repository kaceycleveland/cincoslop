import { TICKS, FINISH, drive, gateAt, clears, idle, parked } from "./road.ts";
export { TICKS };
type Phase = "waiting" | "countdown" | "run" | "recovery" | "swap" | "results";
type Seat = {
  name: string;
  ready: boolean;
  connected: boolean;
  expires: number;
};
type Result = {
  name: string;
  ticks: number;
  gates: number;
  hits: number;
  finished: boolean;
};
const calls = ["left", "right", "now", "straight", "brake"] as const;
export type Call = (typeof calls)[number];
type Intent =
  | { epoch: number; type: "ready" | "ping" }
  | { epoch: number; type: "drive"; turn: number; pedal: number }
  | { epoch: number; type: "call"; code: Call };

export function parseIntent(raw: string): Intent | undefined {
  if (raw.length > 512) return;
  try {
    const m = JSON.parse(raw);
    if (
      !m ||
      typeof m !== "object" ||
      !Number.isSafeInteger(m.epoch) ||
      m.epoch < 0
    )
      return;
    const size = Object.keys(m).length;
    if (size === 2 && (m.type === "ready" || m.type === "ping")) return m;
    if (size === 3 && m.type === "call" && calls.includes(m.code)) return m;
    if (
      size === 4 &&
      m.type === "drive" &&
      [-1, 0, 1].includes(m.turn) &&
      [-1, 0, 1].includes(m.pedal)
    )
      return m;
  } catch {
    return;
  }
}

export const layouts: number[][] = [];
function enumerate(path: number[]) {
  if (path.length === 5) {
    if (path.some((v, i) => i > 0 && Math.abs(v - path[i - 1]) > 4))
      layouts.push(path);
    return;
  }
  for (const x of [-2.4, 0, 2.4])
    if (x !== (path.at(-1) ?? 0)) enumerate([...path, x]);
}
enumerate([]);

export class Lobby {
  players = new Map<string, Seat>();
  phase: Phase = "waiting";
  clock = 0;
  epoch = 0;
  delay = 0;
  resume = 0;
  elapsed = 0;
  driver = "";
  leg = 1;
  gates = 0;
  hits = 0;
  results: Result[] = [];
  car = parked();
  route: number[] = [];
  input = idle();
  until = 0;
  active = "";
  preview = "";
  callEnd = 0;
  stageEnd = 0;
  recent: number[] = [];
  private random: () => number;
  constructor(random = Math.random) {
    this.random = random;
  }

  add(id: string, name: string) {
    const prior = this.players.get(id);
    if (prior?.connected) return false;
    if (prior) {
      prior.connected = true;
      prior.expires = 0;
      if (
        !this.paused() &&
        this.phase !== "waiting" &&
        this.phase !== "results"
      )
        this.resume = 3 * TICKS;
      this.clear();
      return true;
    }
    if (this.players.size >= 2 || this.phase !== "waiting") return false;
    this.players.set(id, { name, connected: true, expires: 0, ready: false });
    if (!this.driver) this.driver = id;
    return true;
  }

  remove(id: string) {
    const p = this.players.get(id);
    if (!p?.connected) return;
    if (this.phase === "waiting" || this.phase === "results") {
      this.players.delete(id);
      this.reset();
      return;
    }
    p.connected = false;
    p.expires = this.clock + 15 * TICKS;
    this.clear();
  }

  paused() {
    return [...this.players.values()].some((p) => !p.connected);
  }
  other() {
    return [...this.players.keys()].find((k) => k !== this.driver)!;
  }
  clearIntent(id: string) {
    if (id === this.driver) this.input = idle();
  }
  clear() {
    this.epoch++;
    this.input = idle();
    this.preview = this.active = "";
    this.recent = [];
    this.until = 0;
  }
  reset() {
    this.phase = "waiting";
    this.driver = this.players.keys().next().value ?? "";
    this.results = [];
    this.route = [];
    this.leg = 1;
    this.hits = this.gates = this.delay = this.resume = this.elapsed = 0;
    this.car = parked();
    for (const p of this.players.values()) p.ready = false;
    this.clear();
  }
  start(second: boolean) {
    const pool = layouts.filter((r) => r !== this.route);
    this.route = pool[Math.floor(this.random() * pool.length)];
    this.car = parked();
    this.elapsed = this.gates = this.hits = 0;
    this.leg = second ? 2 : 1;
    if (second) this.driver = this.other();
    this.phase = second ? "swap" : "countdown";
    this.delay = (second ? 5 : 3) * TICKS;
    for (const p of this.players.values()) p.ready = false;
    this.clear();
  }
  finish(finished: boolean) {
    this.results.push({
      name: this.players.get(this.driver)!.name,
      ticks: this.elapsed,
      gates: this.gates,
      hits: this.hits,
      finished,
    });
    if (this.leg === 1) this.start(true);
    else {
      this.phase = "results";
      this.delay = 0;
      this.clear();
    }
  }

  setIntent(id: string, m: Intent) {
    const p = this.players.get(id);
    if (!p?.connected || this.paused() || this.resume || m.epoch !== this.epoch)
      return;
    if (
      m.type === "ready" &&
      (this.phase === "waiting" || this.phase === "results")
    ) {
      if (this.players.size !== 2) return;
      p.ready = true;
      if ([...this.players.values()].every((q) => q.ready)) {
        this.results = [];
        // The last driver starts the rematch.
        this.start(false);
      }
      return;
    }
    if (this.phase !== "run" && this.phase !== "waiting") return;
    if (m.type === "drive" && id === this.driver) {
      this.input = { turn: m.turn, pedal: m.pedal };
      this.until = this.clock + 5;
    }
    if (m.type !== "call" || id === this.driver || this.phase !== "run") return;
    this.recent = this.recent.filter((t) => this.clock - t < TICKS);
    if (this.recent.length >= 6) return;
    this.recent.push(this.clock);
    switch (m.code) {
      case "left":
      case "right":
        this.preview = m.code;
        this.stageEnd = this.clock + 80;
        return;
      case "now":
        if (!this.preview) return;
        this.active = this.preview;
        this.preview = "";
        break;
      case "straight":
        this.active = "straight";
        break;
      case "brake":
        this.preview = "";
        this.active = "brake";
        break;
    }
    this.callEnd = this.clock + 40;
  }

  step() {
    this.clock++;
    if (this.paused()) {
      if (
        [...this.players.values()].some(
          (p) => !p.connected && p.expires <= this.clock,
        )
      ) {
        for (const [id, p] of this.players)
          if (!p.connected) this.players.delete(id);
        this.reset();
      }
      return;
    }
    if (this.resume) {
      if (!--this.resume) this.clear();
      return;
    }
    if (this.clock >= this.callEnd) this.active = "";
    if (this.clock >= this.stageEnd) this.preview = "";
    if (this.clock > this.until) this.input = idle();
    if (this.phase === "waiting") {
      drive(this.car, this.input);
      this.car.x = this.car.z = 0;
      return;
    }
    if (this.phase === "results") return;
    if (this.phase === "swap" || this.phase === "countdown") {
      if (!--this.delay) {
        if (this.phase === "swap") {
          this.phase = "countdown";
          this.delay = 60;
        } else {
          this.phase = "run";
          this.clear();
        }
      }
      return;
    }
    this.elapsed++;
    if (this.phase === "recovery") {
      if (!--this.delay) {
        this.car = { ...parked(), z: gateAt(this.gates) - 22 };
        this.phase = "run";
        this.clear();
      }
    } else {
      const { x, z } = this.car;
      drive(this.car, this.input);
      const line = gateAt(this.gates);
      if (this.gates < 5 && this.car.z >= line) {
        const cross = x + ((this.car.x - x) * (line - z)) / (this.car.z - z);
        if (clears(cross, this.route[this.gates])) this.gates++;
        else {
          this.hits++;
          this.phase = "recovery";
          this.delay = TICKS;
          this.car = { ...parked(), x: cross, z: line };
          this.clear();
        }
      }
      if (this.car.z >= FINISH) {
        this.finish(true);
        return;
      }
    }
    if (this.elapsed >= 40 * TICKS) this.finish(false);
  }

  frame(id: string) {
    if (!this.players.get(id)?.connected) throw Error("No seat");
    const driving = id === this.driver;
    const away = [...this.players.values()].filter((p) => !p.connected);
    const phase = away.length ? "paused" : this.resume ? "resume" : this.phase;
    // Public fields are constructed explicitly. Never spread a car or an internal seat.
    return {
      phase,
      epoch: this.epoch,
      leg: this.leg,
      driving,
      delay: away.length
        ? Math.min(...away.map((p) => p.expires - this.clock))
        : this.resume || this.delay,
      left: 800 - this.elapsed,
      hits: this.hits,
      gates: this.gates,
      results: this.results.slice(),
      speed: this.car.speed,
      wheel: this.car.wheel,
      pedal: this.input.pedal,
      active: this.active,
      preview: this.preview,
      // A staged call has a server-clock deadline. Only the navigator needs
      // its countdown; the driver must keep following NOW.
      previewTicks:
        !driving && phase === "run" && this.preview
          ? Math.max(0, this.stageEnd - this.clock)
          : 0,
      seats: [...this.players].map(([key, p]) => ({
        me: key === id,
        name: p.name,
        ready: p.ready,
        driver: key === this.driver,
      })),
      road:
        !driving &&
        this.route.length &&
        this.phase !== "results" &&
        !away.length
          ? { x: this.car.x, z: this.car.z, gaps: this.route.slice() }
          : null,
    };
  }
}
export type Frame = ReturnType<Lobby["frame"]>;
