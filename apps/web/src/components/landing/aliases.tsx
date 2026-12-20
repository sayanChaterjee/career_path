import { WIDTH } from "@/components/layout/shell";
import { cx } from "@/lib/cx";

const ALIASES = [
  ["k8s, kube", "Kubernetes"],
  ["Postgres, psql", "PostgreSQL"],
  ["GH Actions", "GitHub Actions"],
] as const;

export function Aliases() {
  return (
    <section className="border-y border-line bg-raised">
      <div
        className={cx(
          WIDTH,
          "flex flex-wrap items-center justify-between gap-x-12 gap-y-5 py-7 max-sm:justify-center max-sm:text-center",
        )}
      >
        <p className="max-w-[27rem] text-lg leading-normal">
          Recognises 19,335 skills, however you happened to write them
        </p>
        <ul className="flex flex-wrap gap-x-10 gap-y-3 max-sm:justify-center">
          {ALIASES.map(([written, name]) => (
            <li key={name}>
              <span className="block font-doc text-subtle">{written}</span>
              <span className="block font-medium">{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
