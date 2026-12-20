"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";
import { Avatar } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Loading, Notice, Spinner } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { useDeleteAccount, useSignOut } from "@/lib/mutations";
import { queries } from "@/lib/queries";

export function Account() {
  const me = useQuery(queries.me());
  const signOut = useSignOut();
  const signOutAll = useSignOut(true);
  const remove = useDeleteAccount();
  const [confirming, setConfirming] = useState(false);

  if (me.error)
    return (
      <Notice tone="bad" className="mt-8">
        {errorMessage(me.error)}
      </Notice>
    );
  if (!me.data) return <Loading className="mt-10" />;
  const { user } = me.data;
  const leaving = signOut.isPending || signOutAll.isPending;

  return (
    <div className="mt-10">
      <section className="border-t border-line py-8">
        <div className="flex items-center gap-4">
          <Avatar name={user.name ?? user.email} size="size-14 text-xl" />
          <div className="min-w-0">
            <h2 className="truncate text-xl">{user.name ?? user.email}</h2>
            {user.name && <p className="truncate text-subtle">{user.email}</p>}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" disabled={leaving} onClick={() => signOut.mutate()}>
            {signOut.isPending && <Spinner />} Sign out
          </Button>
          <Button variant="ghost" size="sm" disabled={leaving} onClick={() => signOutAll.mutate()}>
            {signOutAll.isPending && <Spinner />} Sign out everywhere
          </Button>
        </div>
        <p className="mt-3 text-[15px] text-subtle">
          Sign out everywhere ends your session on every device, for example after using a shared
          computer.
        </p>
      </section>

      <section className="border-t border-line py-8">
        <h2 className="text-xl">Delete your account</h2>
        <p className="mt-2 max-w-[38rem] text-muted">
          This deletes your account, every resume you uploaded, the skills found in them and all
          your plans. It cannot be undone.
        </p>
        {remove.error && (
          <Notice tone="bad" className="mt-4">
            {errorMessage(remove.error)}
          </Notice>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={confirming ? "confirm" : "ask"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="mt-5 flex min-h-11 flex-wrap items-center gap-3"
          >
            {confirming ? (
              <>
                <p className="font-medium">Delete everything for good?</p>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate()}
                >
                  {remove.isPending && <Spinner />} Yes, delete
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="danger"
                size="sm"
                className="-ml-4"
                onClick={() => setConfirming(true)}
              >
                Delete my account
              </Button>
            )}
          </m.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
