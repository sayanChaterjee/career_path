import type { ResumeStatus } from "@careerpath/contracts";
import { ScanBar } from "@/components/ui/mark";
import { Field } from "@/components/ui/sheet";
import { WorkingTitle } from "@/components/ui/working";
import { cx } from "@/lib/cx";

const STEPS: { status: ResumeStatus; label: string; detail: string }[] = [
  {
    status: "queued",
    label: "Waiting in the queue",
    detail: "It starts as soon as a worker is free",
  },
  { status: "parsing", label: "Reading the file", detail: "Text, sections and dates" },
  {
    status: "extracting",
    label: "AI is finding your skills and jobs",
    detail: "A language model reads the text, and every skill must quote a line",
  },
  {
    status: "matching",
    label: "Matching to the skills database",
    detail: "Synonyms, families and alternatives",
  },
];

const LINES = [
  [94, 30, 12],
  [81, 24, 48],
  [88, 38, 0],
  [72, 28, 30],
  [91, 22, 60],
  [84, 34, 18],
  [66, 40, 8],
  [89, 26, 44],
] as const;

export function Progress({ status }: { status: ResumeStatus }) {
  const at = Math.max(
    0,
    STEPS.findIndex((s) => s.status === status),
  );
  return (
    <div className="grid items-center gap-x-16 gap-y-10 pt-4 lg:grid-cols-2">
      <div>
        <h1 className="text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl">
          Reading your resume
        </h1>
        <ol className="mt-8 border-b border-line">
          {STEPS.map((s, i) => (
            <li
              key={s.status}
              aria-current={i === at ? "step" : undefined}
              className="flex items-center justify-between gap-6 border-t border-line py-3.5"
            >
              <span className={cx("transition-colors", i > at && "text-subtle")}>
                <span className="block font-medium">
                  {i === at && s.status === "extracting" ? (
                    <WorkingTitle>{s.label}</WorkingTitle>
                  ) : (
                    s.label
                  )}
                </span>
                <span className="block text-[15px] text-subtle">{s.detail}</span>
              </span>
              {i < at && <span className="text-[15px] text-muted">Done</span>}
              {i === at && <ScanBar className="w-14 shrink-0" />}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[15px] text-subtle">
          Usually under 30 seconds. If the server was asleep, the first step can take a minute.
        </p>
      </div>
      <Field aria-hidden className="px-6 pt-8 sm:px-14 sm:pt-12">
        <div className="sheet-shadow grid gap-5 rounded-t-sm bg-raised px-7 pt-10 pb-12 sm:px-10">
          {LINES.map(([width, mark, start], i) => (
            <span
              key={width}
              className="block h-2.5 rounded-xs bg-elevated"
              style={{ width: `${width}%` }}
            >
              {i < at * 3 && (
                <span
                  className="now-grow block h-full rounded-xs bg-mark"
                  style={{ width: `${mark}%`, marginLeft: `${start}%` }}
                />
              )}
            </span>
          ))}
        </div>
      </Field>
    </div>
  );
}
