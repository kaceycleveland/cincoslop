export type Player = {
  id: string;
  name: string;
  color: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  alive: boolean;
  cool: number;
  power: number;
  wins: number;
};
export type Floor = { radius: number; tiles: number[] };
export type Frame = Floor & {
  phase: "practice" | "countdown" | "playing" | "result";
  time: number;
  winner: string;
  players: Player[];
};
export type Rules = {
  reset: () => Floor;
  step: (floor: Floor, players: Player[], age: number, dt: number) => void;
  dash: number;
};
export const colors = [
  0xbeff48, 0xff6280, 0x56edff, 0xffce45, 0xae87ff, 0xff833d, 0x67ffb2,
  0xf594ff, 0x729bff, 0xffffff,
];
export const hexes = Array.from({ length: 11 }, (_, i) =>
  Array.from({ length: 11 }, (_, j) => ({
    x: Math.sqrt(3) * (i - 5 + (j - 5) / 2),
    z: 1.5 * (j - 5),
  })),
)
  .flat()
  .filter((h) => Math.hypot(h.x, h.z) < 9.2);
export const fresh = (): Floor => ({ radius: 9, tiles: [] });
