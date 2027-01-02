import * as T from "three";
export const colors = ["#ff7968", "#f6be52", "#60ded3", "#c5a3ff"];
export function stage(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-8, 8, 2, -2, 0.1, 40);
  camera.position.z = 14;
  const white = "#fff5db",
    ink = "#351530";
  const groups: T.Group[] = [],
    lights: T.MeshBasicMaterial[] = [];
  for (let r = 0; r < 4; r++) {
    const stand = new T.Group();
    stand.position.x = 4 * r - 6;
    scene.add(stand);
    const model = new T.Group();
    groups.push(model);
    stand.add(model);
    const color = colors[r];
    function shape(
      parent: T.Group,
      geometry: T.BufferGeometry,
      c: string,
      x: number,
      y: number,
      z: number,
    ) {
      const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: c }));
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }
    const box = (
      x: number,
      y: number,
      w: number,
      h: number,
      c: string,
      z = 0.1,
    ) => shape(model, new T.BoxGeometry(w, h, 0.12), c, x, y, z);
    const disc = (x: number, y: number, rad: number, c: string, z = 0) =>
      shape(model, new T.CircleGeometry(rad, 48), c, x, y, z);
    const arch = shape(
      stand,
      new T.TorusGeometry(1.56, 0.045, 8, 64, Math.PI),
      color,
      0,
      0.03,
      -1,
    );
    lights.push(arch.material);
    for (const x of [-1.56, 1.56])
      shape(
        stand,
        new T.BoxGeometry(0.09, 1.58, 0.08),
        color,
        x,
        -0.76,
        -1,
      ).material = arch.material;
    for (let i = 0; i < 13; i++) {
      const h = 0.08 + 0.35 * (0.5 + 0.5 * Math.cos(i * 4 + r));
      shape(
        stand,
        new T.BoxGeometry(0.115, h, 0.1),
        color,
        (i - 6) * 0.215,
        -1.58 + h / 2,
        -0.5,
      ).material = arch.material;
    }
    if (r < 2) {
      const dir = r ? -1 : 1;
      model.rotation.z = -dir * 0.61;
      disc(0, -0.62, 0.63, color);
      disc(0, -0.17, 0.46, color);
      box(0, 0.56, 0.2, 1.46, white);
      box(0, 1.25, 0.35, 0.49, color);
      for (const x of [-0.2, 0.2])
        for (const y of [1.15, 1.35]) disc(x, y, 0.065, white);
      disc(0, -0.45, 0.24, ink, 0.17);
      box(0, -0.91, 0.49, 0.11, ink);
      for (const x of [-0.055, 0.055])
        box(x, 0.22, 0.024, 2.19, r ? ink : white, 0.32);
    } else if (r === 2) {
      disc(0, -0.38, 0.81, color);
      disc(0, -0.38, 0.68, ink, 0.07);
      disc(0, -0.38, 0.16, white, 0.1);
      for (const d of [-1, 1]) {
        box(d * 0.92, -0.52, 0.06, 1.29, white, -0.2);
        box(d * 0.92, 0.12, 0.73, 0.15, color);
        box(d * 0.27, 0.75, 0.08, 1.15, white).rotation.z = -d * 0.68;
        disc(d * 0.64, 1.22, 0.095, white);
      }
    } else {
      model.rotation.z = 0.23;
      box(0, 0, 2.45, 1.53, color);
      for (let i = 0; i < 9; i++) {
        box((i - 4) * 0.245, -0.17, 0.21, 0.92, white, 0.22);
        if (![2, 6, 8].includes(i))
          box((i - 3.5) * 0.245, 0.03, 0.119, 0.54, ink, 0.34);
      }
      for (let i = 0; i < 4; i++) disc(i * 0.24 - 0.98, 0.54, 0.075, ink, 0.28);
    }
  }
  const highlight = new T.Color(white);
  let width = 0;
  return (
    occupied: boolean[],
    pulse: number,
    selected: number,
    bow: boolean[] | null,
    reducedMotion: boolean,
  ) => {
    if (canvas.clientWidth !== width) {
      width = canvas.clientWidth;
      renderer.setSize(width, Math.round(width / 4), false);
    }
    groups.forEach((g, r) => {
      const motion = reducedMotion || (bow && !bow[r]) ? 0 : pulse;
      g.scale.setScalar(occupied[r] ? 0.95 + 0.04 * motion : 0.68);
      g.position.y = occupied[r] ? motion * 0.075 : 0;
      g.rotation.y = (selected === r ? 0.15 : 0) * motion;
      const light = lights[r].color.set(colors[r]);
      if (bow?.[r]) light.lerp(highlight, 0.6);
      else light.multiplyScalar(occupied[r] ? 0.64 + 0.36 * motion : 0.1);
    });
    renderer.render(scene, camera);
  };
}
