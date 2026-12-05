import { expect, test } from "@playwright/test";

test("a real market listing can lead into either analysis tool", async ({ page }) => {
  const title = "Product Data Analyst, International";
  const source = "https://careers.cargurus.com/us/en/job/8241324?gh_jid=8241324";
  const description = "PRIVATE_JOB_TEXT. SQL is required. Python is preferred.";
  async function chooseListing() {
    await page.goto("/#/methodology");
    await page.getByText("Browse listings and analyse a job description", { exact: true }).click();
    await expect(page.getByText("142 matching listings", { exact: true })).toBeVisible();
    await page.getByLabel("Search listings").fill(title);
    await expect(page.getByRole("link", { name: title, exact: true })).toHaveAttribute("href", source);
    await page.getByRole("button", { name: `Select ${title} at CarGurus`, exact: true }).click();
    const paste = page.getByLabel("Paste the job description", { exact: true });
    await expect(paste).toBeFocused();
    await expect(page.getByRole("button", { name: "Open in JD Diagnostic" })).toBeDisabled();
    await paste.fill(description);
  }

  await chooseListing();
  await page.getByRole("button", { name: "Open in JD Diagnostic" }).click();
  const carried = page.getByLabel("Job description", { exact: true });
  const sourceNote = page.getByRole("note", { name: "Market listing source" });
  await expect(carried).toHaveValue(description);
  await expect(sourceNote.getByRole("link")).toHaveAttribute("href", source);
  await page.getByRole("button", { name: "Analyse description", exact: true }).click();
  await page.getByRole("button", { name: "Assess this role", exact: true }).click();
  await expect(carried).toHaveValue(description);
  await expect(sourceNote.getByRole("link")).toHaveAttribute("href", source);
  await expect(page).toHaveURL(/#\/readiness$/);
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(sourceNote).toHaveCount(0);

  await chooseListing();
  await page.getByRole("button", { name: "Open in Readiness Studio" }).click();
  await expect(carried).toHaveValue(description);
  await expect(sourceNote.getByRole("link")).toHaveAttribute("href", source);
  await page.getByRole("button", { name: "Extract requirements", exact: true }).click();
  await expect(page.getByLabel("Confirm classification for SQL", { exact: true })).toHaveValue("required");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("PRIVATE_JOB_TEXT");
  await page.reload();
  await expect(carried).toHaveValue("");
  await expect(sourceNote).toHaveCount(0);
});
