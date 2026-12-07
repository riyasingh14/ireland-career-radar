import { test, expect } from "@playwright/test";

test("readiness offers archived employer descriptions and clears the selected source", async ({ page }) => {
  await page.goto("/#/readiness");
  const description = page.getByLabel("Job description", { exact: true });
  const source = page.getByLabel("Real description examples", { exact: true });
  await expect(source.locator("option").nth(1)).toBeAttached();
  await expect(description).toHaveValue("");
  await expect(page.getByRole("button", { name: "Try a synthetic example" })).toHaveCount(0);
  await expect(page.getByLabel("Choose a synthetic source posting (optional)")).toHaveCount(0);
  await source.selectOption({ index: 1 });
  await expect(description).not.toHaveValue("");
  await expect(page.getByRole("note", { name: "Description source and status" })).toContainText("Archived");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(source).toHaveValue("");
  await expect(description).toHaveValue("");
});

test("provenance and listing conditions stay outside skill scoring, scenario retains baseline", async ({ page }) => {
  const readinessBodies: string[] = [];
  page.on('request', request => { if (request.method() === 'POST') readinessBodies.push(request.postData() || ''); });
  await page.goto('/#/readiness');
  await page.getByLabel('Job description', { exact: true }).fill('SQL is required. Python is preferred. A degree or equivalent experience is accepted. Right to work in Ireland.');
  await page.getByRole('button', { name: 'Extract requirements', exact: true }).click();
  const qualification = page.getByLabel('Your private checklist: Qualification or grade', { exact: true });
  await expect(qualification).toHaveValue('unknown');
  await qualification.selectOption('clarify');
  await page.getByLabel('Evidence status for SQL', { exact: true }).selectOption('missing');
  await page.getByLabel('Evidence status for Python', { exact: true }).selectOption('supported');
  await page.getByLabel('Evidence provenance for Python', { exact: true }).selectOption('coursework_linked');
  await page.getByLabel('Evidence note for Python', { exact: true }).fill('PRIVATE_PROVENANCE_NOTE assessed coursework');
  await page.getByRole('button', { name: 'Assess my evidence', exact: true }).click();
  const brief = page.getByRole("region", { name: "Your application brief" });
  await expect(brief).toContainText("Python");
  await expect(brief).toContainText("SQL");
  await expect(brief).toContainText("Next action");
  await page.getByText("Prepare this application", { exact: true }).click();
  const preparation = page.locator('details[aria-labelledby="prepare-application"]');
  await expect(preparation).toContainText("Use your Python evidence");
  await preparation.getByRole("checkbox", { name: "Draft one CV bullet" }).check();
  await expect(preparation.getByRole("checkbox", { name: "Draft one CV bullet" })).toBeChecked();
  await preparation.getByText("View source wording", { exact: true }).last().click();
  await expect(preparation.getByText("A degree or equivalent experience is accepted.", { exact: true })).toBeVisible();
  await page.getByText("View score and evidence breakdown", { exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Coursework-linked', exact: true })).toBeVisible();
  await page.getByText("Explore a what-if scenario", { exact: true }).click();
  await page.getByLabel('Requirement to explore', { exact: true }).selectOption({ label: 'SQL · required' });
  await page.getByLabel('Planned evidence', { exact: true }).fill('A reproducible SQL project');
  await page.getByRole('button', { name: 'Compare hypothetical evidence', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Submitted baseline comparison' })).toContainText('25 / 100');
  await expect(page.getByRole('region', { name: 'Hypothetical comparison', exact: true })).toContainText('100 / 100');
  await expect(qualification).toHaveValue('clarify');
  expect(readinessBodies.every(body => !body.includes('appears_met') && !body.includes('"clarify"'))).toBeTruthy();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download analysis JSON', exact: true }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let contents = '';
  for await (const chunk of stream!) contents += chunk;
  expect(contents).toContain('coursework_linked');
  expect(contents).not.toContain('PRIVATE_PROVENANCE_NOTE');
  expect(contents).not.toContain('Right to work');
  expect(JSON.parse(contents)).not.toHaveProperty('condition_answers');
  expect(JSON.parse(contents)).not.toHaveProperty('listing_conditions');
});

test("only manually changed classifications become user-confirmed in reports", async ({ page }) => {
  await page.goto('/#/readiness');
  await page.getByLabel('Job description', { exact: true }).fill('SQL is required. Python is preferred.');
  await page.getByRole('button', { name: 'Extract requirements', exact: true }).click();
  await expect(page.getByLabel('Confirm classification for SQL', { exact: true })).toHaveValue('required');
  const sqlCard = page.getByRole("heading", { name: "SQL", exact: true }).locator("..");
  await expect(sqlCard.getByText("SQL is required.", { exact: true })).toBeHidden();
  await sqlCard.getByText("View job ad wording", { exact: true }).click();
  await expect(sqlCard.getByText("SQL is required.", { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Assess my evidence', exact: true }).click();
  async function getReport() {
    await page.getByText("View score and evidence breakdown", { exact: true }).click();
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download analysis JSON', exact: true }).click();
    const download = await pending;
    const stream = await download.createReadStream();
    let contents = '';
    for await (const chunk of stream!) contents += chunk;
    await page.getByText('View score and evidence breakdown', { exact: true }).click();
    return JSON.parse(contents);
  }
  const untouched = await getReport();
  expect(untouched.requirements.every((r: any) => r.classification_provenance === 'rule-extracted')).toBeTruthy();
  expect(untouched.requirements.every((r: any) => r.classification_corrected === false)).toBeTruthy();
  await page.getByLabel('Confirm classification for Python', { exact: true }).selectOption('required');
  await page.getByRole('button', { name: 'Assess my evidence', exact: true }).click();
  const corrected = await getReport();
  expect(corrected.requirements.find((r: any) => r.skill_id === 'python')).toMatchObject({
    classification_provenance: 'user-confirmed', classification_corrected: true,
    extracted_requirement_type: 'preferred', requirement_type: 'required',
  });
  expect(corrected.requirements.find((r: any) => r.skill_id === 'sql')).toMatchObject({
    classification_provenance: 'rule-extracted', classification_corrected: false,
  });
  expect(corrected.total_weight).toBe(6);
});

test("a missing requirement can be traced, assessed, exported and removed", async ({ page }) => {
  await page.goto("/#/readiness");
  const source = "Exposure to target operating model design and implementation.";
  await page.getByLabel("Job description", { exact: true }).fill(source);
  await page.getByRole("button", { name: "Extract requirements", exact: true }).click();
  await page.getByText("Add a missing requirement", { exact: true }).click();
  await page.getByLabel("Requirement name", { exact: true }).fill("Target operating model design");
  await page.getByLabel("Requirement priority", { exact: true }).selectOption("preferred");
  const quote = page.getByLabel("Exact wording from the job description", { exact: true });
  const add = page.getByRole("button", { name: "Add requirement", exact: true });
  await quote.fill("Some other wording");
  await expect(add).toBeDisabled();
  await quote.fill(source);
  await add.click();
  const status = page.getByLabel("Evidence status for Target operating model design", { exact: true });
  await status.selectOption("supported");
  await page.getByLabel("Evidence note for Target operating model design", { exact: true }).fill("PRIVATE_TEST_NOTE");
  await page.getByRole("button", { name: "Assess my evidence", exact: true }).click();
  await expect(page.getByRole("region", { name: "Your application brief" })).toContainText("Target operating model design");
  await page.getByText("View score and evidence breakdown", { exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download analysis JSON", exact: true }).click();
  const download = await pending;
  let exported = "";
  for await (const chunk of (await download.createReadStream())!) exported += chunk;
  expect(JSON.parse(exported).requirements[0]).toMatchObject({
    classification_provenance: "user-added", requirement_type: "preferred", status: "supported",
  });
  expect(exported).not.toContain(source);
  expect(exported).not.toContain("PRIVATE_TEST_NOTE");
  await page.getByRole("button", { name: "Remove Target operating model design" }).click();
  await expect(status).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Assess my evidence", exact: true })).toBeDisabled();
});

test("location cues share one heading and duplicate wording appears once", async ({ page }) => {
  await page.goto("/#/readiness");
  await page.getByLabel("Job description", { exact: true }).fill(
    "Location: Dublin, Ireland.\n\nLocation: Dublin, Ireland.\n\nHybrid work may be available.\n\nWe received a diversity award in Ireland.\n\nSQL is required.",
  );
  await page.getByRole("button", { name: "Extract requirements", exact: true }).click();
  const checklist = page.locator(".listing-conditions");
  await expect(checklist.getByRole("heading", { name: "Location or attendance", exact: true })).toHaveCount(1);
  await expect(checklist.getByLabel("Your private checklist: Location or attendance", { exact: true })).toHaveCount(1);
  await expect(checklist.getByText("Location: Dublin, Ireland.", { exact: true })).toHaveCount(1);
  await expect(checklist.getByText("Hybrid work may be available.", { exact: true })).toBeHidden();
  await checklist.getByText("View 1 more source passage", { exact: true }).click();
  await expect(checklist.getByText("Hybrid work may be available.", { exact: true })).toBeVisible();
  await expect(checklist.getByText(/diversity award/)).toHaveCount(0);
});
