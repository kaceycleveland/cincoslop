import * as T from "three";
import { browserSites } from "../../apps/sites.ts";
import {
  type Frame,
  type ViewPlayer,
  HALF_X,
  HALF_Z,
  TICKS,
  SQUAT,
  DEADLINE,
  WINDUP,
  COVER,
  COOL,
} from "./round.ts";
import game from "./game.json";
import "./play.css";
document.title = game.name + " • Cinco";
document.body.innerHTML = `<header><a href="${browserSites().origin()}">← CINCO</a><div class="brand"><strong>POOPY SCOOPY</strong><small>THE GREAT GARDEN SHOWDOWN</small></div><span id="count">0 / 10</span></header>
<main id="yard"><div id="labels"></div><div class="top"><span id="phase" role="status">CONNECTING</span><div id="timer" class="meter"><i></i></div><span id="whistle"></span></div><aside id="score" aria-label="Scoreboard"></aside><div id="center" role="status"></div></main>
<footer><div id="stick" aria-label="Touch movement"><div id="knob"></div><span>MOVE</span></div><div class="info"><strong id="role">WAITING</strong><span id="tip">WASD · SPACE / touch controls</span><div class="meter"><i id="cool"></i></div><small id="help">A scoop must start before a pile lands!</small></div><button id="action" type="button" aria-label="Action" disabled>WAIT</button></footer>`;
const el = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E;
const yard = el("yard"),
  labels = el("labels"),
  phase = el("phase"),
  whistle = el("whistle"),
  center = el("center"),
  score = el("score"),
  role = el("role"),
  tip = el("tip"),
  help = el("help"),
  count = el("count"),
  cool = el("cool"),
  timer = el("timer").querySelector("i") as HTMLElement,
  stick = el("stick"),
  knob = el("knob"),
  action = el<HTMLButtonElement>("action");
const scene = new T.Scene();
scene.background = new T.Color(0xbdd797);
const camera = new T.OrthographicCamera(-11, 11, 8, -8, 0.1, 80);
camera.position.set(0, 18, 12);
camera.lookAt(0, 0, 0);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
yard.prepend(renderer.domElement);
scene.add(new T.HemisphereLight(0xfff4d3, 0x789b72, 2.3));
const sun = new T.DirectionalLight(0xffe59a, 2.5);
sun.position.set(-8, 15, 5);
scene.add(sun);
const geometry = {
  box: new T.BoxGeometry(1, 1, 1),
  ball: new T.SphereGeometry(0.5, 12, 9),
  cyl: new T.CylinderGeometry(0.5, 0.5, 1, 14),
  cone: new T.ConeGeometry(0.5, 1, 10),
  ring: new T.RingGeometry(0.9, 1, 48),
};
const mats = new Map<string, T.MeshStandardMaterial>();
const mat = (c: number) => {
  const k = String(c);
  let m = mats.get(k);
  if (!m) {
    m = new T.MeshStandardMaterial({ color: c, roughness: 0.8 });
    mats.set(k, m);
  }
  return m;
};
function mesh(
  g: keyof typeof geometry,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  parent: T.Object3D = scene,
) {
  const m = new T.Mesh(geometry[g], mat(c));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}
function box(
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  p: T.Object3D = scene,
) {
  return mesh("box", c, x, y, z, w, h, d, p);
}
function ball(
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  p: T.Object3D = scene,
) {
  return mesh("ball", c, x, y, z, w, h, d, p);
}
const grass = 0x79ad58,
  grass2 = 0x86b764,
  white = 0xfff2d9,
  wood = 0xd5b281,
  soil = 0x76503a,
  leaf = 0x47764d;
box(0x9ec377, 0, -0.18, 0, 23, 0.27, 15.5);
box(grass, 0, -0.08, 0, 16, 0.15, 10);
for (let x = -7.5; x < 8; x += 1)
  for (let z = -4.5; z < 5; z += 1)
    if ((Math.floor(x + 8) + Math.floor(z + 5)) % 2 === 0)
      box(grass2, x, 0.001, z, 1, 0.002, 1);
