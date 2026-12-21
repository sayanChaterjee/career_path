"use client";

import { startNavigation } from "@/components/fx/nav-progress";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, m } from "motion/react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ResumeView as Resume } from "@careerpath/contracts";
import { Button, ButtonLink } from "@/components/ui/button";
import { BackLink, Loading, Notice, Spinner } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { useLiveQuery } from "@/lib/live";
import { useDeleteResume } from "@/lib/mutations";
import { queries } from "@/lib/queries";
import { Progress } from "./progress";
import { CurrentRole, Destinations } from "./role-panels";
import { Proof } from "./proof";
import { retryWhen } from "@/lib/upgrade";

const finished = (r: Resume) => r.status === "succeeded" || r.status === "failed";

export function ResumeView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const from = useSearchParams().get("from");
  const resume = useLiveQuery({
    ...queries.resume(id),
    events: `/resumes/${id}/events`,
    isDone: finished,
  });
  const remove = useDeleteResume(id);
  const [confirming, setConfirming] = useState(false);
  const client = useQueryClient();
  const wasDegraded = useRef<boolean | null>(null);
  const degraded = resume.data?.degraded ?? null;

  useEffect(() => {
    if (degraded === null) return;
    if (wasDegraded.current === true && !degraded)
      void client.invalidateQueries({ queryKey: ["resume", id] });
    wasDegraded.current = degraded;
  }, [client, degraded, id]);

  const choose = (slug: string | null) => {
    startNavigation();
    router.replace(slug ? `${pathname}?from=${slug}` : pathname, { scroll: false });
  };

  if (resume.error && !resume.data)
    return (
      <>
        <BackLink href="/dashboard">All resumes</BackLink>
        <Notice tone="bad" className="mt-4">
          {errorMessage(resume.error)}
        </Notice>
      </>
    );
  if (!resume.data) return <Loading className="mt-6" />;
  const data = resume.data;

  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
        <BackLink href="/dashboard">All resumes</BackLink>
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={confirming ? "confirm" : "ask"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="flex flex-wrap items-center gap-x-2"
          >
            {confirming ? (
              <>
                <span className="mr-2 text-[15px]">Delete this resume?</span>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => {
                        startNavigation();
                        router.push("/dashboard");
                      },
                    })
                  }
                >
                  {remove.isPending && <Spinner />} Delete
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirming(false)}
                  disabled={remove.isPending}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="min-h-11 text-[15px] text-muted transition-colors hover:text-bad"
              >
                Delete resume
              </button>
            )}
          </m.div>
        </AnimatePresence>
      </div>
      {remove.error && (
        <Notice tone="bad" className="mt-4">
          {errorMessage(remove.error)}
        </Notice>
      )}

      {data.status === "failed" && (
        <div className="max-w-2xl pt-6">
          <h1 className="text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl">
            This resume could not be read
          </h1>
          <Notice tone="bad" className="mt-6">
            {data.error?.message ?? "Something went wrong while reading the file."}
          </Notice>
          <ButtonLink href="/dashboard" className="mt-6">
            Try another file
          </ButtonLink>
        </div>
      )}

      {!finished(data) && <Progress status={data.status} />}

      {data.status === "succeeded" && (
        <>
          <CurrentRole resumeId={id} chosen={from} onChoose={choose} />
          {data.degraded && (
            <Notice tone="warn" className="mt-8">
              The AI model was busy, so skills were found by keyword matching only and some may be
              missing.
              {data.upgradeAt
                ? ` We will try the AI model again automatically ${retryWhen(data.upgradeAt)}; this page updates by itself.`
                : " Upload it again later for a full analysis."}
            </Notice>
          )}
          <div className="mt-10 grid items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.95fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <Proof resume={data} />
            </div>
            <Destinations resumeId={id} from={from} />
          </div>
        </>
      )}
    </>
  );
}
