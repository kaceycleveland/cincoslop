import { BAR, type Frame, roles } from "./band.ts";

type BowFrame = Pick<Frame, "state" | "bar" | "start" | "bow">;

// Only the frozen server event can light an arch. Never infer a choice from
// local pads or from occupancy, and never flash a late event in another bar.
export function bowFeedback(f: BowFrame, now: number) {
  const bow = f.bow;
  if (f.bar !== 24 || bow?.bar !== 24) return null;
  const ms = now - f.start - 24 * BAR;
  if (f.state !== "result" && (f.state !== "live" || ms < 1800 || ms >= BAR))
    return null;
  const accents = roles.map((_, r) => {
    const pad = bow.pads[r];
    return Number.isInteger(pad) && pad >= 0 && pad < 4;
  });
  const names = roles.filter((_, r) => accents[r]);
  return {
    accents,
    title:
      names.length > 1
        ? "Together!"
        : names.length === 1
          ? "Solo finish"
          : "Quiet finish",
    description: names.length
      ? "Confirmed accents: " + names.join(" + ")
      : "Everyone rested. The groove played on.",
  };
}
