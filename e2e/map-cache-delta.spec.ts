import { test, expect } from "@playwright/test";

test("map-service exposes delta", async ({ request }) => {
  const res = await request.get("http://localhost:8090/api/map/delta?from=old&to=tm-2026.06-demo");
  expect(res.ok()).toBeTruthy();
});
