"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Bot, CalendarRange, Clock, Plus, Sparkles, Wand2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Plan, PlanBody, PlanList } from "@careerpath/contracts";

type PlanSummary = PlanList["items"][number];
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice, Skeleton, Spinner } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { seniorityText } from "@/lib/format";
import { useLiveQuery } from "@/lib/live";
import { useRevisePlan, useStartPlan } from "@/lib/mutations";
import { queries } from "@/lib/queries";
import { retryWhen } from "@/lib/upgrade";

const WEEKS = [4, 6, 8, 12, 16, 26];
const HOURS = [3, 5, 8, 10, 15, 20];
const finished = (p: Plan) => p.status === "succeeded" || p.status === "failed";
const EASE = [0.16, 1, 0.3, 1] as const;

function stepText(step: string | null, status: Plan["status"]) {
  if (status === "queued") return "Waiting for the planner";
  if (!step || step === "starting") return "Reading your profile";
  return step[0]!.toUpperCase() + step.slice(1);
}

function Weeks({ body }: { body: PlanBody }) {
  return (
    <ol className="relative mt-5 space-y-3 before:absolute before:top-3 before:bottom-3 before:left-[13px] before:w-px before:bg-linear-to-b before:from-brand/60 before:via-line-strong before:to-transparent">
      {body.weeks.map((w, i) => (
        <m.li
          key={w.week}
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.06, duration: 0.45, ease: EASE }}
          className="relative flex gap-3"
        >
          <span className="relative z-10 mt-2 flex size-[27px] shrink-0 items-center justify-center rounded-full border border-line-strong bg-ink text-[11px] font-semibold text-muted tabular-nums">
            {w.week}
          </span>
          <div className="min-w-0 flex-1 rounded-xl border border-line bg-wash p-3.5 transition-colors hover:border-line-strong">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium">{w.title}</p>
              <span className="flex items-center gap-1 text-xs text-subtle tabular-nums">
                <Clock className="size-3" />
                {w.hours} h
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {w.skills.map((s) => (
                <Badge key={s.skillId} tone="accent">
                  {s.label}
                </Badge>
              ))}
            </div>
            <ul className="mt-2.5 space-y-1 text-sm leading-relaxed text-muted">
              {w.tasks.map((t, j) => (
                <li key={j} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-subtle" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </m.li>
      ))}
    </ol>
  );
}

function Thinking({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-wash px-4 py-3.5">
      <span className="relative flex size-7 items-center justify-center rounded-full bg-brand/15 text-brand">
        <Bot className="size-4" />
        <span className="absolute inset-0 animate-pulse-ring rounded-full" />
      </span>
      <AnimatePresence mode="wait">
        <m.span
          key={text}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          className="text-shimmer text-sm font-medium"
        >
          {text}…
        </m.span>
      </AnimatePresence>
    </div>
  );
}

function PlanMessage({ resumeId, planId }: { resumeId: string; planId: string }) {
  const { data, error } = useLiveQuery({
    ...queries.plan(resumeId, planId),
    events: `/resumes/${resumeId}/plans/${planId}/events`,
    isDone: finished,
  });

  if (error && !data) return <Notice tone="bad">{errorMessage(error)}</Notice>;
  if (!data || !finished(data))
    return <Thinking text={stepText(data?.step ?? null, data?.status ?? "queued")} />;
  if (data.status === "failed")
    return <Notice tone="bad">The planner failed: {data.error?.message ?? "unknown error"}</Notice>;

  const body = data.plan!;
  const seniority = seniorityText(data.seniority);
  return (
    <m.div
      initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.5, ease: EASE }}
      className="rounded-2xl border border-line bg-wash p-4"
    >
      <div className="flex flex-wrap gap-1.5">
        <Badge>
          <CalendarRange /> {data.weeks} weeks · {data.hoursPerWeek} h a week
        </Badge>
        {seniority && <Badge>{seniority}</Badge>}
        {data.degraded ? (
          <Badge tone="warn">{data.upgradeAt ? "rule-based · upgrading" : "rule-based plan"}</Badge>
        ) : (
          <Badge tone="accent">
            <Sparkles /> AI planner
          </Badge>
        )}
        {(data.usage?.autoDeferred ?? 0) > 0 && (
          <Badge tone="warn">{data.usage!.autoDeferred} set aside by the checker</Badge>
        )}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-fg">{body.summary}</p>
      {body.path.length > 1 && (
        <p className="mt-2 text-xs text-subtle">
          Route: {body.path.map((r) => r.title).join(" → ")}
        </p>
      )}
      {data.degraded && (
        <p className="mt-2 text-xs leading-relaxed text-subtle">
          The AI planner was unavailable or its plan failed the checks, so this plan was built by
          rules: the most important missing skills first.
          {data.upgradeAt &&
            ` The AI planner will try again automatically ${retryWhen(data.upgradeAt)} and replace this plan if it succeeds.`}
        </p>
      )}
      {data.outdated && (
        <Notice tone="warn" className="mt-3">
          Your skills were updated after this plan was made, so it may schedule something you now
          have. Make a new plan to use the updated skills.
        </Notice>
      )}
      <Weeks body={body} />
      {body.deferred.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-subtle transition-colors hover:text-fg">
            {body.deferred.length} skills left for later
          </summary>
          <ul className="mt-2 space-y-1">
            {body.deferred.map((d) => (
              <li key={d.skillId}>
                <span className="font-medium">{d.label}</span>
                <span className="text-subtle"> · {d.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.usage && data.usage.llmCalls > 0 && (
        <p className="mt-4 border-t border-line pt-3 text-[11px] text-subtle">
          {data.usage.llmCalls} model calls · {data.usage.toolCalls} tool calls ·{" "}
          {data.usage.repairs} {data.usage.repairs === 1 ? "repair" : "repairs"} · every skill
          checked against your gap
        </p>
      )}
    </m.div>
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
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          <span className="mb-1.5 block text-xs text-subtle">Weeks</span>
          <Select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {WEEKS.map((w) => (
              <option key={w} value={w}>
                {w} weeks
              </option>
            ))}
          </Select>
        </label>
        <label className="text-sm">
          <span className="mb-1.5 block text-xs text-subtle">Time a week</span>
          <Select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h} hours
              </option>
            ))}
          </Select>
        </label>
      </div>
      <Button type="submit" variant="brand" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : <Wand2 />}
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
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [thread.length, latest?.status]);

  const firstSkill = latest?.plan?.weeks[0]?.skills[0]?.label;
  const suggestions = [
    "Make it 6 weeks",
    "I only have 5 hours a week",
    firstSkill ? `Skip ${firstSkill}, I can learn it at work` : null,
    "Put the most hands-on skills first",
  ].filter((s): s is string => s !== null);

  const showForm = list.data && (thread.length === 0 || fresh);

  return (
    <Card className="flex max-h-[min(85dvh,52rem)] flex-col lg:max-h-[calc(100dvh-7.5rem)]">
      <CardTitle
        icon={<Sparkles />}
        aside={
          thread.length > 0 && !fresh ? (
            <Button variant="ghost" size="sm" onClick={() => setFresh(true)}>
              <Plus /> New plan
            </Button>
          ) : null
        }
      >
        Learning plan
      </CardTitle>

      <div
        ref={scroller}
        className="-mx-2 -my-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3 [mask-image:linear-gradient(to_bottom,transparent,#000_0.75rem,#000_calc(100%-0.75rem),transparent)] [scrollbar-gutter:stable]"
      >
        {list.isPending && (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {showForm && (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-muted">
              An AI planner reads your gap and the routes to{" "}
              <span className="text-fg">{targetTitle}</span>, then writes a week-by-week plan. A
              checker rejects any skill that is not in your gap or that you already have, and makes
              sure each skill gets enough hours.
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
              <button
                type="button"
                onClick={() => setFresh(false)}
                className="w-full text-center text-xs text-subtle hover:text-fg"
              >
                Back to the current plan
              </button>
            )}
          </div>
        )}

        {thread.length > 0 && !fresh && (
          <div className="space-y-4">
            {earlier > 0 && (
              <p className="text-xs text-subtle">
                Showing your latest plan and its changes; {earlier} earlier{" "}
                {earlier === 1 ? "plan is" : "plans are"} kept.
              </p>
            )}
            {thread.map((p) => (
              <div key={p.id} className="space-y-3">
                {p.message && (
                  <m.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex justify-end"
                  >
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-inverse px-4 py-2.5 text-sm text-inverse-fg">
                      {p.message}
                    </p>
                  </m.div>
                )}
                <PlanMessage resumeId={resumeId} planId={p.id} />
              </div>
            ))}
          </div>
        )}
      </div>

      {thread.length > 0 && !fresh && (
        <div className="shrink-0 space-y-3 border-t border-line pt-4 mt-4">
          <AnimatePresence>
            {canRevise && (
              <m.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex flex-wrap gap-1.5"
              >
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => send(undefined, s)}
                    className="rounded-full border border-line-strong bg-wash px-3 py-1 text-xs text-muted transition-colors hover:border-brand/50 hover:bg-brand/10 hover:text-fg disabled:opacity-40"
                  >
                    {s}
                  </button>
                ))}
              </m.div>
            )}
          </AnimatePresence>

          <form
            onSubmit={send}
            className={cx(
              "flex items-center gap-2 rounded-2xl border bg-wash p-1.5 pl-4 transition-[border,box-shadow] focus-within:border-brand/60 focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_15%,transparent)]",
              canRevise ? "border-line-strong" : "border-line opacity-60",
            )}
          >
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              disabled={!canRevise || busy}
              aria-label="Ask for a change"
              placeholder={
                canRevise
                  ? "Ask for a change, e.g. “more time on AWS”"
                  : "Wait for the plan to finish…"
              }
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-subtle"
            />
            <Button
              type="submit"
              size="sm"
              aria-label="Send"
              className="size-9 rounded-xl px-0"
              disabled={!canRevise || busy || !message.trim()}
            >
              {revise.isPending ? <Spinner /> : <ArrowUp />}
            </Button>
          </form>
        </div>
      )}

      {error && (
        <Notice tone="bad" className="mt-3">
          {errorMessage(error)}
        </Notice>
      )}
      {list.error && <Notice tone="bad">{errorMessage(list.error)}</Notice>}
    </Card>
  );
}
