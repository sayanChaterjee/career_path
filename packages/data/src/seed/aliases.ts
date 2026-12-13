import type { AliasSeed } from "./types";

const a = (skill: string, ...aliases: string[]): AliasSeed[] =>
  aliases.map((alias) => ({ alias, skill }));

export const aliases: AliasSeed[] = [
  ...a("PostgreSQL", "Postgres", "psql", "pg"),
  ...a("JavaScript", "JS", "ECMAScript"),
  ...a("TypeScript", "TS"),
  ...a("Kubernetes", "k8s"),
  ...a("Amazon Web Services", "AWS"),
  ...a("Google Cloud", "GCP", "Google Cloud Platform"),
  ...a("Microsoft Azure", "Azure"),
  ...a("Node.js", "Node", "NodeJS"),
  ...a("React", "ReactJS", "React.js"),
  ...a("Python", "Python 3"),
  ...a("Go", "Golang"),
  ...a("C#", "C sharp", "csharp"),
  ...a("REST", "REST API", "RESTful API", "RESTful"),
  ...a("continuous integration", "CI/CD", "CI"),
  ...a("Docker", "Docker Compose"),
  ...a("Retrofit2", "Retrofit", "Retrofit 2"),
];
