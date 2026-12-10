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

test("the sign-in page sends security headers", async ({ request }) => {
  const res = await request.get("/signin");
  const headers = res.headers();
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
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
