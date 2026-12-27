import { hexes, type Rules } from "../../packages/arena/model.ts";
export const rules: Rules = {
  reset: () => ({ radius: 9, tiles: hexes.map(() => -1) }),
  dash: 0.3,
  step(floor, players, age, dt) {
    floor.tiles = floor.tiles.map((t, i) =>
      t > 0 ? Math.max(0, t - dt) : t < 0 && age > 10 + ((i * 17) % 41) ? 1 : t,
    );
    for (const p of players) {
      if (!p.alive || p.power > 0) continue;
      let nearest = -1,
        distance = 1;
      hexes.forEach(({ x, z }, i) => {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < distance) {
          distance = d;
          nearest = i;
        }
      });
      if (nearest === -1 || floor.tiles[nearest] === 0) p.alive = false;
      else if (floor.tiles[nearest] < 0) floor.tiles[nearest] = 1;
    }
  },
};
