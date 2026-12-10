import { queryOptions } from "@tanstack/react-query";
import {
  CurrentRole,
  FitList,
  Gap,
  HealthResponse,
  Me,
  NextRoles,
  PathList,
  Plan,
  PlanList,
  ResumeList,
  ResumeView,
  RoleList,
} from "@careerpath/contracts";
import { apiGet } from "./api";

const fromQuery = (from: string | null) => (from ? `from=${encodeURIComponent(from)}` : "");

export const keys = {
  me: ["me"] as const,
  roles: ["roles"] as const,
  health: ["health"] as const,
  resumes: ["resumes"] as const,
  resume: (id: string) => ["resume", id] as const,
  currentRole: (id: string) => ["resume", id, "current-role"] as const,
  fit: (id: string) => ["resume", id, "fit"] as const,
  nextRoles: (id: string, from: string | null) => ["resume", id, "next-roles", from] as const,
  gap: (id: string, role: string) => ["resume", id, "gap", role] as const,
  paths: (id: string, to: string, from: string | null) =>
    ["resume", id, "paths", to, from] as const,
  plans: (id: string) => ["resume", id, "plans"] as const,
  plan: (id: string, planId: string) => ["resume", id, "plans", planId] as const,
};

const CAREER_STALE = 5 * 60_000;
const UPGRADE_POLL = 60_000;
const whileUpgrading = (data: { upgradeAt: string | null } | undefined) =>
  data?.upgradeAt ? UPGRADE_POLL : false;

export const queries = {
  me: () =>
    queryOptions({
      queryKey: keys.me,
      queryFn: ({ signal }) => apiGet("/auth/me", Me, { signal }),
      staleTime: 5 * 60_000,
    }),
  roles: () =>
    queryOptions({
      queryKey: keys.roles,
      queryFn: ({ signal }) => apiGet("/roles", RoleList, { signal }),
      staleTime: Infinity,
    }),
  health: () =>
    queryOptions({
      queryKey: keys.health,
      queryFn: ({ signal }) => apiGet("/health", HealthResponse, { signal, okStatuses: [503] }),
      refetchInterval: 5_000,
      staleTime: 0,
    }),
  resumes: () =>
    queryOptions({
      queryKey: keys.resumes,
      queryFn: ({ signal }) => apiGet("/resumes", ResumeList, { signal }),
      staleTime: 15_000,
    }),
  resume: (id: string) =>
    queryOptions({
      queryKey: keys.resume(id),
      queryFn: ({ signal }) => apiGet(`/resumes/${id}`, ResumeView, { signal }),
      refetchInterval: (q) => whileUpgrading(q.state.data),
    }),
  currentRole: (id: string) =>
    queryOptions({
      queryKey: keys.currentRole(id),
      queryFn: ({ signal }) => apiGet(`/resumes/${id}/current-role`, CurrentRole, { signal }),
      staleTime: CAREER_STALE,
    }),
  fit: (id: string) =>
    queryOptions({
      queryKey: keys.fit(id),
      queryFn: ({ signal }) => apiGet(`/resumes/${id}/fit`, FitList, { signal }),
      staleTime: CAREER_STALE,
    }),
  nextRoles: (id: string, from: string | null) =>
    queryOptions({
      queryKey: keys.nextRoles(id, from),
      queryFn: ({ signal }) =>
        apiGet(`/resumes/${id}/next-roles?${fromQuery(from)}`, NextRoles, { signal }),
      staleTime: CAREER_STALE,
    }),
  gap: (id: string, role: string) =>
    queryOptions({
      queryKey: keys.gap(id, role),
      queryFn: ({ signal }) =>
        apiGet(`/resumes/${id}/gap?role=${encodeURIComponent(role)}`, Gap, { signal }),
      staleTime: CAREER_STALE,
    }),
  paths: (id: string, to: string, from: string | null) =>
    queryOptions({
      queryKey: keys.paths(id, to, from),
      queryFn: ({ signal }) =>
        apiGet(`/resumes/${id}/paths?to=${encodeURIComponent(to)}&${fromQuery(from)}`, PathList, {
          signal,
        }),
      staleTime: CAREER_STALE,
    }),
  plans: (id: string) =>
    queryOptions({
      queryKey: keys.plans(id),
      queryFn: ({ signal }) => apiGet(`/resumes/${id}/plans`, PlanList, { signal }),
      staleTime: 0,
    }),
  plan: (id: string, planId: string) =>
    queryOptions({
      queryKey: keys.plan(id, planId),
      queryFn: ({ signal }) => apiGet(`/resumes/${id}/plans/${planId}`, Plan, { signal }),
      refetchInterval: (q) => whileUpgrading(q.state.data),
    }),
};
