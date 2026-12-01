# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: required-birthday.spec.ts >> registration requires a valid eligible birthday without submitting
- Location: .local-test/required-birthday.spec.ts:3:5

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  locator('#birthday-error')
Expected: "Enter your date of birth."
Received: "Enter your date of birth., Enter your date of birth."
Timeout:  5000ms

Call log:
  - Expect "toHaveText" with timeout 5000ms
  - waiting for locator('#birthday-error')
    14 × locator resolved to <p aria-live="polite" id="birthday-error" class="field-error">Enter your date of birth., Enter your date of bir…</p>
       - unexpected value "Enter your date of birth., Enter your date of birth."

```

```yaml
- paragraph: Enter your date of birth., Enter your date of birth.
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | test("registration requires a valid eligible birthday without submitting", async ({ page }, info) => {
  4  |   const writes: string[] = [];
  5  |   await page.routeWebSocket("**/*", socket => socket.close());
  6  |   await page.route("**/*", route => {
  7  |     const request = route.request();
  8  |     const url = new URL(request.url());
  9  |     if (url.pathname.startsWith("/api/") || !["127.0.0.1", "localhost"].includes(url.hostname)) {
  10 |       if (request.method() !== "GET") writes.push(url.pathname);
  11 |       return route.fulfill({ json: {} });
  12 |     }
  13 |     return route.continue();
  14 |   });
  15 |   await page.goto("/register");
  16 |   const birthday = page.getByLabel("Date of birth *", { exact: true });
  17 |   await expect(birthday).toHaveAttribute("required", "");
  18 |   await expect(birthday).toHaveAttribute("type", "date");
  19 |   await birthday.focus(); await birthday.blur();
  20 |   await expect(page.locator("#birthday-error")).toContainText("Enter your date of birth");
  21 |   expect(await birthday.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
  22 |   for (const value of ["2999-01-01", "2020-01-01", "1900-01-01"]) {
  23 |     await birthday.fill(value); await birthday.blur();
  24 |     await expect(birthday).toHaveAttribute("aria-invalid", "true");
  25 |     await expect(page.locator("#birthday-error")).toContainText("18 and 99");
  26 |   }
  27 |   await birthday.fill("2000-02-29"); await birthday.blur();
  28 |   await expect(birthday).toHaveAttribute("aria-invalid", "false");
  29 |   await birthday.fill(""); await birthday.blur();
  30 |   await expect(page.locator("#birthday-error")).toContainText("Enter your date of birth");
  31 |   // Disable native validation and dispatch submit to exercise the JS validator too.
  32 |   await birthday.evaluate((input: HTMLInputElement) => {
  33 |     input.form!.noValidate = true;
  34 |     input.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  35 |   });
  36 |   await expect(birthday).toHaveAttribute("aria-invalid", "true");
> 37 |   await expect(page.locator("#birthday-error")).toHaveText("Enter your date of birth.");
     |                                                 ^ Error: expect(locator).toHaveText(expected) failed
  38 |   await birthday.scrollIntoViewIfNeeded();
  39 |   await page.screenshot({path:info.outputPath("birthday-required.png")});
  40 |   expect(writes).toEqual([]);
  41 | });
  42 | 
```