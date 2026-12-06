import type { SourceData } from "../../src/import/loaders";
import type { Seeds } from "../../src/seed/types";

const E = (id: string) => `http://data.europa.eu/esco/skill/${id}`;
const O = (id: string) => `http://data.europa.eu/esco/occupation/${id}`;

export function fixtureSources(): SourceData {
  const skills = [
    { id: "pg", label: "PostgreSQL", kind: "knowledge" as const, alt: [] },
    { id: "sql", label: "SQL", kind: "knowledge" as const, alt: [] },
    { id: "py", label: "Python (computer programming)", kind: "knowledge" as const, alt: [] },
    { id: "cv", label: "computer vision", kind: "knowledge" as const, alt: ["TensorFlow"] },
    { id: "debug", label: "debug software", kind: "skill" as const, alt: [] },
    { id: "draw", label: "technical drawings", kind: "knowledge" as const, alt: [] },
    { id: "research", label: "apply for research funding", kind: "skill" as const, alt: [] },
    { id: "test", label: "execute software tests", kind: "skill" as const, alt: [] },
    { id: "elec", label: "electrical machines", kind: "knowledge" as const, alt: ["transformers"] },
    { id: "prog", label: "computer programming", kind: "knowledge" as const, alt: ["LabVIEW"] },
  ];
  const digital = new Set(["pg", "sql", "py", "cv", "debug", "draw", "test", "prog"].map(E));

  return {
    esco: {
      skills: skills.map((s) => ({
        uri: E(s.id),
        label: s.label,
        kind: s.kind,
        reuseLevel: "sector-specific",
        description: "",
        altLabels: s.alt,
        hiddenLabels: [],
      })),
      digitalUris: digital,
      occupationsByLabel: new Map([
        ["software developer", O("dev")],
        ["software architect", O("arch")],
        ["software tester", O("qa")],
      ]),
      occupationAltLabels: new Map([
        [O("dev"), ["programmer", "software engineer"]],
        [O("arch"), ["solution architect"]],
        [O("qa"), ["software engineer", "tester"]],
      ]),
      occupationSkills: new Map([
        [
          O("dev"),
          [
            { skillUri: E("debug"), relation: "essential" as const },
            { skillUri: E("draw"), relation: "essential" as const },
            { skillUri: E("research"), relation: "essential" as const },
            { skillUri: E("sql"), relation: "optional" as const },
          ],
        ],
        [O("arch"), [{ skillUri: E("debug"), relation: "essential" as const }]],
        [O("qa"), [{ skillUri: E("test"), relation: "essential" as const }]],
      ]),
      occupationBroader: [],
      skillBroader: [
        { narrower: E("py"), broader: E("prog") },
        { narrower: E("pg"), broader: E("sql") },
        { narrower: E("py"), broader: E("missing") },
      ],
    },
    onet: {
      titles: new Map([
        ["15-1251.00", "Computer Programmers"],
        ["15-1252.00", "Software Developers"],
        ["15-1253.00", "Software Quality Assurance Analysts and Testers"],
        ["15-1299.08", "Computer Systems Engineers/Architects"],
      ]),
      software: new Map([
        [
          "15-1252.00",
          [
            { name: "PostgreSQL", category: "Data base management system software", hot: true },
            { name: "Docker", category: "Development environment software", hot: true },
            { name: "Adobe Photoshop", category: "Graphics or photo imaging software", hot: true },
            { name: "Microsoft Excel", category: "Spreadsheet software", hot: true },
            { name: "Obscure Tool", category: "Development environment software", hot: false },
            {
              name: "Fancy Build Server software",
              category: "Development environment software",
              hot: true,
            },
          ],
        ],
      ]),
      related: [
        { from: "15-1252.00", to: "15-1299.08", tier: "Primary-Short" },
        { from: "15-1252.00", to: "15-1251.00", tier: "Primary-Short" },
        { from: "15-1253.00", to: "15-1252.00", tier: "Primary-Long" },
      ],
    },
    wikidata: [
      { id: "Q192490", label: "PostgreSQL", aliases: [], stackoverflowTag: "postgresql", typed: true },
      { id: "Q21447895", label: "TensorFlow", aliases: [], stackoverflowTag: "tensorflow", typed: true },
      {
        id: "Q15206305",
        label: "Docker",
        aliases: ["Docker software"],
        stackoverflowTag: "docker",
        typed: true,
      },
      { id: "Q186055", label: "Git", aliases: [], stackoverflowTag: "git", typed: true },
      { id: "Q749568", label: "REST", aliases: [], stackoverflowTag: "rest", typed: true },
      { id: "Q22661306", label: "Kubernetes", aliases: ["K8s"], stackoverflowTag: "kubernetes", typed: true },
    ],
    survey: {
      totalRespondents: 10,
      roles: new Map([
        [
          "Developer, back-end",
          {
            respondents: 4,
            counts: new Map([
              ["PostgreSQL", 3],
              ["Docker / Docker Compose", 2],
              ["Amazon Web Services (AWS)", 2],
              ["Rarely Used Thing", 0],
            ]),
          },
        ],
        ["Developer, QA or test", { respondents: 1, counts: new Map([["Selenium", 1]]) }],
      ]),
    },
    stackoverflow: [
      {
        name: "postgresql",
        count: 9000,
        excerpt: "PostgreSQL is an open-source relational database.",
      },
      {
        name: "grafana",
        count: 5000,
        excerpt: "Grafana is an open-source web application for dashboards.",
      },
      {
        name: "jmeter",
        count: 4000,
        excerpt: "Apache JMeter is an open source Java application for load tests.",
      },
      {
        name: "postgres",
        count: 3000,
        excerpt: "Postgres is a nickname for the PostgreSQL database server.",
      },
      { name: "string", count: 8000, excerpt: "A string is a finite sequence of symbols." },
      {
        name: "grafana-7",
        count: 900,
        excerpt: "Grafana 7 is a version of the Grafana application.",
      },
      { name: "mlflow", count: 700, excerpt: null },
      {
        name: "transformers",
        count: 650,
        excerpt: "Transformers is a Python library of NLP models.",
      },
      {
        name: "react-postgresql",
        count: 600,
        excerpt: "For questions about using PostgreSQL from React.",
      },
      {
        name: "labview",
        count: 550,
        excerpt: "LabVIEW is a graphical programming platform from National Instruments.",
      },
    ],
  };
}

