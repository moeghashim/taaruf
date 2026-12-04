import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
const origin = "http://127.0.0.1:37623";
// All API responses are synthetic. No Convex request, real credentials, or erasure.
for (const width of [1280, 390, 320]) {
 for (const archived of [false, true]) {
 test("release-stop and minimal register at " + width + (archived ? " archived" : " active"), async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 1000 });
  await context.addCookies([{ name: "admin_token", value: crypto.createHash("sha256").update("synthetic-deletionsynthetic-salt").digest("hex"), url: origin }]);
  const calls: { kind: string; name: string; args: unknown }[] = [];
  const escaped: string[] = [];
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*", async route => {
   const url = new URL(route.request().url());
   if (url.origin !== origin) { escaped.push(url.origin); return route.abort(); }
   if (!url.pathname.startsWith("/api/")) return route.continue();
   if (["/api/admin/non-responsive", "/api/admin/pending-information"].includes(url.pathname)) return route.fulfill({ json: { ids: [] } });
   if (url.pathname !== "/api/admin/bridge") return route.fulfill({ status: 403, json: { error: "Unmocked API blocked" } });
   const body = route.request().postDataJSON(); calls.push(body);
   if (body.kind !== "query") return route.fulfill({ status: 403, json: { error: "Synthetic writes forbidden" } });
   let result: unknown = [];
   if (body.name === "settings.get") result = "Synthetic admin";
   if (body.name === "registrations.getAll") result = [{ _id: "synthetic-registration", _creationTime: 1, name: "Synthetic Applicant", email: "synthetic@example.invalid", archivedAt: archived ? 1 : undefined, publicApplicantNumber: 7623, age: 30, gender: "male", status: "approved", imageUrls: [], imageStorageIds: [] }];
   if (body.name === "events.profileFilterCatalog") result = { page: [], isDone: true, continueCursor: "" };
   if (body.name === "interests.getByRegistration") result = { inbound: [], outbound: [] };
   if (body.name === "permanentDeletion.preview") result = { blockers: ["permanentDeletionReleaseGate: release is blocked"], photos: 0, confirmation: "DELETE 7623" };
   if (body.name === "permanentDeletion.registerPage") result = [{ applicantNumber: 7450, feeStatus: "paid" }, { applicantNumber: 7449, feeStatus: "unpaid" }, { applicantNumber: 7448, feeStatus: "unknown" }];
   if (body.name === "permanentDeletion.currentJob") result = null;
   if (body.name === "permanentDeletion.registerPage") result = { page: result, isDone: true, continueCursor: "" };
   return route.fulfill({ json: { result } });
  });
  await page.goto("/admin/profiles?profile=synthetic-registration");
  const button = page.getByRole("button", { name: "Delete profile", exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByText("permanentDeletionReleaseGate: release is blocked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start safety scan" })).toBeDisabled();
  expect(calls.filter(c => c.kind === "mutation")).toEqual([]);
  await page.screenshot({ path: info.outputPath("release-stop.png"), fullPage: true });
  await page.goto("/admin/deleted");
  await expect(page.getByRole("heading", { name: "Deleted applicants", exact: true })).toBeVisible();
  for (const [number, status] of [[7450, "paid"], [7449, "unpaid"], [7448, "unknown"]]) await expect(page.getByText("Applicant #" + number + " — $10 fee: " + status, { exact: true })).toBeVisible();
  await expect(page.getByText(/Unknown does not mean unpaid/)).toBeVisible();
  await expect(page.getByText(/Select Delete profile on an active or archived profile/)).toBeVisible();
  await expect(page.getByText("synthetic@example.invalid", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(escaped).toEqual([]);
  expect(calls.filter(c => c.kind === "mutation")).toEqual([]);
  await page.screenshot({ path: info.outputPath("minimal-register.png"), fullPage: true });
  await info.attach("synthetic-api-calls", { body: JSON.stringify(calls, null, 2), contentType: "application/json" });
 });
 }
}

test("local HTTP admin shell denies unauthenticated access", async ({ request }) => {
 const response = await request.get(origin + "/admin/deleted");
 expect(response.status()).toBe(200);
 expect(await response.text()).not.toContain("Applicant #7450");
 const bridge = await request.post(origin + "/api/admin/bridge", { data: { kind: "query", name: "permanentDeletion.registerPage", args: {} } });
 expect(bridge.status()).toBe(401);
});