for (const z of [-5.04, 5.04]) box(white, 0, 0.02, z, 16.12, 0.035, 0.085);
for (const x of [-8.04, 8.04]) box(white, x, 0.02, 0, 0.085, 0.035, 10.1);
for (const x of [-8.8, 8.8]) {
  box(wood, x, 0.42, 0, 0.16, 0.18, 12);
  box(wood, x, 0.9, 0, 0.16, 0.18, 12);
  for (let z = -5.8; z <= 5.8; z += 0.7) box(white, x, 0.55, z, 0.2, 1.1, 0.24);
}
for (const z of [-5.9, 5.9]) {
  box(wood, 0, 0.42, z, 17.5, 0.18, 0.16);
  for (let x = -8.5; x <= 8.5; x += 0.7) box(white, x, 0.55, z, 0.24, 1.1, 0.2);
}
function flower(x: number, z: number, c: number) {
  mesh("cyl", leaf, x, 0.22, z, 0.08, 0.44, 0.08);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ball(
      c,
      x + Math.cos(a) * 0.13,
      0.48,
      z + Math.sin(a) * 0.13,
      0.22,
      0.13,
      0.22,
    );
  }
  ball(0xffd65b, x, 0.52, z, 0.16, 0.1, 0.16);
}
box(wood, -5.5, 0.14, -6.65, 4, 0.28, 1.1);
box(soil, -5.5, 0.3, -6.65, 3.7, 0.06, 0.9);
for (let i = 0; i < 10; i++)
  flower(-7.05 + i * 0.34, -6.65, [0xfac75c, 0xf38b85, 0xf7eedc][i % 3]);
mesh("cyl", 0x67b6d5, 5.6, 0.12, -6.65, 2.65, 0.24, 1.1);
mesh("cyl", 0x9fdfe7, 5.6, 0.25, -6.65, 2.1, 0.04, 0.78);
const flamingo = new T.Group();
flamingo.position.set(6.6, 0, 6.5);
scene.add(flamingo);
for (const x of [-0.11, 0.11])
  box(0xf2a0aa, x, 0.55, 0, 0.065, 1.1, 0.065, flamingo);
ball(0xf37f9e, 0, 1.13, 0, 0.7, 0.42, 0.45, flamingo);
box(0xf37f9e, 0.26, 1.45, 0, 0.14, 0.57, 0.14, flamingo);
ball(0xf5a1ad, 0.35, 1.75, 0, 0.28, 0.25, 0.23, flamingo);
ball(0x352d32, 0.48, 1.7, 0, 0.2, 0.13, 0.13, flamingo);
for (const [x, z] of [
  [-9.7, -5.8],
  [9.7, 5.8],
  [-9.6, 5.8],
  [9.7, -5.8],
]) {
  mesh("cyl", soil, x, 0.62, z, 0.44, 1.24, 0.44);
  ball(leaf, x, 1.69, z, 1.68, 1.75, 1.68);
  ball(0x6b9e57, x + 0.33, 2.1, z - 0.13, 1.4, 1.45, 1.4);
}
// Batch the static yard by material/geometry. This keeps the original shapes
// while avoiding hundreds of draw calls on phones and software renderers.
const staticGroups = new Map<string, T.Mesh[]>();
const staticInstances: T.InstancedMesh[] = [];
scene.updateMatrixWorld(true);
scene.traverse((o) => {
  if (o instanceof T.Mesh && !Array.isArray(o.material)) {
    const key = o.geometry.uuid + "/" + o.material.uuid;
    const list = staticGroups.get(key) ?? [];
    list.push(o);
    staticGroups.set(key, list);
  }
});
for (const list of staticGroups.values()) {
  if (list.length < 2) continue;
  const group = new T.InstancedMesh(
    list[0].geometry,
    list[0].material,
    list.length,
  );
  list.forEach((m, i) => {
    group.setMatrixAt(i, m.matrixWorld);
    m.removeFromParent();
  });
  group.instanceMatrix.needsUpdate = true;
  group.computeBoundingSphere();
  scene.add(group);
  staticInstances.push(group);
}
staticGroups.clear();
const palette = [
    0xe87560, 0x3f9bb9, 0xf0ba51, 0x8965b7, 0x58ad92, 0xd987b2, 0x5688d1,
    0xe48445, 0xbbb652, 0x856e5d,
  ],
  furs = [0xc88b4f, 0xe0b171, 0x746451, 0xc9c0aa, 0xc78261];
