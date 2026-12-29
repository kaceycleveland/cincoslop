import * as T from "three";
import { browserSites } from "../../apps/sites.ts";
import game from "./game.json";
import {
  GUNS,
  WALLS,
  HALF_X,
  HALF_Z,
  EYE,
  MAX_HP,
  direction,
  type Frame,
  type ViewPlayer,
} from "./round.ts";
import "./play.css";
document.title = game.name + " • Cinco";
document.body.innerHTML = `<header><a href="${browserSites().origin()}">← CINCO</a><div class="brand"><b>GUNGAME</b><small>RELAY RUMBLE / 15-GUN LADDER</small></div><span id="count">0 / 10</span></header>
<main id="viewport"><div class="center"><div id="phase" role="status">CONNECTING</div><div id="crosshair" aria-hidden="true"></div><div id="notice" aria-live="polite"></div></div><div id="look" aria-label="Drag to look"></div><aside id="roster" aria-label="Progress"></aside><div id="flash"></div></main>
<footer><div id="stick" aria-label="Move touch controller"><div id="knob"></div></div><div class="readout"><span id="health">HEALTH —</span><div class="health-track"><i id="healthbar"></i></div><strong id="gun">WAITING</strong><div id="ladder" aria-label="Weapon ladder"></div><small id="help">WASD · click to lock aim · hold fire</small></div><div class="buttons"><button id="lock" type="button">LOCK AIM</button><button id="fire" type="button" aria-label="Hold fire">FIRE</button></div></footer>`;
const id = <E extends HTMLElement = HTMLElement>(s: string) =>
  document.getElementById(s) as E;
const viewport = id("viewport"),
  phase = id("phase"),
  notice = id("notice"),
  roster = id("roster"),
  gun = id("gun"),
  health = id("health"),
  healthbar = id("healthbar"),
  count = id("count"),
  ladder = id("ladder"),
  look = id("look"),
  stick = id("stick"),
  knob = id("knob"),
  lock = id<HTMLButtonElement>("lock"),
  fire = id<HTMLButtonElement>("fire"),
  flash = id("flash");
const scene = new T.Scene();
scene.background = new T.Color(0x10191e);
scene.fog = new T.Fog(0x10191e, 17, 36);
const camera = new T.PerspectiveCamera(68, 1, 0.03, 55);
scene.add(camera);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
viewport.prepend(renderer.domElement);
const materials = new Set<T.Material>(),
  geometries = new Set<T.BufferGeometry>();
