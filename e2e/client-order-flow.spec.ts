import { test, expect } from "@playwright/test";

test("client can open app shell", async ({ page }) => {
  await page.goto("http://localhost:3202");
  await expect(page.locator("text=Taxi TM")).toBeVisible();
});
