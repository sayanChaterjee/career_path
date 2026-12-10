import { expect, test } from "@playwright/test";

test("a signed-out visitor is sent to sign-in, and the page loads without CSP errors", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/");
  await expect(page).toHaveURL(/\/signin/);
  await expect(page.getByRole("heading", { name: "Sign in to CareerPath" })).toBeVisible();
  await expect(page.getByRole("link", { name: /google/i })).toBeVisible();
  expect(problems).toEqual([]);
});

test("the sign-in page sends security headers and a fresh script nonce", async ({ request }) => {
  const res = await request.get("/signin");
  const headers = res.headers();
  const csp = headers["content-security-policy"]!;
  expect(csp).toContain("default-src 'self'");
  const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
  expect(script).toContain("'strict-dynamic'");
  expect(script).not.toContain("'unsafe-inline'");
  const nonce = /'nonce-([^']+)'/.exec(script)![1]!;
  const html = await res.text();
  const tags = html.match(/<script\b[^>]*>/g) ?? [];
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
  const again = (await request.get("/signin")).headers()["content-security-policy"];
  expect(again).not.toContain(nonce);
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBeTruthy();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the sign-in page is readable", async ({ page }) => {
    await page.goto("/signin");
    const heading = page.locator("h1[data-reveal]");
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("opacity", "1");
    for (const word of await page.locator("h1 [data-reveal]").all())
      await expect(word).toHaveCSS("opacity", "1");
  });
});