function mat(color: number, emissive = 0) {
  const m = new T.MeshStandardMaterial({
    color,
    roughness: 0.8,
    metalness: 0.12,
    emissive,
    emissiveIntensity: emissive ? 0.4 : 0,
  });
  materials.add(m);
  return m;
}
const box = new T.BoxGeometry(1, 1, 1);
geometries.add(box);
function block(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  m: T.Material,
  parent: T.Object3D = scene,
) {
  const o = new T.Mesh(box, m);
  o.scale.set(w, h, d);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
const floor = mat(0x525a56),
  walls = mat(0x34444a),
  steel = mat(0x55636a),
  dark = mat(0x202a2c),
  amber = mat(0xd3a257, 0x956323),
  white = mat(0xc0c8c1),
  stripe = mat(0x899693);
scene.add(new T.HemisphereLight(0xd0dfe8, 0x6a6253, 2.2));
const sun = new T.DirectionalLight(0xffe7bd, 2.3);
sun.position.set(4, 12, 2);
scene.add(sun);
block(HALF_X * 2, 0.15, HALF_Z * 2, 0, -0.12, 0, floor);
for (let x = -HALF_X + 1; x < HALF_X; x += 2)
  block(0.022, 0.008, HALF_Z * 2, x, -0.031, 0, stripe);
for (let z = -HALF_Z + 1; z < HALF_Z; z += 2)
  block(HALF_X * 2, 0.008, 0.022, 0, -0.03, z, stripe);
for (const z of [-HALF_Z - 0.2, HALF_Z + 0.2]) {
  block(24.6, 4.6, 0.4, 0, 2.3, z, walls);
  block(24.6, 0.14, 0.45, 0, 0.15, z, amber);
  for (let x = -11; x < 12; x += 3) {
    block(0.2, 4.5, 0.12, x, 2.25, z * 0.98, steel);
    block(1.2, 0.2, 0.12, x, 3.6, z * 0.98, white);
  }
}
for (const x of [-HALF_X - 0.2, HALF_X + 0.2]) {
  block(0.4, 4.6, 20.6, x, 2.3, 0, walls);
  block(0.45, 0.14, 20.6, x, 0.15, 0, amber);
  for (let z = -9; z < 10; z += 3)
    block(0.12, 4.5, 0.2, x * 0.98, 2.25, z, steel);
}
for (const [i, b] of WALLS.entries()) {
  block(b.w, b.h, b.d, b.x, b.h / 2, b.z, steel);
  block(b.w + 0.035, 0.14, b.d + 0.035, b.x, 0.15, b.z, dark);
  block(b.w + 0.035, 0.13, b.d + 0.035, b.x, 2.75, b.z, amber);
  block(b.w + 0.04, 0.22, b.d + 0.04, b.x, b.h - 0.14, b.z, dark);
  for (let z = b.z - b.d / 2 + 0.26; z < b.z + b.d / 2; z += 0.65)
    block(b.w + 0.025, 0.5, 0.055, b.x, 1.55, z, dark);
  const lm = mat([0xd3a257, 0x5d9eae, 0xbf8874, 0x92ab83][i]);
  block(b.w + 0.045, 0.1, b.d + 0.045, b.x, 3.04, b.z, lm);
}
// Architectural overhead frames and floor wayfinding; solid cover remains WALLS only.
for (const z of [-7, 7]) {
  block(23, 0.2, 0.25, 0, 4.2, z, dark);
  for (const x of [-8, 0, 8]) block(2.8, 0.08, 0.24, x, 4.05, z, white);
}
for (const x of [-10, 10]) block(0.1, 0.012, 16, x, -0.018, 0, amber);
const colors = [
  0xdda45a, 0x75b8db, 0xb3bf80, 0xc98b8b, 0xb49ed5, 0x6fcbaf, 0xc5b86f,
  0x9bb2e7, 0xe2a5cc, 0xb6c7c6,
];
const skin = mat(0xaababa),
  suit = mat(0x20292d),
  visor = mat(0x171f24);
const avatars = new Map<number, T.Group>();
function model(p: ViewPlayer) {
  let a = avatars.get(p.serial);
  if (a) return a;
  a = new T.Group();
  scene.add(a);
  avatars.set(p.serial, a);
  const color = mat(colors[p.seat]);
  block(0.64, 0.68, 0.38, 0, 1.04, 0, color, a);
  block(0.5, 0.4, 0.45, 0, 1.63, 0, suit, a);
  block(0.44, 0.13, 0.03, 0, 1.65, -0.24, skin, a);
  block(0.36, 0.08, 0.04, 0, 1.65, -0.26, visor, a);
  for (const s of [-1, 1]) {
    block(0.2, 0.52, 0.23, s * 0.2, 0.32, 0, suit, a);
    block(0.19, 0.62, 0.23, s * 0.4, 1.04, -0.02, suit, a);
    block(0.25, 0.13, 0.39, s * 0.2, 0.09, -0.07, dark, a);
  }
  block(0.15, 0.16, 0.62, 0.35, 1.05, -0.26, dark, a);
  block(0.6, 0.08, 0.4, 0, 1.41, 0, color, a);
  const labelMat = new T.SpriteMaterial({
    map: seatTexture(p.seat),
    depthTest: true,
    depthWrite: false,
  });
  materials.add(labelMat);
  const badge = new T.Sprite(labelMat);
  badge.position.y = 2.15;
  badge.scale.set(0.36, 0.36, 1);
  a.add(badge);
  return a;
}
const textures = new Set<T.Texture>();
function seatTexture(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1a2226";
  ctx.fillRect(3, 3, 58, 58);
  ctx.strokeStyle = "#eee1c7";
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 58, 58);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 36px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n + 1), 32, 32);
  const tex = new T.CanvasTexture(c);
  textures.add(tex);
  return tex;
}
function disposeAvatar(a: T.Group) {
  scene.remove(a);
  a.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Sprite) {
      const m = o.material;
      if (
        m instanceof T.Material &&
        m !== suit &&
        m !== skin &&
        m !== visor &&
        m !== dark
      ) {
        if (m instanceof T.SpriteMaterial && m.map) {
          m.map.dispose();
          textures.delete(m.map);
        }
        m.dispose();
        materials.delete(m);
      }
    }
  });
}
const target = new T.Group();
scene.add(target);
const targetMat = mat(0xd4b469);
block(0.82, 1.5, 0.42, 0, 0.92, 0, targetMat, target);
block(0.46, 0.46, 0.44, 0, 1.8, 0, dark, target);
block(0.52, 0.13, 0.46, 0, 1.08, 0, white, target);
const hand = new T.Group();
camera.add(hand);
hand.position.set(0.43, -0.43, -0.72);
const gunMetal = mat(0x263237),
  gunLight = mat(0x78888b),
  grip = mat(0x131b1f);
