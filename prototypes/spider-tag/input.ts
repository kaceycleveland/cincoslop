// At most 29+1 messages in any one-second window, below both 60/s
// gateway and internal peer limits. Pointermove only changes local state.
export class IntentCadence {
  private last = -Infinity;
  allow(now: number): boolean {
    if (!Number.isFinite(now) || now - this.last < 35) return false;
    this.last = now;
    return true;
  }
}
