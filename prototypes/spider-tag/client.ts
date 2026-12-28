import * as T from "three";
import { browserSites } from "../../apps/sites.ts";
import game from "./game.json";
import { NORMAL, renderPosition, type Vec, type Face } from "./surface.ts";
import { TICKS, type Frame, type ViewPlayer } from "./round.ts";
import { IntentCadence } from "./input.ts";
import "./play.css";

document.title = game.name + " • Cinco";
document.body.innerHTML = `<header><a href="${browserSites().origin()}">← Cinco</a><div class="title"><b>SPIDER TAG</b><small>CRAWL • CATCH • CONVERT</small></div><span id="count">0 / 10</span></header>
<main><div id="status" role="status">Connecting…</div><div id="role">WAITING</div><div id="surface">FLOOR</div></main>
<aside id="roster" aria-label="Lobby"></aside><div id="labels"></div><footer><div id="stick" aria-label="Touch crawl controller" role="group"><div id="knob">✥</div></div><div class="help">WASD / arrows<br><b>Touch a runner to convert</b><br>Floor + four walls · no ceiling</div><div class="legend"><span class="runner">○ RUNNER</span><span class="tagger">◆ TAGGER</span></div></footer>`;
const id = <T extends HTMLElement = HTMLElement>(name: string) =>
  document.getElementById(name) as T;
const status = id("status"),
  roleLabel = id("role"),
  surface = id("surface"),
  count = id("count"),
  roster = id("roster"),
  stick = id("stick"),
  knob = id("knob");
const scene = new T.Scene();
scene.background = new T.Color(0x171c30);
const camera = new T.PerspectiveCamera(54, 1, 0.055, 90);
const canvas = document.createElement("canvas");
let renderer: T.WebGLRenderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true });
} catch {
  status.textContent =
    "WebGL 2 is required. Enable hardware acceleration or try another browser.";
  throw Error("WebGL unavailable");
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(canvas);
const geom = new Set<T.BufferGeometry>(),
  mats = new Set<T.Material>();
function material(color: number, emissive = 0) {
  const m = new T.MeshStandardMaterial({
    color,
    roughness: 0.8,
    emissive,
    emissiveIntensity: 0.45,
  });
  mats.add(m);
  return m;
}
function mesh(g: T.BufferGeometry, m: T.Material, parent: T.Object3D = scene) {
  geom.add(g);
  const obj = new T.Mesh(g, m);
  parent.add(obj);
  return obj;
}
const wood = material(0xbe997a),
  woodDark = material(0xa77b62),
  trim = material(0x876b58),
  northMat = material(0x55788b),
  southMat = material(0x6f8196),
  eastMat = material(0x6d8d7b),
  westMat = material(0x847290);
scene.add(new T.HemisphereLight(0xfff3dd, 0x8c9db7, 1.85));
const light = new T.DirectionalLight(0xffebbe, 2.1);
light.position.set(-4, 9, 3);
scene.add(light);
const box = new T.BoxGeometry(1, 1, 1);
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
  const m0 = mesh(box, m, parent);
  m0.scale.set(w, h, d);
  m0.position.set(x, y, z);
  return m0;
}
const floor = mesh(new T.PlaneGeometry(14, 10), wood);
floor.rotation.x = -Math.PI / 2;
for (let i = 0; i < 14; i++) {
  const line = mesh(new T.PlaneGeometry(0.025, 10), woodDark);
  line.rotation.x = -Math.PI / 2;
  line.position.set(i - 6.5, 0.007, 0);
}
// All wall planes are single sided, facing room interior. Behind-wall camera
// positions see through the near wall; this is visual clipping only.
const wallGroup = new T.Group();
scene.add(wallGroup);
function wall(
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rot: number,
  m: T.Material,
) {
  const p = mesh(new T.PlaneGeometry(w, h), m, wallGroup);
  p.position.set(x, y, z);
  p.rotation.y = rot;
  return p;
}
wall(14, 6, 0, 3, -5, 0, northMat);
wall(14, 6, 0, 3, 5, Math.PI, southMat);
wall(10, 6, 7, 3, 0, -Math.PI / 2, eastMat);
wall(10, 6, -7, 3, 0, Math.PI / 2, westMat);
const stripe = material(0xe0bd86),
  wallDecal = material(0xb7d3b9),
  glass = material(0x9dcee1),
  rug = material(0x867788),
  rugEdge = material(0xc7a5b3),
  cream = material(0xf4d19c),
  paint = material(0x674f68);
