import { test, expect } from "@playwright/test";

test("admin can open login", async ({ page }) => {
  await page.goto("http://localhost:3201");
  await expect(page.locator("text=Taxi TM Admin")).toBeVisible();
});
