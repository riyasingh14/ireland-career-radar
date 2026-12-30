import { test, expect } from "@playwright/test";

// Runs locally in regression CI, and against the explicit HTTPS target in test:deployed.
test("release contract exposes a coherent labelled dataset and a healthy API", async ({ request }) => {
  const health = await request.get("/api/index?action=health");
  expect(health.status()).toBe(200);
  const state = await health.json();
  expect(state.status).toBe("ok");
  const response = await request.get("/api/index?action=bootstrap");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const data = await response.json();
  expect(["synthetic-demo", "reviewed-sample"]).toContain(data.data_mode);
  expect(state.data_mode).toBe(data.data_mode);
  const identities = new Set(data.snapshot.postings.map((posting: any) => posting.canonical_url));
  expect(identities.size).toBe(data.snapshot.market.sample_size);
  if (data.data_mode === "synthetic-demo") {
    expect(data.snapshot.metadata.data_status).toBe("fixture");
    expect(data.snapshot.metadata.publish_allowed).toBe(false);
    expect(data.release).toBeNull();
  } else {
    expect(data.snapshot.metadata.data_status).toBe("validated");
    expect(data.snapshot.metadata.publish_allowed).toBe(true);
    expect(state.release_id).toBe(data.release.release_id);
    expect(Date.parse(data.release.expires_at)).toBeGreaterThan(Date.now());
    expect(data.snapshot.evaluation.reviewed_count).toBeGreaterThanOrEqual(100);
    expect(data.snapshot.evaluation.precision_pct).toBeGreaterThanOrEqual(90);
    expect(data.release.sources.length).toBeGreaterThan(0);
    expect(data.release).not.toHaveProperty("owner_approved");
  }
  const result = await request.post("/api/index", { data: { action: "constellation" } });
  expect(result.status()).toBe(200);
  const network = await result.json();
  expect(network.sample_size).toBe(identities.size);
  expect(network.data_mode).toBe(data.data_mode);
  expect(network.release?.release_id).toBe(data.release?.release_id);
  if (data.data_mode === "reviewed-sample") expect(network.role_comparison.roles.reduce((sum: number, role: any) => sum + role.sample_size, 0)).toBe(network.sample_size);
});

