"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlanAccepted, ResumeCreated, type ResumeList } from "@careerpath/contracts";
import { z } from "zod";
import { apiSend } from "./api";
import { keys } from "./queries";

const toSignInPage = () => window.location.assign(new URL("/signin", window.location.origin).href);

export function useUploadResume() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: FormData | { text: string }) =>
      apiSend("POST", "/resumes", ResumeCreated, body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.resumes }),
  });
}

export function useDeleteResume(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend("DELETE", `/resumes/${id}`, z.unknown()),
    onMutate: async () => {
      await client.cancelQueries({ queryKey: keys.resumes });
      const previous = client.getQueryData<ResumeList>(keys.resumes);
      if (previous)
        client.setQueryData<ResumeList>(keys.resumes, {
          items: previous.items.filter((r) => r.id !== id),
        });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) client.setQueryData(keys.resumes, context.previous);
    },
    onSuccess: () => client.removeQueries({ queryKey: keys.resume(id) }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.resumes }),
  });
}

export type PlanRequest = {
  target: string;
  from: string | null;
  weeks: number;
  hoursPerWeek: number;
};

export function useStartPlan(resumeId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ from, ...rest }: PlanRequest) =>
      apiSend("POST", `/resumes/${resumeId}/plans`, PlanAccepted, {
        ...rest,
        ...(from ? { from } : {}),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.plans(resumeId), exact: true }),
  });
}

export function useRevisePlan(resumeId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ planId, message }: { planId: string; message: string }) =>
      apiSend("POST", `/resumes/${resumeId}/plans/${planId}/revise`, PlanAccepted, { message }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.plans(resumeId), exact: true }),
  });
}

export function useSignOut(everywhere = false) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiSend("POST", everywhere ? "/auth/logout-all" : "/auth/logout", z.unknown()).catch(
        () => null,
      ),
    onSettled: () => {
      client.clear();
      toSignInPage();
    },
  });
}

export function useDeleteAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend("DELETE", "/auth/me", z.unknown()),
    onSuccess: () => {
      client.clear();
      toSignInPage();
    },
  });
}