let currentModel = -1;
let accent: T.Material | undefined;
function gunModel(rung: number) {
  if (currentModel === rung) return;
  currentModel = rung;
  hand.clear();
  if (accent) {
    accent.dispose();
    materials.delete(accent);
  }
  const g = GUNS[rung];
  accent = mat(g[7]);
  const long = [3, 5, 9, 12].includes(rung),
    wide = [2, 6, 8, 10, 14].includes(rung);
  const size = long ? 0.68 : wide ? 0.46 : 0.34;
  // Original fictional weapon view silhouettes, no real-world scale or replica.
  block(0.26, wide ? 0.21 : 0.18, size, 0, 0.07, -0.12, gunMetal, hand);
  block(0.18, 0.06, size * 0.9, 0, 0.19, -0.12, gunLight, hand);
  block(
    wide ? 0.23 : 0.11,
    0.12,
    0.18,
    0,
    0.08,
    -0.12 - size / 2,
    gunLight,
    hand,
  );
  block(0.12, 0.3, 0.18, 0, -0.12, 0.02, grip, hand);
  block(0.13, 0.05, 0.16, 0, 0.23, -0.05, accent, hand);
  block(0.045, 0.04, size * 0.7, -0.134, 0.14, -0.12, accent, hand);
  if (long) block(0.28, 0.13, 0.22, 0, 0.07, 0.27, grip, hand);
  if (g[2] === "pair") {
    block(0.06, 0.08, size * 0.6, -0.12, 0.03, -0.24, gunLight, hand);
    block(0.06, 0.08, size * 0.6, 0.12, 0.03, -0.24, gunLight, hand);
  }
  if (rung % 3 === 1) block(0.2, 0.09, 0.22, 0, 0.22, -0.22, gunMetal, hand);
  if (rung % 3 === 2) block(0.14, 0.13, 0.15, 0, -0.04, -0.12, accent, hand);
  if (rung === 14) {
    block(0.35, 0.16, 0.16, 0, 0.08, -0.38, accent, hand);
    block(0.33, 0.09, 0.04, 0, 0.08, -0.47, white, hand);
  }
  block(0.22, 0.2, 0.28, 0.07, -0.26, 0.15, suit, hand);
}
const traces: Array<{ line: T.Line; until: number }> = [];
const traceMat = new T.LineBasicMaterial({
  color: 0xffcb75,
  transparent: true,
  opacity: 0.5,
});
materials.add(traceMat);
function trace(x: number, z: number, ex: number, ey: number, ez: number) {
  if (traces.length >= 24) {
    const t = traces.shift()!;
    scene.remove(t.line);
    t.line.geometry.dispose();
  }
  const line = new T.Line(
    new T.BufferGeometry().setFromPoints([
      new T.Vector3(x, EYE, z),
      new T.Vector3(ex, ey, ez),
    ]),
    traceMat,
  );
  scene.add(line);
  traces.push({ line, until: performance.now() + 115 });
}
let frame: Frame | undefined,
  seat = -1,
  serial = -1,
  round = -1,
  lastSeq = 0,
  yaw = 0,
  pitch = 0,
  lastAlive = false,
  lastSend = -Infinity,
  noticeUntil = 0,
  recoilUntil = 0,
  closed = false,
  lastRoster = "";
