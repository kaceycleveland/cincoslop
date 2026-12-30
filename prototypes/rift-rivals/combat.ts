import {
  direction,
  distance,
  hit,
  kits,
  layouts,
  offset,
  origin,
  slide,
  travel,
  visible,
  zone,
  type Point,
  type Card,
  type Hero,
} from "./rules.ts";
import { empty } from "./protocol.ts";

export type Build = Partial<Record<Card, number>>;
type Cast = {
  kind: "Faultline" | "Prism Pool" | "Flicker" | "Flareburst";
  at: number;
  pos: Point;
  aim: Point;
};
export function fighter(
  seat: number,
  team: number,
  hero: Hero,
  pos: Point,
  build: Build = {},
) {
  // HP, damage and shields are in hundredths. Time is in 50 ms ticks.
  const max = (kits[hero].hp + 8 * (build["Deep Roots"] ?? 0)) * 100;
  return {
    seat,
    team,
    hero,
    pos,
    build,
    hp: max,
    max,
    shield: 0,
    expires: 0,
    mark: 0,
    aim: { x: pos.x > 0 ? -1 : 1, z: 0 },
    dash: origin(),
    invulnerable: 0,
    cast: null as Cast | null,
    cd: { q: 0, e: 0, dodge: 0, basic: 0 },
    input: empty(),
    last: -10,
  };
}
export type Body = ReturnType<typeof fighter>;
type Bolt = {
  pos: Point;
  aim: Point;
  owner: number;
  damage: number;
  range: number;
  r: number;
  until: number;
};
type Pool = { pos: Point; owner: number; until: number; damage: number };
export class Battle {
  t = 0;
  walls: Point[];
  constructor(layout: 0 | 1 = 0) {
    this.walls = layouts[layout].map((p) => ({ ...p }));
  }
  bodies: Body[] = [];
  bolts: Bolt[] = [];
  pools: Pool[] = [];
  motes = [-5, 5].map((z) => ({ pos: { x: 0, z }, at: 160 }));
  step(practice = false) {
    const t = ++this.t,
      w = this.walls;
    const live = this.bodies.filter((p) => p.hp > 0);
    const delta = new Map(
      live.map((p) => [p, { hurt: 0, heal: 0, zone: 0, push: origin() }]),
    );
    const enemies = (p: Body) => live.filter((b) => p.team !== b.team);
    const shield = (b: Body, n: number, duration = 40) => {
      // A smaller/shorter refresh must not make a live shield worse.
      // A depleted shield, however, cannot lend its old expiry to Aegis.
      const previousExpiry = b.shield > 0 ? b.expires : t;
      b.shield = Math.max(b.shield, n * 100);
      b.expires = Math.max(previousExpiry, t + duration);
    };
    const hurt = (b: Body, n: number) => {
      if (b.invulnerable > t) return false;
      delta.get(b)!.hurt += n;
      return true;
    };
    // Establish everyone's movement and dodge before evaluating any attack.
    for (const p of live) {
      if (t - p.last > 6) p.input = empty();
      const i = p.input;
      if (i.aim.x || i.aim.z) p.aim = direction(i.aim);
      if (p.expires <= t) p.shield = 0;
      if (t === p.invulnerable && p.build.Aegis)
        shield(p, p.build.Aegis * 5, 20);
      if (i.press === "dodge" && p.cd.dodge <= t && !p.cast) {
        p.cd.dodge = t + 100;
        p.invulnerable = t + 4;
        p.dash = i.move.x || i.move.z ? direction(i.move) : p.aim;
      }
      if (p.invulnerable > t)
        p.pos = offset(p.pos, p.dash, travel(p.pos, p.dash, 0.6, 0.4, w));
      else if (p.cast?.kind !== "Flicker")
        slide(
          p.pos,
          direction(i.move, true),
          0.225 * (1 + 0.05 * (p.build.Swiftstep ?? 0)),
          w,
        );
    }
    // Resolve movement on every completed Flicker before testing any hits.
    for (const p of live) {
      const c = p.cast;
      if (c?.kind === "Flicker" && t >= c.at) {
        p.pos = offset(c.pos, c.aim, travel(c.pos, c.aim, 3, 0.4, w));
      }
    }
    // Reserve slots at cast acceptance. A pending windup owns its eventual slot.
    let projectiles =
      this.bolts.length +
      live.filter((p) => p.cast?.kind === "Flareburst").length;
    let effects =
      this.pools.length +
      live.filter((p) => p.cast && p.cast.kind !== "Flareburst").length;
    for (const p of live) {
      const key = p.input.press;
      p.input.press = null;
      if (p.invulnerable > t) continue;
      const k = kits[p.hero],
        ability = 100 + 10 * (p.build.Afterglow ?? 0);
      if (!p.cast && (key === "q" || key === "e") && t >= p.cd[key]) {
        const kind = k[key];
        const allies = live.filter(
          (b) => b.team === p.team && visible(p.pos, b.pos, w),
        );
        if (kind === "Beacon") {
          const ally =
            allies
              .filter((b) => b !== p && distance(p.pos, b.pos) <= 3)
              .sort(
                (a, b) =>
                  distance(p.pos, a.pos) - distance(p.pos, b.pos) ||
                  a.seat - b.seat,
              )[0] ?? p;
          delta.get(ally)!.heal += 1800;
        } else if (kind === "Shelter") {
          for (const b of allies)
            if (distance(p.pos, b.pos) <= 2.5) shield(b, 20);
        } else if (kind === "Bulwark") shield(p, 25);
        else if (kind === "Mark") p.mark = t + 60;
        else {
          if (kind === "Flareburst" ? projectiles >= 32 : effects >= 8)
            continue;
          if (kind === "Flareburst") projectiles++;
          else effects++;
          const delay = {
            Flicker: 5,
            Faultline: 7,
            Flareburst: 6,
            "Prism Pool": 12,
          }[kind];
          const n =
            kind === "Prism Pool" ? travel(p.pos, p.aim, 4, 0.01, w) : 0;
          p.cast = {
            kind,
            at: t + delay,
            pos: offset(p.pos, p.aim, n),
            aim: p.aim,
          };
        }
        p.cd[key] =
          t +
          Math.ceil(
            (k[key === "q" ? "qTime" : "eTime"] *
              (100 - 8 * (p.build["Quick Cast"] ?? 0))) /
              100,
          );
      }
      const c = p.cast;
      if (c && t >= c.at) {
        p.cast = null;
        const { aim, pos, kind } = c;
        if (kind === "Prism Pool")
          this.pools.push({
            pos,
            owner: p.seat,
            damage: 6 * ability,
            until: t + 40,
          });
        else if (kind === "Flareburst")
          this.bolts.push({
            pos,
            aim,
            owner: p.seat,
            damage: 20 * ability,
            range: 6,
            r: 0.32,
            until: t + 24,
          });
        else {
          const n = travel(pos, aim, 3, 0.4, w);
          for (const b of enemies(p)) {
            if (!visible(pos, b.pos, w)) continue;
            if (kind === "Flicker") {
              if (hit(pos, aim, b.pos, 0.8) <= n) hurt(b, 16 * ability);
            } else {
              const x = b.pos.x - pos.x,
                z = b.pos.z - pos.z,
                d = x * aim.x + z * aim.z;
              if (
                d >= 0 &&
                d <= 3 &&
                Math.abs(x * aim.z - z * aim.x) <= 0.75 &&
                hurt(b, 18 * ability)
              ) {
                const change = delta.get(b)!;
                change.push = offset(change.push, aim, 1.2);
              }
            }
          }
        }
      }
      if (!p.input.basic || p.cast || p.cd.basic > t) continue;
      const damage = k.basic * (100 + 10 * (p.build.Spark ?? 0));
      if (k.arc) {
        for (const b of enemies(p)) {
          const d = distance(p.pos, b.pos);
          if (d > k.range || !visible(p.pos, b.pos, w)) continue;
          if (
            (b.pos.x - p.pos.x) * p.aim.x + (b.pos.z - p.pos.z) * p.aim.z <
            d * Math.cos((k.arc * Math.PI) / 360)
          )
            continue;
          if (hurt(b, damage + (p.mark > t ? 12 * ability : 0))) p.mark = 0;
        }
      } else {
        if (projectiles >= 32) continue;
        projectiles++;
        this.bolts.push({
          owner: p.seat,
          pos: { ...p.pos },
          aim: p.aim,
          range: k.range,
          r: 0.13,
          damage,
          until: t + 24,
        });
      }
      p.cd.basic = t + k.delay;
    }
    this.bolts = this.bolts.filter((b) => {
      if (t >= b.until) return false;
      const p = this.bodies.find((x) => x.seat === b.owner)!;
      const length = Math.min(0.4, b.range),
        n = travel(b.pos, b.aim, length, b.r, w);
      let first: Body | undefined,
        best = Infinity;
      for (const target of enemies(p)) {
        const d = hit(b.pos, b.aim, target.pos, b.r + 0.4);
        if (d <= n && d < best && visible(b.pos, target.pos, w)) {
          first = target;
          best = d;
        }
      }
      if (first) {
        hurt(first, b.damage);
        return false;
      }
      b.range -= n;
      b.pos = offset(b.pos, b.aim, n);
      return n >= length && b.range > 1e-7;
    });
    this.pools = this.pools.filter((a) => t < a.until);
    for (const a of this.pools)
      if ((a.until - t) % 10 === 0) {
        const owner = this.bodies.find((x) => x.seat === a.owner)!;
        for (const b of enemies(owner))
          if (distance(a.pos, b.pos) <= 1.7 && visible(a.pos, b.pos, w))
            hurt(b, a.damage);
      }
    for (const m of this.motes)
      if (m.at <= t) {
        const winner = live
          .filter(
            (p) =>
              p.hp < p.max &&
              distance(m.pos, p.pos) <= 0.8 &&
              visible(m.pos, p.pos, w),
          )
          .sort(
            (a, b) =>
              distance(m.pos, a.pos) - distance(m.pos, b.pos) ||
              a.seat - b.seat,
          )[0];
        if (winner) {
          delta.get(winner)!.heal += 2000;
          m.at = t + 200;
        }
      }
    const edge = zone(t);
    for (const [p, d] of delta) {
      if (
        !practice &&
        (Math.abs(p.pos.x) > edge.x || Math.abs(p.pos.z) > edge.z)
      )
        d.zone = edge.damage;
      const block = Math.min(d.hurt, p.shield);
      p.shield -= block;
      p.hp = Math.max(
        0,
        Math.min(p.max, p.hp + d.heal - d.hurt + block - d.zone),
      );
      if (!p.hp) {
        p.input = empty();
        p.cast = null;
      }
      if (d.push.x || d.push.z) {
        const dir = direction(d.push);
        p.pos = offset(
          p.pos,
          dir,
          travel(p.pos, dir, distance(origin(), d.push), 0.4, w),
        );
      }
    }
  }
  result() {
    const totals = [0, 0],
      max = [0, 0];
    for (const p of this.bodies) {
      totals[p.team] += p.hp;
      max[p.team] += p.max;
    }
    const ko = !totals[0] || !totals[1];
    if (!ko && this.t < 900) return;
    const diff = totals[0] * max[1] - totals[1] * max[0];
    return {
      winner: diff === 0 ? -1 : diff > 0 ? 0 : 1,
      reason: ko
        ? diff
          ? "Knockout"
          : "Double KO"
        : "Time • health remaining",
    };
  }
}
