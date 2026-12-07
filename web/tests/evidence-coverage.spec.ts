import { expect, test } from "@playwright/test";

test("compare combinations of work examples against exact job requirements", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/readiness");
  await page.getByLabel("Job description", { exact: true }).fill(
    "SQL is required for analysis. SQL is required for validation. Python is required. Excel is preferred.",
  );
  await page.getByRole("button", { name: "Extract requirements", exact: true }).click();
  await page.getByRole("button", { name: "Assess my evidence", exact: true }).click();
  const lab = page.getByRole("region", { name: "Compare your work examples", exact: true });
  const add = lab.getByRole("button", { name: "Add a work example", exact: true });

  for (const [id, name, skills] of [
    [1, "Requirements log", [/SQL is required for analysis/, /Excel is preferred/]],
    [2, "Validation project", [/SQL is required for analysis/, /SQL is required for validation/, /Python is required/]],
    [3, "Reporting project", [/Excel is preferred/]],
  ] as const) {
    await add.click();
    await lab.getByLabel(`Name for example ${id}`, { exact: true }).fill(name);
    const summary = lab.getByText(`Map example ${id} to requirements`, { exact: true });
    await summary.click();
    const mapping = summary.locator("..");
    await expect(mapping.getByRole("group", { name: "SQL", exact: true })).toHaveCount(1);
    for (const skill of skills) await mapping.getByRole("checkbox", { name: skill }).check();
    await summary.click();
  }

  await expect(add).toHaveCount(0);
  await expect(lab.getByRole("status")).toContainText("4 of 4 requirements covered · 2 covered by more than one example");
  await lab.getByRole("checkbox", { name: "Include example 2 in comparison" }).uncheck();
  await expect(lab.getByRole("status")).toContainText("2 of 4 requirements covered · 1 covered by more than one example · 2 still need evidence");
  await expect(lab.getByText("Joint-best pairs", { exact: true }).locator("..")).toContainText("3 required and 1 desirable");
  await lab.getByText("View coverage by requirement", { exact: true }).click();
  await expect(lab.getByRole("row", { name: /SQL is required for validation/ })).toContainText("Still needs evidence");
  await expect(lab.getByRole("row", { name: /Excel is preferred/ })).toContainText("Requirements log, Reporting project");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(lab).toHaveCount(0);
});

test("reuse notes in a new or existing work example without typing them again", async ({ page }) => {
  await page.goto("/#/readiness");
  await page.getByLabel("Job description", { exact: true }).fill("SQL is required. Python is preferred.");
  await page.getByRole("button", { name: "Extract requirements", exact: true }).click();
  const reuse = page.getByRole("button", { name: "Use this evidence in comparison", exact: true });
  await expect(page.getByLabel("Evidence status for SQL", { exact: true })).toBeVisible();
  await expect(reuse).toHaveCount(0);

  await page.getByLabel("Evidence status for SQL", { exact: true }).selectOption("supported");
  await page.getByLabel("Evidence note for SQL", { exact: true }).fill("Mapped source fields to a validated SQL dataset.");
  await reuse.click();
  const lab = page.getByRole("region", { name: "Compare your work examples", exact: true });
  await expect(lab.getByRole("heading", { name: "Reuse an evidence note" })).toBeFocused();
  await expect(lab.getByText("SQL is required.", { exact: true })).toBeVisible();
  await expect(lab.getByText("Mapped source fields to a validated SQL dataset.", { exact: false })).toBeVisible();
  await lab.getByLabel("New work example name").fill("Bank reporting project");
  await lab.getByRole("button", { name: "Create and link example" }).click();
  await expect(lab.getByText("1 of 2 requirements covered", { exact: false })).toBeVisible();

  await page.getByLabel("Evidence status for Python", { exact: true }).selectOption("partial");
  await page.getByLabel("Evidence note for Python", { exact: true }).fill("Automated one validation check in Python.");
  await reuse.last().click();
  await lab.getByRole("button", { name: "Link to Bank reporting project", exact: true }).click();
  await expect(lab.getByText("2 of 2 requirements covered", { exact: false })).toBeVisible();
  await lab.getByText("Map example 1 to requirements", { exact: true }).click();
  await expect(lab.getByText("Automated one validation check in Python.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Automated one validation check");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(lab).toHaveCount(0);
});
