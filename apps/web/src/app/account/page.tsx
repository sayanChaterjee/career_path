import type { Metadata } from "next";
import { Account } from "@/components/auth/account";
import { Page } from "@/components/layout/shell";

export const metadata: Metadata = { title: "Account · CareerPath" };

export default function AccountPage() {
  return (
    <Page width="max-w-xl">
      <h1 className="animate-fade-up text-3xl font-semibold tracking-tight">Your account</h1>
      <p className="mt-2 animate-fade-up text-sm text-muted [animation-delay:0.1s]">
        Your data is visible to you alone.
      </p>
      <div className="mt-8">
        <Account />
      </div>
    </Page>
  );
}
