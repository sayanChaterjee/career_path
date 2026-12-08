import { ResumeList } from "@/components/resume-list";
import { UploadForm } from "@/components/upload-form";

const STEPS = [
  ["Skills with proof", "Every skill is tied to the line of your resume that shows it."],
  ["The real gap", "Alternatives count: one database or one backend language is enough."],
  ["Routes people take", "Career moves ranked by how often people make them."],
  ["A plan that fits", "Week by week, checked against your gap and your time budget."],
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Where can your skills take you next?
      </h1>
      <p className="mt-3 max-w-2xl text-zinc-600 dark:text-zinc-400">
        Upload your resume. CareerPath finds the skills you can prove, shows the gap to the role you
        want, the routes people take to get there, and a weekly plan to close the gap.
      </p>

      <div className="mt-10 space-y-6">
        <UploadForm />
        <ResumeList />
      </div>

      <ol className="mt-12 grid gap-4 sm:grid-cols-2">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {i + 1}
            </span>
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-zinc-500">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