type Avatar = {
  root: T.Group;
  dog: T.Group;
  person: T.Group;
  dogBody: T.Group;
  tail: T.Mesh;
  shadow: T.Mesh;
  ring: T.Mesh;
  marker: HTMLElement;
  arrow: T.Mesh;
  label: HTMLElement;
  lastX: number;
  lastZ: number;
};
const avatars = new Map<number, Avatar>();
function avatar(p: ViewPlayer) {
  let a = avatars.get(p.serial);
  if (a) return a;
  const root = new T.Group(),
    dog = new T.Group(),
    person = new T.Group(),
    dogBody = new T.Group();
  root.add(dog, person);
  dog.add(dogBody);
  scene.add(root);
  root.position.set(p.x, 0, p.z);
  const c = palette[p.seat % 10],
    fur = furs[p.seat % furs.length],
    dark = 0x584238;
  ball(fur, 0, 0.55, 0, 0.78, 0.65, 1.15, dogBody);
  ball(fur, 0, 0.82, 0.57, 0.64, 0.63, 0.62, dogBody);
  ball(white, 0, 0.72, 0.84, 0.44, 0.33, 0.49, dogBody);
  ball(0x443331, 0, 0.81, 1.03, 0.19, 0.15, 0.16, dogBody);
  for (const s of [-1, 1]) {
    const ear = ball(dark, s * 0.3, 0.83, 0.52, 0.22, 0.56, 0.22, dogBody);
    ear.rotation.z = s * 0.35;
    ball(0x30281f, s * 0.18, 0.91, 0.82, 0.095, 0.11, 0.07, dogBody);
    for (const z of [-0.32, 0.3])
      box(fur, s * 0.25, 0.21, z, 0.18, 0.42, 0.21, dogBody);
  }
  const tail = ball(fur, 0, 0.73, -0.66, 0.19, 0.22, 0.63, dogBody);
  tail.rotation.x = 0.5;
  box(c, 0, 0.68, 0.3, 0.64, 0.12, 0.18, dogBody);
  ball(c, 0, 1.02, 0, 0.73, 0.84, 0.46, person);
  ball(0xf2c594, 0, 1.62, 0.05, 0.55, 0.6, 0.51, person);
  ball(0x624530, 0, 1.89, 0.03, 0.58, 0.27, 0.54, person);
  for (const s of [-1, 1]) {
    box(0x415262, s * 0.17, 0.38, 0, 0.23, 0.72, 0.28, person);
    ball(0x674e34, s * 0.17, 0.08, 0.09, 0.28, 0.15, 0.46, person);
    ball(0xf2c594, s * 0.45, 1.06, 0.21, 0.23, 0.55, 0.26, person);
  }
  box(0xe8b62f, 0.47, 0.69, 0.54, 0.12, 0.13, 1.1, person);
  box(0xf6cc4e, 0.47, 0.4, 1.04, 0.67, 0.18, 0.58, person);
  box(0xf6cc4e, 0.78, 0.53, 1.06, 0.08, 0.29, 0.57, person);
  box(0xf6cc4e, 0.16, 0.53, 1.06, 0.08, 0.29, 0.57, person);
  const shadow = mesh("cyl", 0x5a8c48, 0, 0.015, 0, 1.3, 0.018, 1.0, root);
  const ring = new T.Mesh(
    geometry.ring,
    new T.MeshBasicMaterial({
      color: 0xffe29a,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.85,
    }),
  );
  ring.position.y = 0.045;
  root.add(ring);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  const arrow = mesh("cone", 0xffffff, 0, 2.35, 0, 0.4, 0.35, 0.4, root);
  arrow.rotation.x = Math.PI;
  const marker = document.createElement("div");
  marker.className = "label";
  const label = document.createElement("span");
  marker.append(label);
  labels.append(marker);
  a = {
    root,
    dog,
    person,
    dogBody,
    tail,
    shadow,
    ring,
    marker,
    arrow,
    label,
    lastX: p.x,
    lastZ: p.z,
  };
  avatars.set(p.serial, a);
  return a;
}
const circles = new Map<number, T.Mesh>();
const piles = new Map<number, T.Group>();
const ringMat = new T.MeshBasicMaterial({
  color: 0xffd75d,
  side: T.DoubleSide,
  transparent: true,
  opacity: 0.78,
});
const activeMat = new T.MeshBasicMaterial({
  color: 0xfff8d8,
  side: T.DoubleSide,
  transparent: true,
  opacity: 1,
});
const pileMat = 0x76462e;
let frame: Frame | null = null,
  serial = 0,
  seat = -1,
  closed = false,
  phaseKey = "",
  lastFrameTime = 0,
  anim = 0;
