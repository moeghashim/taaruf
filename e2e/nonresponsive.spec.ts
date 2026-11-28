import { test, expect } from "@playwright/test";
test("full-set and pending filters, apply/remove, errors and mobile (synthetic only)", async ({ page }) => {
  const ids = new Set(["synthetic-0", "synthetic-70", "synthetic-124"]);
  let failSave = false;
  const writes: unknown[] = [];
  await page.route("**/api/admin/non-responsive", async route => {
    if (route.request().method() === "POST") {
      if (failSave) return route.fulfill({ status: 400, json: { error: "Synthetic save failure" } });
      const body = route.request().postDataJSON(); writes.push(body);
      if (body.nonResponsive) ids.add(body.id); else ids.delete(body.id);
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: { ids: [...ids] } });
  });
  await page.goto("/");
  await expect(page.locator("tbody tr")).toHaveCount(125);
  await page.getByRole("button", { name: "Pending 122", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(122);
  const filter = page.getByRole("button", { name: "Non responsive", exact: true });
  await filter.click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByText("3 shown", { exact: true })).toBeVisible();
  await expect(page.locator("tbody")).toContainText("Synthetic 124");
  await page.getByRole("button", { name: "Sisters", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.getByRole("button", { name: "All members", exact: true }).click();
  await page.locator("tbody tr").last().click();
  await expect(page.locator("aside")).toContainText("Pending");
  await page.screenshot({ path: "artifacts/nonresponsive/desktop.png", fullPage: true });
  failSave = true;
  await page.getByRole("button", { name: "Remove Non responsive label" }).click();
  await expect(page.getByRole("alert")).toContainText("Unable to save label");
  await expect(page.locator("tbody tr")).toHaveCount(3);
  failSave = false;
  await page.getByRole("button", { name: "Remove Non responsive label" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Pending 123", exact: true })).toBeVisible();
  await expect(page.locator("aside textarea")).toHaveValue("History preserved");
  await page.getByRole("button", { name: "Apply Non responsive label" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Pending 122", exact: true })).toBeVisible();
  expect(writes).toEqual([{ id: "synthetic-124", nonResponsive: false }, { id: "synthetic-124", nonResponsive: true }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Remove Non responsive label" })).toBeVisible();
  await page.screenshot({ path: "artifacts/nonresponsive/mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Close detail pane" }).click();
  await filter.click();
  await expect(page.locator("tbody tr")).toHaveCount(122);
});

test("other admin changes refresh on focus and periodic revalidation", async ({ page }) => {
  const ids = new Set<string>();
  await page.clock.install();
  await page.route("**/api/admin/non-responsive", route => route.fulfill({ json: { ids: [...ids] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Pending 125", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(125);
  ids.add("synthetic-124");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator("tbody tr")).toHaveCount(124);
  await expect(page.getByRole("button", { name: "Pending 124", exact: true })).toBeVisible();
  ids.delete("synthetic-124");
  await page.clock.fastForward(30_000);
  await expect(page.locator("tbody tr")).toHaveCount(125);
  await expect(page.getByRole("button", { name: "Pending 125", exact: true })).toBeVisible();
});
