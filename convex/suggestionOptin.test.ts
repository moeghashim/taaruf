import { convexTest } from "convex-test";
import { beforeEach, afterEach, test, expect, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { emailCopy } from "./suggestionOptin";
const DAY = 86400000,
  now = 1800000000000,
  secret = "synthetic-only";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  vi.stubEnv("SUGGESTION_OPTIN_ENABLED", "true");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function fixture(a = false, b = false) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const base = {
      age: 30,
      maritalStatus: "single",
      education: "College",
      job: "Engineer",
      phone: "5550100",
      status: "approved" as const,
      profileCompletionStatus: "completed" as const,
      searchStatus: "active" as const,
      createdAt: now,
    };
    const male = await ctx.db.insert("registrations", {
      ...base,
      name: "Private man",
      gender: "male",
      email: "male@example.invalid",
      backgroundMatchmakingOptIn: a,
    });
    const female = await ctx.db.insert("registrations", {
      ...base,
      name: "Private woman",
      gender: "female",
      email: "female@example.invalid",
      backgroundMatchmakingOptIn: b,
    });
    for (const [registrationId, sessionHash] of [
      [male, "male"],
      [female, "female"],
    ] as const)
      await ctx.db.insert("applicantSessions", {
        registrationId,
        sessionHash,
        createdAt: now,
        expiresAt: now + 30 * DAY,
      });
    await ctx.db.insert("settings", {
      key: "suggestionOptinDeliveryActivatedAt",
      value: String(now - 1),
    });
    return { male, female };
  });
  const matchId = await t.mutation(api.matches.create, {
    adminSecret: secret,
    maleRegistrationId: ids.male,
    femaleRegistrationId: ids.female,
  });
  const start = () =>
    t.mutation(api.suggestionOptin.start, { adminSecret: secret, matchId });
  const consent = (sessionHash: string, optedIn = true) =>
    t.mutation(api.matchmakerMatching.setConsent, { sessionHash, optedIn });
  const tick = () => t.mutation(internal.suggestionOptin.tick, {});
  const claim = () => t.mutation(internal.suggestionOptin.claim, {});
  const rows = () =>
    t.run((ctx) => ctx.db.query("suggestionDeliveries").collect());
  const send = async () => {
    const d = await claim();
    expect(d).not.toBeNull();
    await t.mutation(internal.suggestionOptin.finish, {
      id: d!._id,
      attempt: d!.attempts,
      providerId: "fake-" + d!._id,
    });
    return d!;
  };
  return { t, ...ids, matchId, start, consent, tick, claim, rows, send };
}
test.each([
  [false, false, 2],
  [true, false, 1],
  [false, true, 1],
  [true, true, 0],
])("consent combination %s/%s", async (a, b, count) => {
  const f = await fixture(!!a, !!b);
  const id = await f.start();
  expect(await f.start()).toBe(id);
  const rows = await f.rows();
  expect(rows.filter((d) => d.kind === "invitation")).toHaveLength(
    Number(count),
  );
  if (count)
    expect(
      (await f.t.query(api.matchmakerMatching.getMine, { sessionHash: "male" }))
        .matches,
    ).toEqual([]);
  else expect(rows.filter((d) => d.kind === "review")).toHaveLength(2);
});
test("day3 one reminder; day7 from initial, not reminder", async () => {
  const f = await fixture(true, false);
  await f.start();
  await f.send();
  vi.setSystemTime(now + 3 * DAY - 1);
  await f.tick();
  expect(await f.rows()).toHaveLength(1);
  vi.setSystemTime(now + 3 * DAY);
  await f.tick();
  await f.tick();
  expect(await f.rows()).toHaveLength(2);
  await f.send();
  vi.setSystemTime(now + 7 * DAY - 1);
  await f.tick();
  expect(
    (await f.t.run((ctx) => ctx.db.get(f.matchId)))?.suggestionOptinAlertAt,
  ).toBeUndefined();
  vi.setSystemTime(now + 7 * DAY);
  await f.tick();
  expect(
    (await f.t.run((ctx) => ctx.db.get(f.matchId)))?.suggestionOptinAlertAt,
  ).toBe(now + 7 * DAY);
  await f.tick();
  expect(await f.rows()).toHaveLength(2);
});
test("both opt-ins advance once with no final consent or contacts", async () => {
  const f = await fixture();
  await f.start();
  await Promise.all([f.consent("male"), f.consent("female")]);
  await f.consent("male");
  await f.tick();
  const m = await f.t.run((ctx) => ctx.db.get(f.matchId));
  expect(m?.status).toBe("reviewing");
  expect(m?.maleMatchmakerApprovalAt).toBeUndefined();
  expect(m?.femaleMatchmakerApprovalAt).toBeUndefined();
  expect(m?.adminReleasedAt).toBeUndefined();
  expect((await f.rows()).filter((d) => d.kind === "review")).toHaveLength(2);
  await expect(
    f.t.mutation(api.matchmakerMatching.releaseContacts, {
      adminSecret: secret,
      matchId: f.matchId,
    }),
  ).rejects.toThrow();
});
test.each([
  "closed",
  "declined",
  "paused",
  "withdrawn",
  "unavailable",
  "archived",
  "retired",
  "deleted",
])("obsolete %s cancels before send/advance", async (reason) => {
  const f = await fixture(true, false);
  const id = await f.start();
  await f.t.run(async (ctx) => {
    if (reason === "deleted") await ctx.db.delete(f.male);
    else if (reason === "unavailable")
      await ctx.db.patch(f.male, { searchStatus: "paused" });
    else if (reason === "archived")
      await ctx.db.patch(f.male, { archivedAt: Date.now() });
    else if (reason === "retired")
      await ctx.db.patch(f.male, { securityRetiredAt: Date.now() });
    else
      await ctx.db.patch(
        f.matchId,
        reason === "withdrawn"
          ? { matchmakerWithdrawnAt: Date.now() }
          : { status: reason as "closed" | "declined" | "paused" },
      );
  });
  expect(await f.claim()).toBeNull();
  await f.consent("female");
  expect((await f.t.run((ctx) => ctx.db.get(id)))?.state).toBe("cancelled");
});
test("withdrawal permanently cancels across re-optin", async () => {
  const f = await fixture(true, false);
  const id = await f.start();
  await f.consent("male", false);
  await f.consent("male");
  await f.consent("female");
  expect((await f.t.run((ctx) => ctx.db.get(id)))?.state).toBe("cancelled");
  expect(await f.claim()).toBeNull();
});
test("each missing recipient has independent reminder", async () => {
  const f = await fixture();
  await f.start();
  await f.send();
  await f.send();
  await f.consent("male");
  vi.setSystemTime(now + 3 * DAY);
  await f.tick();
  const reminders = (await f.rows()).filter((d) => d.kind === "reminder");
  expect(reminders).toHaveLength(1);
  expect(reminders[0].recipientId).toBe(f.female);
});
test.each(["suppressed", "address"])(
  "current %s rechecked before send",
  async (kind) => {
    const f = await fixture(true, false);
    await f.start();
    await f.t.run((ctx) =>
      ctx.db.patch(
        f.female,
        kind === "suppressed"
          ? { matchingEmailSuppressed: true }
          : { email: "changed@example.invalid" },
      ),
    );
    expect(await f.claim()).toBeNull();
  },
);
test("lease, stable key, stale failure, retry cutoff", async () => {
  const f = await fixture(true, false);
  await f.start();
  const first = (await f.claim())!;
  expect(await f.claim()).toBeNull();
  vi.setSystemTime(now + 120000);
  const retry = (await f.claim())!;
  expect(retry.key).toBe(first.key);
  await f.t.mutation(internal.suggestionOptin.finish, {
    id: first._id,
    attempt: 1,
    permanent: true,
  });
  expect((await f.rows())[0].state).toBe("sending");
  vi.setSystemTime(now + DAY);
  expect(await f.claim()).toBeNull();
  expect((await f.rows())[0].state).toBe("reconcile");
});
test("failure alert survives tick and no reminder without successful initial", async () => {
  const f = await fixture(true, false);
  await f.start();
  const d = (await f.claim())!;
  await f.t.mutation(internal.suggestionOptin.finish, {
    id: d._id,
    attempt: d.attempts,
    permanent: true,
  });
  vi.setSystemTime(now + 8 * DAY);
  await f.tick();
  expect(await f.rows()).toHaveLength(1);
  expect(
    (await f.t.run((ctx) => ctx.db.get(f.matchId)))?.suggestionDeliveryAlertAt,
  ).toBe(now);
});
test("successful retry anchors clock at acceptance", async () => {
  const f = await fixture(true, false);
  await f.start();
  const d = (await f.claim())!;
  await f.t.mutation(internal.suggestionOptin.finish, {
    id: d._id,
    attempt: d.attempts,
  });
  vi.setSystemTime(now + 3600000);
  await f.send();
  vi.setSystemTime(now + 3 * DAY);
  await f.tick();
  expect(await f.rows()).toHaveLength(1);
  vi.setSystemTime(now + 3 * DAY + 3600000);
  await f.tick();
  expect(await f.rows()).toHaveLength(2);
});
test("auth, dark feature, no historical backfill", async () => {
  const f = await fixture();
  await expect(
    f.t.mutation(api.suggestionOptin.start, { matchId: f.matchId }),
  ).rejects.toThrow("Unauthorized");
  await f.tick();
  expect(await f.rows()).toEqual([]);
  vi.stubEnv("SUGGESTION_OPTIN_ENABLED", "false");
  await expect(f.start()).rejects.toThrow("not activated");
});
test("preactivation queue can never send after activation", async () => {
  const f = await fixture(true, false);
  await f.t.run(async (ctx) => {
    const a = await ctx.db.query("settings").first();
    await ctx.db.delete(a!._id);
  });
  await f.start();
  await f.t.run((ctx) =>
    ctx.db.insert("settings", {
      key: "suggestionOptinDeliveryActivatedAt",
      value: String(now + 1),
    }),
  );
  expect(await f.claim()).toBeNull();
});
test("private copy separates background from final consent", () => {
  const copy = emailCopy("invitation", "https://example.invalid/me");
  expect(copy.text).toContain("not acceptance");
  expect(copy.text).not.toMatch(/Private man|Private woman|Applicant #/);
});

test("HTML 429 preserves provider-wide Retry-After", async () => {
  const f = await fixture();
  await f.start();
  vi.stubEnv("SUGGESTION_OPTIN_DELIVERY", "approved-live");
  vi.stubEnv("SUGGESTION_OPTIN_RESEND_KEY", "synthetic-only");
  vi.stubEnv(
    "CONVEX_CLOUD_URL",
    "https://clever-meerkat-940.eu-west-1.convex.cloud",
  );
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response("<html>limited</html>", {
        status: 429,
        headers: { "retry-after": "900" },
      }),
    );
  try {
    await f.t.action(internal.suggestionOptin.drain, {});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(now + 120000);
    expect(await f.claim()).toBeNull();
    vi.setSystemTime(now + 900000);
    expect(await f.claim()).not.toBeNull();
  } finally {
    fetchMock.mockRestore();
  }
});
test("generic settings cannot rewrite activation", async () => {
  const f = await fixture();
  await expect(
    f.t.mutation(api.settings.set, {
      adminSecret: secret,
      key: "suggestionOptinDeliveryActivatedAt",
      value: "1",
    }),
  ).rejects.toThrow("immutable");
});