function wallMark(
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rot: number,
  m: T.Material,
) {
  return wall(w, h, x, y, z, rot, m);
}
for (const z of [-4.995, 4.995]) {
  const rot = z < 0 ? 0 : Math.PI;
  wallMark(14, 0.16, 0, 0.09, z, rot, stripe);
  wallMark(14, 0.06, 0, 5.93, z, rot, stripe);
  for (let x = -6.5; x <= 6.5; x += 1)
    wallMark(0.035, 5.5, x, 3, z, rot, wallDecal);
}
for (const x of [-6.995, 6.995]) {
  const rot = x < 0 ? Math.PI / 2 : -Math.PI / 2;
  wallMark(10, 0.16, x, 0.09, 0, rot, stripe);
  wallMark(10, 0.06, x, 5.93, 0, rot, stripe);
  for (let z = -4.5; z <= 4.5; z += 1)
    wallMark(0.035, 5.5, x, 3, z, rot, wallDecal);
}
// Painted bedroom landmarks are flush with crawl surfaces: no hidden
// collision or floating furniture that obscures a valid contact path.
function floorMark(
  w: number,
  d: number,
  x: number,
  z: number,
  m: T.Material,
  y = 0.012,
) {
  const p = mesh(new T.PlaneGeometry(w, d), m);
  p.rotation.x = -Math.PI / 2;
  p.position.set(x, y, z);
  return p;
}
floorMark(4.6, 3.2, 0, 0, rugEdge);
floorMark(4.4, 3, 0, 0, rug, 0.015);
for (const x of [-1.7, -0.85, 0, 0.85, 1.7])
  floorMark(0.06, 2.9, x, 0, rugEdge, 0.019);
floorMark(2.5, 3.1, -5, -2.8, trim);
floorMark(2.27, 2.88, -5, -2.8, cream, 0.015);
floorMark(2.1, 1.95, -5, -2.35, paint, 0.019);
floorMark(0.88, 0.58, -5, -4.04, glass, 0.019);
floorMark(2.08, 0.06, -5, -1.48, rugEdge, 0.022);
floorMark(2.6, 1.05, 4.7, -4.23, trim);
floorMark(2.4, 0.88, 4.7, -4.23, wood, 0.015);
floorMark(0.64, 0.64, 4.7, -3.15, paint, 0.016);
wallMark(4, 2.5, 0, 3.5, -4.989, 0, stripe);
wallMark(3.8, 2.3, 0, 3.5, -4.986, 0, glass);
wallMark(0.08, 2.3, 0, 3.5, -4.982, 0, stripe);
wallMark(3.8, 0.08, 0, 3.5, -4.981, 0, stripe);
wallMark(2.1, 1.45, 6.989, 3.1, -2.2, -Math.PI / 2, stripe);
wallMark(1.9, 1.25, 6.985, 3.1, -2.2, -Math.PI / 2, paint);
wallMark(1.7, 0.07, 6.981, 3.1, -2.2, -Math.PI / 2, cream);
const seamMat = material(0xf4c47c, 0x79511e);
for (const x of [-7, 7])
  for (const z of [-5, 5]) block(0.04, 6, 0.04, x, 3, z, seamMat);
