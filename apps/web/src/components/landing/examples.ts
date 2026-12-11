export type Example = {
  line: string;
  skills: { name: string; evidence: string; kind: "tool" | "practice" | "language" }[];
};

export const EXAMPLES: Example[] = [
  {
    line: "Built Spring Boot services on PostgreSQL and shipped them to AWS with Docker and GitHub Actions.",
    skills: [
      { name: "Spring Boot", evidence: "Spring Boot", kind: "tool" },
      { name: "PostgreSQL", evidence: "PostgreSQL", kind: "tool" },
      { name: "Amazon Web Services", evidence: "AWS", kind: "tool" },
      { name: "Docker", evidence: "Docker", kind: "tool" },
      { name: "GitHub Actions", evidence: "GitHub Actions", kind: "tool" },
    ],
  },
  {
    line: "Moved a React dashboard to TypeScript and cut its bundle by 40% with code splitting.",
    skills: [
      { name: "React", evidence: "React", kind: "tool" },
      { name: "TypeScript", evidence: "TypeScript", kind: "language" },
      { name: "Web performance", evidence: "cut its bundle by 40%", kind: "practice" },
    ],
  },
  {
    line: "Ran nightly ETL in Airflow, moving 2 TB a day from Kafka into Snowflake.",
    skills: [
      { name: "Extract, transform, load", evidence: "ETL", kind: "practice" },
      { name: "Apache Airflow", evidence: "Airflow", kind: "tool" },
      { name: "Apache Kafka", evidence: "Kafka", kind: "tool" },
      { name: "Snowflake", evidence: "Snowflake", kind: "tool" },
    ],
  },
  {
    line: "Wrote Terraform modules and Kubernetes manifests for 30 services; on call for Prometheus alerts.",
    skills: [
      { name: "Terraform", evidence: "Terraform", kind: "tool" },
      { name: "Kubernetes", evidence: "Kubernetes", kind: "tool" },
      { name: "Prometheus", evidence: "Prometheus", kind: "tool" },
      { name: "Incident response", evidence: "on call", kind: "practice" },
    ],
  },
];
