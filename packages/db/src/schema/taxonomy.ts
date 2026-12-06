import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";

export const skillKind = pgEnum("skill_kind", ["skill", "knowledge", "technology"]);

export const aliasSource = pgEnum("alias_source", [
  "label",
  "esco_alt",
  "esco_hidden",
  "wikidata",
  "stackoverflow",
  "onet",
  "survey",
  "manual",
]);

export const skillRelation = pgEnum("skill_relation", ["essential", "optional"]);

export const roleFamily = pgEnum("role_family", [
  "engineering",
  "data",
  "infrastructure",
  "security",
  "quality",
  "design_product",
  "management",
]);

export const importStatus = pgEnum("import_status", ["running", "succeeded", "failed"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const skills = pgTable(
  "skills",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    sourceKey: text("source_key").notNull(),
    label: text("label").notNull(),
    kind: skillKind("kind").notNull(),
    description: text("description"),
    escoUri: text("esco_uri"),
    wikidataId: text("wikidata_id"),
    stackoverflowTag: text("stackoverflow_tag"),
    reuseLevel: text("reuse_level"),
    isDigital: boolean("is_digital").notNull().default(false),
    substitutionGroup: text("substitution_group"),
    embedding: vector("embedding", { dimensions: 384 }),
    embeddingModel: text("embedding_model"),
    embeddedText: text("embedded_text"),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("skills_source_key_uq").on(t.sourceKey),
    uniqueIndex("skills_esco_uri_uq").on(t.escoUri),
    uniqueIndex("skills_wikidata_id_uq").on(t.wikidataId),
    index("skills_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

export const skillAliases = pgTable(
  "skill_aliases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    skillId: integer("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
    aliasNormalized: text("alias_normalized").notNull(),
    source: aliasSource("source").notNull(),
    confidence: real("confidence").notNull(),
  },
  (t) => [
    uniqueIndex("skill_aliases_skill_alias_uq").on(t.skillId, t.aliasNormalized),
    index("skill_aliases_normalized_idx").on(t.aliasNormalized),
    index("skill_aliases_trgm_idx").using("gin", t.aliasNormalized.op("gin_trgm_ops")),
    check("skill_aliases_confidence_range", sql`${t.confidence} > 0 and ${t.confidence} <= 1`),
  ],
);

export const skillBroader = pgTable(
  "skill_broader",
  {
    skillId: integer("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    broaderId: integer("broader_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.skillId, t.broaderId] }),
    index("skill_broader_broader_idx").on(t.broaderId),
    check("skill_broader_no_self_loop", sql`${t.skillId} <> ${t.broaderId}`),
  ],
);

export const roles = pgTable(
  "roles",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    family: roleFamily("family").notNull(),
    description: text("description").notNull(),
    isEntryLevel: boolean("is_entry_level").notNull().default(false),
    level: smallint("level").notNull().default(2),
    escoOccupationUris: text("esco_occupation_uris").array().notNull(),
    onetSocCodes: text("onet_soc_codes").array().notNull(),
    surveyRoles: text("survey_roles").array().notNull(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("roles_slug_uq").on(t.slug),
    check("roles_level_range", sql`${t.level} between 1 and 4`),
  ],
);

export const roleTitles = pgTable(
  "role_titles",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    titleNormalized: text("title_normalized").notNull(),
    source: text("source").notNull(),
    embedding: vector("embedding", { dimensions: 384 }),
    embeddingModel: text("embedding_model"),
  },
  (t) => [uniqueIndex("role_titles_role_title_uq").on(t.roleId, t.titleNormalized)],
);

export const roleSkills = pgTable(
  "role_skills",
  {
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    skillId: integer("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    relation: skillRelation("relation").notNull(),
    importance: real("importance").notNull(),
    sources: text("sources").array().notNull(),
    evidence: jsonb("evidence").$type<Record<string, number>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.roleId, t.skillId] }),
    index("role_skills_skill_idx").on(t.skillId),
    check("role_skills_importance_range", sql`${t.importance} > 0 and ${t.importance} <= 1`),
  ],
);

export const roleTransitions = pgTable(
  "role_transitions",
  {
    fromRoleId: integer("from_role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    toRoleId: integer("to_role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    strength: real("strength").notNull(),
    sources: text("sources").array().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fromRoleId, t.toRoleId] }),
    index("role_transitions_to_idx").on(t.toRoleId),
    check("role_transitions_no_self_loop", sql`${t.fromRoleId} <> ${t.toRoleId}`),
    check("role_transitions_strength_range", sql`${t.strength} > 0 and ${t.strength} <= 1`),
  ],
);

export const graphVersions = pgTable("graph_versions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  edgeCount: integer("edge_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dataImports = pgTable("data_imports", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  status: importStatus("status").notNull().default("running"),
  sources: jsonb("sources").$type<Record<string, { version: string; sha256: string }>>().notNull(),
  stats: jsonb("stats").$type<Record<string, number>>(),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});
