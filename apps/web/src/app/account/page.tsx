import type { Metadata } from "next";
import { Account } from "@/components/account";

export const metadata: Metadata = { title: "Account · CareerPath" };

export default function AccountPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-6 py-14">
      <h1 className="mb-8 text-2xl font-semibold tracking-tight">Your account</h1>
      <Account />
    </main>
  );
}
