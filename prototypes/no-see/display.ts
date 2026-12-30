import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import { mesh, causeway, flat } from "./scenery.ts";
import type { Frame } from "./round.ts";

function cockpit(scene: T.Scene) {
  scene.background = new T.Color("#071321");
  const wheel = new T.Group();
  scene.add(wheel);
  const leather = new T.MeshStandardMaterial({
    color: "#253848",
    roughness: 0.82,
  });
  const chrome = new T.MeshStandardMaterial({
    color: "#94b2bc",
    metalness: 0.5,
    roughness: 0.35,
  });
  mesh(wheel, new T.TorusGeometry(1, 0.119, 16, 100), leather);
  mesh(wheel, new T.TorusGeometry(0.944, 0.012, 6, 100), chrome, 0, 0, 0.104);
  const stitches = new T.InstancedMesh(
    new T.BoxGeometry(0.03, 0.01, 0.009),
    flat("#cd9363"),
    104,
  );
  for (let i = 0; i < 104; i++) {
    const a = (Math.PI * 2 * i) / 104;
    stitches.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationZ(a)
        .setPosition(-Math.sin(a) * 0.986, Math.cos(a) * 0.986, 0.119),
    );
  }
  wheel.add(stitches);
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const arm = mesh(
      wheel,
      new T.BoxGeometry(0.83, 0.173, 0.14),
      chrome,
      0.57 * Math.cos(a),
      0.57 * Math.sin(a),
      0.01,
    );
    arm.rotation.z = a;
    mesh(
      wheel,
      new T.BoxGeometry(0.34, 0.127, 0.04),
      leather,
      0.65 * Math.cos(a),
      0.65 * Math.sin(a),
      0.092,
    ).rotation.z = a;
  }
  mesh(
    wheel,
    new T.CylinderGeometry(0.36, 0.41, 0.21, 48),
    leather,
    0,
    0,
    0.093,
  ).rotation.x = Math.PI / 2;
  mesh(wheel, new T.TorusGeometry(0.294, 0.012, 6, 50), chrome, 0, 0, 0.202);
  for (const side of [-1, 1])
    mesh(
      wheel,
      new T.BoxGeometry(0.064, 0.247, 0.02),
      flat("#ffb45f"),
      side * 0.053,
      0,
      0.21,
    ).rotation.z = side * 0.46;
  mesh(
    wheel,
    new T.BoxGeometry(0.096, 0.225, 0.248),
    flat("#ffb45f"),
    0,
    1,
    0.004,
  );
  for (let i = 0; i <= 50; i++) {
    const a = (i - 25) * 0.044;
    mesh(
      scene,
      new T.BoxGeometry(0.019, i % 5 ? 0.059 : 0.117, 0.01),
      flat(i > 44 ? "#fa7356" : "#b8c7c7"),
      Math.sin(a) * 1.3,
      Math.cos(a) * 1.3,
      0,
    ).rotation.z = -a;
  }
  const needle = mesh(
    scene,
    new T.BoxGeometry(0.048, 0.21, 0.04),
    flat("#ffae43"),
  );
  return (turn: number, speed: number) => {
    wheel.rotation.z = -turn * 1.37;
    const a = (speed / 14 - 0.5) * 2.2;
    needle.position.set(Math.sin(a) * 1.31, Math.cos(a) * 1.31, 0.05);
    needle.rotation.z = -a;
  };
}

function empty(scene: T.Scene) {
  const materials = new Set<T.Material>();
  scene.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Sprite) {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      obj.geometry.dispose();
      for (const mat of [obj.material].flat()) materials.add(mat);
    }
  });
  for (const mat of materials) {
    if (mat instanceof T.SpriteMaterial) mat.map?.dispose();
    mat.dispose();
  }
  scene.clear();
  scene.fog = null;
  scene.background = null;
}

export function display(el: HTMLElement) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  el.append(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(62, 1, 0.035, 550);
  const native = !!renderer.getContext().getContextAttributes()?.antialias;
  const composer = native ? null : new EffectComposer(renderer);
  if (composer) {
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new OutputPass());
    composer.addPass(new FXAAPass());
  }
  el.dataset.aa = native ? "MSAA" : "FXAA";
  let kind = "",
    draw: ((a: number, b: number) => void) | undefined;
  let current: Frame | undefined,
    fromX = 0,
    fromZ = 0,
    start = 0,
    raf = 0;
  function resize() {
    const w = Math.max(1, el.clientWidth),
      h = Math.max(1, el.clientHeight);
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(1800000 / (w * h)));
    renderer.setPixelRatio(scale);
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(scale);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.fov =
      kind === "road"
        ? Math.min(
            96,
            Math.max(56, (2 * Math.atan(0.82 / camera.aspect) * 180) / Math.PI),
          )
        : 49;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  function set(f: Frame | undefined) {
    const next = !f ? "" : f.road ? "road" : f.driving ? "wheel" : "standby";
    if (next !== kind || current?.leg !== f?.leg) {
      empty(scene);
      kind = next;
      draw = undefined;
      renderer.clear();
      scene.add(new T.HemisphereLight(0xd9eeff, 0x455878, 1.92));
      const sun = new T.DirectionalLight(0xffd1a1, 2.3);
      sun.position.set(-5, 9, 3);
      scene.add(sun);
      if (f?.road) draw = causeway(scene, f.road.gaps);
      else if (f?.driving) draw = cockpit(scene);
      resize();
    }
    const snap = current?.epoch !== f?.epoch || !current?.road;
    fromX = (snap ? f : current)?.road?.x ?? 0;
    fromZ = (snap ? f : current)?.road?.z ?? 0;
    start = performance.now();
    current = f;
  }
  function paint(t: number) {
    raf = requestAnimationFrame(paint);
    const f = current;
    if (!f || !draw) return;
    if (f.road) {
      const alpha = Math.max(0, Math.min(1, (t - start) / 50)),
        x = fromX + (f.road.x - fromX) * alpha,
        z = fromZ + (f.road.z - fromZ) * alpha;
      draw(x, z);
      camera.position.set(x + 0.14, 1.61, -z + 0.66);
      camera.rotation.x = -0.14;
    } else {
      camera.position.set(0, 0.11, Math.max(3.48, 2.82 / camera.aspect));
      camera.rotation.x = 0;
      draw(f.wheel, f.speed);
    }
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(paint);
  return {
    set,
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      empty(scene);
      composer?.passes.forEach((p) => p.dispose());
      composer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
