import { expect, test } from "@playwright/test";

const id = "11111111-1111-4111-8111-111111111111";
const role = (slug: string, title: string, level: number) => ({
  slug,
  title,
  family: "engineering",
  level,
  isEntryLevel: false,
});
const backend = role("backend-developer", "Backend developer", 2);
const fullstack = role("fullstack-developer", "Full-stack developer", 2);
const architect = role("software-architect", "Software architect", 3);

const api: Record<string, unknown> = {
  "/health/ready": { ready: true },
  "/auth/me": {
    user: { id, email: "someone@example.com", name: "Someone", picture: null },
  },
  [`/resumes/${id}/gap`]: {
    role: architect,
    readiness: 0.4,
    essential: { met: 2, transferable: 1, missing: 2 },
    items: [],
    practices: [],
  },
  [`/resumes/${id}/paths`]: {
    from: backend,
    to: architect,
    inferred: true,
    basis: "title",
    confident: true,
    items: [
      {
        steps: [
          { ...backend, strength: null, readiness: null, sources: [] },
          {
            ...architect,
            strength: 0.6,
            readiness: 0.4,
            sources: ["manual", "onet_related"],
          },
        ],
        hops: 1,
        likelihood: 0.6,
        score: 0.6,
      },
      {
        steps: [
          { ...backend, strength: null, readiness: null, sources: [] },
          { ...fullstack, strength: 0.7, readiness: 0.8, sources: ["shared_occupation"] },
          { ...architect, strength: 0.5, readiness: 0.4, sources: ["esco_broader"] },
        ],
        hops: 2,
        likelihood: 0.35,
        score: 0.35,
      },
    ],
  },
  [`/resumes/${id}/plans`]: { items: [] },
};

test("the role page explains the route it suggests, move by move", async ({ page, context }) => {
  await context.addCookies([{ name: "cp_session", value: "e2e", url: "http://localhost:3100" }]);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
    const body = api[path];
    return body
      ? route.fulfill({ json: body })
      : route.fulfill({ status: 404, json: { error: { code: "not_found", message: "x" } } });
  });

  await page.goto(`/resumes/${id}/roles/software-architect`);
  const why = page.getByText("Why this route").locator("..");
  await expect(why).toContainText("Backend developer → Software architect");
  await expect(why).toContainText("A common move, added by hand.");
  await expect(why).toContainText("O*NET lists the two occupations as related.");
  await expect(why).toContainText("You already cover 40% of this role.");

  await page.getByRole("radio", { name: /2 moves/ }).click();
  await expect(why).toContainText("Full-stack developer → Software architect");
  await expect(why).toContainText("Both roles fall under the same O*NET occupation.");
  await expect(why).toContainText("ESCO files one occupation under the other.");
});

test("while the AI plans, the panel shows each step as it happens", async ({ page, context }) => {
  const planId = "44444444-4444-4444-8444-444444444444";
  const at = new Date().toISOString();
  const summary = { id: planId, parentId: null, message: null, target: architect.slug };
  let step = "writing the plan";
  const plan = () => ({
    ...summary,
    resumeId: id,
    status: "running",
    step,
    mode: "agent",
    degraded: false,
    upgradeAt: null,
    from: null,
    weeks: 8,
    hoursPerWeek: 8,
    seniority: null,
    plan: null,
    issues: [],
    usage: null,
    error: null,
    createdAt: at,
    completedAt: null,
  });
  await context.addCookies([{ name: "cp_session", value: "e2e", url: "http://localhost:3100" }]);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
    const body =
      path === `/resumes/${id}/plans/${planId}`
        ? plan()
        : path === `/resumes/${id}/plans`
          ? { items: [{ ...summary, status: "running", mode: "agent", createdAt: at }] }
          : api[path];
    return body
      ? route.fulfill({ json: body })
      : route.fulfill({ status: 404, json: { error: { code: "not_found", message: "x" } } });
  });

  await page.goto(`/resumes/${id}/roles/software-architect`);
  await expect(page.getByText("AI is working on your plan", { exact: true })).toBeVisible();
  const steps = page.locator("ol").filter({ hasText: "Writing the weeks" }).getByRole("listitem", {
    includeHidden: true,
  });
  await expect(steps).toHaveText(["Writing the weeks"]);
  step = "validating the plan";
  await expect(steps).toHaveText(["Writing the weeks", "Checking every skill and hour"], {
    timeout: 15_000,
  });
});
