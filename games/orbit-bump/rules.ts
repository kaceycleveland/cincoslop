import { fresh, type Rules } from "../../packages/arena/model.ts";
export const rules: Rules = {
  reset: fresh,
  dash: 0.18,
  step(floor, players, age) {
    floor.radius = Math.max(0.5, 9 - age * 0.18);
    const alive = players.filter((p) => p.alive);
    for (const [i, p] of alive.entries()) {
      for (const q of alive.slice(i + 1)) {
        const x = q.x - p.x,
          z = q.z - p.z,
          d = Math.hypot(x, z);
        if (d >= 1.15) continue;
        const nx = d ? x / d : 1,
          nz = d ? z / d : 0;
        const impulse =
          Math.max(0, (p.vx - q.vx) * nx + (p.vz - q.vz) * nz) + 4;
        const offset = (1.17 - d) / 2;
        p.x -= nx * offset;
        p.z -= nz * offset;
        q.x += nx * offset;
        q.z += nz * offset;
        const a = p.power ? 0 : impulse * (q.power ? 1.45 : 0.85);
        const b = q.power ? 0 : impulse * (p.power ? 1.45 : 0.85);
        p.vx -= nx * a;
        p.vz -= nz * a;
        q.vx += nx * b;
        q.vz += nz * b;
      }
    }
    for (const p of alive)
      if (Math.hypot(p.x, p.z) > floor.radius) p.alive = false;
  },
};
