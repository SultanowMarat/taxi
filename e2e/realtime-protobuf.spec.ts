import { test, expect } from "@playwright/test";

test("backend health is available", async ({ request }) => {
  const res = await request.get("http://localhost:8080/health");
  expect(res.ok()).toBeTruthy();
});