const keys = new Set<string>();
let mx = 0,
  mz = 0,
  fireButton = false,
  mouseFire = false,
  stickPointer: number | null = null,
  lookPointer: number | null = null,
  firePointer: number | null = null,
  lastX = 0,
  lastY = 0;
const wrap = (n: number) => Math.atan2(Math.sin(n), Math.cos(n));
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
function turn(dx: number, dy: number) {
  yaw = wrap(yaw + dx * 0.004);
  pitch = clamp(pitch - dy * 0.004, -1.2, 1.2);
}
function clear() {
  keys.clear();
  mx = mz = 0;
  fireButton = mouseFire = false;
  stickPointer = lookPointer = firePointer = null;
  knob.style.transform = "translate(-50%,-50%)";
  fire.classList.remove("pressed");
}
function neutralize() {
  clear();
  send(true);
}
function me() {
  return frame?.players.find((p) => p.seat === seat && p.serial === serial);
}
const socket = new WebSocket(
  browserSites().api.replace(/^http/, "ws") + "/socket",
);
function send(force = false) {
  const now = performance.now();
  if (
    socket.readyState !== WebSocket.OPEN ||
    socket.bufferedAmount > 1200 ||
    round < 0 ||
    (!force && now - lastSend < 35)
  )
    return; // forced neutral still respects cadence
  if (now - lastSend < 35) return;
  lastSend = now;
  let x =
    mx +
    (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
    (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  let z =
    mz +
    (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
    (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const n = Math.max(1, Math.hypot(x, z));
  socket.send(
    JSON.stringify({
      moveX: x / n,
      moveZ: z / n,
      yaw,
      pitch,
      fire: fireButton || mouseFire || keys.has("Space"),
      round,
    }),
  );
}
socket.onmessage = (event) => {
  const data = JSON.parse(String(event.data));
  if (typeof data.you === "number") {
    seat = data.you;
    serial = data.serial;
    return;
  }
  const f = data as Frame;
  if (frame && f.tick <= frame.tick) return;
  frame = f;
  const p = me();
  if (round !== f.round) {
    round = f.round;
    clear();
    if (p) {
      yaw = p.yaw;
      pitch = p.pitch;
    }
  }
  if (p?.alive && !lastAlive) {
    yaw = p.yaw;
    pitch = p.pitch;
    clear();
  }
  lastAlive = !!p?.alive;
  for (const e of f.events) {
    if (e.seq <= lastSeq) continue;
    lastSeq = e.seq;
    const local = e.serial === serial;
    if (e.kind === "shot") {
      if (local) {
        recoilUntil = performance.now() + 100;
        flash.classList.add("on");
      } else if (e.endX !== undefined)
        trace(e.x, e.z, e.endX, e.endY!, e.endZ!);
    }
    if (e.kind === "elimination") {
      if (local) {
        notice.textContent =
          e.rung >= 15 ? "LADDER COMPLETE" : "ELIMINATION · NEXT GUN";
        noticeUntil = performance.now() + 1200;
      } else if (e.target === seat) {
        notice.textContent = "ELIMINATED · RESPAWNING";
        noticeUntil = performance.now() + 1200;
      }
    }
  }
};
socket.onclose = () => {
  closed = true;
  neutralize();
  phase.textContent = "DISCONNECTED · REFRESH TO REJOIN";
};
socket.onerror = () => {
  phase.textContent = "CONNECTION ERROR";
};
const movement = new Set([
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
addEventListener("keydown", (e) => {
  if (movement.has(e.code)) {
    e.preventDefault();
    keys.add(e.code);
  }
});
addEventListener("keyup", (e) => {
  keys.delete(e.code);
});
addEventListener("blur", neutralize);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    neutralize();
    if (document.pointerLockElement) document.exitPointerLock();
  }
});
document.addEventListener("pointerlockchange", () => {
  lock.textContent = document.pointerLockElement ? "UNLOCK AIM" : "LOCK AIM";
  if (!document.pointerLockElement) neutralize();
});
lock.onclick = () => {
  if (document.pointerLockElement) {
    document.exitPointerLock();
    return;
  }
  try {
    const result = look.requestPointerLock?.();
    if (result)
      void result.catch(() => {
        notice.textContent = "Drag to look instead";
        noticeUntil = performance.now() + 1800;
      });
  } catch {
    notice.textContent = "Drag to look instead";
    noticeUntil = performance.now() + 1800;
  }
};
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement === look) turn(e.movementX, e.movementY);
});
look.addEventListener("pointerdown", (e) => {
  if (document.pointerLockElement === look) {
    if (e.button === 0) mouseFire = true;
    return;
  }
  if (lookPointer !== null) return;
  lookPointer = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  look.setPointerCapture(e.pointerId);
});
look.addEventListener("pointermove", (e) => {
  if (e.pointerId !== lookPointer) return;
  turn(e.clientX - lastX, e.clientY - lastY);
  lastX = e.clientX;
  lastY = e.clientY;
});
function releaseLook(e: PointerEvent) {
  if (e.pointerId === lookPointer) lookPointer = null;
  mouseFire = false;
}
for (const event of [
  "pointerup",
  "pointercancel",
  "lostpointercapture",
] as const)
  look.addEventListener(event, releaseLook);
