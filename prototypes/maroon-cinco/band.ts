export const BAR = 2400,
  STEP = 300,
  roles = ["Guitar", "Bass", "Drums", "Keys"];
export type Hit = { slot: number; pad: number; offset: number };
export type Part = Hit[];
export type Mix = { bar: number; parts: Part[]; cue: number };
export type Bow = { bar: number; pads: number[] };
const empty = (): Part[] => [[], [], [], []];
export function targets(role: number, cue: number) {
  const first = [1, 2, 0, 3][role];
  return [(first + cue) % 4, 4 + ((first + cue) % 4)];
}
export function writes(bar: number, jam: boolean) {
  return bar >= 1 && bar <= 22 && (jam || bar % 4 === 2);
}
export function parse(raw: string) {
  try {
    const x = JSON.parse(raw);
    if (!Array.isArray(x) || x.length !== 5) return;
    const [action, seq, take, bar, value] = x;
    if (
      typeof action !== "string" ||
      ![
        "ready",
        "role",
        "swap",
        "accept",
        "decline",
        "cue",
        "lock",
        "clear",
        "pad",
        "mode",
        "consent",
        "stop",
        "ping",
      ].includes(action)
    )
      return;
    if (
      ![seq, take, bar, value].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      bar > 24 ||
      value > (action === "accept" || action === "decline" ? 0x7fffffff : 7)
    )
      return;
    return { action, seq, take, bar, value };
  } catch {
    return;
  }
}
type Command = NonNullable<ReturnType<typeof parse>>;
function make(name: string, role: number) {
  return {
    name,
    role,
    ready: false,
    consent: false,
    until: 0,
    seq: 0,
    from: 0,
    choice: "",
    score: 0,
  };
}
type Player = ReturnType<typeof make>;
export class Band {
  seats = new Map<string, Player>();
  mode = 0; // rhythm, ungraded rhythm, jam
  state: "lobby" | "live" | "result" = "lobby";
  take = 0;
  start = 0;
  bar = 0;
  half = -1;
  leader = -1;
  cue = 0;
  score = 0;
  recording = false;
  current: Mix = { bar: 0, parts: empty(), cue: 0 };
  next: Mix | null = null;
  drafts = empty();
  previous = empty();
  bow: Bow | null = null;
  accents = [-1, -1, -1, -1];
  changed = roles.map(() => false);
  offer: { from: number; to: number; token: number; expires: number } | null =
    null;
  private serial = 0;
  active() {
    return [...this.seats.values()].filter((p) => !p.until);
  }
  resetReady() {
    this.offer = null;
    for (const p of this.seats.values()) {
      p.ready = false;
      p.consent = false;
    }
  }
  add(id: string, name: string, now: number) {
    this.step(now);
    const p = this.seats.get(id);
    if (p) {
      if (!p.until) return false;
      p.until = 0;
      p.seq = 0;
      p.from = this.state === "live" ? this.bar + 1 : 0;
      return true;
    }
    if (this.state === "live" || this.seats.size >= 4) return false;
    const role = roles.findIndex(
      (_, i) => ![...this.seats.values()].some((q) => q.role === i),
    );
    this.seats.set(id, make(name, role));
    if (this.state === "result") this.end(false);
    this.resetReady();
    return true;
  }
  remove(id: string, now: number) {
    // Settle any crossed scoring boundary before removing the player.
    this.step(now);
    const p = this.seats.get(id);
    if (!p || p.until) return;
    this.recording = false;
    this.resetReady();
    if (this.state === "live") {
      p.until = now + 10000;
      p.choice = "";
      p.score = 0;
      this.drafts[p.role] = [];
      this.previous[p.role] = [];
      this.accents[p.role] = -1;
      if (this.next) this.next.parts[p.role] = [];
      if (this.active().length < 2) this.end(false);
    } else {
      this.seats.delete(id);
      if (this.state === "result") this.end(false);
    }
  }
  end(success: boolean) {
    this.changed.fill(false);
    this.state = success ? "result" : "lobby";
    this.resetReady();
    this.drafts = empty();
    this.previous = empty();
    this.next = null;
    if (!success) {
      this.recording = false;
      this.current = { bar: 0, parts: empty(), cue: 0 };
      this.bow = null;
      this.bar = 0;
      this.score = 0;
    }
    for (const [id, p] of this.seats) {
      p.choice = "";
      p.from = 0;
      if (p.until) this.seats.delete(id);
    }
  }
  begin(now: number) {
    this.offer = null;
    this.changed.fill(false);
    this.take++;
    this.start = now + 400;
    this.state = "live";
    this.half = -1;
    this.bar = 0;
    this.leader = -1;
    this.score = 0;
    this.cue = 0;
    this.recording = this.active().every((p) => p.consent);
    this.current = { bar: 0, parts: empty(), cue: 0 };
    this.next = null;
    this.bow = null;
    this.accents.fill(-1);
    this.drafts = empty();
    this.previous = empty();
    for (const p of this.seats.values()) {
      p.from = 0;
      p.choice = "";
      p.score = 0;
    }
  }
  step(now: number) {
    if (this.offer && now >= this.offer.expires) this.offer = null;
    if (this.state !== "live") return;
    for (const [id, p] of this.seats)
      if (p.until && now >= p.until) this.seats.delete(id);
    const target = Math.min(50, Math.floor((now - this.start) / (BAR / 2)));
    while (this.half < target) {
      this.half++;
      if (this.half === 50) {
        this.end(true);
        return;
      }
      const b = (this.bar = Math.floor(this.half / 2));
      const players = this.active();
      if (this.half % 2 === 0) {
        const before = this.current;
        if (this.next) this.current = this.next;
        // Compare the committed notes, not the player's intent. Re-locking
        // an identical pattern should not draw attention away from a change.
        this.changed = this.current.parts.map((part, role) => {
          const old = before.parts[role];
          return (
            part.length !== old.length ||
            part.some(
              (h, i) =>
                h.slot !== old[i].slot ||
                h.pad !== old[i].pad ||
                h.offset !== old[i].offset,
            )
          );
        });
        this.next = null;
        this.previous = this.drafts;
        this.drafts = empty();
        for (const p of players) {
          p.choice = "";
          if (b % 4 === 2) p.score = 0;
        }
        if (b % 4 === 0 && b < 24) {
          const order = players.map((p) => p.role).sort((a, b) => a - b);
          this.leader = order.find((r) => r > this.leader) ?? order[0] ?? -1;
          this.cue = 0;
        }
        if (
          b % 4 === 3 &&
          this.mode === 0 &&
          players.filter((p) => p.score === 3).length >= 2
        )
          this.score++;
      } else if (b === 24) {
        this.bow = { bar: 24, pads: [...this.accents] };
      } else {
        const parts = empty();
        for (const p of players) {
          if (p.from > b) continue;
          const r = p.role;
          parts[r] =
            p.choice === "clear"
              ? []
              : p.choice === "lock"
                ? this.previous[r]
                : this.current.parts[r];
        }
        const cue =
          this.mode === 2
            ? -1
            : b % 4 === 0
              ? players.some((p) => p.role === this.leader)
                ? this.cue
                : 0
              : this.current.cue;
        this.next = { bar: b + 1, parts, cue };
      }
    }
  }
  input(id: string, c: Command, now: number, delay = 0) {
    this.step(now);
    const p = this.seats.get(id);
    if (!p || p.until || c.seq <= p.seq || c.take !== this.take) return;
    p.seq = c.seq;
    const { action: a, value: v, bar: b } = c,
      r = p.role;
    if (a === "stop") {
      this.recording = false;
      p.consent = false;
      return;
    }
    if (this.state !== "live") {
      // One bounded, explicit offer between unready seats. Neither a
      // simultaneous request nor an answer for a prior offer is acceptance.
      if (
        a === "swap" &&
        !this.offer &&
        !p.ready &&
        v !== r &&
        this.active().some((q) => q.role === v && !q.ready)
      ) {
        this.serial = (this.serial % 0x7fffffff) + 1;
        this.offer = {
          from: r,
          to: v,
          token: this.serial,
          expires: now + 12000,
        };
      }
      const offer = this.offer;
      if (offer && v === offer.token) {
        if (a === "decline" && (r === offer.from || r === offer.to))
          this.offer = null;
        if (a === "accept" && r === offer.to) {
          const sender = this.active().find((q) => q.role === offer.from);
          if (sender && !sender.ready && !p.ready) {
            sender.role = r;
            p.role = offer.from;
            this.resetReady();
          }
        }
      }
      if (
        a === "role" &&
        v < 4 &&
        ![...this.seats.values()].some((q) => q.role === v)
      ) {
        p.role = v;
        this.resetReady();
      }
      if (a === "mode" && v < 3 && this.active()[0] === p) {
        this.mode = v;
        this.resetReady();
      }
      if (a === "consent" && v <= 1 && !p.ready) p.consent = !!v;
      if (a === "ready" && v <= 1) {
        if (this.offer && (r === this.offer.from || r === this.offer.to))
          this.offer = null;
        p.ready = !!v;
        if (this.seats.size >= 2 && this.active().every((q) => q.ready))
          this.begin(now);
      }
      return;
    }
    if (now < this.start || b !== this.bar || b < p.from) return;
    const time = now - this.start - b * BAR,
      early = time < BAR / 2,
      jam = this.mode === 2;
    if (
      a === "cue" &&
      !jam &&
      b % 4 === 0 &&
      b < 24 &&
      p.role === this.leader &&
      v <= 1 &&
      early
    )
      this.cue = v;
    if ((a === "lock" || a === "clear") && early && writes(b - 1, jam))
      p.choice = a;
    if (a !== "pad") return;
    if (b === 24 && early && this.accents[r] < 0) {
      this.accents[r] = v % 4;
      return;
    }
    if (!writes(b, jam)) return;
    const t = Math.max(0, time - Math.min(100, Math.max(0, delay))),
      slot = Math.round(t / STEP);
    const draft = this.drafts[r];
    if (slot > 7 || draft.some((h) => h.slot === slot)) return;
    const error = t - slot * STEP;
    draft.push({
      slot,
      pad: v % 4,
      offset: jam && v >= 4 ? Math.round(error) : 0,
    });
    const i = targets(r, this.current.cue).indexOf(slot);
    if (i >= 0 && Math.abs(error) <= 100) p.score |= 1 << i;
  }
  frame(id: string, now: number) {
    const p = this.seats.get(id)!;
    return {
      now,
      start: this.start,
      take: this.take,
      state: this.state,
      bar: this.bar,
      mode: this.mode,
      you: p.role,
      changed: this.changed,
      offer: this.offer,
      seats: [...this.seats.values()].map(({ name, role, ready, until }) => ({
        name,
        role,
        ready,
        away: !!until,
      })),
      leader: this.leader,
      cue: this.cue,
      score: this.score,
      current: this.current,
      next: this.next,
      bow: this.bow,
      draft: this.drafts[p.role],
      previous: this.previous[p.role],
      choice: p.choice,
      consent: p.consent,
      recording: this.recording,
      from: p.from,
      accent: this.accents[p.role],
    };
  }
}
export type Frame = ReturnType<Band["frame"]> & { ping?: boolean };
