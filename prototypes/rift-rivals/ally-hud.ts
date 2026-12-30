import type { Frame } from "./match.ts";
import { kits } from "./rules.ts";

const slots = ["q", "e", "dodge"] as const;

// Presentation only: time and cooldowns are in authoritative 20 Hz ticks.
export function teammateHud(f: Frame) {
  if (f.phase !== "countdown" && f.phase !== "fight") return;
  const me = f.seats.find((s) => s.seat === f.me);
  if (!me?.active || f.seats.filter((s) => s.active).length !== 4) return;
  const ally = f.seats.find(
    (s) => s.active && s.seat !== me.seat && s.team === me.team,
  );
  const body = f.bodies.find((b) => b.seat === ally?.seat);
  if (!ally || !body) return;

  const status = ally.away
    ? "Rejoining"
    : !body.hp
      ? "KO"
      : f.phase === "countdown"
        ? "Starting"
        : body.cast
          ? "Casting"
          : body.invulnerable > f.t
            ? "Dodging"
            : "";
  const unavailable =
    status === "Rejoining" || status === "KO" || status === "Starting";
  return {
    seat: ally.seat,
    name: ally.name,
    hero: ally.hero,
    hp: Math.ceil(body.hp / 100),
    max: body.max / 100,
    status,
    abilities: slots.map((slot) => {
      const name = slot === "dodge" ? "Dodge" : kits[ally.hero][slot];
      const ticks = Math.max(0, body.cd[slot] - f.t);
      const state = unavailable
        ? "blocked"
        : ticks
          ? "cooldown"
          : status
            ? "blocked"
            : "ready";
      return {
        slot,
        name,
        state,
        text:
          state === "ready"
            ? "Ready"
            : state === "cooldown"
              ? ticks < 20
                ? "<1s"
                : Math.ceil(ticks / 20) + "s"
              : "—",
      };
    }),
  };
}