export function fixtureSeeds(): Seeds {
  return {
    roles: [
      {
        slug: "junior-software-developer",
        title: "Junior Software Developer",
        family: "engineering",
        entry: true,
        description: "Entry role",
        esco: ["software developer"],
        onet: ["15-1251.00"],
        survey: [],
        extraSkills: ["Git"],
        excludeSkills: ["technical drawings"],
      },
      {
        slug: "backend-developer",
        title: "Backend Developer",
        family: "engineering",
        description: "Builds APIs",
        esco: ["software developer"],
        onet: ["15-1252.00"],
        survey: ["Developer, back-end"],
        extraSkills: ["REST"],
        excludeSkills: ["technical drawings"],
      },
      {
        slug: "software-architect",
        title: "Software Architect",
        family: "engineering",
        description: "Designs systems",
        esco: ["software architect"],
        onet: ["15-1299.08"],
        survey: [],
      },
      {
        slug: "qa-tester",
        title: "QA Tester",
        family: "quality",
        entry: true,
        description: "Tests software",
        esco: ["software tester"],
        onet: ["15-1253.00"],
        survey: ["Developer, QA or test"],
      },
    ],
    transitions: [
      { from: "junior-software-developer", to: "backend-developer", strength: 0.8 },
      { from: "qa-tester", to: "junior-software-developer", strength: 0.5 },
    ],
    aliases: [
      { alias: "Postgres", skill: "PostgreSQL" },
      { alias: "AWS", skill: "Amazon Web Services" },
    ],
    groups: [
      { slug: "relational_database", label: "a relational database", skills: ["PostgreSQL"] },
      { slug: "container", label: "a container tool", skills: ["Docker", "Kubernetes"] },
    ],
  };
}

export const fixtureOptions = { surveyMinRespondents: 3, surveyMinShare: 0.08 };
