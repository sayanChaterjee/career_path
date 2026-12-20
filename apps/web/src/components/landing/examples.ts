export type ExampleLine = { text: string; skills: { phrase: string; name: string }[] };

export const EXAMPLES: { name: string; title: string; place: string; lines: ExampleLine[] }[] = [
  {
    name: "Backend",
    title: "Senior Backend Engineer",
    place: "Payments startup, 2021 to now",
    lines: [
      {
        text: "Designed payment APIs in Go serving 4k requests a second.",
        skills: [
          { phrase: "payment APIs", name: "API design" },
          { phrase: "Go", name: "Go" },
        ],
      },
      {
        text: "Cut p95 latency by 60% with Redis caching.",
        skills: [{ phrase: "Redis caching", name: "Redis" }],
      },
      {
        text: "Led the move from a monolith to services on Kubernetes.",
        skills: [
          { phrase: "from a monolith to services", name: "Microservices" },
          { phrase: "Kubernetes", name: "Kubernetes" },
        ],
      },
      {
        text: "Mentored four engineers and ran design reviews.",
        skills: [{ phrase: "Mentored four engineers", name: "Mentoring" }],
      },
    ],
  },
  {
    name: "Frontend",
    title: "Frontend Engineer",
    place: "Online shop, 2020 to now",
    lines: [
      {
        text: "Moved a React dashboard to TypeScript, with no downtime.",
        skills: [
          { phrase: "React", name: "React" },
          { phrase: "TypeScript", name: "TypeScript" },
        ],
      },
      {
        text: "Cut its bundle by 40% with code splitting.",
        skills: [{ phrase: "Cut its bundle by 40%", name: "Web performance" }],
      },
      {
        text: "Wrote unit tests in Jest for the checkout flow.",
        skills: [
          { phrase: "unit tests", name: "Unit testing" },
          { phrase: "Jest", name: "Jest" },
        ],
      },
      {
        text: "Fixed forms after an accessibility audit.",
        skills: [{ phrase: "accessibility audit", name: "Accessibility" }],
      },
    ],
  },
  {
    name: "Data",
    title: "Data Engineer",
    place: "Logistics company, 2019 to now",
    lines: [
      {
        text: "Ran nightly ETL in Airflow for nine teams.",
        skills: [
          { phrase: "ETL", name: "Extract, transform, load" },
          { phrase: "Airflow", name: "Apache Airflow" },
        ],
      },
      {
        text: "Moved 2 TB a day from Kafka to Snowflake.",
        skills: [
          { phrase: "Kafka", name: "Apache Kafka" },
          { phrase: "Snowflake", name: "Snowflake" },
        ],
      },
      {
        text: "Designed the data model for shipments.",
        skills: [{ phrase: "data model", name: "Data modelling" }],
      },
      {
        text: "Was on call for the pipeline.",
        skills: [{ phrase: "on call", name: "Incident response" }],
      },
    ],
  },
];
