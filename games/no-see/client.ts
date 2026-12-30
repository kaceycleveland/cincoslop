import { browserSites } from "../../apps/sites.ts";
import type { Frame, Call } from "./round.ts";
import { display } from "./display.ts";
import "./style.css";

document.title = "No See · Cinco";
document.body.innerHTML = `
<header><a href="${browserSites().origin()}">‹ CINCO</a><strong><i>///</i> NO SEE</strong><span id="link">CONNECTING</span></header>
<main>
<section id="status"><div><small id="leg">COASTAL RUN</small><b id="role">Two seats</b></div>
<div id="track"><small id="progress">GATES</small><div id="gates"></div></div>
<div><small>TIME LEFT</small><b id="time">40.0</b></div></section>
<section id="view"><div id="canvas"></div><div id="rain"></div>
<div id="overlay"><small id="eyebrow">NIGHT CROSSING</small><h1 id="title">Connecting.</h1><p id="info"></p><button hidden id="ready">Ready</button></div>
</section>
<section id="strip"><div><small>KM/H</small><b id="speed">00</b><span id="turn">↑</span><small id="pedal"></small></div>
<div id="live" aria-live="polite"><small>NOW</small><b id="active">-</b></div>
<div><small id="preview-label">NEXT</small><b id="preview">-</b></div></section>
<p id="hint">One drives. One sees.</p>
<nav aria-label="Controls"></nav>
</main>`;
const el = (id: string) => document.getElementById(id)!;
const set = (id: string, v: string) => {
  if (el(id).textContent !== v) el(id).textContent = v;
};
const screen = display(el("canvas"));
const nav = document.querySelector("nav")!;
const options: Record<Call, [string, string, string]> = {
  left: ["←", "Left", "A"],
  right: ["→", "Right", "D"],
  now: ["●", "Now", "Space"],
  straight: ["↑", "Straight", "W"],
  brake: ["■", "Brake", "S"],
};
const keys: Record<string, Call> = {
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  KeyW: "straight",
  ArrowUp: "straight",
  KeyS: "brake",
  ArrowDown: "brake",
  Space: "now",
};
const held = new Map<string, Call>();
const pressed = (c: Call) => [...held.values()].includes(c);
let frame: Frame | undefined,
  socket: WebSocket,
  mode = "",
  closed = false,
  retry = 0;
const events = new AbortController(),
  opts = { signal: events.signal };
function send(data: object) {
  if (
    frame &&
    socket.readyState === WebSocket.OPEN &&
    socket.bufferedAmount < 1024
  )
    socket.send(JSON.stringify({ ...data, epoch: frame.epoch }));
}
function drive() {
  if (!frame?.driving || !["waiting", "run"].includes(frame.phase)) return;
  send({
    type: "drive",
    turn: +pressed("right") - +pressed("left"),
    pedal: pressed("brake") ? -1 : +pressed("straight"),
  });
}
function highlight() {
  for (const button of nav.querySelectorAll("button"))
    button.classList.toggle("down", pressed(button.dataset.code as Call));
}
function clear() {
  held.clear();
  highlight();
  drive();
}
function press(key: string, c: Call) {
  if (
    !frame ||
    !(frame.phase === "run" || (frame.phase === "waiting" && frame.driving))
  )
    return;
  held.set(key, c);
  highlight();
  drive();
  if (!frame.driving) send({ type: "call", code: c });
}
function release(key: string) {
  if (held.delete(key)) {
    highlight();
    drive();
  }
}
function controls(driving: boolean) {
  const list: Call[] = driving
    ? ["left", "right", "brake", "straight"]
    : ["left", "right", "now", "straight", "brake"];
  nav.replaceChildren();
  for (const c of list) {
    const [icon, name, key] = options[c];
    const button = document.createElement("button");
    button.dataset.code = c;
    const label = driving && c === "straight" ? "Gas" : name;
    button.innerHTML =
      "<em>" + icon + "</em>" + label + "<kbd>" + key + "</kbd>";
    button.onpointerdown = (e) => {
      e.preventDefault();
      if (e.button !== 0) return;
      button.setPointerCapture(e.pointerId);
      press("p" + e.pointerId, c);
    };
    button.onpointerup =
      button.onpointercancel =
      button.onlostpointercapture =
        (e) => release("p" + e.pointerId);
    button.onclick = (e) => {
      if (!e.detail && !(e as PointerEvent).pointerType && !driving) {
        press("accessible", c);
        release("accessible");
      }
    };
    nav.append(button);
  }
}
window.addEventListener(
  "keydown",
  (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if ((e.code === "Enter" || e.code === "Space") && !el("ready").hidden) {
      e.preventDefault();
      if (!e.repeat) el("ready").click();
      return;
    }
    const c = keys[e.code];
    if (!c) return;
    e.preventDefault();
    if (!e.repeat) press(e.code, c);
  },
  opts,
);
window.addEventListener("keyup", (e) => release(e.code), opts);
window.addEventListener("blur", clear, opts);
document.addEventListener("visibilitychange", clear, opts);
el("ready").onclick = () => send({ type: "ready" });
const phrase = (s: string) =>
  s ? options[s as Call][0] + " " + options[s as Call][1] : "-";
