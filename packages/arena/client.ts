import { browserSites } from "../../apps/sites.ts";
import * as T from "three";
import { colors, hexes, type Frame } from "./model.ts";
import "./play.css";
import type { Game } from "../../apps/shared.ts";
export function play(game: Game, ability: string) {
  document.title = game.name + " • Cinco";
  const hex = ability === "Leap";
  document.body.innerHTML = `<header><a href="${browserSites().origin()}">← Cinco</a><b>${game.name}</b><span id="count"></span></header>
 <main>Connecting…</main><aside></aside><footer><div id="stick">✥</div><span>WASD / arrows to move <br> Space to ${ability.toLowerCase()}</span><button>${ability}</button></footer>`;
  const status = document.querySelector("main")!,
    board = document.querySelector("aside")!,
    stick = document.querySelector<HTMLElement>("#stick")!,
    button = document.querySelector("button")!;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-12, 12, 12, -12, 0.1, 100);
  camera.position.set(0, 28, 14);
  camera.lookAt(0, 0, 0);
  const canvas = document.createElement("canvas");
  if (!canvas.getContext("webgl2", { antialias: true })) {
    status.textContent =
      "WebGL 2 is required. Enable hardware acceleration or try another browser.";
    return;
  }
  const renderer = new T.WebGLRenderer({ antialias: true, canvas });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(hex ? 0x241126 : 0x100b2d);
  document.body.append(renderer.domElement);
  const resize = () => {
    const aspect = innerWidth / innerHeight;
    camera.top = Math.max(12, 11 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  };
  window.addEventListener("resize", resize);
  resize();
  scene.add(new T.HemisphereLight(0xfffaff, 0x9885f0, 1.7));
  const sun = new T.DirectionalLight(0xffefd1, 2.6);
  sun.position.set(-6, 10, 4);
  scene.add(sun);
  const stars = new T.BufferGeometry();
  stars.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      Array.from({ length: 2200 }, () => [
        (Math.random() - 0.5) * 85,
        -5 - Math.random() * 8,
        (Math.random() - 0.5) * 85,
      ]).flat(),
      3,
    ),
  );
  scene.add(
    new T.Points(stars, new T.PointsMaterial({ size: 0.07, color: 0xffdfff })),
  );
  const mesh = (
    geometry: T.BufferGeometry,
    color: number,
    parent: T.Object3D = scene,
  ) => {
    const obj = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, roughness: 0.46 }),
    );
    parent.add(obj);
    return obj;
  };
  const floor = new T.Group();
  scene.add(floor);
  const tiles = hex
    ? hexes.map(({ x, z }) => {
        const tile = mesh(
          new T.CylinderGeometry(0.96, 0.86, 0.65, 6),
          0xf48749,
        );
        tile.position.set(x, -0.33, z);
        return tile;
      })
    : [];
  if (!hex) {
    const disk = mesh(
      new T.CylinderGeometry(9, 8.7, 0.7, 100),
      0x5234bd,
      floor,
    );
    disk.position.y = -0.36;
    for (const r of [2, 4, 6, 8, 9]) {
      const ring = mesh(
        new T.TorusGeometry(r, r === 9 ? 0.12 : 0.025, 10, 120),
        r === 9 ? 0xfecfff : 0x8766ff,
        floor,
      );
      ring.rotation.x = Math.PI / 2;
    }
  }
  const figures = colors.map((color, i) => {
    const figure = new T.Group();
    scene.add(figure);
    figure.visible = false;
    const sphere = (r: number, c: number) =>
      mesh(new T.SphereGeometry(r, 24, 20), c, figure);
    const body = sphere(0.61, color);
    body.scale.y = 1.06;
    for (const x of [-0.19, 0.19]) {
      const eye = sphere(0.105, 0x140c22);
      eye.position.set(x, 0.31, 0.43);
      eye.scale.y = 1.36;
      const foot = sphere(0.21, color);
      foot.position.set(1.3 * x, -0.42, 0.18);
    }
    const ring = mesh(new T.TorusGeometry(0.77, 0.045, 8, 40), 0xffffff);
    ring.rotation.x = Math.PI / 2;
    const label = document.createElement("label");
    document.body.append(label);
    return { figure, ring, label, body };
  });
  const keys = new Set<string>();
  window.addEventListener("keydown", (e) => keys.add(e.code));
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  let tx = 0,
    tz = 0;
  window.addEventListener("blur", () => {
    keys.clear();
    tx = tz = 0;
  });
  function drag(e: PointerEvent) {
    const rect = stick.getBoundingClientRect();
    tx = T.MathUtils.clamp(
      (e.clientX - rect.left - rect.width / 2) / 30,
      -1,
      1,
    );
    tz = T.MathUtils.clamp(
      (e.clientY - rect.top - rect.height / 2) / 30,
      -1,
      1,
    );
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId);
    drag(e);
  };
  stick.onpointermove = (e) => {
    if (stick.hasPointerCapture(e.pointerId)) drag(e);
  };
  stick.onlostpointercapture = () => {
    tx = tz = 0;
  };
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId);
    keys.add("Space");
  };
  button.onlostpointercapture = () => keys.delete("Space");
  const ws = new WebSocket(
    browserSites().api.replace(/^http/, "ws") + "/socket",
  );
  const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
  const interval = setInterval(() => {
    if (ws.readyState === 1)
      ws.send(
        JSON.stringify({
          x: tx || held("ArrowRight", "KeyD") - held("ArrowLeft", "KeyA"),
          z: tz || held("ArrowDown", "KeyS") - held("ArrowUp", "KeyW"),
          action: keys.has("Space"),
        }),
      );
  }, 40);
  let me = -1,
    frame: Frame | undefined;
  ws.onclose = (e) => {
    clearInterval(interval);
    frame = undefined;
    status.textContent = e.reason || "Disconnected";
    const retry = document.createElement("a");
    retry.href = "/";
    retry.textContent = " Rejoin";
    status.append(retry);
  };
  ws.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if ("you" in data) {
      me = data.you;
      return;
    }
    const f: Frame = data;
    frame = f;
    const myself = f.players.find((p) => p.color === me);
    status.textContent =
      f.phase === "practice"
        ? "Practice · Waiting for friends"
        : f.phase === "countdown"
          ? "Ready? " + Math.ceil(3 - f.time)
          : f.phase === "result"
            ? f.winner
            : myself?.alive
              ? Math.ceil(60 - f.time) + "s"
              : "Spectating · Next round soon";
    button.textContent = myself?.cool ? myself.cool.toFixed(1) + "s" : ability;
    document.querySelector("#count")!.textContent =
      f.players.length + " / " + game.maxPlayers;
    board.textContent = f.players
      .map((p) => (p.color === me ? "You" : p.name) + "  " + p.wins)
      .join("\n");
    floor.scale.set(f.radius / 9, 1, f.radius / 9);
    tiles.forEach((tile, i) => {
      tile.visible = f.tiles[i] !== 0;
      tile.material.color.setHex(
        f.tiles[i] > 0 ? 0xff2357 : i % 2 ? 0xff9344 : 0xffb150,
      );
      tile.position.y = f.tiles[i] > 0 ? -0.33 - (1 - f.tiles[i]) * 0.4 : -0.33;
    });
  };
  renderer.setAnimationLoop(() => {
    figures.forEach(({ figure, body, label, ring }, i) => {
      const p = frame?.players.find((p) => p.color === i && p.alive);
      figure.visible = !!p;
      ring.visible = !!p && me === i;
      label.hidden = !p;
      if (!p) return;
      const lift =
        p.power && hex ? 1.6 * Math.sin((p.power / 0.3) * Math.PI) : 0;
      figure.position.lerp(new T.Vector3(p.x, 0.6 + lift, p.z), 0.62);
      body.material.emissive.setHex(p.power ? 0x666666 : 0);
      ring.position.set(figure.position.x, 0.04, figure.position.z);
      const pos = figure.position.clone();
      pos.y += 1;
      pos.z -= 0.6;
      pos.project(camera);
      label.textContent = i === me ? "YOU" : p.name;
      label.style.left = (pos.x + 1) * 50 + "%";
      label.style.top = (1 - pos.y) * 50 + "%";
    });
    renderer.render(scene, camera);
  });
}
