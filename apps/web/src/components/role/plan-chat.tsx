"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Plan, PlanBody, PlanList } from "@careerpath/contracts";
import { Button } from "@/components/ui/button";
import { Notice, Skeleton, Spinner } from "@/components/ui/feedback";
import { step } from "@/components/ui/mark";
import { INPUT, Select } from "@/components/ui/select";
import { Working } from "@/components/ui/working";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { seniorityText } from "@/lib/format";
import { useLiveQuery } from "@/lib/live";
import { useRevisePlan, useStartPlan } from "@/lib/mutations";
import { queries } from "@/lib/queries";
import { retryWhen } from "@/lib/upgrade";

type PlanSummary = PlanList["items"][number];

const WEEKS = [4, 6, 8, 12, 16, 26];
const HOURS = [3, 5, 8, 10, 15, 20];
const finished = (p: Plan) => p.status === "succeeded" || p.status === "failed";

const STEP_TEXT: Record<string, string> = {
  starting: "Reading your profile",
  "reading profile": "Reading your profile",
  "finding paths": "Looking up routes to the role",
  "writing the plan": "Writing the weeks",
  "fixing the plan": "Fixing what the checks found",
  "validating the plan": "Checking every skill and hour",
  "trying a simpler plan": "Trying a simpler plan",
  "building the plan": "Building a plan by rules",
};

function stepText(step: string | null, status: Plan["status"]) {
  if (status === "queued") return "Waiting for the planner";
  const key = step ?? "starting";
  const text = STEP_TEXT[key] ?? key.replace(/-/g, " ");
  return text[0]!.toUpperCase() + text.slice(1);
}

