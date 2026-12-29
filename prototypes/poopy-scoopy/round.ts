export const TICKS = 20,
  HALF_X = 8,
  HALF_Z = 5;
export const SQUAT = 24,
  FAKE_CUTOFF = 16,
  DEADLINE = 80,
  WINDUP = 16,
  COVER = 18,
  COOL = 48,
  FRESH = 10,
  RADIUS = 2;
export type Intent = { x: number; z: number; action: boolean };
export type Role = "dog" | "scooper" | "watch";
export type Phase = "waiting" | "countdown" | "play" | "reveal" | "result";
const neutral = (): Intent => ({ x: 0, z: 0, action: false });
const clamp = (n: number, limit: number) =>
  Math.max(-limit, Math.min(limit, n));
export function parseIntent(raw: string): Intent | undefined {
  if (Buffer.byteLength(raw, "utf8") > 512) return;
  try {
    const o = JSON.parse(raw);
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      Object.keys(o).length !== 3 ||
      !Object.hasOwn(o, "x") ||
      !Object.hasOwn(o, "z") ||
      !Object.hasOwn(o, "action") ||
      typeof o.action !== "boolean" ||
      !Number.isFinite(o.x) ||
      !Number.isFinite(o.z) ||
      Math.abs(o.x) > 1 ||
      Math.abs(o.z) > 1 ||
      Math.hypot(o.x, o.z) > 1.000001
    )
      return;
    return { x: o.x, z: o.z, action: o.action };
  } catch {
    return;
  }
}
export const whistlesFor = (n: number) => Math.ceil(6 / n) * n;
export type Circle = { x: number; z: number; start: number; caught: number };
export type Pile = { x: number; z: number; landed: number; owner: number };
export type Event = {
  x: number;
  z: number;
  text: string;
  until: number;
  seat: number;
  kind: "catch" | "escape" | "miss" | "fake";
};
export type Player = {
  id: string;
  name: string;
  nameAfterResult?: string;
  seat: number;
  serial: number;
  connected: boolean;
  role: Role;
  x: number;
  z: number;
  fx: number;
  fz: number;
  score: number;
  input: Intent;
  lastInput: number;
  armed: boolean;
  edges: boolean[];
  squat: number | null;
  locked: boolean;
  fake: boolean;
  done: boolean;
  circle: Circle | null;
  cooldown: number;
};
export type ViewPlayer = Pick<
  Player,
  | "name"
  | "seat"
  | "serial"
  | "connected"
  | "role"
  | "x"
  | "z"
  | "fx"
  | "fz"
  | "score"
  | "squat"
  | "done"
  | "circle"
  | "cooldown"
