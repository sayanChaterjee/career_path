import type { Metadata } from "next";
import { Account } from "@/components/auth/account";
import { Page } from "@/components/layout/shell";

export const metadata: Metadata = { title: "Account · CareerPath" };

export default function AccountPage() {
  return (
    <Page>
      <div className="max-w-3xl pt-4 sm:pt-10">
        <h1 className="now-rise text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl">
          Your account
        </h1>
        <p className="mt-3 text-muted">Your data is visible to you alone</p>
        <Account />
      </div>
    </Page>
  );
}
