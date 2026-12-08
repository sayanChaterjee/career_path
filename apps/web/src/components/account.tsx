"use client";

import { useState } from "react";
import { z } from "zod";
import { Me } from "@careerpath/contracts";
import { apiSend, errorMessage } from "@/lib/api";
import { useFetch } from "@/lib/use-live";
import { Button, Card, CardTitle, Loading, Notice } from "./ui";

export async function signOut() {
  await apiSend("POST", "/auth/logout", z.unknown()).catch(() => {});
  window.location.href = new URL("/signin", window.location.origin).href;
}

export function Account() {
  const me = useFetch("/auth/me", Me);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (me.error) return <Notice tone="bad">{me.error}</Notice>;
  if (!me.data) return <Loading label="Loading your account" />;
  const { user } = me.data;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiSend("DELETE", "/auth/me", z.unknown());
      window.location.href = new URL("/signin", window.location.origin).href;
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Signed in</CardTitle>
        <p className="font-medium">{user.name ?? user.email}</p>
        {user.name && <p className="text-sm text-zinc-500">{user.email}</p>}
        <Button variant="secondary" className="mt-4" onClick={() => void signOut()}>
          Sign out
        </Button>
      </Card>
      <Card>
        <CardTitle>Delete account</CardTitle>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Deletes your account, every resume you uploaded, its extracted skills and all your plans.
          This cannot be undone.
        </p>
        {error && (
          <div className="mt-3">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
        {confirming ? (
          <div className="mt-4 flex gap-2">
            <Button variant="danger" disabled={busy} onClick={() => void remove()}>
              {busy ? "Deleting…" : "Yes, delete everything"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="danger" className="mt-4" onClick={() => setConfirming(true)}>
            Delete my account
          </Button>
        )}
      </Card>
    </div>
  );
}
