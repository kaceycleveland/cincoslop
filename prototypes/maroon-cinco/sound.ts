import { BAR, STEP, type Frame, type Mix, type Bow } from "./band.ts";
export const rate = 48000;
type Note = [number, number, number]; // ms, voice, pad
const cache = new Map<number, Float32Array>();
// Short deterministic voices shared by the monitor, transport and local WAV renderer.
export function voice(role: number, pad: number) {
  const key = role * 4 + pad;
  const found = cache.get(key);
  if (found) return found;
  const length = [0.38, 0.42, 0.22, 0.46, 0.16, 0.07][role];
  const wave = new Float32Array(Math.round(rate * length));
  const f = [196, 233.08, 293.66, 349.23][pad];
  let seed = 19;
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate,
      a = t * 2 * Math.PI,
      x = f * a;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const sin = Math.sin;
    let s = 0;
    if (role === 0)
      s =
        0.15 *
        (sin(x) +
          0.5 * sin(x * 2.01) +
          0.25 * sin(x * 3) +
          noise * Math.exp(-90 * t));
    if (role === 1) s = 0.21 * (sin(x / 4) + 0.33 * sin(x / 2));
    if (role === 2)
      s = [
        0.32 * sin(a * (50 + 90 * Math.exp(-24 * t))),
        0.21 * noise + 0.09 * sin(a * 177),
        0.16 * noise * Math.exp(-42 * t),
        0.25 * sin(a * 103),
      ][pad];
    if (role === 3) s = 0.105 * (sin(x) + sin(x * 1.5) + sin(x * 2.005));
    if (role === 4)
      s =
        pad === 0
          ? 0.14 * sin(a * (57 + 55 * Math.exp(-37 * t)))
          : 0.05 * noise;
    if (role === 5) s = 0.09 * sin(a * (pad ? 1100 : 740));
    wave[i] =
      s *
      Math.min(1, t * 800, (length - t) * 250) *
      Math.exp((-4 * t) / length);
  }
  cache.set(key, wave);
  return wave;
}
export function notes(m: Mix): Note[] {
  const out: Note[] = [];
  for (let i = 0; i < 8; i++) {
    if (m.bar === 0) {
      if (i % 2 === 0) out.push([i * STEP, 5, i ? 0 : 1]);
      continue;
    }
    // A sparse two-bar percussion bed leaves the pitched parts to the band.
    if (i === 0 || i === (m.bar % 2 ? 5 : 4)) out.push([i * STEP, 4, 0]);
    else if (i % 2) out.push([i * STEP, 4, 1]);
    if (m.bar % 4 === 1 && m.cue >= 0 && (i === m.cue || i === 4 + m.cue))
      out.push([i * STEP, 5, m.cue]);
  }
  m.parts.forEach((part, r) =>
    part.forEach((h) => out.push([h.slot * STEP + h.offset, r, h.pad])),
  );
  return out;
}
export function finish(bow: Bow): Note[] {
  const out: Note[] = [];
  bow.pads.forEach((pad, r) => {
    if (pad >= 0) out.push([1800, r, pad]);
  });
  return out;
}
export class Take {
  id = -1;
  bars: Mix[] = [];
  bow: Bow | null = null;
  missing = false;
  confirmed = false;
  clear() {
    this.bars = [];
    this.bow = null;
    this.confirmed = false;
    this.missing = false;
    this.id = -1;
  }
  update(f: Frame) {
    if (!f.recording) {
      this.clear();
      return;
    }
    if (this.id !== f.take) {
      this.clear();
      this.id = f.take;
    }
    if (this.missing) return;
    const m = f.current;
    if (m.bar > this.bars.length + 1) {
      this.missing = true;
      this.bars = [];
      return;
    }
    if (m.bar === this.bars.length + 1) this.bars.push(m);
    if (m.bar === 24 && f.bow?.bar === 24) this.bow = f.bow;
    this.confirmed =
      f.state === "result" && this.bars.length === 24 && !!this.bow;
  }
  render() {
    if (!this.confirmed || !this.bow || this.bars.length !== 24)
      throw Error("Incomplete take");
    const frames = (rate * BAR * 24) / 1000;
    const data = new ArrayBuffer(44 + frames * 2),
      view = new DataView(data);
    const str = (offset: number, s: string) =>
      [...s].forEach((c, i) => view.setUint8(i + offset, c.charCodeAt(0)));
    const int = (i: number, x: number) => view.setUint32(i, x, true);
    str(0, "RIFF");
    int(4, data.byteLength - 8);
    str(8, "WAVEfmt ");
    int(16, 16);
    int(20, 65537);
    int(24, rate);
    int(28, rate * 2);
    int(32, 0x100002);
    str(36, "data");
    int(40, frames * 2);
    const mix = new Float32Array(frames);
    for (const m of this.bars) {
      const events = notes(m);
      if (m.bar === 24) events.push(...finish(this.bow));
      for (const [ms, r, p] of events) {
        const start = ((m.bar - 1) * BAR + ms) * 48,
          buf = voice(r, p);
        for (let i = 0; i < buf.length && i + start < frames; i++)
          mix[start + i] += buf[i];
      }
    }
    for (let i = 0; i < frames; i++)
      view.setInt16(44 + i * 2, Math.round(32767 * Math.tanh(mix[i])), true);
    return data;
  }
}
export class AudioStage {
  ctx?: AudioContext;
  output?: GainNode;
  sources = new Set<AudioBufferSourceNode>();
  queued = new Map<string, { bar: number; source: AudioBufferSourceNode }>();
  private lastPump = -Infinity;
  private armed = false;
  buffers = new Map<number, AudioBuffer>();
  id = -1;
  resumeAt = 0;
  async enable() {
    const ctx = (this.ctx ??= new AudioContext());
    if (!this.output) {
      this.output = ctx.createGain();
      this.output.connect(ctx.destination);
      ctx.onstatechange = () => {
        if (ctx.state !== "running") this.reset();
      };
    }
    await ctx.resume();
  }
  reset() {
    for (const s of this.sources) {
      s.stop();
      s.disconnect();
    }
    this.sources.clear();
    this.queued.clear();
    this.id = -1;
    this.lastPump = -Infinity;
    this.armed = false;
    this.resumeAt = 0;
  }
  waiting(f: Frame) {
    return (
      f.state === "live" &&
      (this.ctx?.state !== "running" ||
        this.id !== f.take ||
        !this.armed ||
        this.resumeAt > f.bar ||
        f.from > f.bar)
    );
  }
  play(r: number, p: number, after = 0, preview = false) {
    const ctx = this.ctx;
    if (
      !ctx ||
      !this.output ||
      ctx.state !== "running" ||
      this.sources.size >= 32
    )
      return;
    const k = r * 4 + p;
    let buffer = this.buffers.get(k);
    if (!buffer) {
      const samples = voice(r, p);
      buffer = ctx.createBuffer(1, samples.length, rate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(k, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (preview) {
      const quiet = ctx.createGain();
      quiet.gain.value = 0.55;
      source.connect(quiet).connect(this.output);
    } else source.connect(this.output);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start(ctx.currentTime + after / 1000);
    return source;
  }
  pump(f: Frame, now: number, hidden: boolean) {
    if (
      !this.ctx ||
      this.ctx.state !== "running" ||
      hidden ||
      f.state !== "live"
    ) {
      if (this.id !== -1) this.reset();
      return;
    }
    const elapsed = now - f.start;
    if (this.id !== f.take || now - this.lastPump > 200) {
      this.reset();
      this.id = f.take;
    }
    this.lastPump = now;
    // Wait for a known revision with enough lead to schedule its downbeat.
    // If its snapshot arrives late, never start halfway through that bar.
    if (!this.armed) {
      this.resumeAt = Math.max(f.from, 0, Math.ceil((elapsed + 35) / BAR));
      const lead = this.resumeAt * BAR - elapsed;
      if (
        lead > 200 ||
        (f.current.bar !== this.resumeAt && f.next?.bar !== this.resumeAt)
      )
        return;
      this.armed = true;
    }
    const pending = new Set<string>();
    const schedule = (bar: number, list: Note[], kind: string) => {
      if (bar < this.resumeAt) return;
      for (const [ms, r, p] of list) {
        const after = bar * BAR + ms - elapsed;
        const k = [kind, bar, ms, r, p].join("-");
        pending.add(k);
        if (after < 12 || after > 200 || this.queued.has(k)) continue;
        // Recalculate from the running context's clock on every pump.
        const source = this.play(r, p, after);
        if (source) this.queued.set(k, { bar, source });
      }
    };
    for (const m of [f.current, f.next])
      if (m) schedule(m.bar, notes(m), "loop");
    if (f.bow) schedule(24, finish(f.bow), "bow");
    for (const [key, job] of this.queued) {
      if (pending.has(key)) continue;
      // Prune old bars without clipping their tails. A pending part may
      // have been silenced by a disconnect since the previous snapshot.
      if (job.bar >= f.current.bar) job.source.stop();
      this.queued.delete(key);
    }
  }
}
