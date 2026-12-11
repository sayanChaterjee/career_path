const ROWS = [
  [
    "Kubernetes",
    "PostgreSQL",
    "React",
    "Terraform",
    "Apache Kafka",
    "TypeScript",
    "Go",
    "Docker",
    "Snowflake",
    "GraphQL",
    "Spring Boot",
    "Redis",
  ],
  [
    "Incident response",
    "API design",
    "Mentoring",
    "Code review",
    "Data modelling",
    "Microservices",
    "Unit testing",
    "Agile",
    "Threat modelling",
    "CI/CD",
    "Observability",
    "ETL",
  ],
];

export function SkillMarquee() {
  return (
    <section aria-label="Examples of skills CareerPath recognises" className="py-10">
      <p className="text-center text-sm text-muted">
        Recognises <span className="font-bold text-fg">19,335 skills</span> and their aliases, from
        tools to practices
      </p>
      <div className="mt-6 space-y-3 [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
        {ROWS.map((row, i) => (
          <div key={i} className="flex overflow-hidden">
            <div
              className="marquee flex shrink-0 gap-3 pr-3"
              style={{
                animationDirection: i % 2 ? "reverse" : "normal",
                ["--marquee-duration" as string]: i % 2 ? "48s" : "40s",
              }}
            >
              {[...row, ...row].map((skill, j) => (
                <span
                  key={j}
                  aria-hidden={j >= row.length}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-raised px-4 py-1.5 text-sm whitespace-nowrap text-muted shadow-(--shadow-card)"
                >
                  <span
                    className={
                      i % 2 ? "size-1.5 rounded-full bg-warn-dot" : "size-1.5 rounded-full bg-brand"
                    }
                  />
                  {skill}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
