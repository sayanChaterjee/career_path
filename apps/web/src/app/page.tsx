import { SystemStatus } from "@/components/system-status";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-20">
      <h1 className="text-3xl font-semibold tracking-tight">CareerPath</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Turn a resume into evidenced skills, see the gap to a target role, and get a plan to get
        there.
      </p>

      <section className="mt-12">
        <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-zinc-500">
          System status
        </h2>
        <SystemStatus />
      </section>
    </main>
  );
}