document.addEventListener("pointerup", () => {
  mouseFire = false;
});
function stickMove(e: PointerEvent) {
  const r = stick.getBoundingClientRect(),
    dx = (e.clientX - r.left - r.width / 2) / (r.width * 0.4),
    dy = (e.clientY - r.top - r.height / 2) / (r.height * 0.4),
    n = Math.max(1, Math.hypot(dx, dy));
  mx = dx / n;
  mz = -dy / n;
  knob.style.transform = `translate(calc(-50% + ${mx * 30}px),calc(-50% - ${mz * 30}px))`;
}
stick.addEventListener("pointerdown", (e) => {
  if (stickPointer !== null) return;
  stickPointer = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  stickMove(e);
});
stick.addEventListener("pointermove", (e) => {
  if (e.pointerId === stickPointer) stickMove(e);
});
function releaseStick(e: PointerEvent) {
  if (e.pointerId !== stickPointer) return;
  stickPointer = null;
  mx = mz = 0;
  knob.style.transform = "translate(-50%,-50%)";
}
for (const event of [
  "pointerup",
  "pointercancel",
  "lostpointercapture",
] as const)
  stick.addEventListener(event, releaseStick);
fire.addEventListener("pointerdown", (e) => {
  if (firePointer !== null) return;
  e.preventDefault();
  firePointer = e.pointerId;
  fire.setPointerCapture(e.pointerId);
  fireButton = true;
  fire.classList.add("pressed");
});
function releaseFire(e: PointerEvent) {
  if (e.pointerId !== firePointer) return;
  firePointer = null;
  fireButton = false;
  fire.classList.remove("pressed");
}
for (const event of [
  "pointerup",
  "pointercancel",
  "lostpointercapture",
] as const)
  fire.addEventListener(event, releaseFire);
