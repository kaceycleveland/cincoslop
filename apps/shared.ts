export interface Game {
  slug: string;
  name: string;
  genre: string;
  pitch: string;
  rules: string;
  maxPlayers: number;
  color: string;
}
export const stages = [
  "Planning",
  "Development",
  "Test",
  "Deploy",
  "Shipped",
] as const;
export interface Idea {
  id: number;
  title: string;
  brief: string;
  stage: number;
  archived: number;
  pr: number | null;
  version: number;
  coordinator: string | null;
  cursor: number;
  history: string;
}
export type Action = "start" | "stop" | "restart" | "status";
export interface Status {
  running: boolean;
  players: number;
  error?: string;
}
export interface Dashboard {
  maintenance: boolean;
  games: (Game & Status & { url: string })[];
  user: null | { name: string; admin: boolean };
  local: boolean;
  ideas?: Idea[];
  repo?: string;
  controller?: boolean;
  agent?: boolean;
  uptime?: number;
}
