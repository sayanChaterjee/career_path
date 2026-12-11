import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/layout/shell";
import { RoleView } from "@/components/role/role-view";
import { SkeletonCard } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Target role · CareerPath" };

export default function RolePage() {
  return (
    <Page>
      <Suspense fallback={<SkeletonCard lines={4} />}>
        <RoleView />
      </Suspense>
    </Page>
  );
}
