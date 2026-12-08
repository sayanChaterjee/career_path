"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Plan as PlanSchema,
  PlanAccepted,
  PlanList,
  type Plan,
  type PlanBody,
} from "@careerpath/contracts";
import { apiSend, errorMessage } from "@/lib/api";
import { seniorityText } from "@/lib/format";
import { useFetch, useLive } from "@/lib/use-live";
import { Badge, Button, Card, CardTitle, Notice, Spinner, cx } from "./ui";

const WEEKS = [4, 6, 8, 12, 16, 26];
const HOURS = [3, 5, 8, 10, 15, 20];
const finished = (p: Plan) => p.status === "succeeded" || p.status === "failed";

function stepText(step: string | null, status: Plan["status"]) {
  if (status === "queued") return "Waiting for the planner";
  if (!step || step === "starting") return "Reading your profile";
  return step[0]!.toUpperCase() + step.slice(1);
}

function Weeks({ body }: { body: PlanBody }) {
  return (
    <ol className="mt-4 space-y-3">
      {body.weeks.map((w) => (
        <li key={w.week} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">
              Week {w.week} · {w.title}
            </p>
            <span className="text-xs text-zinc-500">{w.hours} h</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {w.skills.map((s) => (
              <Badge key={s.skillId} tone="accent">
                {s.label}
              </Badge>
            ))}
          </div>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
            {w.tasks.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function PlanMessage({
  resumeId,
  planId,
  onFinished,
}: {
  resumeId: string;
  planId: string;
  onFinished: (plan: Plan) => void;
}) {
  const { data, error } = useLive(`/resumes/${resumeId}/plans/${planId}`, PlanSchema, finished);
  const reported = useRef(false);

  useEffect(() => {
    if (data && finished(data) && !reported.current) {
      reported.current = true;
      onFinished(data);
    }
  }, [data, onFinished]);

  if (error && !data) return <Notice tone="bad">{error}</Notice>;
  if (!data || !finished(data))
    return (
      <div className="flex items-center gap-3 rounded-xl bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-800/60">
        <Spinner className="text-indigo-500" />
        {stepText(data?.step ?? null, data?.status ?? "queued")}…
      </div>
    );

  if (data.status === "failed")
    return <Notice tone="bad">The planner failed: {data.error?.message ?? "unknown error"}</Notice>;

  const body = data.plan!;
  const seniority = seniorityText(data.seniority);
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap gap-1.5">
        <Badge>
          {data.weeks} weeks · {data.hoursPerWeek} h a week
        </Badge>
        {seniority && <Badge>{seniority}</Badge>}
        {data.degraded && <Badge tone="warn">rule-based plan</Badge>}
        {(data.usage?.autoDeferred ?? 0) > 0 && (
          <Badge tone="warn">{data.usage!.autoDeferred} skills set aside by the checker</Badge>
        )}
      </div>
      <p className="mt-3 text-sm leading-relaxed">{body.summary}</p>
      {body.path.length > 1 && (
        <p className="mt-2 text-xs text-zinc-500">
          Route: {body.path.map((r) => r.title).join(" → ")}
        </p>
      )}
      {data.degraded && (
        <p className="mt-2 text-xs text-zinc-500">
          The AI planner was unavailable or its plan failed the checks, so this plan was built by
          rules: the most important missing skills first.
        </p>
      )}
      <Weeks body={body} />
      {body.deferred.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-zinc-500">
            {body.deferred.length} skills left for later
          </summary>
          <ul className="mt-2 space-y-1">
            {body.deferred.map((d) => (
              <li key={d.skillId}>
                <span className="font-medium">{d.label}</span>
                <span className="text-zinc-500"> · {d.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.usage && data.usage.llmCalls > 0 && (
        <p className="mt-3 text-xs text-zinc-400">
          {data.usage.llmCalls} model calls · {data.usage.toolCalls} tool calls ·{" "}
          {data.usage.repairs} {data.usage.repairs === 1 ? "repair" : "repairs"} · every skill
          checked against your gap
        </p>
      )}
    </div>
  );
}

function BudgetForm({
  onSubmit,
  busy,
  label,
}: {
  onSubmit: (weeks: number, hours: number) => void;
  busy: boolean;
  label: string;
}) {
  const [weeks, setWeeks] = useState(8);
  const [hours, setHours] = useState(8);
  const select =
    "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(weeks, hours);
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <label className="text-sm">
        <span className="mb-1 block text-xs text-zinc-500">Weeks</span>
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className={select}>
          {WEEKS.map((w) => (
            <option key={w} value={w}>
              {w} weeks
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-xs text-zinc-500">Time a week</span>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={select}>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h} hours
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        {label}
      </Button>
    </form>
  );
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
  const [listVersion, setListVersion] = useState(0);
  const list = useFetch(`/resumes/${resumeId}/plans`, PlanList, listVersion);
  const [latest, setLatest] = useState<Plan | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const forTarget = (list.data?.items ?? [])
    .filter((p) => p.target === target)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const byId = new Map(forTarget.map((p) => [p.id, p]));
  const thread: typeof forTarget = [];
  for (let p = forTarget.at(-1); p; p = p.parentId ? byId.get(p.parentId) : undefined)
    thread.unshift(p);
  const earlier = forTarget.length - thread.length;
  const lastId = thread.at(-1)?.id ?? null;
  const lastFinished = latest?.id === lastId && latest !== null;
  const canRevise = lastFinished && latest!.status === "succeeded";

  const refresh = () => setListVersion((v) => v + 1);

  const start = async (weeks: number, hoursPerWeek: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiSend("POST", `/resumes/${resumeId}/plans`, PlanAccepted, {
        target,
        ...(from ? { from } : {}),
        weeks,
        hoursPerWeek,
      });
      setFresh(false);
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const revise = async (e?: FormEvent, text = message) => {
    e?.preventDefault();
    if (!canRevise || !text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiSend("POST", `/resumes/${resumeId}/plans/${lastId}/revise`, PlanAccepted, {
        message: text.trim(),
      });
      setMessage("");
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [thread.length, latest?.id]);

  const firstSkill = latest?.plan?.weeks[0]?.skills[0]?.label;
  const suggestions = [
    "Make it 6 weeks",
    "I only have 5 hours a week",
    firstSkill ? `Skip ${firstSkill}, I can learn it at work` : null,
    "Put the most hands-on skills first",
  ].filter((s): s is string => s !== null);

  return (
    <Card className="flex flex-col">
      <CardTitle
        aside={
          thread.length > 0 && !fresh ? (
            <button
              type="button"
              onClick={() => setFresh(true)}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              New plan
            </button>
          ) : null
        }
      >
        Learning plan
      </CardTitle>

      {list.loading && thread.length === 0 && !list.data && (
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <Spinner /> Loading plans…
        </p>
      )}

      {list.data && (thread.length === 0 || fresh) && (
        <div className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            An AI planner reads your gap and the routes to {targetTitle}, then writes a week-by-week
            plan. A checker rejects any skill that is not in your gap or that you already have, and
            makes sure each skill gets enough hours.
          </p>
          <BudgetForm onSubmit={start} busy={busy} label="Build my plan" />
        </div>
      )}

      {thread.length > 0 && !fresh && (
        <div className="space-y-4">
          {earlier > 0 && (
            <p className="text-xs text-zinc-500">
              Showing your latest plan and its changes; {earlier} earlier{" "}
              {earlier === 1 ? "plan is" : "plans are"} kept.
            </p>
          )}
          {thread.map((p) => (
            <div key={p.id} className="space-y-3">
              {p.message && (
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-xl bg-indigo-600 px-4 py-2 text-sm text-white">
                    {p.message}
                  </p>
                </div>
              )}
              <PlanMessage
                resumeId={resumeId}
                planId={p.id}
                onFinished={(plan) => plan.id === lastId && setLatest(plan)}
              />
            </div>
          ))}
          <div ref={bottom} />

          {canRevise && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => void revise(undefined, s)}
                  className="rounded-full border border-zinc-300 px-3 py-1 text-xs text-zinc-600 hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-indigo-400"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={revise} className="flex gap-2">
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              disabled={!canRevise || busy}
              placeholder={
                canRevise
                  ? "Ask for a change, e.g. “more time on AWS”"
                  : "Wait for the plan to finish…"
              }
              className={cx(
                "min-w-0 flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700",
                (!canRevise || busy) && "opacity-60",
              )}
            />
            <Button type="submit" disabled={!canRevise || busy || !message.trim()}>
              Send
            </Button>
          </form>
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      {list.error && <Notice tone="bad">{list.error}</Notice>}
    </Card>
  );
}