let sx = 0,
  sz = 0,
  movePointer: number | null = null,
  actionPointer: number | null = null;
const keys = new Set<string>(),
  movement = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);
const socket = new WebSocket(
  browserSites().api.replace(/^http/, "ws") + "/socket",
);
const me = () => frame?.players.find((p) => p.serial === serial);
function send() {
  if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 1200)
    return;
  let x =
      sx +
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft")),
    z =
      sz +
      Number(keys.has("KeyS") || keys.has("ArrowDown")) -
      Number(keys.has("KeyW") || keys.has("ArrowUp"));
  const n = Math.max(1, Math.hypot(x, z));
  socket.send(
    JSON.stringify({
      x: x / n,
      z: z / n,
      action: actionPointer !== null || keys.has("Space"),
    }),
  );
}
function clear() {
  keys.clear();
  sx = sz = 0;
  movePointer = actionPointer = null;
  knob.style.transform = "translate(-50%,-50%)";
  action.classList.remove("pressed");
  send();
}
const events = new AbortController(),
  opts = { signal: events.signal };
const interval = setInterval(send, 50);
socket.onmessage = (e) => {
  const data = JSON.parse(String(e.data));
  if (typeof data.you === "number") {
    seat = data.you;
    serial = data.serial;
    return;
  }
  if (frame && data.tick <= frame.tick) return;
  frame = data as Frame;
  lastFrameTime = performance.now();
  const p = me(),
    key = frame.phase + ":" + frame.whistle + ":" + p?.role;
  if (key !== phaseKey) {
    phaseKey = key;
    clear();
  }
  updateHud();
};
socket.onclose = () => {
  closed = true;
  clear();
  phase.textContent = "DISCONNECTED";
  center.textContent = "Refresh to rejoin";
  action.disabled = true;
};
socket.onerror = () => {
  phase.textContent = "CONNECTION ERROR";
};
addEventListener(
  "keydown",
  (e) => {
    if (!movement.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) {
      keys.add(e.code);
      send();
    }
  },
  opts,
);
addEventListener(
  "keyup",
  (e) => {
    if (movement.has(e.code)) {
      e.preventDefault();
      keys.delete(e.code);
      send();
    }
  },
  opts,
);
addEventListener("blur", clear, opts);
document.addEventListener(
  "visibilitychange",
  () => {
    if (document.hidden) clear();
  },
  opts,
);
function stickMove(e: PointerEvent) {
  const r = stick.getBoundingClientRect(),
    dx = (e.clientX - r.left - r.width / 2) / (r.width * 0.37),
    dz = (e.clientY - r.top - r.height / 2) / (r.height * 0.37),
    n = Math.max(1, Math.hypot(dx, dz));
  sx = dx / n;
  sz = dz / n;
  knob.style.transform = `translate(calc(-50% + ${sx * 32}px),calc(-50% + ${sz * 32}px))`;
}
stick.addEventListener(
  "pointerdown",
  (e) => {
    if (movePointer !== null) return;
    e.preventDefault();
    movePointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    stickMove(e);
    send();
  },
  opts,
);
stick.addEventListener(
  "pointermove",
  (e) => {
    if (e.pointerId === movePointer) stickMove(e);
  },
  opts,
);
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const)
  stick.addEventListener(
    ev,
    (e) => {
      if (e.pointerId !== movePointer) return;
      movePointer = null;
      sx = sz = 0;
      knob.style.transform = "translate(-50%,-50%)";
      send();
    },
    opts,
  );
