import { aliases } from "./aliases";
import { substitutionGroups } from "./groups";
import { skillMerges } from "./merges";
import { roles } from "./roles";
import { roleTitles } from "./titles";
import { transitions } from "./transitions";
import type { Seeds } from "./types";

export const defaultSeeds: Seeds = {
  roles,
  transitions,
  aliases,
  groups: substitutionGroups,
  titles: roleTitles,
  merges: skillMerges,
};
export { skillMerges };
export { substitutionGroups };
export type {
  AliasSeed,
  MergeSeed,
  RoleFamily,
  RoleSeed,
  Seeds,
  SubstitutionGroupSeed,
  TransitionSeed,
} from "./types";
