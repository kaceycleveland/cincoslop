import { Battle, fighter, type Build } from "./combat.ts";
import { deck, layoutForRound, teams, type Card, type Hero } from "./rules.ts";
import { empty, type Action } from "./protocol.ts";
type Seat = {
  id: string;
  name: string;
  seat: number;
  hero: Hero;
  ready: boolean;
  team: number;
  until: number;
  active: boolean;
  build: Build;
  offer: Card[];
  pick?: Card;
};
type Phase = "lobby" | "countdown" | "fight" | "draft" | "end";
export function deal(build: Build, seed: number) {
  const pool = deck.filter((c) => (build[c] ?? 0) < 3);
  return Array.from({ length: 3 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return pool.splice(Math.floor((seed / 4294967296) * pool.length), 1)[0];
  });
}
export class Match {
  seats: Seat[] = [];
  phase: Phase = "lobby";
  epoch = 1;
  now = 0;
  left = 0;
  round = 0;
  wins = [0, 0];
  message = "";
  battle = new Battle();
  next = 0;
  seed = 0;
  get active() {
    return this.seats.filter((p) => p.active);
  }
  enter(phase: Phase, left = 0) {
    this.phase = phase;
    this.left = left;
    this.epoch++;
    for (const b of this.battle.bodies) b.input = empty();
  }
  join(id: string, name: string) {
    const old = this.seats.find((p) => p.id === id);
    if (old) {
      if (!old.until || old.until <= this.now) return;
      old.until = 0;
      return old;
    }
    if (this.seats.length >= 4) return;
    const seat: Seat = {
      id,
      name,
      seat: ++this.next,
      hero: "Cairn",
      team: -1,
      ready: false,
      active: false,
      build: {},
      offer: [],
      until: 0,
    };
    this.seats.push(seat);
    if (this.phase === "lobby") this.lobby();
    return seat;
  }
  disconnect(p: Seat) {
    const b = this.battle.bodies.find((b) => b.seat === p.seat);
    if (b) b.input = empty();
    if (p.active && this.phase !== "end") p.until = this.now + 200;
    else {
      this.seats = this.seats.filter((s) => s !== p);
      if (this.phase === "lobby" || !this.active.length) this.lobby();
    }
  }
  lobby() {
    this.battle = new Battle();
    this.wins = [0, 0];
    this.round = 0;
    this.message = "";
    this.seats.forEach((p, i) =>
      Object.assign(p, {
        team: i % 2,
        active: false,
        ready: false,
        build: {},
        offer: [],
        pick: undefined,
      }),
    );
    this.enter("lobby");
    if (this.seats.length === 1) this.practice();
  }
  practice() {
    const p = this.seats[0];
    this.battle = new Battle();
    this.battle.bodies = [
      fighter(p.seat, 0, p.hero, { x: -3, z: 0 }),
      fighter(0, 1, "Cairn", { x: 1, z: 0 }),
    ];
  }
  start() {
    this.round++;
    const battle = (this.battle = new Battle(
      layoutForRound(this.seed, this.round),
    ));
    this.active.forEach((p, i) => {
      const side = (p.team === 0 ? -1 : 1) * (this.round % 2 ? 1 : -1);
      battle.bodies.push(
        fighter(
          p.seat,
          p.team,
          p.hero,
          { x: 8 * side, z: this.active.length === 2 ? 0 : i < 2 ? -2 : 2 },
          p.build,
        ),
      );
      p.pick = undefined;
      p.offer = [];
    });
    this.enter("countdown", 60);
  }
  act(p: Seat, a: Action) {
    if (p.until || a.epoch !== this.epoch || !this.seats.includes(p))
      return false;
    if (p.active && this.phase === "end" && a.type === "lobby") {
      this.lobby();
      return true;
    }
    if (this.phase === "lobby") {
      if (a.type === "select" && !p.ready) {
        p.hero = a.hero;
        if (this.seats.length === 1) this.practice();
        return true;
      }
      if (a.type === "ready") {
        p.ready = a.value;
        if (
          [2, 4].includes(this.seats.length) &&
          this.seats.every((s) => s.ready && !s.until)
        ) {
          for (const s of this.seats) s.active = true;
          this.seed = (this.seed + 104729) >>> 0;
          this.start();
        }
        return true;
      }
    }
    if (
      a.type === "input" &&
      ((this.phase === "fight" && p.active) ||
        (this.phase === "lobby" && this.seats.length === 1))
    ) {
      const b = this.battle.bodies.find((b) => b.seat === p.seat);
      if (!b?.hp) return false;
      b.input = { ...a, press: b.input.press ?? a.press };
      b.last = this.battle.t;
      return true;
    }
    if (
      this.phase === "draft" &&
      a.type === "pick" &&
      p.active &&
      !p.pick &&
      p.offer.includes(a.card)
    ) {
      p.pick = a.card;
      return true;
    }
    return false;
  }
  finish(winner: number, reason: string) {
    this.message =
      (winner === -1 ? "Draw" : teams[winner] + " wins") + " • " + reason;
    this.enter("end");
  }
  step() {
    this.now++;
    const expired = this.seats.filter((s) => s.until && s.until <= this.now);
    if (expired.length) {
      if (this.phase === "end" || this.phase === "lobby") {
        this.seats = this.seats.filter((s) => !expired.includes(s));
        if (this.phase === "lobby" || !this.active.some((s) => !s.until))
          this.lobby();
        return;
      }
      const lost = new Set(expired.map((s) => s.team)),
        other = 1 - expired[0].team;
      const forfeit =
        lost.size === 1 &&
        this.active.some((s) => s.team === other && !s.until);
      this.finish(
        forfeit ? other : -1,
        forfeit
          ? "Disconnect forfeit"
          : lost.size > 1
            ? "Both teams disconnected"
            : "No connected opponent",
      );
      this.seats = this.seats.filter((s) => !expired.includes(s));
      if (!this.active.length) this.lobby();
      return;
    }
    if (this.phase === "lobby") {
      if (this.seats.length === 1) {
        this.battle.step(true);
        if (!this.battle.bodies[1].hp) this.practice();
      }
      return;
    }
    if (this.phase === "countdown") {
      if (--this.left === 0) this.enter("fight");
      return;
    }
    if (this.phase === "draft") {
      if (--this.left <= 0 || this.active.every((p) => p.pick || p.until)) {
        for (const p of this.active) {
          const card = p.pick ?? p.offer[0];
          p.build[card] = (p.build[card] ?? 0) + 1;
        }
        this.start();
      }
      return;
    }
    if (this.phase !== "fight") return;
    this.battle.step();
    const result = this.battle.result();
    if (!result) return;
    const { winner, reason } = result;
    if (winner >= 0) this.wins[winner]++;
    if (this.wins.includes(3) || this.round >= 7) {
      this.finish(
        this.wins[0] === this.wins[1]
          ? -1
          : this.wins[0] > this.wins[1]
            ? 0
            : 1,
        (this.round === 7 ? "Round limit" : "Three wins") + " • " + reason,
      );
      return;
    }
    this.message =
      (winner === -1 ? "Round drawn" : teams[winner] + " takes the round") +
      " • " +
      reason;
    for (const p of this.active)
      p.offer = deal(
        p.build,
        this.seed ^ Math.imul(this.round, 7919) ^ Math.imul(p.seat, 65537),
      );
    this.enter("draft", 200);
  }
  frame(me: Seat) {
    const b = this.battle;
    // Draft offers remain private to their owner. Reveal only a locked
    // teammate choice in an active 2v2; opponents see only the lock flag.
    const allyPick =
      this.phase === "draft" && me.active && this.active.length === 4
        ? this.active.find((p) => p !== me && p.team === me.team)?.pick
        : undefined;
    return {
      phase: this.phase,
      epoch: this.epoch,
      left: this.left,
      round: this.round,
      wins: this.wins,
      message: this.message,
      me: me.seat,
      offer: me.offer,
      pick: me.pick,
      allyPick,
      seats: this.seats.map(
        ({ seat, name, team, hero, ready, active, until, build, pick }) => ({
          seat,
          name,
          team,
          hero,
          ready,
          active,
          away: Math.max(0, until - this.now),
          build,
          locked: !!pick,
        }),
      ),
      t: b.t,
      walls: b.walls.map((p) => ({ ...p })),
      bodies: b.bodies.map(({ input, last, ...body }) => body),
      bolts: b.bolts,
      pools: b.pools,
      motes: b.motes,
    };
  }
}
export type Frame = ReturnType<Match["frame"]>;