for (const width of [1280, 320]) {
 test('durable controller, recovery and fingerprint at ' + width, async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 1000 });
  await context.addCookies([{ name: 'admin_token', value: crypto.createHash('sha256').update('synthetic-deletionsynthetic-salt').digest('hex'), url: origin }]);
  let phase = 'scan';
  let runnerState = 'running';
  const writes: {name: string; args: Record<string, unknown>}[] = [];
  await page.routeWebSocket('**/*', s => s.close());
  await page.route('**/*', async route => {
   const url = new URL(route.request().url());
   if (url.origin !== origin) return route.abort();
   if (!url.pathname.startsWith('/api/')) return route.continue();
   if (url.pathname !== '/api/admin/bridge') return route.fulfill({ json: { ids: [] } });
   const body = route.request().postDataJSON();
   let result: unknown = [];
   if (body.kind === 'mutation') {
    writes.push(body);
    if (body.name === 'permanentDeletion.begin') result = 'private-job-handle';
    else if (body.name === 'permanentDeletion.pause') runnerState = 'paused';
    else if (body.name === 'permanentDeletion.resume' || body.name === 'permanentDeletion.retry' || body.name === 'permanentDeletion.reconcile') runnerState = 'running';
    else if (body.name === 'permanentDeletion.execute') {
     expect(body.args).toEqual({ jobId: 'private-job-handle', fingerprint: 'private-ready-fingerprint', confirmation: 'DELETE 7623' });
     phase = 'execute'; runnerState = 'running';
    } else if (body.name === 'permanentDeletion.cancel') phase = 'cleanup';
    else throw new Error('Unexpected write ' + body.name);
   }
   if (body.name === 'settings.get') result = 'Synthetic admin';
   if (body.name === 'permanentDeletion.preview') result = { blockers: [], applicantNumber: 7623, photos: 2, feeStatus: 'unknown', confirmation: 'DELETE 7623' };
   if (body.name === 'permanentDeletion.status') result = { jobId: 'private-job-handle', phase, runnerState, runnerSteps: 8, retryCount: 0, canReconcile: phase === 'blocked', runnerError: phase === 'blocked' ? 'Synthetic evidence unresolved' : null, runnerDeadlineAt: 1796263200000, scanned: 32, applied: phase === 'done' ? 2 : 0, blocker: null, confirmation: 'DELETE 7623', fingerprint: phase === 'ready' ? 'private-ready-fingerprint' : null, canCancel: ['scan','ready'].includes(phase) };
   if (body.name === 'permanentDeletion.registerPage') result = phase === 'done' ? [{applicantNumber: 7623, feeStatus: 'unknown'}] : [];
   if (body.name === "permanentDeletion.currentJob") result = null;
   if (body.name === "permanentDeletion.registerPage") result = { page: result, isDone: true, continueCursor: "" };
   return route.fulfill({ json: { result } });
  });
  await page.goto('/admin/deleted?profile=synthetic-registration');
  const start = page.getByRole('button', { name: 'Start safety scan' });
  await expect(start).toBeDisabled();
  await page.getByLabel('Type DELETE 7623 to start the safety scan').fill('WRONG');
  await expect(start).toBeDisabled();
  expect(writes).toHaveLength(0);
  await page.getByLabel('Type DELETE 7623 to start the safety scan').fill('DELETE 7623');
  await start.click();
  await expect(page).toHaveURL(/job=private-job-handle/);
  await expect(page.getByText(/Saved phase: scan/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Saved phase: scan/)).toBeVisible();
  expect(writes).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Confirm permanent deletion' })).toHaveCount(0);
  await expect(page.getByText(/Closing this tab does not stop a running job/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause runner' }).click();
  await expect(page.getByText(/Runner: paused/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume runner' }).click();
  await expect(page.getByText(/Runner: running/)).toBeVisible();
  // Simulate durable backend progress while no page is observing it.
  await page.goto('about:blank');
  phase = 'ready'; runnerState = 'idle';
  await page.goto('/admin/deleted?job=private-job-handle');
  await expect(page.getByText(/Saved phase: ready/)).toBeVisible();
  await page.getByLabel('Type DELETE 7623 to permanently erase').fill('WRONG');
  await expect(page.getByRole('button', { name: 'Confirm permanent deletion' })).toBeDisabled();
  await page.getByLabel('Type DELETE 7623 to permanently erase').fill('DELETE 7623');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('ready-confirmation.png'), fullPage: true });
  await page.getByRole('button', { name: 'Confirm permanent deletion' }).click();
  await expect(page.getByText(/Saved phase: execute/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel scan' })).toHaveCount(0);
  runnerState = 'paused';
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await page.getByRole('button', { name: 'Retry saved checkpoint' }).click();
  phase = 'blocked'; runnerState = 'blocked';
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect(page.getByRole('button', { name: 'Reverify evidence' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry saved checkpoint' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel scan' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('blocked-runner.png'), fullPage: true });
  await page.getByRole('button', { name: 'Reverify evidence' }).click();
  // Revalidation does not claim evidence repair; backend state is authoritative.
  await expect(page.getByText(/Saved phase: blocked/)).toBeVisible();
  phase = 'done'; runnerState = 'idle';
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect(page.getByText('Deletion completed and verified. See the register below.')).toBeVisible();
  await page.getByRole('button', { name: 'Restart register' }).click();
  await expect(page.getByText('Applicant #7623 — $10 fee: unknown')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/private-job-handle|private-ready-fingerprint|synthetic-registration/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(writes.map(x => x.name)).toEqual(['permanentDeletion.begin','permanentDeletion.pause','permanentDeletion.resume','permanentDeletion.execute','permanentDeletion.retry','permanentDeletion.reconcile']);
  phase = 'scan'; runnerState = 'running';
  await page.reload();
  await page.getByRole('button', { name: 'Cancel scan' }).click();
  await expect(page.getByText(/Saved phase: cleanup/)).toBeVisible();
  phase = 'cancelled'; runnerState = 'idle';
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect(page.getByText('Scan cancelled and cleanup completed. The profile was not deleted.')).toBeVisible();
  await info.attach('mock-controller-writes', {body: JSON.stringify(writes), contentType: 'application/json'});
 });
}

for (const width of [1280, 320]) {
 test('lost begin discovery, direct recovery and 601-row cursor ledger at ' + width, async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 1000 });
  await context.addCookies([{ name: 'admin_token', value: crypto.createHash('sha256').update('synthetic-deletionsynthetic-salt').digest('hex'), url: origin }]);
  let begun = false;
  let writes = 0;
  const cursors: unknown[] = [];
  await page.routeWebSocket('**/*', s => s.close());
  await page.route('**/*', async route => {
   const url = new URL(route.request().url());
   if (url.origin !== origin) return route.abort();
   if (!url.pathname.startsWith('/api/')) return route.continue();
   if (url.pathname !== '/api/admin/bridge') return route.fulfill({ json: { ids: [] } });
   const body = route.request().postDataJSON();
   let result: unknown = [];
   if (body.kind === 'mutation') { expect(body.name).toBe('permanentDeletion.begin'); writes++; begun = true; return route.abort('failed'); }
   if (body.name === 'settings.get') result = 'Synthetic admin';
   if (body.name === 'permanentDeletion.currentJob') result = begun ? { jobId: 'hidden-recovered-job' } : null;
   if (body.name === 'permanentDeletion.preview') result = { blockers: [], applicantNumber: 7623, photos: 0, feeStatus: 'unknown', confirmation: 'DELETE 7623' };
   if (body.name === 'permanentDeletion.status') result = { phase: 'scan', scanned: 100, applied: 0, canCancel: true, fingerprint: null };
   if (body.name === 'permanentDeletion.registerPage') {
    expect(body.args.paginationOpts.numItems).toBe(100);
    const cursor = body.args.paginationOpts.cursor; cursors.push(cursor);
    const offset = cursor === null ? 0 : Number(cursor);
    result = { page: Array.from({ length: Math.min(100, 601-offset) }, (_, i) => ({ applicantNumber: 10000+offset+i, feeStatus: 'unknown' })), isDone: offset + 100 >= 601, continueCursor: String(offset + 100) };
   }
   return route.fulfill({ json: { result } });
  });
  await page.goto('/admin/deleted?profile=synthetic-registration');
  await page.getByLabel('Type DELETE 7623 to start the safety scan').fill('DELETE 7623');
  await page.getByRole('button', { name: 'Start safety scan' }).click();
  await expect(page.getByRole('button', { name: 'Recover interrupted job' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start safety scan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recover interrupted job' }).click();
  await expect(page.getByText(/Saved phase: scan/)).toBeVisible();
  await page.goto('/admin/deleted');
  await expect(page.getByRole('button', { name: 'Recover interrupted job' })).toBeVisible();
  const ledger = page.getByRole('list', { name: 'Completed deletion register' });
  await expect(ledger.getByRole('listitem')).toHaveCount(100);
  for (let i=1; i<=6; i++) {
   await page.getByRole('button', { name: 'Load more', exact: true }).click();
   await expect(ledger.getByRole('listitem')).toHaveCount(Math.min(601, (i+1)*100));
  }
  await expect(page.getByText('Applicant #10600 — $10 fee: unknown', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more', exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('ledger-beyond-500.png'), fullPage: true });
  await page.getByRole('button', { name: 'Restart register' }).click();
  await expect(ledger.getByRole('listitem')).toHaveCount(100);
  expect(await page.locator('main').innerText()).not.toMatch(/hidden-recovered-job|synthetic-registration/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(writes).toBe(1);
  await page.screenshot({ path: info.outputPath('recovery-and-ledger.png'), fullPage: true });
  await info.attach('cursor-requests', { body: JSON.stringify(cursors), contentType: 'application/json' });
 });
}