// Above-the-wall edge marks are visible guidance only, not a ceiling plane.
const edges = new T.LineSegments(
  new T.EdgesGeometry(new T.BoxGeometry(14, 6, 10)),
  new T.LineBasicMaterial({
    color: 0xf6c47d,
    transparent: true,
    opacity: 0.45,
  }),
);
edges.position.y = 3;
scene.add(edges);
geom.add(edges.geometry);
mats.add(edges.material as T.Material);

const runnerMat = material(0x61d7dc),
  taggerMat = material(0xf4a94d),
  legMat = material(0x332a40),
  eyeMat = material(0x241e2b),
  whiteMat = material(0xfff1db),
  tagBadge = material(0xffc76a, 0xaa5010),
  runnerBadge = material(0xa6edeb, 0x2b8587);
const orb = new T.SphereGeometry(1, 16, 12),
  limb = new T.CylinderGeometry(0.055, 0.074, 1, 7),
  ringGeom = new T.TorusGeometry(0.71, 0.055, 8, 32),
  diamond = new T.OctahedronGeometry(0.17),
  eye = new T.SphereGeometry(0.075, 10, 8);
const v = (p: Vec) => new T.Vector3(...p);
function bone(parent: T.Object3D, a: T.Vector3, b: T.Vector3, m: T.Material) {
  const part = mesh(limb, m, parent);
  part.position.copy(a).add(b).multiplyScalar(0.5);
  part.scale.y = a.distanceTo(b);
  part.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  return part;
}
const figures = Array.from({ length: 10 }, () => {
  const group = new T.Group();
  scene.add(group);
  group.visible = false;
  const abdomen = mesh(orb, runnerMat, group);
  abdomen.scale.set(0.37, 0.27, 0.49);
  abdomen.position.set(0, 0.12, 0.18);
  const head = mesh(orb, runnerMat, group);
  head.scale.set(0.28, 0.24, 0.29);
  head.position.set(0, 0.11, -0.32);
  for (const x of [-0.105, 0.105]) {
    const e = mesh(eye, whiteMat, group);
    e.position.set(x, 0.2, -0.54);
    const pupil = mesh(eye, eyeMat, group);
    pupil.scale.setScalar(0.64);
    pupil.position.set(x, 0.21, -0.598);
  }
  const legs: { pivot: T.Group; sign: number; index: number }[] = [];
  for (const sign of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const pivot = new T.Group();
      pivot.position.set(sign * 0.21, 0.08, -0.33 + i * 0.22);
      group.add(pivot);
      const a = new T.Vector3(0, 0, 0),
        k = new T.Vector3(sign * 0.36, 0.16, (i - 1.5) * 0.13),
        tip = new T.Vector3(sign * 0.61, -0.16, (i - 1.5) * 0.26);
      bone(pivot, a, k, legMat);
      bone(pivot, k, tip, legMat);
      legs.push({ pivot, sign, index: i });
    }
  const ring = mesh(ringGeom, runnerBadge, group);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.19;
  const crown = mesh(diamond, tagBadge, group);
  crown.position.set(0, 0.58, 0);
  crown.visible = false;
  const youRing = mesh(ringGeom, whiteMat, group);
  youRing.scale.setScalar(1.18);
  youRing.rotation.x = Math.PI / 2;
  youRing.position.y = -0.21;
  youRing.visible = false;
  const label = document.createElement("label");
  label.hidden = true;
  id("labels").append(label);
  return {
    group,
    abdomen,
    head,
    legs,
    ring,
    crown,
    youRing,
    label,
    serial: 0,
    lastRound: -1,
    lastPosition: new T.Vector3(),
    stride: 0,
    goal: new T.Vector3(),
    motion: 0,
  };
});
let frame: Frame | undefined,
  me = -1,
  mySerial = -1,
  lastTick = -1,
  closed = false,
  animationStarted = false,
  frameRound = -1;
const keyset = new Set<string>(),
  moveKeys = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ]);
let pointer: number | null = null,
  tx = 0,
  tz = 0;
