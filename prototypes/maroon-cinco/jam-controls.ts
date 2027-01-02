import { BAR, type Frame, writes } from "./band.ts";

type DecisionFrame = Pick<
  Frame,
  | "state"
  | "bar"
  | "mode"
  | "start"
  | "take"
  | "from"
  | "previous"
  | "draft"
  | "choice"
>;
export function jamControls(f: DecisionFrame, now: number) {
  const bar = f.bar;
  const active = f.state === "live" && f.mode === 2;
  const prior = active && writes(bar - 1, true) ? bar - 1 : null;
  const ms = now - f.start - bar * BAR;
  const canDecide = prior !== null && ms >= 0 && ms < BAR / 2 && bar >= f.from;
  const draft = active && writes(bar, true);
  const priorHits = f.previous.length;
  const hitText = (n: number) => n + (n === 1 ? " hit" : " hits");
  const choice =
    f.choice === "lock" ? "Lock" : f.choice === "clear" ? "Clear" : "Keep";
  return {
    active,
    prior,
    canDecide,
    draftText: draft
      ? "Bar " + bar + " draft · " + hitText(f.draft.length) + " / 8"
      : bar === 0
        ? "Count-in · no draft"
        : "Bar " + bar + " · listen",
    decisionText:
      prior === null
        ? "No previous draft to change"
        : "Bar " +
          prior +
          " · " +
          hitText(priorHits) +
          " · " +
          choice +
          (canDecide ? "" : " (closed)"),
  };
}

// A pointer may be held while the authoritative bar advances. Never let the
// release apply a different bar's choice; ordinary keyboard activation can
// still use the current enabled control.
export type DecisionPress = Pick<Frame, "take" | "bar">;
export function sameDecision(
  press: DecisionPress | undefined,
  f: DecisionPress,
) {
  return !!press && press.take === f.take && press.bar === f.bar;
}
