"use client";

import { useQuery } from "@tanstack/react-query";
import { LogOut, MonitorSmartphone, ShieldAlert, Trash2, UserRound } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";
import { Avatar } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice, SkeletonCard, Spinner } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { useDeleteAccount, useSignOut } from "@/lib/mutations";
import { queries } from "@/lib/queries";

export function Account() {
  const me = useQuery(queries.me());
  const signOut = useSignOut();
  const signOutAll = useSignOut(true);
  const remove = useDeleteAccount();
  const [confirming, setConfirming] = useState(false);

  if (me.error) return <Notice tone="bad">{errorMessage(me.error)}</Notice>;
  if (!me.data)
    return (
      <div className="space-y-4">
        <SkeletonCard lines={1} />
        <SkeletonCard lines={2} />
      </div>
    );
  const { user } = me.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle icon={<UserRound />}>Signed in</CardTitle>
        <div className="flex items-center gap-4">
          <Avatar name={user.name ?? user.email} size="size-14 text-lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-medium">{user.name ?? user.email}</p>
            {user.name && <p className="truncate text-sm text-subtle">{user.email}</p>}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={signOut.isPending || signOutAll.isPending}
            onClick={() => signOut.mutate()}
          >
            {signOut.isPending ? <Spinner /> : <LogOut />} Sign out
          </Button>
          <Button
            variant="ghost"
            disabled={signOut.isPending || signOutAll.isPending}
            onClick={() => signOutAll.mutate()}
          >
            {signOutAll.isPending ? <Spinner /> : <MonitorSmartphone />} Sign out everywhere
          </Button>
        </div>
        <p className="mt-3 text-xs text-subtle">
          Sign out everywhere ends your session on every device, for example after using a shared
          computer.
        </p>
      </Card>

      <Card className="border-bad/20">
        <CardTitle icon={<ShieldAlert />}>Danger zone</CardTitle>
        <p className="text-sm leading-relaxed text-muted">
          Deletes your account, every resume you uploaded, its extracted skills and all your plans.
          This cannot be undone.
        </p>
        {remove.error && (
          <Notice tone="bad" className="mt-4">
            {errorMessage(remove.error)}
          </Notice>
        )}
        <AnimatePresence mode="wait" initial={false}>
          {confirming ? (
            <m.div
              key="confirm"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-bad/25 bg-bad/[0.06] p-3"
            >
              <p className="mr-auto text-sm text-bad">Delete everything for good?</p>
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-rose-600 text-white shadow-none hover:bg-rose-700"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {remove.isPending ? <Spinner /> : <Trash2 />} Yes, delete
              </Button>
            </m.div>
          ) : (
            <m.div
              key="ask"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-5"
            >
              <Button variant="danger" onClick={() => setConfirming(true)}>
                <Trash2 /> Delete my account
              </Button>
            </m.div>
          )}
        </AnimatePresence>
      </Card>
    </div>
  );
}
