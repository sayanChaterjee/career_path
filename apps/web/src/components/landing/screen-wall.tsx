"use client";

import { Check, CornerDownLeft, FileUp, X } from "lucide-react";
import { useInView } from "motion/react";
import { useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { RouteArt } from "./features";

function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="pb-4">
      <div
        className={cx(
          "rounded-2xl border border-line bg-raised p-4 shadow-(--shadow-card)",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <p className="text-[9px] font-medium tracking-[0.14em] text-subtle uppercase">{children}</p>
  );
}

const SKILLS = ["Kotlin", "Docker", "PostgreSQL", "React", "Terraform", "Go", "Redis", "GraphQL"];

function SkillsTile() {
  return (
    <Tile>
      <Label>21 skills found</Label>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SKILLS.map((s, i) => (
          <span
            key={s}
            className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px]"
          >
            <span
              className={cx("size-1 rounded-full", i % 4 === 3 ? "bg-warn-dot" : "bg-good-dot")}
            />
            {s}
          </span>
        ))}
      </div>
    </Tile>
  );
}

function RingTile({ value, from, to }: { value: number; from: string; to: string }) {
  const c = 2 * Math.PI * 22;
  return (
    <Tile className="flex items-center gap-4">
      <svg viewBox="0 0 56 56" className="size-16 shrink-0 -rotate-90">
        <circle cx="28" cy="28" r="22" fill="none" stroke="var(--track)" strokeWidth="6" />
        <circle
          cx="28"
          cy="28"
          r="22"
          fill="none"
          stroke="var(--brand)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
        />
      </svg>
      <div>
        <p className="text-2xl font-bold tabular-nums">{Math.round(value * 100)}%</p>
        <p className="text-[11px] text-muted">
          {from} → {to}
        </p>
      </div>
    </Tile>
  );
}

function GapTile() {
  return (
    <Tile>
      <Label>Skill gap</Label>
      <ul className="mt-3 space-y-1.5 text-[12px]">
        {[
          ["Kubernetes", true],
          ["Linux", true],
          ["Amazon Web Services", false],
          ["Cloud networking", false],
        ].map(([s, ok]) => (
          <li key={s as string} className="flex items-center gap-2">
            {ok ? <Check className="size-3 text-good" /> : <X className="size-3 text-bad" />}
            {s}
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function WeeksTile() {
  return (
    <Tile>
      <Label>6 weeks · 8 h a week</Label>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {["AWS", "IAM", "VPCs", "ECS", "GitLab CI", "Capstone"].map((w, i) => (
          <div key={w} className="rounded-lg border border-line bg-wash p-2">
            <p className="text-[8px] text-subtle uppercase">Week {i + 1}</p>
            <p className="mt-0.5 truncate text-[11px] font-bold">{w}</p>
          </div>
        ))}
      </div>
    </Tile>
  );
}

function ChatTile() {
  return (
    <Tile className="space-y-2">
      <p className="ml-auto w-fit rounded-2xl rounded-br-md bg-inverse px-3 py-1.5 text-[11px] text-inverse-fg">
        Make it 6 weeks
      </p>
      <p className="w-fit rounded-2xl rounded-bl-md border border-line bg-wash px-3 py-1.5 text-[11px]">
        Done: six weeks, AWS folded into the deploy week.
      </p>
      <div className="flex items-center gap-2 rounded-full border border-line py-1 pr-1 pl-3 text-[10px] text-subtle">
        <span className="flex-1">Ask for a change</span>
        <span className="flex size-5 items-center justify-center rounded-full bg-inverse text-inverse-fg">
          <CornerDownLeft className="size-2.5" />
        </span>
      </div>
    </Tile>
  );
}

function EvidenceTile({ skill, quote }: { skill: string; quote: string }) {
  return (
    <Tile>
      <p className="flex items-center gap-1.5 text-[12px] font-bold">
        <span className="size-1.5 rounded-full bg-good-dot" /> {skill}
      </p>
      <p className="mt-1.5 border-l-2 border-brand/50 pl-2 font-mono text-[10px] text-muted">
        “{quote}”
      </p>
    </Tile>
  );
}

function MovesTile() {
  return (
    <Tile>
      <Label>Common next moves</Label>
      <ul className="mt-3 space-y-2">
        {[
          ["Cloud engineer", 0.62],
          ["Platform engineer", 0.48],
          ["Software architect", 0.31],
        ].map(([t, v]) => (
          <li key={t as string}>
            <p className="text-[11px]">{t}</p>
            <div className="mt-1 h-1 rounded-full bg-track">
              <div
                className="h-full rounded-full bg-linear-to-r from-brand to-brand-2"
                style={{ width: `${(v as number) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function RouteTile() {
  return (
    <Tile>
      <Label>Routes</Label>
      <div className="mt-2">
        <RouteArt />
      </div>
    </Tile>
  );
}

function UploadTile() {
  return (
    <Tile>
      <div className="flex flex-col items-center rounded-xl border border-dashed border-line-strong bg-wash px-3 py-5 text-center">
        <FileUp className="size-4 text-brand" />
        <p className="mt-2 text-[11px] font-bold">Drop your resume here</p>
        <p className="text-[10px] text-subtle">PDF, DOCX or TXT</p>
      </div>
    </Tile>
  );
}

function FitTile() {
  return (
    <Tile>
      <Label>Best fit</Label>
      <p className="mt-1 text-2xl font-bold">82%</p>
      <p className="text-[11px] text-muted">Mobile developer · senior</p>
    </Tile>
  );
}

const COLUMNS: ReactNode[][] = [
  [
    <SkillsTile key="a" />,
    <RingTile key="b" value={0.68} from="Backend" to="Cloud" />,
    <ChatTile key="c" />,
    <EvidenceTile key="d" skill="Kubernetes" quote="services on Kubernetes" />,
  ],
  [<WeeksTile key="a" />, <FitTile key="b" />, <RouteTile key="c" />, <UploadTile key="d" />],
  [
    <MovesTile key="a" />,
    <EvidenceTile key="b" skill="Redis" quote="Redis caching" />,
    <GapTile key="c" />,
    <RingTile key="d" value={0.41} from="QA" to="Backend" />,
  ],
  [<ChatTile key="a" />, <SkillsTile key="b" />, <FitTile key="c" />, <WeeksTile key="d" />],
  [
    <GapTile key="a" />,
    <UploadTile key="b" />,
    <EvidenceTile key="c" skill="Apache Airflow" quote="nightly ETL in Airflow" />,
    <MovesTile key="d" />,
  ],
];

export function ScreenWall({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.05 });
  return (
    <div
      ref={ref}
      aria-hidden
      inert
      className={cx("pointer-events-none absolute inset-0 overflow-hidden select-none", className)}
    >
      <div className="absolute top-1/2 left-1/2 w-[160%] -translate-x-1/2 -translate-y-1/2 [perspective:1400px]">
        <div className="grid grid-cols-5 gap-4 [transform:rotateX(38deg)_rotateZ(-18deg)_scale(1.05)]">
          {COLUMNS.map((tiles, i) => (
            <div key={i} className="h-[150vh] min-h-[56rem] overflow-hidden">
              <div
                className={cx("wall-col", !inView && "[animation-play-state:paused]")}
                style={{
                  ["--wall-duration" as string]: `${54 + i * 9}s`,
                  animationDirection: i % 2 ? "reverse" : "normal",
                }}
              >
                {[...tiles, ...tiles, ...tiles, ...tiles, ...tiles, ...tiles].map((tile, j) => (
                  <div key={j}>{tile}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
