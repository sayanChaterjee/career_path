import { aliases } from "./aliases";
import { roles } from "./roles";
import { transitions } from "./transitions";
import type { Seeds } from "./types";

export const defaultSeeds: Seeds = { roles, transitions, aliases };
export type { AliasSeed, RoleFamily, RoleSeed, Seeds, TransitionSeed } from "./types";