action.addEventListener(
  "pointerdown",
  (e) => {
    if (actionPointer !== null || action.disabled) return;
    e.preventDefault();
    actionPointer = e.pointerId;
    action.setPointerCapture(e.pointerId);
    action.classList.add("pressed");
    send();
  },
  opts,
);
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const)
  action.addEventListener(
    ev,
    (e) => {
      if (e.pointerId !== actionPointer) return;
      actionPointer = null;
      action.classList.remove("pressed");
      send();
    },
    opts,
  );
let scoreboardKey = "";
function updateHud() {
  if (!frame || closed) return;
  const p = me(),
    f = frame,
    t = f.tick - f.phaseAt,
    playing = f.phase === "play" || f.phase === "waiting";
  count.textContent =
    f.players.filter((x) => x.serial > 0 && x.connected).length + " / 10";
  whistle.textContent = f.whistles
    ? "WHISTLE " + (f.whistle + 1) + " / " + f.whistles
    : "PRACTICE";
  phase.textContent =
    f.phase === "waiting"
      ? "WAITING FOR A FRIEND"
      : f.phase === "countdown"
        ? "STARTING IN " + Math.max(1, Math.ceil((60 - t) / TICKS))
        : f.phase === "play"
          ? "GO!"
          : f.phase === "reveal"
            ? "SWAP ROLES"
            : f.status.toUpperCase();
  timer.style.width =
    (f.phase === "play"
      ? Math.max(0, 1 - t / DEADLINE)
      : f.phase === "countdown"
        ? 1 - t / 60
        : 1) *
      100 +
    "%";
  role.textContent =
    p?.role === "dog"
      ? "🐾 DOG"
      : p?.role === "scooper"
        ? "SCOOPER"
        : "WATCHING";
  const dog = p?.role === "dog",
    usable = playing && p?.role !== "watch" && !!p && !p.done;
  // A scooper can keep moving and collect multiple piles; dog cannot poop twice.
  action.disabled = !usable;
  action.textContent = dog ? "PAW" : "SCOOP";
  const cd = p ? Math.max(0, p.cooldown - f.tick) : 0;
  cool.style.width =
    (dog
      ? p?.squat !== null && p?.squat !== undefined
        ? Math.min(1, (f.tick - p.squat) / SQUAT)
        : p?.done
          ? 1
          : 0
      : 1 - Math.min(1, cd / COOL)) *
      100 +
    "%";
  tip.textContent = dog
    ? p?.done
      ? "Pile dropped! Run!"
      : p?.squat !== null
        ? "Hold to finish / release early to bluff"
        : f.own?.fake
          ? "Hold SPACE / PAW to squat · 1 fake"
          : "Hold to squat · no fake left"
    : p?.role === "scooper"
      ? cd
        ? "Rearming scoop…"
        : "Tap SPACE / SCOOP before the poop lands"
      : "Playing next round";
  if (f.phase === "result")
    tip.textContent =
      "New match in " + Math.max(1, Math.ceil((100 - t) / TICKS)) + "s";
  help.textContent = dog
    ? "A real squat takes 1.2s. Fake once, then commit."
    : "Windup 0.8s · fixed circle · keep moving";
  center.textContent =
    f.phase === "result"
      ? f.players
          .filter((x) => f.winners.includes(x.seat))
          .map((x) => x.name)
          .join(" & ") + " won!"
      : f.phase === "reveal"
        ? dog
          ? "YOUR TURN TO POOP"
          : "YOUR TURN TO SCOOP"
        : f.phase === "countdown"
          ? f.status
          : f.phase === "waiting"
            ? f.status.includes("void")
              ? f.status
              : "Practice on the training pup"
            : p?.role === "watch"
              ? "Playing next round"
              : "";
  // The completed leaderboard contains the actual round roster, not late spectators.
  const boardPlayers = f.players.filter(
    (p) => p.serial > 0 && (f.phase !== "result" || p.role !== "watch"),
  );
  const nextScoreKey = JSON.stringify(
    boardPlayers.map((p) => [p.serial, p.name, p.connected, p.score]),
  );
  if (nextScoreKey === scoreboardKey) return;
  scoreboardKey = nextScoreKey;
  const items = boardPlayers
    .slice()
    .sort((a, b) => b.score - a.score || a.seat - b.seat)
    .map((x) => {
      const row = document.createElement("div");
      row.className = "score-row" + (x.serial === serial ? " self" : "");
      const c = document.createElement("i");
      c.style.background = "#" + palette[x.seat].toString(16).padStart(6, "0");
      const n = document.createElement("span");
      n.textContent = x.name + (x.connected ? "" : " (away)");
      const v = document.createElement("b");
      v.textContent = String(x.score);
      row.append(c, n, v);
      return row;
    });
  score.replaceChildren(...items);
}
const vec = new T.Vector3();
function project(e: HTMLElement, x: number, y: number, z: number) {
  vec.set(x, y, z).project(camera);
  e.style.transform = `translate(${(vec.x * 0.5 + 0.5) * yard.clientWidth}px,${(-vec.y * 0.5 + 0.5) * yard.clientHeight}px) translate(-50%,-100%)`;
}
const eventEls: HTMLElement[] = [];
let lastDraw = 0;
function render() {
  anim = requestAnimationFrame(render);
  if (performance.now() - lastDraw < 30) return;
  lastDraw = performance.now();
  const f = frame;
  if (f) {
    const live = new Set(
        f.players.filter((p) => p.role !== "watch").map((p) => p.serial),
      ),
      cl = new Set<number>(),
      pl = new Set<number>();
    for (const [s, a] of avatars)
      if (!live.has(s)) {
        scene.remove(a.root);
        (a.ring.material as T.Material).dispose();
        a.marker.remove();
        avatars.delete(s);
      }
    const now = performance.now(),
      lag = Math.min(1, (now - lastFrameTime) / 50);
    for (const p of f.players) {
      if (p.role === "watch") continue;
      const a = avatar(p),
        dog = p.role === "dog",
        squatting = p.squat !== null;
      a.dog.visible = dog;
      a.person.visible = !dog;
      a.root.visible = true;
      a.arrow.visible = p.serial === serial;
      const dx = p.x - a.root.position.x,
        dz = p.z - a.root.position.z;
      const moving = Math.hypot(dx, dz) > 0.025;
      if (Math.hypot(dx, dz) > 1) a.root.position.set(p.x, 0, p.z);
      else
        a.root.position.set(
          a.root.position.x + dx * 0.38,
          0,
          a.root.position.z + dz * 0.38,
        );
      a.root.rotation.y = Math.atan2(p.fx, p.fz);
      a.dogBody.scale.y = squatting ? 0.66 : 1;
      a.dogBody.position.y = squatting ? 0.02 : 0;
      a.tail.rotation.y = squatting ? 0 : Math.sin(now * 0.013) * 0.55;
      a.person.position.y = moving ? Math.abs(Math.sin(now * 0.018)) * 0.06 : 0;
      a.ring.visible = squatting || (dog && !p.done && f.phase === "play");
      (a.ring.material as T.MeshBasicMaterial).color.setHex(
        squatting ? 0xffe29a : 0xf4f2ce,
      );
      a.ring.scale.setScalar(
        squatting
          ? 0.72 + 0.65 * Math.min(1, (f.tick - p.squat! + lag) / SQUAT)
          : 0.65 +
              0.65 * Math.max(0, 1 - (f.tick - f.phaseAt + lag) / DEADLINE),
      );
      a.label.textContent = (dog ? "🐾 " : "▰ ") + p.name;
      a.marker.classList.toggle("me", p.serial === serial);
      a.marker.classList.toggle("away", !p.connected);
      project(
        a.marker,
        a.root.position.x,
        dog ? 1.55 : 2.15,
        a.root.position.z,
      );
      if (p.circle) {
        cl.add(p.serial);
        let m = circles.get(p.serial);
        if (!m) {
          m = new T.Mesh(geometry.ring, ringMat);
          m.rotation.x = -Math.PI / 2;
          scene.add(m);
          circles.set(p.serial, m);
        }
        const age = f.tick - p.circle.start;
        m.position.set(p.circle.x, 0.045, p.circle.z);
        m.scale.setScalar(2);
        m.material =
          age >= WINDUP && age < WINDUP + COVER ? activeMat : ringMat;
      }
    }
    for (const [s, m] of circles)
      if (!cl.has(s)) {
        scene.remove(m);
        circles.delete(s);
      }
    for (const p of f.piles) {
      pl.add(p.owner);
      let group = piles.get(p.owner);
      if (!group) {
        group = new T.Group();
        scene.add(group);
        piles.set(p.owner, group);
        ball(pileMat, 0, 0.18, 0, 0.61, 0.34, 0.54, group);
        ball(0x9a6841, 0.06, 0.38, 0, 0.43, 0.29, 0.37, group);
        ball(0x7a492d, -0.02, 0.55, 0.01, 0.24, 0.24, 0.24, group);
      }
      group.position.set(p.x, 0, p.z);
    }
    for (const [s, g] of piles)
      if (!pl.has(s)) {
        scene.remove(g);
        piles.delete(s);
      }
    while (eventEls.length < f.events.length) {
      const e = document.createElement("div");
      e.className = "burst";
      labels.append(e);
      eventEls.push(e);
    }
    for (let i = 0; i < eventEls.length; i++) {
      const e = eventEls[i],
        v = f.events[i];
      e.hidden = !v;
      if (v) {
        e.textContent = v.text;
        e.className = "burst " + v.kind;
        project(e, v.x, 1.4 + (24 - (v.until - f.tick)) * 0.025, v.z);
      }
    }
  }
  renderer.render(scene, camera);
}
function resize() {
  const w = Math.max(1, yard.clientWidth),
    h = Math.max(1, yard.clientHeight),
    aspect = w / h;
  const halfH = Math.max(7.8, 10.6 / aspect);
  camera.left = -halfH * aspect;
  camera.right = halfH * aspect;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
const ro = new ResizeObserver(resize);
ro.observe(yard);
resize();
render();
addEventListener(
  "pagehide",
  () => {
    clear();
    clearInterval(interval);
    cancelAnimationFrame(anim);
    events.abort();
    ro.disconnect();
    if (socket.readyState <= WebSocket.OPEN) socket.close();
    for (const a of avatars.values()) (a.ring.material as T.Material).dispose();
    for (const m of mats.values()) m.dispose();
    for (const g of Object.values(geometry)) g.dispose();
    ringMat.dispose();
    activeMat.dispose();
    for (const instance of staticInstances) instance.dispose();
    renderer.dispose();
  },
  { once: true },
);
