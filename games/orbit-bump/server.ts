import { serve } from "../../packages/arena/server.ts";
import { rules } from "./rules.ts";
import game from "./game.json";
serve(game.maxPlayers, rules);