fire.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.code === "Enter") {
    e.preventDefault();
    fireButton = true;
  }
});
fire.addEventListener("keyup", () => {
  fireButton = false;
});
fire.addEventListener("blur", () => {
  if (firePointer === null) fireButton = false;
});
function resize() {
  const w = viewport.clientWidth,
    h = viewport.clientHeight;
  if (!w || !h) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
const observer = new ResizeObserver(resize);
observer.observe(viewport);
resize();
for (let i = 0; i < 15; i++) {
  const step = document.createElement("i");
  step.title = GUNS[i][0];
  ladder.append(step);
}
function updateHud(p: ViewPlayer | undefined, f: Frame) {
  count.textContent = f.players.length + " / 10";
  if (!closed) {
    const time = Math.ceil(f.remaining);
    phase.textContent =
      f.phase === "practice"
        ? "PRACTICE · WAITING FOR RIVAL"
        : f.phase === "countdown"
          ? "STARTING IN " + time
          : f.phase === "result"
            ? f.winner + " · REPLAY " + time
            : !p?.active
              ? "SPECTATING · NEXT ROUND " + time
              : !p?.alive
                ? "RESPAWNING"
                : Math.floor(time / 60) +
                  ":" +
                  String(time % 60).padStart(2, "0");
  }
  health.textContent = p?.active
    ? "HEALTH " + p.hp + (p.protected ? " · PROTECTED" : "")
    : "SPECTATOR";
  healthbar.style.width = (p?.active ? p.hp : 0) + "%";
  gun.textContent = p?.active
    ? Math.min(15, p.rung + 1) + " / 15 · " + GUNS[Math.min(14, p.rung)][0]
    : "WAITING";
  for (const [i, el] of Array.from(ladder.children).entries())
    el.className =
      i < (p?.rung ?? 0) ? "done" : i === (p?.rung ?? -1) ? "current" : "";
  const order = [...f.players].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || b.rung - a.rung || a.seat - b.seat,
  );
  const high = Math.max(
    -1,
    ...order.filter((q) => q.active).map((q) => q.rung),
  );
  const sig = JSON.stringify(
    order.map((q) => [
      q.serial,
      q.active,
      q.rung,
      q.alive,
      q.name,
      q.wins,
      q.seat,
    ]),
  );
  if (sig !== lastRoster) {
    lastRoster = sig;
    roster.replaceChildren();
    for (const q of order) {
      const row = document.createElement("div");
      row.className = "row" + (q.serial === serial ? " own" : "");
      const label = document.createElement("span");
      label.textContent =
        (q.active && q.rung === high ? "◆ " : "") +
        String(q.seat + 1) +
        " " +
        q.name +
        (q.serial === serial ? " (you)" : "");
      const progress = document.createElement("b");
      progress.textContent = q.active
        ? q.rung + "/15" + (!q.alive ? " ↻" : "")
        : "WAIT";
      row.style.setProperty(
        "--seat-color",
        "#" + colors[q.seat].toString(16).padStart(6, "0"),
      );
      row.append(label, progress);
      roster.append(row);
    }
  }
}
function animate() {
  const now = performance.now();
  send();
  const p = me(),
    f = frame;
  if (f) {
    const current = new Set(f.players.map((q) => q.serial));
    for (const [key, a] of avatars)
      if (!current.has(key)) {
        disposeAvatar(a);
        avatars.delete(key);
      }
    for (const q of f.players) {
      const a = model(q);
      a.visible = q.active && q.alive && q.serial !== serial;
      a.position.set(q.x, 0, q.z);
      a.rotation.y = -q.yaw;
    }
    target.visible = !!f.target;
    if (f.target) target.position.set(f.target.x, 0, f.target.z);
    if (p?.active && p.alive) {
      camera.position.set(p.x, EYE, p.z);
      const d = direction(yaw, pitch);
      camera.lookAt(p.x + d.x, EYE + d.y, p.z + d.z);
      hand.visible = f.phase === "playing" || f.phase === "practice";
      gunModel(Math.min(p.rung, 14));
    } else {
      camera.position.set(0, 8, 9);
      camera.lookAt(0, 0.5, 0);
      hand.visible = false;
    }
    updateHud(p, f);
  }
  hand.position.z = -0.72 + (now < recoilUntil ? 0.045 : 0);
  if (now >= recoilUntil) flash.classList.remove("on");
  if (now > noticeUntil) notice.textContent = "";
  for (let i = traces.length - 1; i >= 0; i--)
    if (traces[i].until <= now) {
      scene.remove(traces[i].line);
      traces[i].line.geometry.dispose();
      traces.splice(i, 1);
    }
  renderer.render(scene, camera);
  raf = requestAnimationFrame(animate);
}
let raf = requestAnimationFrame(animate);
addEventListener(
  "pagehide",
  () => {
    neutralize();
    closed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    if (socket.readyState <= WebSocket.OPEN) socket.close();
    for (const a of avatars.values()) disposeAvatar(a);
    for (const t of traces) t.line.geometry.dispose();
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
    for (const tex of textures) tex.dispose();
    renderer.dispose();
  },
  { once: true },
);