function overlay(
  title: string,
  info = "",
  tag = "NIGHT CROSSING",
  button = "",
) {
  el("overlay").hidden = !title;
  set("eyebrow", tag);
  set("title", title);
  set("info", info);
  el("ready").hidden = !button;
  set("ready", button);
}
function render(f: Frame) {
  const prev = frame;
  frame = f;
  if (prev?.epoch !== f.epoch || prev?.phase !== f.phase) {
    held.clear();
    highlight();
  }
  const role = f.driving ? "Driver" : "Passenger";
  if (role !== mode) {
    mode = role;
    controls(f.driving);
  }
  screen.set(f);
  document.body.dataset.road = String(!!f.road);
  document.body.dataset.driver = String(f.driving);
  set("link", f.seats.length + " / 2   •   " + role);
  set("role", role);
  set("leg", "LEG 0" + f.leg + " / 02");
  set("time", (f.left / 20).toFixed(1));
  set(
    "progress",
    f.gates + " / 5 GATES   ·   " + f.hits + " HIT" + (f.hits === 1 ? "" : "S"),
  );
  if (el("gates").childElementCount !== 5)
    el("gates").innerHTML = "<i></i>".repeat(5);
  Array.from(el("gates").children).forEach((v, i) =>
    v.classList.toggle("passed", i < f.gates),
  );
  set("speed", String(Math.round(f.speed * 3.6)).padStart(2, "0"));
  set("pedal", f.pedal === 1 ? "GAS" : f.pedal === -1 ? "BRAKE" : "COAST");
  set("turn", f.wheel < -0.01 ? "↶" : f.wheel > 0.01 ? "↷" : "↑");
  el("turn").style.transform = "rotate(" + f.wheel * 38 + "deg)";
  set("active", phrase(f.active));
  set("preview", phrase(f.preview));
  // Use only the server's remaining ticks, never a second client timer.
  const ticks = !f.driving && f.preview ? f.previewTicks : 0;
  set(
    "preview-label",
    ticks > 0
      ? "NEXT · " + (ticks < 20 ? "<1s" : Math.ceil(ticks / 20) + "s")
      : "NEXT",
  );
  el("live").className = f.active;
  const sec = Math.ceil(f.delay / 20);
  const mine = f.seats.find((s) => s.me)!,
    friend = f.seats.find((s) => !s.me);
  const names = f.seats
    .map((s) => s.name + " · " + (s.driver ? "Driver" : "Passenger"))
    .join("   /   ");
  const guide = f.driving
    ? "Follow NOW. Hold gas to go. Release steering on STRAIGHT."
    : "Stage left or right, then tap NOW. Call STRAIGHT to stop turning.";
  set("hint", guide);
  const summary = f.results
    .map(
      (s) =>
        s.name +
        "   " +
        (s.finished ? (s.ticks / 20).toFixed(2) + " s" : s.gates + "/5 gates") +
        "   ·   " +
        s.hits +
        " hits",
    )
    .join("\n");
  nav.toggleAttribute(
    "inert",
    !(f.phase === "run" || (f.phase === "waiting" && f.driving)),
  );
  switch (f.phase) {
    case "waiting":
      if (!friend) {
        overlay(
          "Waiting for passenger",
          "Test the wheel and pedals while a friend joins.",
          "UNSCORED  /  CONTROL CHECK",
        );
        break;
      }
      overlay(
        mine.ready
          ? "Waiting for " + friend.name
          : "You are the " + role.toLowerCase(),
        guide,
        names,
        mine.ready ? "" : "Ready",
      );
      break;
    case "results": {
      const win = f.results.every((r) => r.finished);
      const total = win
        ? "Together in " +
          (f.results.reduce((a, r) => a + r.ticks, 0) / 20).toFixed(2) +
          " s"
        : "Try another crossing";
      overlay(
        win
          ? f.results.every((r) => !r.hits)
            ? "Clean Run"
            : "Both across"
          : "Time ran out",
        summary,
        mine.ready ? "Waiting for rematch" : total,
        mine.ready ? "" : "Rematch",
      );
      break;
    }
    case "paused":
      overlay("Reconnecting · " + sec, "Your seats and time are held.");
      break;
    case "resume":
    case "countdown":
      overlay(String(sec), guide, names);
      break;
    case "recovery":
      overlay(
        "Impact",
        "Release controls. Press again to go.",
        "RESET  /  1 SECOND",
      );
      break;
    case "swap":
      overlay(
        "Swap seats · " + sec,
        summary + "\n" + guide,
        "NOW PLAYING  /  " + role,
      );
      break;
    default:
      overlay("");
  }
}
function connect() {
  socket = new WebSocket(browserSites().api.replace(/^http/, "ws") + "/socket");
  socket.onmessage = (e) => render(JSON.parse(e.data));
  socket.onclose = (e) => {
    frame = undefined;
    screen.set(undefined);
    clear();
    if (closed) return;
    const reason: Record<number, string> = {
      4001: "Sign in again",
      4002: "Already playing in another tab",
      4003: "Both seats are taken",
      4004: "Invalid controls",
      4008: "Too many inputs",
    };
    set("preview-label", "NEXT");
    set("link", "OFFLINE");
    overlay(
      reason[e.code] ?? "Reconnecting.",
      reason[e.code]
        ? "Return to Cinco and try again."
        : "Waiting for a connection.",
    );
    if (!reason[e.code]) retry = window.setTimeout(connect, 900);
  };
}
connect();
const interval = setInterval(() => {
  if (frame?.driving && ["waiting", "run"].includes(frame.phase)) drive();
  else send({ type: "ping" });
}, 50);
window.addEventListener(
  "pagehide",
  () => {
    closed = true;
    events.abort();
    clearInterval(interval);
    clearTimeout(retry);
    socket.close();
    screen.dispose();
  },
  { once: true },
);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