test("release navigation opens all three tools without browser failures", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const [route, title] of [["constellation", "Skill Constellation"], ["readiness", "Opportunity Readiness Studio"], ["mobility", "Career Mobility Lab"]]) {
    await page.goto("/#/" + route);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("release readiness flow maps client-service evidence to the job wording", async ({ page }) => {
  await page.goto("/#/readiness");
  const input = (name: string) => page.getByLabel(name, { exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await input("Job description").fill([
    "Location: Dublin, Ireland.",
    "",
    "Key accountabilities:",
    "Deliver a seamless customer experience.",
    "Follow all queries through to completion.",
    "What you will bring:",
    "Excellent communication and listening skills.",
    "An awareness of operational risk.",
    "Why work for us:",
    "Hybrid work is subject to business requirements.",
    "Key Capabilities",
    "Communication.",
  ].join("\n"));
  await button("Extract requirements").click();
  const checklist = page.locator(".listing-conditions");
  await expect(checklist.getByRole("heading", { name: "Location or attendance", exact: true })).toHaveCount(1);
  await expect(input("Your private checklist: Location or attendance")).toHaveCount(1);
  await checklist.getByText("View 1 more source passage", { exact: true }).click();
  await expect(checklist.getByText(/Hybrid work is subject to business requirements/)).toBeVisible();
  await expect(input("Confirm classification for Communication").first()).toHaveValue("required");
  await expect(page.getByRole("heading", { name: "Communication", exact: true })).toHaveCount(1);
  await expect(input("Confirm classification for Operational risk awareness")).toHaveValue("required");
  await expect(input("Confirm classification for Customer analytics")).toHaveCount(0);
  await expect(input("Confirm classification for Requirements gathering")).toHaveCount(0);
  await input("Confirm classification for Client query ownership").selectOption("required");
  await input("Evidence status for Client query ownership").selectOption("supported");
  await input("Evidence note for Client query ownership").fill("Test evidence: tracked a query from receipt to closure.");
  await button("Use this evidence in comparison").click();
  const comparison = page.getByRole("region", { name: "Compare your work examples" });
  await expect(comparison.getByText("Follow all queries through to completion.", { exact: true })).toBeVisible();
  await input("New work example name").fill("Test request tracker");
  await button("Create and link example").click();
  await button("Assess my evidence").click();
  await expect(page.getByRole("region", { name: "Your application brief" })).toContainText("Client query ownership");
  await expect(comparison.getByText(/1 of 4 requirements covered.*3 still need evidence/)).toBeVisible();
  await comparison.getByRole("checkbox", { name: "Include example 1 in comparison" }).uncheck();
  await expect(comparison.getByText(/0 of 4 requirements covered/)).toBeVisible();
});

test("reviewed Mobility moves show employer breadth and carry a source posting into Readiness", async ({ page, request }) => {
  const response = await request.get("/api/index?action=health");
  expect(response.ok()).toBe(true);
  const health = await response.json();
  if (health.release_unavailable) {
    await page.goto("/#/mobility");
    await expect(page.getByRole("status").filter({ hasText: "The tools are using fictional demo data." })).toBeVisible();
    expect(health.data_mode).toBe("synthetic-demo");
  } else if (process.env.CAREER_RADAR_BASE_URL === "https://ireland-career-radar.vercel.app") {
    expect(health.data_mode, "Production needs a reviewed sample for Mobility comparisons").toBe("reviewed-sample");
  }
  test.skip(health.release_id !== "greenhouse-tech-2026-11-21", "These exact counts belong to the November reviewed release.");

  const simulationRequests: string[] = [];
  page.on("request", outgoing => {
    if (outgoing.method() === "POST" && outgoing.postDataJSON()?.action === "mobility") simulationRequests.push(outgoing.url());
  });
  await page.goto("/#/mobility");
  const card = page.getByRole("article", { name: "Move to Product Manager", exact: true });
  await card.getByText("Communication · 3/4 postings · 2/2 employers · Also in DevOps / SRE", { exact: true }).click();
  await expect(page.getByText(/Shared by all three|Scenario controls|Synthetic scenario/)).toHaveCount(0);
  const topics = await card.locator("li > details > summary").evaluateAll(rows =>
    rows.map(row => row.textContent?.split(" · ")[0].trim()),
  );
  expect(new Set(topics).size).toBe(topics.length);
  expect(simulationRequests).toEqual([]);
  const evidence = card.getByRole("region", { name: "Communication employer evidence for Product Manager", exact: true });
  await expect(evidence.getByText("3 of 4 postings · 2 of 2 named employers", { exact: true })).toBeVisible();
  const exclude = evidence.getByRole("checkbox", { name: /Exclude Intercom/ });
  await exclude.check();
  await expect(evidence.getByText("1 of 1 postings · 1 of 1 named employers · Small remaining sample", { exact: true })).toBeVisible();
  await expect(evidence.getByRole("link")).toHaveCount(1);
  await expect(evidence.getByRole("link")).toContainText("Toast");
  await exclude.uncheck();
  await expect(evidence.getByRole("link")).toHaveCount(3);

  const firstAction = card.getByRole("region", { name: "Next action for Product Manager", exact: true });
  const secondAction = page.getByRole("region", { name: "Next action for DevOps / SRE", exact: true });
  await expect(firstAction.getByRole("link")).toHaveAttribute("href", /^https:\/\//);
  await expect(secondAction.getByRole("link")).toHaveAttribute("href", /^https:\/\//);
  await page.getByLabel("Second target role", { exact: true }).selectOption("Data Analyst");
  const analyst = page.getByRole("region", { name: "Next action for Data Analyst", exact: true });
  await expect(analyst).toContainText("Review one requirement");
  await expect(analyst.getByRole("link")).toHaveAttribute("href", /8241324/);

  const url = await firstAction.getByRole("link").getAttribute("href");
  const bootstrap = await (await request.get("/api/index?action=bootstrap")).json();
  const listing = bootstrap.snapshot.postings.find((posting: { canonical_url: string }) => posting.canonical_url === url);
  expect(listing?.description_text).toBeTruthy();
  await firstAction.getByRole("button", { name: "Open in Readiness Studio", exact: true }).click();
  await expect(page.getByLabel("Job description", { exact: true })).toHaveValue(listing.description_text.trim());
  await expect(page.getByRole("note", { name: "Market listing source" }).getByRole("link")).toHaveAttribute("href", url!);
  await expect(page).toHaveURL(/#\/readiness$/);
  await page.reload();
  await expect(page.getByLabel("Job description", { exact: true })).toHaveValue("");
});