function Weeks({ body }: { body: PlanBody }) {
  return (
    <ol className="mt-4 border-b border-line">
      {body.weeks.map((w, i) => (
        <li key={w.week} className="now-rise border-t border-line py-3.5" style={step(i)}>
          <div className="flex justify-between gap-3 text-[15px] text-subtle tabular-nums">
            <span>Week {w.week}</span>
            <span>{w.hours} h</span>
          </div>
          <p className="mt-0.5 font-medium">{w.title}</p>
          {w.skills.some((s) => s.label !== w.title) && (
            <p className="text-[15px] text-subtle">{w.skills.map((s) => s.label).join(", ")}</p>
          )}
          <ul className="mt-1.5 space-y-1 text-[15px] leading-relaxed text-muted">
            {w.tasks.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function PlanMessage({ resumeId, planId }: { resumeId: string; planId: string }) {
  const { data, error } = useLiveQuery({
    ...queries.plan(resumeId, planId),
    events: `/resumes/${resumeId}/plans/${planId}/events`,
    isDone: finished,
  });

  if (error && !data) return <Notice tone="bad">{errorMessage(error)}</Notice>;
  if (!data)
    return (
      <div role="status" aria-label="Loading" className="space-y-4">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    );
  if (!finished(data))
    return (
      <Working
        title="AI is working on your plan"
        detail="A language model plans from your gap and routes, and code checks every skill it picks."
        current={stepText(data.step, data.status)}
        since={data.createdAt}
      />
    );
  if (data.status === "failed")
    return <Notice tone="bad">The planner failed: {data.error?.message ?? "unknown error"}</Notice>;

  const body = data.plan!;
  const seniority = seniorityText(data.seniority);
  return (
    <div className="now-rise">
      <p className="text-[15px] text-subtle">
        {data.weeks} weeks, {data.hoursPerWeek} hours a week
        {seniority && `. ${seniority}`}
        {data.degraded && ". Built by rules"}
      </p>
      <p className="mt-2 leading-relaxed">{body.summary}</p>
      {body.path.length > 1 && (
        <p className="mt-2 text-[15px] text-subtle">
          Route: {body.path.map((r) => r.title).join(" → ")}
        </p>
      )}
      {data.degraded && (
        <Notice tone="warn" className="mt-3">
          The AI planner was unavailable or its plan failed the checks, so this plan was built by
          rules: the most important missing skills first.
          {data.upgradeAt &&
            ` The AI planner will try again automatically ${retryWhen(data.upgradeAt)} and replace this plan if it succeeds.`}
        </Notice>
      )}
      {data.outdated && (
        <Notice tone="warn" className="mt-3">
          Your skills were updated after this plan was made, so it may schedule something you now
          have. Make a new plan to use the updated skills.
        </Notice>
      )}
      <Weeks body={body} />
      {body.deferred.length > 0 && (
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] text-muted transition-colors hover:text-fg">
            {body.deferred.length} {body.deferred.length === 1 ? "skill" : "skills"} left for later
          </summary>
          <ul className="space-y-1.5 text-[15px]">
            {body.deferred.map((d) => (
              <li key={d.skillId}>
                <span className="font-medium">{d.label}</span>
                <span className="text-subtle">: {d.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.usage && data.usage.llmCalls > 0 && (
        <p className="mt-3 text-sm text-subtle">
          Every skill was checked against your gap. {data.usage.llmCalls} model calls,{" "}
          {data.usage.toolCalls} tool calls, {data.usage.repairs}{" "}
          {data.usage.repairs === 1 ? "repair" : "repairs"}
          {(data.usage.autoDeferred ?? 0) > 0 &&
            `, ${data.usage.autoDeferred} set aside by the checker`}
          .
        </p>
      )}
    </div>
  );
}

function BudgetForm({
  onSubmit,
  busy,
}: {
  onSubmit: (weeks: number, hours: number) => void;
  busy: boolean;
}) {
  const [weeks, setWeeks] = useState(8);
  const [hours, setHours] = useState(8);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(weeks, hours);
      }}
      className="space-y-5"
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-[15px]">
          <span className="mb-1.5 block text-muted">Weeks</span>
          <Select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {WEEKS.map((w) => (
              <option key={w} value={w}>
                {w} weeks
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[15px]">
          <span className="mb-1.5 block text-muted">Time a week</span>
          <Select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h} hours
              </option>
            ))}
          </Select>
        </label>
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Spinner />}
        Build my plan
      </Button>
    </form>
  );
}

function threadOf(items: PlanSummary[], target: string) {
  const forTarget = items
    .filter((p) => p.target === target)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const byId = new Map(forTarget.map((p) => [p.id, p]));
  const thread: PlanSummary[] = [];
  for (let p = forTarget.at(-1); p; p = p.parentId ? byId.get(p.parentId) : undefined)
    thread.unshift(p);
  return { thread, earlier: forTarget.length - thread.length };
}

export function PlanChat({
  resumeId,
  target,
  targetTitle,
  from,
}: {
  resumeId: string;
  target: string;
  targetTitle: string;
  from: string | null;
}) {
  const list = useQuery(queries.plans(resumeId));
  const start = useStartPlan(resumeId);
  const revise = useRevisePlan(resumeId);
  const [message, setMessage] = useState("");
  const [fresh, setFresh] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const { thread, earlier } = threadOf(list.data?.items ?? [], target);
  const lastId = thread.at(-1)?.id ?? null;
  const latest = useQuery({
    ...queries.plan(resumeId, lastId ?? ""),
    enabled: lastId !== null,
  }).data;
  const canRevise = latest?.id === lastId && latest?.status === "succeeded";
  const busy = start.isPending || revise.isPending;
  const error = start.error ?? revise.error;

  const send = (e?: FormEvent, text = message) => {
    e?.preventDefault();
    if (!canRevise || !lastId || !text.trim() || busy) return;
    revise.mutate({ planId: lastId, message: text.trim() }, { onSuccess: () => setMessage("") });
  };

  useEffect(() => {
    const el = scroller.current;
    const newest = el?.querySelector("[data-turn]:last-child");
    if (!el || !newest) return;
    const offset = newest.getBoundingClientRect().top - el.getBoundingClientRect().top;
    el.scrollTo({ top: el.scrollTop + offset - 20, behavior: "smooth" });
  }, [thread.length, latest?.status]);

  const firstSkill = latest?.plan?.weeks[0]?.skills[0]?.label;
  const suggestions = [
    "Make it 6 weeks",
    "I only have 5 hours a week",
    firstSkill ? `Skip ${firstSkill}, I can learn it at work` : null,
    "Put the most hands-on skills first",
  ].filter((s): s is string => s !== null);

  const showForm = list.data && (thread.length === 0 || fresh);
  const started = thread.length > 0 && !fresh;

  return (
    <section className="flex max-h-[min(85dvh,52rem)] flex-col overflow-hidden rounded-xl border border-line bg-raised lg:max-h-[calc(100dvh-7.5rem)]">
      <div className="flex min-h-19 shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h2 className="text-xl">Your plan</h2>
        {started && (
          <Button type="button" variant="secondary" size="sm" onClick={() => setFresh(true)}>
            New plan
          </Button>
        )}
      </div>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
      >
        {list.isPending && (
          <div role="status" aria-label="Loading" className="space-y-4">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        )}

        {showForm && (
          <div className="now-rise space-y-6">
            <p className="text-muted">
              An AI planner reads your gap and the routes to {targetTitle}, then writes a
              week-by-week plan. A checker rejects any skill that is not in your gap or that you
              already have, and makes sure each skill gets enough hours.
            </p>
            <BudgetForm
              busy={start.isPending}
              onSubmit={(weeks, hoursPerWeek) =>
                start.mutate(
                  { target, from, weeks, hoursPerWeek },
                  { onSuccess: () => setFresh(false) },
                )
              }
            />
            {fresh && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => setFresh(false)}
              >
                Back to the current plan
              </Button>
            )}
          </div>
        )}

        {started && (
          <div className="space-y-5">
            {earlier > 0 && (
              <p className="text-[15px] text-subtle">
                Showing your latest plan and its changes. {earlier} earlier{" "}
                {earlier === 1 ? "plan is" : "plans are"} kept.
              </p>
            )}
            {thread.map((p) => (
              <div key={p.id} data-turn className="space-y-5">
                {p.message && (
                  <div className="now-rise flex justify-end">
                    <p className="max-w-[85%] rounded-lg bg-elevated px-3.5 py-2.5">{p.message}</p>
                  </div>
                )}
                <PlanMessage resumeId={resumeId} planId={p.id} />
              </div>
            ))}
          </div>
        )}
      </div>

      {started && (
        <div className="shrink-0 border-t border-line px-5 pt-3 pb-5 sm:px-6">
          {canRevise && (
            <div className="-mx-2 mb-2 flex flex-wrap">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => send(undefined, s)}
                  className="min-h-9 rounded-md px-2 text-left text-[15px] text-muted transition-colors hover:bg-elevated hover:text-fg disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={send}>
            <label htmlFor="plan-change" className="text-[15px] text-muted">
              {canRevise ? "Ask for a change" : "You can ask for changes when the plan is ready"}
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="plan-change"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={500}
                disabled={!canRevise || busy}
                placeholder="More time on the first skill"
                className={cx(INPUT, "h-11 min-w-0 flex-1 px-3.5 disabled:opacity-50")}
              />
              <Button type="submit" size="sm" disabled={!canRevise || busy || !message.trim()}>
                {revise.isPending && <Spinner />} Send
              </Button>
            </div>
          </form>
        </div>
      )}

      {(error ?? list.error) && (
        <Notice tone="bad" className="mx-5 mb-5 sm:mx-6">
          {errorMessage(error ?? list.error)}
        </Notice>
      )}
    </section>
  );
}
