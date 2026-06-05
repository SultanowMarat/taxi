import { test, expect } from "@playwright/test";

test("driver can open app shell", async ({ page }) => {
  await page.goto("http://localhost:3203");
  await expect(page.locator("text=Taxi TM Driver")).toBeVisible();
});