const socket = new WebSocket(
  browserSites().api.replace(/^http/, "ws") + "/socket",
);
const cadence = new IntentCadence();
function sendIntent(neutral = false) {
  if (
    socket.readyState !== WebSocket.OPEN ||
    socket.bufferedAmount > 1200 ||
    !cadence.allow(performance.now())
  )
    return;
  const held = (a: string, b: string) => Number(keyset.has(a) || keyset.has(b));
  let x =
    pointer !== null
      ? tx
      : held("ArrowRight", "KeyD") - held("ArrowLeft", "KeyA");
  let z =
    pointer !== null ? tz : held("ArrowDown", "KeyS") - held("ArrowUp", "KeyW");
  if (neutral) x = z = 0;
  const n = Math.max(1, Math.hypot(x, z));
  socket.send(JSON.stringify({ x: x / n, z: z / n }));
}
const neutral = () => {
  keyset.clear();
  pointer = null;
  tx = tz = 0;
  knob.style.transform = "translate(0,0)";
  sendIntent(true);
};
const keyDown = (e: KeyboardEvent) => {
  if (moveKeys.has(e.code)) {
    e.preventDefault();
    keyset.add(e.code);
  }
};
const keyUp = (e: KeyboardEvent) => {
  if (moveKeys.has(e.code)) {
    e.preventDefault();
    keyset.delete(e.code);
  }
};
window.addEventListener("keydown", keyDown);
window.addEventListener("keyup", keyUp);
window.addEventListener("blur", neutral);
const visibility = () => {
  if (document.hidden) neutral();
};
document.addEventListener("visibilitychange", visibility);
function drag(e: PointerEvent) {
  const r = stick.getBoundingClientRect(),
    x = (e.clientX - r.left - r.width / 2) / (r.width * 0.35),
    z = (e.clientY - r.top - r.height / 2) / (r.height * 0.35),
    n = Math.max(1, Math.hypot(x, z));
  tx = x / n;
  tz = z / n;
  knob.style.transform = `translate(${tx * 29}px,${tz * 29}px)`;
}
stick.onpointerdown = (e) => {
  if (pointer !== null) return;
  pointer = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  drag(e);
};
stick.onpointermove = (e) => {
  if (pointer === e.pointerId) drag(e);
};
const release = (e: PointerEvent) => {
  if (pointer === e.pointerId) {
    pointer = null;
    tx = tz = 0;
    knob.style.transform = "translate(0,0)";
    sendIntent(true);
  }
};
stick.onpointerup = release;
stick.onpointercancel = release;
stick.onlostpointercapture = release;
const pump = setInterval(() => sendIntent(), 40);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
resize();
window.addEventListener("resize", resize);
let disposed = false;
function cleanup() {
  if (disposed) return;
  disposed = true;
  clearInterval(pump);
  neutral();
  window.removeEventListener("keydown", keyDown);
  window.removeEventListener("keyup", keyUp);
  window.removeEventListener("blur", neutral);
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("resize", resize);
  renderer.setAnimationLoop(null);
  for (const g of geom) g.dispose();
  for (const m of mats) m.dispose();
  renderer.dispose();
  canvas.remove();
  for (const f of figures) f.label.remove();
}
window.addEventListener(
  "pagehide",
  () => {
    cleanup();
    if (socket.readyState <= WebSocket.OPEN) socket.close();
  },
  { once: true },
);
socket.onclose = (e) => {
  closed = true;
  cleanup();
  status.textContent = e.reason || "Disconnected";
  roleLabel.textContent = "OFFLINE";
  surface.textContent = "";
  const a = document.createElement("a");
  a.href = location.pathname;
  a.textContent = " Rejoin";
  status.append(a);
};
socket.onerror = () => {
  if (socket.readyState === WebSocket.OPEN) socket.close();
};
function hud(f: Frame) {
  const p = f.players.find((p) => p.seat === me && p.serial === mySerial),
    seconds = Math.ceil(f.remaining / TICKS);
  count.textContent = f.players.length + " / " + game.maxPlayers;
  let message =
    f.phase === "practice"
      ? f.interrupted
        ? "Round interrupted · Waiting for a friend"
        : "Practice · Waiting for a friend"
      : f.phase === "countdown"
        ? "Ready? " + seconds
        : f.phase === "playing"
          ? seconds +
            "s · " +
            f.players.filter((x) => x.role === "runner").length +
            " runners left"
          : f.outcome === "aborted"
            ? "Round interrupted · restarting"
            : f.outcome === "taggers"
              ? "TAGGERS WIN"
              : f.outcome === "runners"
                ? "RUNNERS SURVIVE"
                : "Round finished";
  if (p?.role === "spectator" && f.phase !== "practice")
    message = "Spectating · Next round soon · " + message;
  if (f.phase === "result" && p?.personal)
    message += " · " + (p.personal === "win" ? "YOU WIN" : "YOU LOST");
  status.textContent = message;
  roleLabel.textContent =
    p?.role === "tagger"
      ? "◆ TAGGER · CATCH"
      : p?.role === "runner"
        ? "○ RUNNER · ESCAPE"
        : p?.role === "spectator"
          ? "SPECTATOR"
          : p
            ? "PRACTICE"
            : "CONNECTING";
  roleLabel.className =
    p?.role === "tagger" ? "tagger" : p?.role === "runner" ? "runner" : "";
  const faceLabels: Record<Face, string> = {
    floor: "FLOOR",
    north: "NORTH WALL · WINDOW",
    south: "SOUTH WALL",
    east: "EAST WALL · FRAME",
    west: "WEST WALL",
  };
  surface.textContent =
    p && p.role !== "spectator" ? faceLabels[p.pose.face] : "ROOM OVERVIEW";
  roster.textContent = f.players
    .map(
      (x) =>
        (x.seat === me && x.serial === mySerial ? "You" : x.name) +
        "  " +
        (x.role === "tagger" ? "◆" : x.role === "runner" ? "○" : "·") +
        "  " +
        x.tags +
        " tags · " +
        x.wins +
        " wins",
    )
    .join("\n");
}
socket.onmessage = (e) => {
  let f: Frame & { you?: number; serial?: number };
  try {
    f = JSON.parse(e.data);
  } catch {
    return;
  }
  if (Number.isInteger(f.you) && Number.isInteger(f.serial)) {
    me = f.you!;
    mySerial = f.serial!;
    return;
  }
  if (
    !Number.isSafeInteger(f.tick) ||
    f.tick <= lastTick ||
    !Array.isArray(f.players) ||
    f.players.length > 10
  )
    return;
  lastTick = f.tick;
  frame = f;
  hud(f);
  for (const fig of figures) {
    const i = figures.indexOf(fig),
      p = f.players.find((x) => x.seat === i && x.role !== "spectator");
    if (!p) {
      fig.group.visible = false;
      fig.label.hidden = true;
      continue;
    }
    const pos = v(renderPosition(p.pose));
    if (
      fig.serial !== p.serial ||
      fig.lastRound !== f.round ||
      !fig.group.visible
    ) {
      fig.group.position.copy(pos);
      fig.group.quaternion.copy(orientation(p));
      fig.lastPosition.copy(pos);
      fig.stride = 0;
      fig.motion = 0;
    } else {
      const traveled = fig.lastPosition.distanceTo(pos);
      fig.motion = traveled * TICKS;
      fig.stride += traveled * 7;
      fig.lastPosition.copy(pos);
    }
    fig.goal.copy(pos);
    fig.serial = p.serial;
    fig.lastRound = f.round;
    fig.group.visible = true;
    fig.abdomen.material = fig.head.material =
      p.role === "tagger" ? taggerMat : runnerMat;
    fig.ring.material = p.role === "tagger" ? tagBadge : runnerBadge;
    fig.crown.visible = p.role === "tagger";
    fig.youRing.visible = i === me && p.serial === mySerial;
    fig.label.textContent =
      (fig.youRing.visible ? "YOU" : p.name) +
      (p.role === "tagger"
        ? " ◆ TAGGER"
        : p.role === "runner"
          ? " ○ RUNNER"
          : "");
  }
};
const camPos = new T.Vector3(0, 11, 11),
  camQuat = new T.Quaternion();
