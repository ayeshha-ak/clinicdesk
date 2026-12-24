import { expect, test } from "@playwright/test";

test("a patient books online and gets a token and a manage link", async ({ page }) => {
  await page.goto("/book/green-valley");
  await page.getByRole("button", { name: /Dr\. Sana Malik/ }).click();

  // Walk forward through the day strip until a day with free times appears.
  const days = page.getByRole("button", { pressed: false }).filter({ hasText: /\d/ });
  const slot = page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first();
  for (let i = 0; i < 8 && !(await slot.isVisible().catch(() => false)); i++) {
    await days.nth(i).click();
    await page.waitForTimeout(400);
  }
  await slot.click();

  await page.getByLabel("Patient's full name").fill("Playwright Patient");
  await page.getByLabel("Mobile number").fill("0300 9998887");
  await page.getByLabel("Email").fill("playwright@example.com");
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(page.getByText("Your token", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /You're booked, Playwright!/ })).toBeVisible();

  await page.getByRole("button", { name: "View or cancel booking" }).click();
  await expect(page.getByText("Playwright Patient")).toBeVisible();
  await page.getByRole("button", { name: "Cancel this appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel" }).click();
  await expect(page.getByText("This appointment is cancelled.")).toBeVisible();
});

test("reception adds a walk-in, the doctor sees them and finishes the visit", async ({ page, browser }) => {
  const name = `Walk-in Child ${Date.now().toString().slice(-6)}`;
  await page.goto("/login?demo=1");
  await page.getByRole("button", { name: "Reception" }).click();
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Hina/ })).toBeVisible();

  await page.getByRole("link", { name: "Today's queue" }).click();
  await page.getByRole("button", { name: "Add walk-in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Doctor").selectOption({ label: "Dr. Sana Malik — Paediatrician" });
  await dialog.getByRole("tab", { name: "New patient" }).click();
  await dialog.getByLabel("Full name").fill(name);
  await dialog.getByLabel("Phone").fill("03001112299");
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await expect(page.getByText(new RegExp(`${name} booked — token \\d+`))).toBeVisible();

  // Reception can't call patients in; that's the doctor's job.
  const row = page.locator("li", { hasText: name });
  await expect(row.getByRole("button", { name: "Call in" })).toHaveCount(0);

  const doctorContext = await browser.newContext();
  const doctor = await doctorContext.newPage();
  await doctor.goto("/login?demo=1");
  await doctor.getByRole("button", { name: "Doctor" }).click();
  await doctor.getByRole("link", { name: "Today's queue" }).click();
  const doctorRow = doctor.locator("li", { hasText: name });
  await doctorRow.getByRole("link", { name: "Consult" }).click();

  await doctor.getByLabel("Diagnosis", { exact: true }).fill("Common cold");
  await doctor.getByLabel("Medicine 1", { exact: true }).fill("Paracetamol syrup");
  await doctor.getByRole("button", { name: "Finish consultation" }).click();
  await expect(doctor.getByText("Consultation finished and billed")).toBeVisible();
  await expect(doctor).toHaveURL(/\/app\/queue$/);
  await doctorContext.close();

  // The visit was billed: reception finds the invoice for the new patient.
  await page.getByRole("link", { name: "Billing" }).click();
  await page.getByLabel("Search invoices").fill(name);
  await expect(page.getByRole("cell", { name })).toBeVisible();
});

test("the waiting-room screen shows tokens without names", async ({ page }) => {
  await page.goto("/display/green-valley");
  await expect(page.getByRole("heading", { name: "Green Valley Family Clinic" })).toBeVisible();
  await expect(page.getByText("Now serving").first()).toBeVisible();
  await expect(page.getByText(/Walk-in Child/)).toHaveCount(0);
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/app/patients");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fpatients/);
});
