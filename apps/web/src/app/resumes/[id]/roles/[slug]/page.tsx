import type { Metadata } from "next";
import { Suspense } from "react";
import { RoleView } from "@/components/role-view";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Target role · CareerPath" };

export default function RolePage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <Suspense fallback={<Loading label="Loading the role" />}>
        <RoleView />
      </Suspense>
    </main>
  );
}
