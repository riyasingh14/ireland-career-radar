import { test, expect } from "@playwright/test";
import { boundedGraph } from "../src/tools/constellationModel";

test("bounded constellation preserves every endpoint under adversarial density", () => {
  const nodes = Array.from({length: 65}, (_, index) => ({skill_id: `skill-${index}`}));
  const pairs = nodes.flatMap((a, i) => nodes.slice(i + 1).map((b) => ({skill_a: a.skill_id, skill_b: b.skill_id, support: 1})));
  const result = boundedGraph(nodes, pairs, "support", "");
  const ids = new Set(result.nodes.map((node) => node.skill_id));
  expect(result.nodes.length).toBeLessThanOrEqual(40);
  expect(result.edges.length).toBeLessThanOrEqual(80);
  expect(result.edges.every((pair) => ids.has(pair.skill_a) && ids.has(pair.skill_b))).toBe(true);
  const focused = boundedGraph(nodes, pairs, "support", "skill-64");
  expect(focused.edges.every((pair) => [pair.skill_a, pair.skill_b].includes("skill-64"))).toBe(true);
  expect(boundedGraph(nodes, [...pairs].reverse(), "support", "")).toEqual(result);
});

test("constellation search focuses a skill without losing sample disclosure", async ({page}) => {
  await page.goto("/#/constellation");
  await expect(page.getByRole("heading", {name: "Know what this view can support."})).toBeVisible();
  await page.getByLabel("Search skills", {exact: true}).fill("python");
  await expect(page.getByLabel("Focus skill", {exact: true}).locator("option")).toHaveCount(2);
  await page.getByLabel("Focus skill", {exact: true}).selectOption("python");
  await expect(page.locator(".selected-pair")).toContainText("Python");
  await expect(page.getByLabel("Taxonomy category legend")).toContainText("Data");
  await expect(page.getByText("Collection date", {exact: true})).toBeVisible();
});

test("fictional role comparison reconciles denominator changes and exposes exact heatmap counts", async ({page}) => {
  await page.goto("/#/constellation");
  const table = page.getByRole("table", {name: "Accessible role skill heatmap and exact comparison table"});
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader", {name: /Git \/ version control/})).toHaveCount(0);
  expect(await table.getByRole("rowheader").count()).toBeLessThanOrEqual(8);
  const topic = page.getByLabel("Skill topic", {exact: true});
  await topic.selectOption("Product");
  await expect(table.getByRole("columnheader", {name: /Product Analyst/})).toBeVisible();
  await expect(table.getByRole("rowheader", {name: /Power BI/})).toHaveCount(0);
  await expect(table.getByRole("rowheader", {name: /SQL/})).toBeVisible();
  await topic.selectOption("Engineering");
  await expect(page.getByText("No Engineering roles are available in this comparison sample.")).toBeVisible();
  await expect(table).toHaveCount(0);
  await topic.selectOption("Data & Analytics");
  await page.getByLabel("Search comparison skills", {exact: true}).fill("sql");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("columnheader", {name: /Data Analyst/})).toContainText("N = 30");
  await expect(table.getByRole("columnheader", {name: /BI Analyst/})).toContainText("N = 30");
  await page.getByLabel("Geography", {exact: true}).selectOption("Rest of Ireland");
  await expect(table.getByRole("columnheader", {name: /BI Analyst/})).toContainText("N = 10; with skill evidence = 9");
  await expect(table.getByRole("columnheader", {name: /Data Analyst/})).toContainText("N = 10");
  await page.getByLabel("Second comparison role", {exact: true}).selectOption("Data Analyst");
  await expect(page.getByText("Choose two different roles to compare their shares.")).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
});

test("constellation recovers from a temporary sample failure without reloading the page", async ({ page }) => {
  let available = false;
  await page.route("**/api/index", async route => {
    if (route.request().postDataJSON()?.action === "constellation" && !available) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Sample temporarily unavailable" }) });
    } else await route.continue();
  });
  await page.goto("/#/constellation");
  await expect(page.getByRole("alert")).toContainText("Sample temporarily unavailable");
  available = true;
  await page.getByRole("button", { name: "Retry sample", exact: true }).click();
  await expect(page.locator(".graph-layout")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("Unique postings · N", { exact: true }).locator("..")).toContainText("30");
});
