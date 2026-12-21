import { expect, test } from "@playwright/test";

const id = "11111111-1111-4111-8111-111111111111";
const at = "2026-01-01T00:00:00.000Z";
const line = "Built APIs in Node.js backed by PostgreSQL";
const backend = {
  slug: "backend-developer",
  title: "Backend developer",
  family: "engineering",
  level: 2,
  isEntryLevel: false,
};
const skill = (skillId: number, label: string, mention: string, confidence: number) => ({
  skillId,
  label,
  kind: "technology",
  mention,
  evidence: line,
  evidenceStart: 10,
  section: "experience",
  explicit: true,
  source: "llm",
  matchTier: "alias",
  confidence,
});

const api: Record<string, unknown> = {
  "/health/ready": { ready: true },
  "/auth/me": { user: { id, email: "someone@example.com", name: "Someone", picture: null } },
  "/roles": { items: [backend] },
  [`/resumes/${id}`]: {
    id,
    status: "succeeded",
    sourceType: "pdf",
    mode: "llm",
    degraded: false,
    upgradeAt: null,
    error: null,
    createdAt: at,
    completedAt: at,
    expiresAt: at,
    skills: [
      skill(1, "Node.js", "Node.js", 0.95),
      skill(2, "PostgreSQL", "PostgreSQL", 0.7),
      skill(3, "Software testing", "wrote tests", 0.4),
      {
        ...skill(4, "Docker", "Docker", 0.95),
        evidence: "Shipped the Node.js services in Docker",
        evidenceStart: 90,
        section: "projects",
      },
    ],
    unmatched: [],
    experiences: [],
  },
  [`/resumes/${id}/current-role`]: {
    role: backend,
    basis: "title",
    confident: true,
    title: "Backend Engineer",
    seniority: { level: "senior", years: 6, basis: "experience" },
    candidates: [],
  },
  [`/resumes/${id}/fit`]: { items: [] },
  [`/resumes/${id}/next-roles`]: {
    from: backend,
    inferred: true,
    basis: "title",
    confident: true,
    items: [],
  },
};

test("the profile shows each skill on the line that proves it", async ({ page, context }) => {
  await context.addCookies([{ name: "cp_session", value: "e2e", url: "http://localhost:3100" }]);
  await page.route("**/api/**", (route) => {
    const body = api[new URL(route.request().url()).pathname.replace(/^\/api/, "")];
    return body
      ? route.fulfill({ json: body })
      : route.fulfill({ status: 404, json: { error: { code: "not_found", message: "x" } } });
  });

  await page.goto(`/resumes/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Backend developer" })).toBeVisible();
  await expect(page.locator("[data-proves]")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Node.js: proves Node.js" })).toHaveCount(2);

  const mark = page.getByRole("button", { name: "PostgreSQL: proves PostgreSQL" });
  await mark.click();
  await expect(mark).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Medium proof")).toBeVisible();
  await mark.click();
  await expect(page.getByText("Medium proof")).toHaveCount(0);

  await page.getByRole("button", { name: "Software testing (weak)" }).click();
  await expect(page.getByText("Weak proof")).toBeVisible();
  await expect(page.getByText(/Written as “wrote tests”/)).toBeVisible();
});

test("a slow navigation shows progress at once and clears it on arrival", async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: "cp_session", value: "e2e", url: "http://localhost:3100" }]);
  await page.route("**/api/**", (route) => {
    const body = api[new URL(route.request().url()).pathname.replace(/^\/api/, "")];
    return body ? route.fulfill({ json: body }) : route.fulfill({ json: { items: [] } });
  });
  await page.goto(`/resumes/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Backend developer" })).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/dashboard**", async (route) => {
    await held;
    await route.continue();
  });

  await page.getByRole("link", { name: "Resumes", exact: true }).first().click();
  await expect(page.locator(".nav-progress")).toBeVisible();
  release();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Your resumes" })).toBeVisible();
  await expect(page.locator(".nav-progress")).toHaveCount(0);
});

for (const { awake, notice } of [
  { awake: true, notice: "Still working on it. This is taking longer than usual." },
  {
    awake: false,
    notice: "Waking the server up. After a quiet spell this can take up to a minute.",
  },
]) {
  test(`a slow request says ${awake ? "it is slow, not asleep" : "the server is waking"} when the server is ${awake ? "awake" : "not answering"}`, async ({
    page,
    context,
  }) => {
    await context.addCookies([{ name: "cp_session", value: "e2e", url: "http://localhost:3100" }]);
    let readyChecks = 0;
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
      if (path === "/health/ready") {
        readyChecks++;
        return awake || readyChecks === 1
          ? route.fulfill({ json: { ready: true } })
          : route.fulfill({ status: 503, json: { ready: false } });
      }
      if (path === `/resumes/${id}`) await new Promise((resolve) => setTimeout(resolve, 6_000));
      const body = api[path];
      return body ? route.fulfill({ json: body }) : route.fulfill({ json: { items: [] } });
    });

    await page.goto(`/resumes/${id}`);
    await expect(page.getByRole("status").filter({ hasText: notice })).toBeVisible({
      timeout: 6_000,
    });
    await expect(page.getByRole("heading", { level: 1, name: "Backend developer" })).toBeVisible();
    await expect(page.getByText(notice)).toHaveCount(0);
  });
}