>;
export type Frame = {
  tick: number;
  phase: Phase;
  phaseAt: number;
  whistle: number;
  whistles: number;
  players: ViewPlayer[];
  piles: Pile[];
  events: Event[];
  status: string;
  winners: number[];
  own: { fake: boolean; armed: boolean } | null;
};
function player(
  id: string,
  name: string,
  seat: number,
  serial: number,
): Player {
  return {
    id,
    name,
    seat,
    serial,
    connected: true,
    role: "watch",
    x: 0,
    z: 0,
    fx: 0,
    fz: 1,
    score: 0,
    input: neutral(),
    lastInput: -100,
    armed: false,
    edges: [],
    squat: null,
    locked: false,
    fake: true,
    done: false,
    circle: null,
    cooldown: 0,
  };
}
export class Lobby {
  tick = 0;
  phase: Phase = "waiting";
  phaseAt = 0;
  whistle = 0;
  whistles = 0;
  players = new Map<string, Player>();
  roster: Player[] = [];
  piles: Pile[] = [];
  events: Event[] = [];
  winners: number[] = [];
  status = "Waiting for a friend";
  serial = 0;
  training: Player | null = null;
  trainingAt = 0;
  trainingCycle = 0;
  trainingFake = false;
  max: number;
  constructor(max = 10) {
    this.max = max;
  }
  add(id: string, name: string) {
    const prev = this.players.get(id);
    if (prev) {
      if (prev.connected) return;
      prev.connected = true;
      // Preserve the name on the completed board until the result window ends.
      if (this.phase === "result") prev.nameAfterResult = name;
      else prev.name = name;
      this.clearIntent(id);
      return prev;
    }
    if (this.players.size >= this.max) return;
    const used = new Set([...this.players.values()].map((p) => p.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const p = player(id, name, seat, ++this.serial);
    this.players.set(id, p);
    if (this.phase === "waiting" && this.connected().length >= 2)
      this.countdown();
    return p;
  }
  connected() {
    return [...this.players.values()].filter((p) => p.connected);
  }
  remove(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.clearIntent(id);
    if (
      (this.phase === "play" ||
        this.phase === "reveal" ||
        this.phase === "result") &&
      this.roster.includes(p)
    )
      // A completed match still owns its seats until the next countdown.
      // Otherwise a new spectator can inherit an old winning seat.
      p.connected = false;
    else this.players.delete(id);
    if (!this.connected().length) this.reset();
    else if (this.phase === "countdown" && this.connected().length < 2)
      this.waiting();
  }
  clearIntent(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.input = neutral();
    p.edges = [];
    p.armed = false;
    if (p.squat !== null) p.locked = true; // loss of input is not an intentional bluff
  }
  setIntent(id: string, input: Intent) {
    const p = this.players.get(id);
    if (!p?.connected) return;
    const old = p.input.action;
    p.lastInput = this.tick;
    if (!input.action && !p.armed) p.armed = true;
    else if (input.action !== old && p.armed && p.edges.length < 2)
      p.edges.push(input.action);
    p.input = { ...input };
  }
  reset() {
    this.players.clear();
    this.waiting();
  }
  clearRound(p: Player) {
    if (p.nameAfterResult !== undefined) {
      p.name = p.nameAfterResult;
      delete p.nameAfterResult;
    }
    p.role = "watch";
    p.score = 0;
    p.squat = null;
    p.circle = null;
    p.done = false;
    p.locked = false;
    p.fake = true;
    p.cooldown = 0;
    p.input = neutral();
    p.edges = [];
    p.armed = false;
  }
  waiting(msg = "Waiting for a friend") {
    for (const [id, p] of this.players) {
      if (!p.connected) this.players.delete(id);
      else this.clearRound(p);
    }
    this.phase = "waiting";
    this.phaseAt = this.tick;
    this.whistle = 0;
    this.whistles = 0;
    this.roster = [];
    this.piles = [];
    this.events = [];
    this.winners = [];
    this.status = msg;
    this.training = null;
  }
  countdown(msg = "Get ready") {
    this.waiting(msg);
    this.phase = "countdown";
    this.phaseAt = this.tick;
  }
  beginMatch() {
    const ps = this.connected().sort((a, b) => a.seat - b.seat);
    if (ps.length < 2) {
      this.waiting();
      return;
    }
    this.roster = ps;
    this.whistles = whistlesFor(ps.length);
    this.whistle = 0;
    for (let i = 0; i < ps.length; i++) {
      const angle = (2 * Math.PI * i) / ps.length;
      const p = ps[i];
      p.x = 4.8 * Math.cos(angle);
      p.z = 3.1 * Math.sin(angle);
      const len = Math.hypot(p.x, p.z);
      p.fx = -p.x / len;
      p.fz = -p.z / len;
      p.score = 0;
    }
    this.beginWhistle();
  }
  assignRoles() {
    const n = this.roster.length;
    for (let i = 0; i < n; i++) {
      const p = this.roster[(i + this.whistle) % n];
      p.role = i < Math.ceil(n / 2) ? "dog" : "scooper";
      p.done = false;
      p.squat = null;
      p.locked = false;
      p.fake = true;
      p.circle = null;
      p.cooldown = 0;
      p.input = neutral();
      p.edges = [];
      p.armed = false;
    }
  }
  beginWhistle() {
    this.assignRoles();
    this.piles = [];
    this.phase = "play";
    this.phaseAt = this.tick;
    this.status = "Go!";
  }
  missing() {
    return this.roster.some((p) => !p.connected);
  }
  voidMatch() {
    if (this.connected().length >= 2)
      this.countdown("Match void: a player left. New match soon.");
    else this.waiting("Match void: waiting for a friend");
  }
  finishWhistle() {
    if (this.missing()) {
      this.voidMatch();
      return;
    }
    if (this.whistle + 1 === this.whistles) {
      const top = Math.max(...this.roster.map((p) => p.score));
      this.winners = this.roster
        .filter((p) => p.score === top)
        .map((p) => p.seat);
      this.phase = "result";
      this.phaseAt = this.tick;
      this.status =
        this.winners.length > 1 ? "Shared first place!" : "Yard champion!";
      for (const p of this.roster) {
        p.circle = null;
        p.edges = [];
        p.squat = null;
        p.input = neutral();
        p.armed = false;
      }
    } else {
      this.whistle++;
      this.assignRoles();
      this.phase = "reveal";
      this.phaseAt = this.tick;
      this.status = "Swap roles!";
    }
  }
  event(p: Player, kind: Event["kind"], x: number, z: number, text: string) {
    this.events.push({ x, z, kind, text, seat: p.seat, until: this.tick + 24 });
    if (this.events.length > 20) this.events.shift();
  }
  move(p: Player, speed: number) {
    if (!p.connected || p.squat !== null) return;
    let { x, z } = p.input;
    const n = Math.hypot(x, z);
    if (n > 1) {
      x /= n;
      z /= n;
    }
    if (n > 0.01) {
      p.fx = x / Math.min(n, 1);
      p.fz = z / Math.min(n, 1);
    }
    p.x = clamp(p.x + (x * speed) / TICKS, HALF_X);
    p.z = clamp(p.z + (z * speed) / TICKS, HALF_Z);
  }
  dog(p: Player, elapsed: number) {
    const now = this.tick;
    if (p.done) {
      p.edges = [];
      this.move(p, 5);
      return;
    }
    if (elapsed >= DEADLINE) {
      p.locked = true;
      if (p.squat === null) p.squat = now;
    }
    for (const edge of p.edges) {
      if (edge && p.squat === null && elapsed < DEADLINE) {
        p.squat = now;
        p.locked = !p.fake;
      } else if (
        !edge &&
        p.squat !== null &&
        !p.locked &&
        p.fake &&
        now - p.squat < FAKE_CUTOFF &&
        elapsed < DEADLINE
      ) {
        p.fake = false;
        p.squat = null;
        const len = Math.hypot(p.input.x, p.input.z);
        if (len > 0.01) {
          p.fx = p.input.x / len;
          p.fz = p.input.z / len;
        }
        p.x = clamp(p.x + 3 * p.fx, HALF_X);
        p.z = clamp(p.z + 3 * p.fz, HALF_Z);
        this.event(p, "fake", p.x, p.z, "FAKE!");
      }
    }
    p.edges = [];
    if (p.squat !== null && now - p.squat >= FAKE_CUTOFF) p.locked = true;
    if (p.squat !== null && now - p.squat >= SQUAT) {
      p.squat = null;
      p.done = true;
      this.piles.push({ x: p.x, z: p.z, landed: now, owner: p.serial });
    }
    this.move(p, 5);
  }
  scoop(p: Player) {
    const now = this.tick;
    if (p.circle && now >= p.circle.start + WINDUP + COVER) {
      if (!p.circle.caught)
        this.event(p, "miss", p.circle.x, p.circle.z, "EMPTY BAG");
      p.circle = null;
    }
    if (p.connected && p.edges.includes(true) && now >= p.cooldown) {
      p.circle = { x: p.x, z: p.z, start: now, caught: 0 };
      p.cooldown = now + COOL;
    }
    p.edges = [];
    this.move(p, 5.5);
  }
  resolve(dogs: Player[], people: Player[], practice = false) {
    const now = this.tick;
    const order = this.roster.length
      ? this.roster.map(
          (_, i) => this.roster[(i + this.whistle) % this.roster.length].serial,
        )
      : people.map((p) => p.serial);
    this.piles = this.piles.filter((pile) => {
      if (now >= pile.landed + FRESH) {
        const dog = dogs.find((p) => p.serial === pile.owner)!;
        if (!practice) dog.score++;
        this.event(
          dog,
          "escape",
          pile.x,
          pile.z,
          practice ? "TOO LATE" : dog.name + " +1",
        );
        return false;
      }
      const qualified = people.filter(
        (p) =>
          p.connected &&
          p.circle &&
          now >= p.circle.start + WINDUP &&
          now < p.circle.start + WINDUP + COVER &&
          Math.hypot(p.circle.x - pile.x, p.circle.z - pile.z) <= RADIUS,
      );
      qualified.sort(
        (a, b) =>
          Math.hypot(a.circle!.x - pile.x, a.circle!.z - pile.z) -
            Math.hypot(b.circle!.x - pile.x, b.circle!.z - pile.z) ||
          order.indexOf(a.serial) - order.indexOf(b.serial),
      );
      if (qualified.length) {
        const p = qualified[0];
        if (!practice) p.score++;
        p.circle!.caught++;
        this.event(
          p,
          "catch",
          pile.x,
          pile.z,
          practice ? "GOOD SCOOP!" : p.name + " +1",
        );
        return false;
      }
      return true;
    });
  }
  practice() {
    const p = this.connected()[0];
    if (!p) return;
    if (!this.training) {
      this.training = player("training", "Training pup", 10, -1);
      this.training.role = "dog";
      this.training.x = 0;
      this.training.z = 0;
      p.role = "scooper";
      p.x = 0;
      p.z = 2.2;
      p.armed = false;
      this.trainingAt = this.tick;
      this.trainingCycle = 0;
    }
    const d = this.training,
      elapsed = this.tick - this.trainingAt;
    if (elapsed === 12) {
      d.squat = this.tick;
      this.trainingFake = this.trainingCycle % 2 === 1;
    }
    if (this.trainingFake && elapsed === 24) {
      d.squat = null;
      this.event(d, "fake", 0, 0, "FAKE!");
    }
    if (this.trainingFake && elapsed === 35) d.squat = this.tick;
    if (d.squat !== null && this.tick - d.squat >= SQUAT) {
      d.squat = null;
      this.piles.push({ x: d.x, z: d.z, landed: this.tick, owner: d.serial });
    }
    this.scoop(p);
    this.resolve([d], [p], true);
    if (elapsed >= 100) {
      this.trainingAt = this.tick;
      this.trainingCycle++;
    }
  }
  step() {
    this.tick++;
    this.events = this.events.filter((e) => e.until > this.tick);
    for (const p of this.players.values())
      if (
        this.tick - p.lastInput > 10 &&
        (p.input.x || p.input.z || p.input.action || p.edges.length)
      )
        this.clearIntent(p.id);
    if (this.phase === "waiting") {
      if (this.connected().length >= 2) this.countdown();
      else this.practice();
      return;
    }
    if (this.phase === "countdown") {
      if (this.connected().length < 2) this.waiting();
      else if (this.tick - this.phaseAt >= 60) this.beginMatch();
      return;
    }
    if (this.phase === "reveal") {
      if (this.missing()) this.voidMatch();
      else if (this.tick - this.phaseAt >= 26) this.beginWhistle();
      return;
    }
    if (this.phase === "result") {
      if (this.tick - this.phaseAt >= 100) {
        if (this.connected().length >= 2) this.countdown();
        else this.waiting();
      }
      return;
    }
    const dogs = this.roster.filter((p) => p.role === "dog"),
      people = this.roster.filter((p) => p.role === "scooper");
    for (const p of dogs) this.dog(p, this.tick - this.phaseAt);
    for (const p of people) this.scoop(p);
    this.resolve(dogs, people);
    if (dogs.every((p) => p.done) && this.piles.length === 0)
      this.finishWhistle();
  }
  frame(id?: string): Frame {
    const ps = [...this.players.values()];
    if (this.training) ps.push(this.training);
    const own = id ? this.players.get(id) : undefined;
    return {
      tick: this.tick,
      phase: this.phase,
      phaseAt: this.phaseAt,
      whistle: this.whistle,
      whistles: this.whistles,
      players: ps.map((p) => ({
        name: p.name,
        seat: p.seat,
        serial: p.serial,
        connected: p.connected,
        role: p.role,
        x: p.x,
        z: p.z,
        fx: p.fx,
        fz: p.fz,
        score: p.score,
        squat: p.squat,
        done: p.done,
        circle: p.circle ? { ...p.circle } : null,
        cooldown: p.cooldown,
      })),
      piles: this.piles.map((p) => ({ ...p })),
      events: this.events.map((e) => ({ ...e })),
      status: this.status,
      winners: [...this.winners],
      own: own ? { fake: own.fake, armed: own.armed } : null,
    };
  }
}
