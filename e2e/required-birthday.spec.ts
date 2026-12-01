import { test, expect } from "@playwright/test";

test("registration requires a valid eligible birthday without submitting", async ({ page }) => {
  const writes: string[] = [];
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/") || !["127.0.0.1", "localhost"].includes(url.hostname)) {
      if (request.method() !== "GET") writes.push(url.pathname);
      return route.fulfill({ json: {} });
    }
    return route.continue();
  });
  await page.goto("/register");
  const birthday = page.getByLabel("Date of birth *", { exact: true });
  await expect(birthday).toHaveAttribute("required", "");
  await expect(birthday).toHaveAttribute("type", "date");
  await birthday.focus(); await birthday.blur();
  await expect(page.locator("#birthday-error")).toContainText("Enter your date of birth");
  expect(await birthday.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
  for (const value of ["2999-01-01", "2020-01-01", "1900-01-01"]) {
    await birthday.fill(value); await birthday.blur();
    await expect(birthday).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#birthday-error")).toContainText("18 and 99");
  }
  await birthday.fill("2000-02-29"); await birthday.blur();
  await expect(birthday).toHaveAttribute("aria-invalid", "false");
  await birthday.fill(""); await birthday.blur();
  await expect(page.locator("#birthday-error")).toContainText("Enter your date of birth");
  // Disable native validation and dispatch submit to exercise the JS validator too.
  await birthday.evaluate((input: HTMLInputElement) => {
    input.form!.noValidate = true;
    input.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await expect(birthday).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#birthday-error")).toHaveText("Enter your date of birth.");
  expect(writes).toEqual([]);
});
