import * as T from "three";
import { colors, distance, offset, zone, type Point } from "./rules.ts";
import type { Frame } from "./match.ts";

const ink = "#102239",
  ivory = "#fff9dd",
  amber = "#ffb935";
function garden(walls: Point[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1560;
  canvas.height = 1170;
  const c = canvas.getContext("2d")!;
  c.translate(780, 585);
  c.scale(60, 60);
  function rect(
    x: number,
    z: number,
    w: number,
    h: number,
    r: number,
    color: string,
  ) {
    c.beginPath();
    c.roundRect(x, z, w, h, r);
    c.fillStyle = color;
    c.fill();
  }
  rect(-12.22, -8.98, 24.44, 18.63, 0.6, "#294c55");
  rect(-12.22, -9.22, 24.44, 18.44, 0.6, "#b39d74");
  rect(-12.12, -9.12, 24.24, 18.24, 0.52, "#868f80");
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 9; j++) {
      const x = i * 2 - 12,
        z = j * 2 - 9;
      rect(
        x + 0.012,
        z + 0.013,
        1.976,
        1.974,
        0.055,
        ["#efe4c7", "#e9debf", "#e4d9bc", "#eee1c2"][
          (i * 13 + j * 7 + i * j) % 4
        ],
      );
      rect(x + 0.07, z + 0.04, 1.86, 0.04, 0.02, "#fffae2");
    }
  for (let side = 0; side < 2; side++) {
    const sign = side ? 1 : -1;
    for (const y of [-1, 1]) {
      c.save();
      c.translate(sign * 12, 9 * y);
      for (let a = 0; a < 14; a++) {
        c.rotate(2.4);
        c.beginPath();
        c.ellipse(0.44, 0, 0.64, 0.23, 0, 0, Math.PI * 2);
        c.fillStyle = ["#126b60", "#31aa70", "#8bb65a", "#286454"][a % 4];
        c.fill();
      }
      c.restore();
    }
    c.strokeStyle = side ? "#bc5874" : "#35887d";
    c.lineWidth = 0.055;
    c.beginPath();
    c.arc(8 * sign, 0, 3.5, 0, Math.PI * 2);
    c.stroke();
    rect(11.7 * sign - 0.12, -7, 0.24, 14, 0.08, c.strokeStyle);
  }
  c.strokeStyle = "#c4ae7d";
  c.lineWidth = 0.045;
  for (const radius of [2.8, 3.05, 6.5]) {
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.stroke();
  }
  c.save();
  c.rotate(Math.PI / 4);
  c.strokeRect(-1.65, -1.65, 3.3, 3.3);
  c.restore();
  for (const { x, z } of walls) {
    rect(x - 0.5, z - 1.2, 1.55, 3.25, 0.13, "#21313d55");
    rect(x - 0.76, z - 1.52, 1.52, 3.28, 0.12, "#273044");
    rect(x - 0.7, z - 1.5, 1.4, 3, 0.08, "#495168");
    rect(x - 0.63, z - 1.42, 1.26, 2.82, 0.06, "#333f55");
    rect(x - 0.48, z - 0.03, 0.96, 0.06, 0.02, "#cfad70");
    rect(x - 0.03, z - 0.5, 0.06, 1, 0.02, "#cfad70");
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
export function arena(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-13, 13, 9.75, -9.75, 0.1, 60);
  camera.position.z = 20;
  const floor = new T.Mesh(
    new T.PlaneGeometry(26, 19.5),
    new T.MeshBasicMaterial({ transparent: true }),
  );
  scene.add(floor);
  const overlay = document.createElement("canvas"),
    c = overlay.getContext("2d")!;
  host.append(renderer.domElement, overlay);
  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio),
      w = host.clientWidth,
      h = host.clientHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    overlay.width = w * dpr;
    overlay.height = h * dpr;
  };
  new ResizeObserver(resize).observe(host);
  resize();
  const figures = Array.from({ length: 4 }, () => {
    const group = new T.Group();
    const shapes = [6, 4, 3, 32].map(
      (n) => new T.CircleGeometry(0.63, n, Math.PI / 2),
    );
    const rim = new T.Mesh(shapes[0], new T.MeshBasicMaterial({ color: ink }));
    const center = new T.Mesh(shapes[0], new T.MeshBasicMaterial());
    center.scale.setScalar(0.82);
    center.position.z = 0.02;
    group.add(rim, center);
    scene.add(group);
    return { group, shapes, rim, center };
  });
  let layout = "",
    previous: Frame | undefined,
    latest: Frame | undefined,
    stamp = 0;
  function update(f: Frame) {
    const key = JSON.stringify(f.walls);
    if (key !== layout) {
      floor.material.map?.dispose();
      floor.material.map = garden(f.walls);
      floor.material.needsUpdate = true;
      layout = key;
    }
    previous = latest;
    latest = f;
    stamp = performance.now();
  }
  function render(now: number) {
    requestAnimationFrame(render);
    const f = latest;
    if (!f || document.hidden || !overlay.width) return;
    const s = overlay.width / 26;
    c.setTransform(s, 0, 0, s, overlay.width / 2, overlay.height / 2);
    c.clearRect(-13, -10, 26, 20);
    function circle(
      p: Point,
      r: number,
      fill: string,
      stroke: string,
      line = 0.06,
    ) {
      c.beginPath();
      c.arc(p.x, p.z, r, 0, 2 * Math.PI);
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = stroke;
      c.lineWidth = line;
      c.stroke();
    }
    function bar(x: number, z: number, w: number, h: number, color: string) {
      c.fillStyle = color;
      c.fillRect(x, z, w, h);
    }
    if (f.t >= 340 && f.phase !== "lobby") {
      const a = zone(f.t);
      c.save();
      c.beginPath();
      c.rect(-12, -9, 24, 18);
      c.rect(-a.x, -a.z, 2 * a.x, 2 * a.z);
      c.clip("evenodd");
      bar(-12, -9, 24, 18, "#ac21465c");
      c.beginPath();
      for (let x = -32; x <= 12; x += 0.55) {
        c.moveTo(x, -9);
        c.lineTo(x + 18, 9);
      }
      c.lineWidth = 0.06;
      c.strokeStyle = "#99254288";
      c.stroke();
      c.restore();
      c.strokeStyle = "#b51c43";
      c.setLineDash([0.36, 0.14]);
      c.lineWidth = 0.14;
      c.strokeRect(-a.x, -a.z, a.x * 2, a.z * 2);
      c.setLineDash([]);
    }
    for (const m of f.motes)
      if (m.at <= f.t) {
        circle(m.pos, 0.48, "#00765e", ivory);
        bar(m.pos.x - 0.28, m.pos.z - 0.08, 0.56, 0.16, ivory);
        bar(m.pos.x - 0.08, m.pos.z - 0.28, 0.16, 0.56, ivory);
      }
    for (const pool of f.pools)
      circle(pool.pos, 1.7, "#be344c60", "#ae2547", 0.12);
    for (const b of f.bolts)
      circle(
        b.pos,
        b.r + 0.06,
        colors[f.bodies.find((p) => p.seat === b.owner)!.team],
        ink,
      );
    for (const b of f.bodies)
      if (b.cast) {
        const { aim, pos, kind } = b.cast;
        c.save();
        c.setLineDash([0.23, 0.14]);
        if (kind === "Prism Pool")
          circle(pos, 1.7, "#ff882245", "#b53526", 0.1);
        else {
          c.translate(pos.x, pos.z);
          c.rotate(Math.atan2(aim.z, aim.x));
          const range = kind === "Flareburst" ? 6 : 3,
            width = kind === "Faultline" ? 1.5 : 0.8;
          bar(0, -width / 2, range, width, "#ff882245");
          c.lineWidth = 0.09;
          c.strokeStyle = "#b53526";
          c.strokeRect(0, -width / 2, range, width);
        }
        c.restore();
      }
    figures.forEach(({ group, rim, center, shapes }, i) => {
      const b = f.bodies[i];
      group.visible = !!b?.hp;
      if (!group.visible) return;
      const old = previous?.bodies.find((a) => a.seat === b.seat);
      const u =
        old && previous?.epoch === f.epoch && distance(old.pos, b.pos) < 2
          ? Math.max(0, 1 - (now - stamp) / 50)
          : 0;
      const p = {
        x: b.pos.x + ((old?.pos.x ?? 0) - b.pos.x) * u,
        z: b.pos.z + ((old?.pos.z ?? 0) - b.pos.z) * u,
      };
      group.position.set(p.x, -p.z, 0.1 + i * 0.05);
      rim.geometry = center.geometry =
        shapes[["Cairn", "Glint", "Slip", "Lumen"].indexOf(b.hero)];
      const color = colors[b.team],
        mine = b.seat === f.me;
      center.material.color.set(color);
      if (b.team) c.setLineDash([0.18, 0.11]);
      circle(p, 0.67, "transparent", ink, 0.065);
      c.setLineDash([]);
      if (b.shield || b.invulnerable > f.t)
        circle(p, 0.78, "#ffffff44", b.shield ? "#3d69cf" : "#fff", 0.12);
      if (b.mark > f.t) circle(p, 0.86, "transparent", "#b72953", 0.09);
      if (mine) {
        circle(p, 0.89, "transparent", "#086272", 0.06);
        const a = offset(p, b.aim, 1.12);
        c.save();
        c.translate(a.x, a.z);
        c.rotate(Math.atan2(b.aim.z, b.aim.x));
        c.beginPath();
        c.moveTo(0.28, 0);
        c.lineTo(-0.14, 0.22);
        c.lineTo(-0.14, -0.22);
        c.closePath();
        c.fillStyle = ink;
        c.fill();
        c.restore();
      }
      const z = p.z < -7.4 ? p.z + 1.8 : p.z - 1.04;
      bar(p.x - 1, z - 0.18, 2, 0.32, ink);
      bar(p.x - 0.94, z - 0.12, (1.88 * b.hp) / b.max, 0.19, color);
      if (b.shield)
        bar(p.x - 0.94, z - 0.26, (1.88 * b.shield) / b.max, 0.09, "#326bd5");
      c.textAlign = "center";
      c.font =
        "bold " + Math.max(0.45, (11 * 26) / host.clientWidth) + "px system-ui";
      c.lineWidth = 0.12;
      c.strokeStyle = ivory;
      c.fillStyle = ink;
      const label = mine
        ? "YOU · " + Math.ceil(b.hp / 100)
        : b.seat
          ? b.hero
          : "Target";
      c.strokeText(label, p.x, z - 0.32);
      c.fillText(label, p.x, z - 0.32);
    });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(render);
  return update;
}
