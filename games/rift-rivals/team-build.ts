import type { Frame } from "./match.ts";
import { deck, teams } from "./rules.ts";

function activeTeamFrame(f: Frame) {
  const me = f.seats.find((s) => s.seat === f.me);
  const active = f.seats.filter((s) => s.active);
  if (!me?.active || active.length !== 4) return;
  return { me, active };
}

export function draftAlly(f: Frame) {
  if (f.phase !== "draft") return;
  const seats = activeTeamFrame(f);
  if (!seats) return;
  const ally = seats.active.find(
    (s) => s.seat !== seats.me.seat && s.team === seats.me.team,
  );
  if (!ally) return;
  return {
    name: ally.name,
    status: f.allyPick
      ? f.allyPick + " locked"
      : ally.away
        ? "Rejoining"
        : "Choosing…",
  };
}

// After picks are applied, the existing server-authored builds are public.
// Keep the full names and separate fighter stacks readable during countdown.
export function teamBuilds(f: Frame) {
  if (f.phase !== "countdown" || f.round < 2) return;
  const seats = activeTeamFrame(f);
  if (!seats) return;
  return teams.map((name, team) => ({
    name,
    players: seats.active
      .filter((s) => s.team === team)
      .map((s) => ({
        seat: s.seat,
        name: s.seat === f.me ? "You" : s.name,
        hero: s.hero,
        cards:
          deck
            .filter((card) => (s.build[card] ?? 0) > 0)
            .map((card) => card + " ×" + s.build[card])
            .join(" · ") || "No cards",
      })),
  }));
}
