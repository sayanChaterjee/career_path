import { expect, test } from "@playwright/test";

function watchErrors(page: import("@playwright/test").Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  return problems;
}

test("desktop shows the section links and no menu button", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Results", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Open menu" })).toBeHidden();
});

test("on a phone the site menu opens, closes with Escape and its links scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Open menu" });
  await toggle.click();
  const menu = page.getByRole("dialog", { name: "Site menu" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await toggle.click();
  await menu.getByRole("link", { name: /Features/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator("#features")).toBeInViewport();
});

test("a signed-out visitor sees the landing page at / without CSP errors", async ({ page }) => {
  const problems = watchErrors(page);
  let warmed = false;
  await page.route("**/api/health/live", (route) => {
    warmed = true;
    return route.fulfill({ json: { status: "ok" } });
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /read like a hiring manager/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Get started" }).first()).toHaveAttribute(
    "href",
    "/signin",
  );
  await page.getByRole("button", { name: "Next example" }).click();
  await expect(page.getByRole("button", { name: "Example 2" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  expect(problems).toEqual([]);
  expect(warmed).toBe(true);
});

test("a signed-out visitor is sent to sign-in from the dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/signin\?next=%2Fdashboard$/);
});

test("a signed-out visitor is sent to sign-in from a private page", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/signin\?next=%2Faccount$/);
  await expect(page.getByRole("heading", { name: "Sign in to CareerPath" })).toBeVisible();
  await expect(page.getByText("Continue with Google")).toBeVisible();
});

test("the theme follows the system and a choice is kept across reloads", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/");
  expect(await background()).toBe("rgb(0, 0, 0)");
  await page.getByRole("radio", { name: "Light theme" }).first().click();
  expect(await background()).toBe("rgb(252, 252, 251)");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  expect(await background()).toBe("rgb(252, 252, 251)");
  const cookie = (await context.cookies()).find((c) => c.name === "cp_theme");
  expect(cookie?.value).toBe("light");
  await page.getByRole("radio", { name: "System theme" }).first().click();
  await page.reload();
  expect(await background()).toBe("rgb(0, 0, 0)");
  await context.close();
});

test("the landing page carries a per-request script nonce", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"]!;
  const nonce = /'nonce-([^']+)'/.exec(csp)![1]!;
  const tags = (await res.text()).match(/<script\b[^>]*>/g) ?? [];
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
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
  const styles = csp.split("; ").find((d) => d.startsWith("style-src-elem"))!;
  expect(styles).toContain(`'nonce-${nonce}'`);
  expect(styles).not.toContain("'unsafe-inline'");
  for (const tag of html.match(/<style\b[^>]*>/g) ?? []) expect(tag).toContain(`nonce="${nonce}"`);
  const again = (await request.get("/signin")).headers()["content-security-policy"];
  expect(again).not.toContain(nonce);
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBeTruthy();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the landing page is readable", async ({ page }) => {
    await page.goto("/");
    const heading = page.locator("h1[data-reveal]");
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("opacity", "1");
  });

  test("the sign-in page is readable", async ({ page }) => {
    await page.goto("/signin");
    const heading = page.locator("h1[data-reveal]");
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("opacity", "1");
    for (const word of await page.locator("h1 [data-reveal]").all())
      await expect(word).toHaveCSS("opacity", "1");
  });
});
