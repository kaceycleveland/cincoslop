import * as T from "three";
import { EDGE, GAP, gateAt } from "./road.ts";

export function mesh(
  root: T.Object3D,
  shape: T.BufferGeometry,
  color: string | T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const obj = new T.Mesh(
    shape,
    typeof color === "string"
      ? new T.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.45 })
      : color,
  );
  root.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
export const flat = (color: string) => new T.MeshBasicMaterial({ color });

function surface(water: boolean) {
  return new T.ShaderMaterial({
    uniforms: { water: { value: water } },
    vertexShader: `
 varying vec3 pos;
 void main(){
 pos=(modelMatrix*vec4(position,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
 }`,
    fragmentShader: `
 uniform bool water;
 varying vec3 pos;
 float hash(vec2 p){return fract(sin(dot(p,vec2(13.27,41.79)))*43758.42);}
 void main(){
 vec2 p=pos.xz;
 float d=distance(pos,cameraPosition);
 float grain=hash(floor(p*vec2(6.,36.)));
 float ripple=sin(p.y*32.+sin(p.x*3.))*0.5+0.5;
 float edge=abs(p.x);
 vec3 col;
 if(water){
 col=mix(vec3(.012,.05,.092),vec3(.103,.225,.28),ripple*.32+grain*.28);
 }else{
 float stripes=step(4.95,edge)*step(edge,5.09)+step(abs(edge-1.2),.05)*step(mod(p.y,5.),2.35);
 float dz=mod(p.y+6.,12.)-6.;
 float pool=exp(-.4*pow(abs(edge-4.47),2.)-.055*dz*dz);
 float beam=exp(-.09*pow(abs(p.x-cameraPosition.x),2.))*smoothstep(0.,6.,cameraPosition.z-p.y)*(1.-smoothstep(6.,25.,cameraPosition.z-p.y));
 col=vec3(.018,.031,.051)+vec3(.027,.044,.064)*grain+vec3(.05,.071,.085)*beam;
 col+=vec3(.7,.26,.048)*pool*(.15+grain*.55+ripple*.17);
 col+=vec3(.52,.54,.48)*stripes*(.65+.35*grain);
 }
 gl_FragColor=vec4(mix(col,vec3(.22,.32,.435),smoothstep(24.,140.,d)),1.);
 #include <colorspace_fragment>
 }`,
  });
}
function horizon(root: T.Scene) {
  const sky = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ray;
void main(){
vec3 v=normalize(ray);
float a=length(v-normalize(vec3(-.54,.24,-1.)));
vec3 c=mix(vec3(.72,.374,.22),vec3(.074,.184,.33),smoothstep(-.035,.14,v.y));
c=mix(c,vec3(.006,.019,.066),smoothstep(.08,.52,v.y));
c+=vec3(1.,.78,.45)*(.32*exp(-8.*a)+1.-smoothstep(.037,.039,a));
gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
  });
  const far = new T.Group();
  root.add(far);
  mesh(far, new T.SphereGeometry(460, 36, 20), sky);
  for (let tier = 0; tier < 2; tier++) {
    const points: number[] = [];
    for (let i = 0; i <= 90; i++) {
      const x = i * 7 - 315,
        y =
          5 +
          Math.sin(i * 0.33 + tier) * 4 +
          Math.sin(i * 2.73) * 2 +
          Math.abs(x) * 0.09 +
          tier * 6;
      points.push(x, -16, -135 - tier * 5, x, y, -135 - tier * 5);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geo.setIndex(
      Array.from({ length: 90 }, (_, i) => [
        2 * i,
        2 * i + 1,
        2 * i + 2,
        2 * i + 1,
        2 * i + 3,
        2 * i + 2,
      ]).flat(),
    );
    mesh(
      far,
      geo,
      new T.MeshBasicMaterial({
        color: tier ? "#617995" : "#395672",
        side: T.DoubleSide,
        fog: false,
      }),
    );
  }
  return far;
}