const tempCamera = new T.PerspectiveCamera(),
  look = new T.Vector3(),
  mat4 = new T.Matrix4();
let previousTime = performance.now();
function orientation(p: ViewPlayer) {
  const n = v(NORMAL[p.pose.face]),
    front = v(p.pose.heading).normalize(),
    right = front.clone().cross(n).normalize();
  return new T.Quaternion().setFromRotationMatrix(
    mat4.makeBasis(right, n, front.negate()),
  );
}
renderer.setAnimationLoop(() => {
  if (closed) return;
  const now = performance.now(),
    dt = Math.min(0.1, (now - previousTime) / 1000);
  previousTime = now;
  const f = frame,
    p = f?.players.find(
      (x) => x.seat === me && x.serial === mySerial && x.role !== "spectator",
    );
  if (p) {
    const n = v(NORMAL[p.pose.face]),
      forward = v(p.pose.forward),
      pos = v(p.pose.position);
    // Track tangent basis rather than heading, so left/right/forward controls
    // remain consistent while a spider turns or rounds a seam.
    const desired = pos
      .clone()
      .addScaledVector(n, 3.6)
      .addScaledVector(forward, -4.1);
    look.copy(pos).addScaledVector(forward, 1.3).addScaledVector(n, 0.15);
    tempCamera.position.copy(desired);
    tempCamera.up.copy(n);
    tempCamera.lookAt(look);
    if (!animationStarted || frameRound !== f!.round) {
      camPos.copy(desired);
      camQuat.copy(tempCamera.quaternion);
    } else {
      const alpha = 1 - Math.exp(-dt * 11);
      camPos.lerp(desired, alpha);
      camQuat.slerp(tempCamera.quaternion, alpha);
    }
    frameRound = f!.round;
  } else {
    tempCamera.position.set(0, 12, 12);
    tempCamera.up.set(0, 1, 0);
    tempCamera.lookAt(0, 1, 0);
    camPos.lerp(tempCamera.position, 0.15);
    camQuat.slerp(tempCamera.quaternion, 0.15);
  }
  camera.position.copy(camPos);
  camera.quaternion.copy(camQuat);
  animationStarted = true;
  for (const fig of figures) {
    const p = f?.players.find(
      (x) => x.serial === fig.serial && x.role !== "spectator",
    );
    if (!p || !fig.group.visible) continue;
    fig.group.position.lerp(fig.goal, 1 - Math.exp(-dt * 26));
    fig.group.quaternion.slerp(orientation(p), 1 - Math.exp(-dt * 17));
    for (const { pivot, sign, index } of fig.legs)
      pivot.rotation.y =
        Math.sin(fig.stride + index * Math.PI + sign * Math.PI * 0.5) *
        0.13 *
        Math.min(1, fig.motion);
    const recent = p.convertedAt >= 0 && f!.tick - p.convertedAt < 15;
    fig.crown.scale.setScalar(recent ? 1.4 : 1);
    fig.ring.scale.setScalar(recent ? 1.2 : 1);
    const projected = fig.group.position
      .clone()
      .addScaledVector(v(NORMAL[p.pose.face]), 0.75)
      .project(camera);
    fig.label.hidden =
      projected.z < -1 ||
      projected.z > 1 ||
      Math.abs(projected.x) > 1 ||
      Math.abs(projected.y) > 1;
    fig.label.style.left = (projected.x + 1) * 50 + "%";
    fig.label.style.top = (1 - projected.y) * 50 + "%";
  }
  renderer.render(scene, camera);
});
