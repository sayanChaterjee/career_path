export type RoleFamily =
  | "engineering"
  | "data"
  | "infrastructure"
  | "security"
  | "quality"
  | "design_product"
  | "management";

export interface RoleSeed {
  slug: string;
  title: string;
  family: RoleFamily;
  description: string;
  entry?: boolean;
  level?: 2 | 3 | 4;
  esco: string[];
  onet: string[];
  survey: string[];
  extraSkills?: string[];
  excludeSkills?: string[];
  excludeGroups?: string[];
}

export interface TransitionSeed {
  from: string;
  to: string;
  strength: number;
}

export interface AliasSeed {
  alias: string;
  skill: string;
}

export interface SubstitutionGroupSeed {
  slug: string;
  label: string;
  skills: string[];
  implies?: string[];
}

export interface MergeSeed {
  from: string;
  label: string;
  into: string;
}

export interface Seeds {
  roles: RoleSeed[];
  transitions: TransitionSeed[];
  aliases: AliasSeed[];
  groups?: SubstitutionGroupSeed[];
  titles?: Record<string, string[]>;
  merges?: MergeSeed[];
}