export function causeway(root: T.Scene, gaps: number[]) {
  root.fog = new T.Fog("#829db6", 25, 135);
  const far = horizon(root);
  for (const water of [false, true]) {
    const plane = mesh(
      root,
      new T.PlaneGeometry(water ? 400 : EDGE * 2, 520),
      surface(water),
      0,
      water ? -1.8 : 0,
      -120,
    );
    plane.rotation.x = -Math.PI / 2;
  }
  const batches = new Map<string, T.Matrix4[]>();
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rz = 0,
  ) => {
    if (!batches.has(color)) batches.set(color, []);
    const mat = new T.Matrix4()
      .makeRotationZ(rz)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z);
    batches.get(color)!.push(mat);
  };
  const glow = document.createElement("canvas");
  glow.width = glow.height = 64;
  const ctx = glow.getContext("2d")!,
    gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "#fff6c8");
  gradient.addColorStop(0.22, "#ff993855");
  gradient.addColorStop(1, "#ff763000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const halo = new T.CanvasTexture(glow);
  const light = new T.SpriteMaterial({
    map: halo,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  function lamp(x: number, y: number, z: number, size: number) {
    const s = new T.Sprite(light);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    root.add(s);
  }
  for (const side of [-1, 1]) {
    const x = side * 5.35;
    box("#475666", x, 0.22, -120, 0.18, 0.44, 288);
    box("#92a4ac", x, 0.72, -120, 0.11, 0.1, 288);
    for (let z = 12; z > -264; z -= 3) {
      box("#647987", x, 0.55, z, 0.12, 0.56, 0.14);
      box("!#ffe1a0", x - side * 0.08, 0.65, z, 0.05, 0.1, 0.14);
      if (z % 12 === 0) {
        box("#162e41", x, 1.95, z, 0.1, 3.9, 0.1);
        box("#223549", x - side * 0.46, 3.86, z, 1.02, 0.12, 0.22);
        box("!#ffdb82", x - side * 0.75, 3.76, z, 0.51, 0.12, 0.2);
        lamp(x - side * 0.75, 3.73, z, 1.7);
      }
    }
  }
  gaps.forEach((center, i) => {
    const z = -gateAt(i);
    for (const side of [-1, 1]) {
      const x = center + side * GAP,
        w = EDGE - side * x;
      box("#e2602c", x + (side * w) / 2, 0.6, z, w, 1.2, 0.35);
      box("#202e40", x + (side * w) / 2, 0.17, z + 0.19, w, 0.3, 0.08);
      for (let j = 0.36; j < w - 0.13; j += 0.65)
        box(
          "!#fff0c3",
          x + side * j,
          0.76,
          z + 0.19,
          0.25,
          0.86,
          0.04,
          side * 0.45,
        );
      box("#233749", x + side * 0.09, 1.83, z, 0.18, 3.66, 0.25);
      box("!#7fffe6", x + side * 0.07, 2.18, z + 0.14, 0.12, 2.88, 0.05);
      box("!#ffad41", x + side * 0.34, 1.36, z, 0.19, 0.32, 0.19);
      lamp(x + side * 0.34, 1.45, z + 0.21, 2.2);
    }
    lamp(center - GAP, 3.6, z + 0.24, 1);
    lamp(center + GAP, 3.6, z + 0.24, 1);
    box("#1d3349", center, 3.72, z, 4.76, 0.32, 0.3);
    box("!#7fffe6", center, 3.61, z + 0.16, 4.65, 0.1, 0.06);
  });
  for (let j = 0; j < 22; j++)
    for (let k = 0; k < 2; k++)
      box(
        (j + k) % 2 ? "!#fff6cf" : "#101729",
        j * 0.49 - 5.14,
        0.01,
        -240 - k * 0.5,
        0.49,
        0.015,
        0.5,
      );
  for (let j = 0; j < 5; j++)
    mesh(
      root,
      new T.CylinderGeometry(1.68 - j * 0.16, 1.84 - j * 0.16, 3, 16),
      j % 2 ? "#bb4023" : "#e4e4da",
      -11,
      1.5 + j * 3,
      -252,
    );
  mesh(root, new T.CylinderGeometry(1.6, 1.6, 0.5), "#173547", -11, 15, -252);
  mesh(
    root,
    new T.CylinderGeometry(0.92, 0.92, 1.5),
    flat("#ffdd88"),
    -11,
    16,
    -252,
  );
  mesh(root, new T.ConeGeometry(1.6, 1.5, 12), "#a43122", -11, 17.5, -252);
  lamp(-11, 16, -251, 8);
  for (const [key, list] of batches) {
    const obj = new T.InstancedMesh(
      new T.BoxGeometry(),
      key.startsWith("!")
        ? flat(key.slice(1))
        : new T.MeshStandardMaterial({ color: key }),
      list.length,
    );
    list.forEach((m, i) => obj.setMatrixAt(i, m));
    root.add(obj);
  }
  const hood = new T.Group();
  root.add(hood);
  mesh(
    hood,
    new T.BoxGeometry(1.8, 0.26, 1.56),
    new T.MeshStandardMaterial({
      color: "#196b83",
      metalness: 0.57,
      roughness: 0.24,
    }),
    0,
    0.84,
    0,
  );
  mesh(hood, new T.BoxGeometry(0.14, 0.01, 1.56), "#e5e5d8", 0, 0.975, 0);
  for (const side of [-1, 1])
    mesh(
      hood,
      new T.BoxGeometry(0.08, 0.07, 1.56),
      "#3095a4",
      side * 0.8,
      0.98,
      0,
    );
  return (x: number, z: number) => {
    hood.position.set(x, 0, -z - 0.75);
    far.position.z = -z;
  };
}
