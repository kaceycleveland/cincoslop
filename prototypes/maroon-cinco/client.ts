import "./play.css";
import { browserSites } from "../../apps/sites.ts";
import { type Frame, roles, targets, writes, BAR, STEP } from "./band.ts";
import { stage, colors } from "./stage.ts";
import { bowFeedback } from "./bow-feedback.ts";
import {
  jamControls,
  sameDecision,
  type DecisionPress,
} from "./jam-controls.ts";
import { AudioStage, Take } from "./sound.ts";
const root = document.querySelector("#root")!;
const $ = (id: string) => document.getElementById(id)!;
const btn = (id: string) => $(id) as HTMLButtonElement;
root.innerHTML = `<main>
<header><h1>Maroon <em>Cinco</em></h1><div class="line"><small>100 BPM · 4/4</small><button id="audio" class="primary">Enable sound</button></div></header>
<div class="stage"><canvas aria-hidden="true"></canvas><div class="grid" id="roles"></div></div>
<div id="swaps" class="line" hidden><span role="status" id="swap-text"></span><span class="line" id="swap-buttons"></span></div>
<div class="panel">
<div class="row"><small id="tag">Connecting</small><small id="recording"></small><small id="score"></small></div>
<h2 id="phase">Finding your band…</h2>
<p id="instruction"></p>
<small id="draft-label" hidden></small><div id="lane" class="strip"></div>
<div id="modes" class="line"><button>Rhythm</button><button>No score</button><button>Free Jam</button></div>
<div class="row" id="actions">
<div class="line" id="cue"><button>1 Steady</button><button>2 Offbeat</button></div>
<div class="line" id="decision"><small id="decision-note" hidden></small><button id="lock">Lock</button><button id="clear">Clear</button></div>
<button id="snap">Snap on</button>
<span id="msg"></span><span id="bow-status" role="status" class="sr-only"></span></div></div>
<div id="pads" class="grid" tabindex="0" role="group" aria-label="Instrument pads. D F J K to play, Space to lock, Backspace to clear."></div>
<div class="row"><div class="line"><button id="consent">Allow recording</button><button id="stop" class="danger" hidden>Stop recording</button><button id="save" hidden>Save WAV</button></div>
<button class="primary" id="ready">Ready</button><button id="rejoin" hidden>Rejoin</button></div>
<p id="help">Recording is off by default. Everyone must agree for this set. Each player with a complete take can download the mix. Saved files cannot be recalled.</p>
<footer><a id="back">← Arcade</a><label class="line"><button id="mute">Mute</button> Volume <input type="range" id="volume" min="0" max="100" value="65"></label><span>Space · Lock &nbsp; Backspace · Clear</span></footer>
</main>`;
const sites = browserSites();
($("back") as HTMLAnchorElement).href = sites.origin();
const audio = new AudioStage(),
  take = new Take();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let render: ReturnType<typeof stage> | undefined;
try {
  render = stage(document.querySelector("canvas")!);
} catch {
  document.querySelector("canvas")!.hidden = true;
}
const labels = [
  ["Low", "Mid", "High", "Ring"],
  ["Root", "Lift", "Drive", "Top"],
  ["Kick", "Snare", "Hat", "Tom"],
  ["Warm", "Soft", "Bright", "Air"],
];
const keys = ["D", "F", "J", "K"];
let ws: WebSocket,
  f: Frame | undefined,
  seq = 0,
  offset = 0,
  received = 0,
  snap = true,
  muted = false,
  url = "",
  lastTick = -1;
