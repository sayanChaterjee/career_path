import { join } from "node:path";

export const ONET = {
  version: "31.0",
  url: "https://www.onetcenter.org/dl_files/database/db_31_0_text.zip",
  license:
    "CC BY 4.0, O*NET 31.0 Database, U.S. Department of Labor/Employment and Training Administration",
  dir: (raw: string) => join(raw, "onet", "db_31_0_text"),
  files: {
    occupations: "Occupation Data.txt",
    software: "Software Skills.txt",
    related: "Related Occupations.txt",
  },
} as const;

export const ESCO = {
  version: "1.2.1",
  url: "https://esco.ec.europa.eu/en/use-esco/download",
  license: "ESCO, European Commission, reuse with attribution",
  dir: (raw: string) => join(raw, "esco"),
  files: {
    skills: "skills_en.csv",
    occupations: "occupations_en.csv",
    occupationSkills: "occupationSkillRelations_en.csv",
    occupationBroader: "broaderRelationsOccPillar_en.csv",
    skillBroader: "broaderRelationsSkillPillar_en.csv",
    digital: "digitalSkillsCollection_en.csv",
  },
} as const;

export const CROSSWALK = {
  version: "1 (Sep 2022)",
  url: "https://esco.ec.europa.eu/system/files/2023-08/ONET_%28Occupations%29_0_updated.csv",
  license: "ESCO, European Commission, reuse with attribution",
  path: (raw: string) => join(raw, "crosswalk", "esco_onet_occupations.csv"),
} as const;

export const SURVEY = {
  version: "2026",
  url: "https://media.githubusercontent.com/media/StackExchange/Survey/main/packages/archive/2026/survey_results_public.csv",
  pointerUrl:
    "https://raw.githubusercontent.com/StackExchange/Survey/main/packages/archive/2026/survey_results_public.csv",
  license: "ODbL 1.0, Stack Overflow Developer Survey 2026",
  path: (raw: string) => join(raw, "so-survey-2026", "survey_results_public.csv"),
  minRespondents: 50,
  techColumns: [
    "LanguagesHaveWorkedWith",
    "DatabasesHaveWorkedWith",
    "CloudPlatHaveWorkedWith",
    "WebFrameworkHaveWorkedWith",
    "CodeTestHaveWorkedWith",
    "SecOpsHaveWorkedWith",
  ],
} as const;

export const WIKIDATA = {
  version: "live query",
  url: "https://query.wikidata.org/sparql",
  license: "CC0 1.0, Wikidata",
  path: (raw: string) => join(raw, "wikidata", "tech_items.csv"),
  query: `SELECT ?item ?label (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts) (SAMPLE(?tag) AS ?soTag) WHERE {
  ?item wdt:P1482 ?tag .
  FILTER(STRSTARTS(STR(?tag), "https://stackoverflow.com/tags/"))
  ?item rdfs:label ?label . FILTER(LANG(?label) = "en")
  OPTIONAL { ?item skos:altLabel ?alt . FILTER(LANG(?alt) = "en") }
} GROUP BY ?item ?label`,
} as const;

export const STACKOVERFLOW = {
  api: "https://api.stackexchange.com/2.3",
  url: "https://stackoverflow.com/tags",
  license: "CC BY-SA 4.0, Stack Overflow tag names and tag wiki excerpts",
  path: (raw: string) => join(raw, "stackoverflow", "tags.json"),
  minCount: 500,
  quotaReserve: 5,
  wikiBatch: 20,
} as const;
