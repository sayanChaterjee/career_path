import type { Metadata } from "next";
import { Page } from "@/components/layout/shell";
import { SystemStatus } from "@/components/status/system-status";

export const metadata: Metadata = { title: "Status · CareerPath" };

export default function StatusPage() {
  return (
    <Page>
      <div className="max-w-3xl pt-4 sm:pt-10">
        <SystemStatus />
      </div>
    </Page>
  );
}
