import type { Metadata } from "next";
import { SystemStatus } from "@/components/system-status";

export const metadata: Metadata = { title: "Status · CareerPath" };

export default function StatusPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-14">
      <h1 className="text-2xl font-semibold tracking-tight">System status</h1>
      <p className="mt-2 text-sm text-zinc-500">
        The API runs on a free host that sleeps after 15 idle minutes; the first request after that
        can take up to a minute.
      </p>
      <div className="mt-8">
        <SystemStatus />
      </div>
    </main>
  );
}
