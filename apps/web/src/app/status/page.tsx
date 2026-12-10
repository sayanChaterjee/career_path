import type { Metadata } from "next";
import { Page } from "@/components/layout/shell";
import { SystemStatus } from "@/components/status/system-status";

export const metadata: Metadata = { title: "Status · CareerPath" };

export default function StatusPage() {
  return (
    <Page width="max-w-3xl">
      <h1 className="animate-fade-up text-3xl font-semibold tracking-tight">System status</h1>
      <p className="mt-2 animate-fade-up text-sm text-muted [animation-delay:0.1s]">
        Live health of the API and the services it depends on.
      </p>
      <div className="mt-8 animate-fade-up [animation-delay:0.2s]">
        <SystemStatus />
      </div>
    </Page>
  );
}