const volume = $("volume") as HTMLInputElement;
function gain() {
  if (audio.output)
    audio.output.gain.value = muted ? 0 : Number(volume.value) / 100;
}
volume.oninput = gain;
btn("mute").onclick = () => {
  muted = !muted;
  btn("mute").textContent = muted ? "Unmute" : "Mute";
  gain();
};
btn("audio").onclick = async () => {
  try {
    await audio.enable();
    gain();
  } catch {
    $("msg").textContent = "Tap to retry sound";
  }
};
btn("snap").onclick = () => {
  snap = !snap;
};
function send(action: string, value = 0) {
  if (
    f &&
    f.state === "live" &&
    ["pad", "lock", "clear", "cue"].includes(action) &&
    (document.hidden || performance.now() - received > 900 || audio.waiting(f))
  )
    return;
  if (f && ws.readyState === 1 && ws.bufferedAmount < 4096)
    ws.send(JSON.stringify([action, ++seq, f.take, f.bar, value]));
}
function play(pad: number) {
  if (!f || document.hidden || audio.waiting(f)) return;
  audio.play(f.you, pad, 0, true);
  const el = btn("pad" + pad);
  el.classList.add("active");
  setTimeout(() => el.classList.remove("active"), 115);
  if (f.state === "live" && (writes(f.bar, f.mode === 2) || f.bar === 24))
    send("pad", pad + (snap ? 0 : 4));
}
for (let i = 0; i < 4; i++) {
  const role = document.createElement("button");
  role.id = "role" + i;
  role.className = "role";
  role.style.setProperty("--c", colors[i]);
  role.append(roles[i], document.createElement("span"));
  role.onclick = () =>
    send(f?.seats.some((s) => s.role === i) ? "swap" : "role", i);
  $("roles").append(role);
  const pad = document.createElement("button");
  pad.className = "pad";
  pad.id = "pad" + i;
  pad.style.setProperty("--pad", colors[i]);
  pad.innerHTML = "<b>" + keys[i] + "</b><span></span>";
  pad.onpointerdown = (e) => {
    if (e.button === 0) play(i);
  };
  pad.onclick = (e) => {
    if (e.detail === 0 && !(e as PointerEvent).pointerType) play(i);
  };
  $("pads").append(pad);
}
for (let i = 0; i < 8; i++) $("lane").append(document.createElement("div"));
for (const [id, action] of [
  ["modes", "mode"],
  ["cue", "cue"],
]) {
  Array.from($(id).children).forEach((el, i) => {
    (el as HTMLButtonElement).onclick = () => send(action, i);
  });
}
let shownOffer = -1;
function swaps(x: Frame) {
  const active = x.state !== "live" && x.seats.length > 1;
  show("swaps", active);
  const offer = active ? x.offer : null;
  const sent = offer?.from === x.you;
  const invited = offer?.to === x.you;
  label(
    $("swap-text"),
    !offer
      ? "Before Ready, tap another player’s instrument to ask for a swap."
      : sent
        ? "Waiting for " + roles[offer.to] + " to swap…"
        : invited
          ? "Swap your " +
            roles[x.you] +
            " for " +
            roles[offer.from] +
            "? Everyone will need to ready up and choose recording again."
          : roles[offer.from] +
            " and " +
            roles[offer.to] +
            " are considering a swap.",
  );
  if (shownOffer === (offer?.token ?? -1)) return;
  shownOffer = offer?.token ?? -1;
  const buttons = $("swap-buttons");
  buttons.replaceChildren();
  if (!offer || (!sent && !invited)) return;
  // A replaced offer gets new buttons so an old click cannot accept it.
  const add = (text: string, action: string) => {
    const button = document.createElement("button");
    button.textContent = text;
    button.onclick = () => send(action, offer.token);
    buttons.append(button);
  };
  if (invited) add("Accept swap", "accept");
  add(sent ? "Cancel" : "Decline", "decline");
}
let renderedDecision: DecisionPress | undefined;
for (const k of ["lock", "clear"]) {
  const el = btn(k);
  let press: DecisionPress | undefined;
  el.onpointerdown = () => {
    press =
      f && !el.disabled && sameDecision(renderedDecision, f)
        ? renderedDecision
        : undefined;
  };
  const release = () => {
    press = undefined;
  };
  el.onpointercancel = release;
  window.addEventListener("blur", release);
  el.onclick = (e) => {
    const keyboard = e.detail === 0 && !(e as PointerEvent).pointerType;
    if (
      f &&
      !el.disabled &&
      sameDecision(renderedDecision, f) &&
      (keyboard || sameDecision(press, f))
    )
      send(k);
    press = undefined;
  };
}
btn("stop").onclick = () => send("stop");
btn("consent").onclick = () => send("consent", f?.consent ? 0 : 1);
btn("ready").onclick = () => {
  if (f) send("ready", f.seats.find((s) => s.role === f?.you)?.ready ? 0 : 1);
};
function discard() {
  if (url) URL.revokeObjectURL(url);
  url = "";
}
btn("save").onclick = () => {
  if (!take.confirmed || !f?.recording || ws.readyState !== 1) return;
  discard();
  url = URL.createObjectURL(new Blob([take.render()], { type: "audio/wav" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "maroon-cinco-" + f.take + ".wav";
  a.click();
};
document.addEventListener("keydown", (e) => {
  if (
    e.repeat ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.defaultPrevented ||
    (e.target instanceof Element &&
      e.target.closest("input, textarea, select, [contenteditable], a"))
  )
    return;
  const k = e.key.toUpperCase();
  if (keys.includes(k)) {
    $("pads").focus({ preventScroll: true });
    play(keys.indexOf(k));
  } else if (k === "1" || k === "2") send("cue", Number(k) - 1);
  else if (
    (k === " " || k === "BACKSPACE") &&
    f?.state === "live" &&
    !(e.target instanceof Element && e.target.closest("button")) &&
    !$("decision").hidden
  ) {
    e.preventDefault();
    const action = k === " " ? "lock" : "clear";
    if (!btn(action).disabled && sameDecision(renderedDecision, f))
      send(action);
  }
});
function label(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
function show(id: string, value: boolean) {
  $(id).hidden = !value;
}
function draw(x: Frame, now: number) {
  const b = x.bar,
    jam = x.mode === 2,
    live = x.state === "live",
    result = x.state === "result",
    me = x.seats.find((p) => p.role === x.you)!;
  const ms = live ? now - x.start - b * BAR : now % BAR,
    early = ms >= 0 && ms < 1200;
  const step = Math.floor(ms / STEP);
  const ready = audio.ctx?.state === "running";
  show("audio", !ready);
  const bow = bowFeedback(x, now);
  swaps(x);
  const jamUi = jamControls(x, now);
  root.classList.toggle("jam-live", jamUi.active);
  show("draft-label", jamUi.active);
  label($("draft-label"), jamUi.draftText);
  show("decision-note", jamUi.active);
  label($("decision-note"), jamUi.decisionText);

  roles.forEach((_, i) => {
    const p = x.seats.find((q) => q.role === i),
      button = btn("role" + i);
    button.disabled =
      live || !!x.offer || (!!p && (p === me || p.ready || me.ready));
    const changed =
      live && x.changed[i]
        ? x.current.parts[i].length
          ? "Changed"
          : "Cleared"
        : "";
    if (changed) button.dataset.change = changed;
    else delete button.dataset.change;
    button.title =
      changed || (!button.disabled && p ? "Ask to swap with " + p.name : "");
    button.classList.toggle("selected", i === x.you);
    button.classList.toggle("bow-accent", !!bow?.accents[i]);
    label(
      button.lastElementChild!,
      p
        ? (i === x.you ? "You" : p.name) +
            (p.away ? " · Away" : p.ready && !live ? " ✓" : "") +
            (bow?.accents[i] ? " · Accent" : "")
        : bow?.accents[i]
          ? "Accent"
          : "Join",
    );
    label(btn("pad" + i).lastElementChild!, labels[x.you][i]);
  });
  const leading = !jam && b % 4 === 0 && b < 24;
  const deciding = writes(b - 1, jam);
  const answer = writes(b, jam);
  const line = jam ? "Free Jam" : x.mode === 1 ? "Rhythm · No score" : "Rhythm";
  label(
    $("tag"),
    live
      ? line + " · " + (b ? "Bar " + b + " / 24" : "Count-in")
      : result
        ? "Set complete"
        : "Soundcheck · " + x.seats.length + " / 4",
  );
  label(
    $("score"),
    x.mode === 0 && (live || result) ? "Encore " + x.score + " / 6" : "",
  );
  label($("recording"), live && x.recording ? "● REC" : "");
  show("modes", !live);
  Array.from($("modes").children).forEach((el, i) => {
    el.classList.toggle("on", i === x.mode);
    (el as HTMLButtonElement).disabled = x.seats[0].role !== x.you;
  });
  show("cue", live && leading && x.you === x.leader);
  Array.from($("cue").children).forEach((el, i) => {
    el.classList.toggle("on", i === x.cue);
    (el as HTMLButtonElement).disabled = !early;
  });
  show("decision", jamUi.active || (live && deciding));
  renderedDecision = live && deciding ? { take: x.take, bar: b } : undefined;
  for (const k of ["lock", "clear"]) {
    btn(k).disabled =
      audio.waiting(x) || (jamUi.active ? !jamUi.canDecide : !early);
    btn(k).classList.toggle("on", x.choice === k);
  }
  label(
    btn("lock"),
    jamUi.active && jamUi.prior === null ? "Lock" : "Lock " + (b - 1),
  );
  label(
    btn("clear"),
    jamUi.active && jamUi.prior === null ? "Clear" : "Clear " + (b - 1),
  );
  show("snap", jam);
  label(btn("snap"), snap ? "Snap on" : "Snap off");
  const wait = audio.waiting(x);
  let phase = result
    ? "That’s a wrap"
    : x.seats.length < 2
      ? "Pick an instrument and try the pads"
      : "Ready for a set?";
  let instruction = result
    ? take.confirmed
      ? "Your mix is ready. Save before the next set."
      : take.missing
        ? "Incomplete take. Save unavailable."
        : "Switch instruments or play again."
    : x.seats.length === roles.length
      ? "All instruments taken. Keep yours or agree on a swap before Ready."
      : "Pick a free instrument. " +
        (x.seats.length === 1
          ? "A friend can join from the arcade."
          : "Ready up together to start.");
  if (live) {
    phase =
      b === 24
        ? "Band Bow"
        : b === 0
          ? "Count in"
          : jam
            ? b === 23
              ? "Last decision"
              : "Build the groove"
            : [
                "Listen",
                "Call · " + (x.current.cue ? "Offbeat" : "Steady"),
                "Answer",
                "Decide",
              ][b % 4];
    instruction = leading
      ? x.you === x.leader
        ? "Choose the next cue before beat 3."
        : roles[x.leader] + " chooses the next cue."
      : b === 24
        ? "Pick one pad before beat 3. Finish together on beat 4."
        : answer
          ? jam
            ? "Play a part. Lock the last bar before beat 3."
            : "Tap any pad on the outlined steps."
          : deciding
            ? "Lock or clear before beat 3. Wait to keep your loop."
            : "Watch the outlines. Answer on the next bar.";
    if (b === 23) instruction += " Band Bow next!";
    if (wait)
      instruction = !ready
        ? "Enable sound to rejoin."
        : "Waiting for the next downbeat…";
  }
  if (bow && live) {
    phase = bow.title;
    instruction = bow.description;
  }
  label($("bow-status"), bow ? bow.title + " " + bow.description : "");
  label($("phase"), phase);
  label($("instruction"), instruction);
  const hits = answer
    ? x.draft
    : deciding
      ? x.previous
      : x.current.parts[x.you];
  const aim = targets(x.you, x.current.cue);
  Array.from($("lane").children).forEach((el, i) => {
    const hit = hits.find((h) => h.slot === i);
    const mark =
      (!live || (!jam && (b % 4 === 1 || b % 4 === 2))) && aim.includes(i);
    const cls =
      "step" +
      (mark ? " mark" : "") +
      (i === step ? " now" : "") +
      (hit ? " hit" : "");
    if (el.className !== cls) el.className = cls;
    label(
      el,
      hit ? keys[hit.pad] : mark ? "◆" : i % 2 ? "·" : String(i / 2 + 1),
    );
  });
  label(
    $("msg"),
    bow
      ? result
        ? bow.title + " " + bow.description
        : ""
      : live
        ? b === 24
          ? x.accent >= 0
            ? "Accent chosen"
            : ""
          : deciding && !jamUi.active
            ? x.choice === "lock"
              ? "Locked"
              : x.choice === "clear"
                ? "Cleared"
                : "Keep"
            : ""
        : ready
          ? ""
          : "Enable sound to play",
  );
  show("ready", !live);
  btn("ready").disabled = !ready || x.seats.length < 2;
  label(btn("ready"), me.ready ? "Unready" : result ? "Ready again" : "Ready");
  show("consent", !live);
  btn("consent").disabled = me.ready;
  label(btn("consent"), x.consent ? "Recording allowed ✓" : "Allow recording");
  btn("consent").classList.toggle("on", x.consent);
  show("stop", live && x.recording);
  show("save", result && take.confirmed);
  show("help", !live);
  render?.(
    roles.map((_, i) => x.seats.some((p) => p.role === i && !p.away)),
    Math.exp(-Math.max(0, ms % 600) / 150),
    x.you,
    bow?.accents ?? null,
    reducedMotion.matches || result,
  );
}
function clearBowDisplay() {
  label($("bow-status"), "");
  label($("msg"), "");
  roles.forEach((_, i) => {
    const role = btn("role" + i);
    if (!f) delete role.dataset.change;
    if (!role.classList.contains("bow-accent")) return;
    role.classList.remove("bow-accent");
    if (role.lastElementChild?.textContent?.endsWith(" · Accent"))
      label(
        role.lastElementChild,
        role.lastElementChild.textContent.slice(0, -9),
      );
    else if (role.lastElementChild?.textContent === "Accent")
      label(role.lastElementChild, "Join");
  });
  render?.([false, false, false, false], 0, -1, null, reducedMotion.matches);
}
function connect() {
  show("rejoin", false);
  label($("phase"), "Joining…");
  ws = new WebSocket(sites.api.replace(/^http/, "ws") + "/socket");
  ws.onmessage = (e) => {
    const x = JSON.parse(e.data) as Frame;
    const t = performance.now(),
      delta = x.now - t;
    if (!f || t - received > 800) {
      offset = delta;
      audio.reset();
    } else offset = Math.max(delta, offset - 0.3);
    received = t;
    f = x;
    if (x.ping) send("ping");
    take.update(x);
    if (!take.confirmed) discard();
  };
  ws.onclose = (e) => {
    audio.reset();
    take.clear();
    discard();
    f = undefined;
    renderedDecision = undefined;
    root.classList.remove("jam-live");
    show("draft-label", false);
    show("decision-note", false);
    clearBowDisplay();
    label($("phase"), "Off stage");
    label($("instruction"), e.reason || "Connection lost. Rejoin when ready.");
    for (const id of [
      "swaps",
      "save",
      "ready",
      "consent",
      "recording",
      "stop",
      "decision",
      "cue",
      "modes",
    ])
      show(id, false);
    show("rejoin", true);
  };
}
btn("rejoin").onclick = connect;
document.addEventListener("visibilitychange", () => {
  audio.reset();
  // Refresh the server clock before scheduling after tab restoration.
  received = -Infinity;
  lastTick = -Infinity;
  renderedDecision = undefined;
});
window.addEventListener("pagehide", () => {
  audio.reset();
  discard();
  take.clear();
  ws.close();
});
setInterval(() => {
  const t = performance.now();
  if (!f || document.hidden) return;
  if (t - received > 900) {
    audio.reset();
    if ($("bow-status").textContent) {
      clearBowDisplay();
      label($("instruction"), "Waiting for a fresh band snapshot.");
    }
    label($("phase"), "Waiting for the band…");
    return;
  }
  audio.pump(f, t + offset, document.hidden);
  if (t - lastTick >= 55) {
    draw(f, t + offset);
    lastTick = t;
  }
  if (f.state !== "live" && audio.ctx?.state === "running") {
    const beat = Math.floor((t + offset) / 600);
    if (beat !== practiceBeat) {
      practiceBeat = beat;
      audio.play(5, beat % 4 === 0 ? 1 : 0, 0, true);
    }
  }
}, 22);
let practiceBeat = -1;
connect();
