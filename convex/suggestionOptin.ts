import { providerPayloadHash } from "./providerPayloadHash";
import { v } from "convex/values";
import {
  mutation,
  internalMutation,
  internalAction,
  type MutationCtx,
} from "./guardedServer";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./adminAuthorization";
import { assertParticipantsAvailable } from "./contactGate";
import { presentMatch } from "./matchmakerMatching";
import { isSecurityRetired } from "./registrationSecurity";
const DAY = 86400000;
// New workflow is dark by default. No existing drafts are scanned or backfilled.
function enabled() {
  return process.env.SUGGESTION_OPTIN_ENABLED === "true";
}
const ACTIVATION = "suggestionOptinDeliveryActivatedAt";
async function activation(ctx: MutationCtx) {
  const row = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", ACTIVATION))
    .unique();
  const at = Number(row?.value);
  return Number.isSafeInteger(at) && at > 0 && at <= Date.now() ? at : null;
}
export const activate = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (process.env.SUGGESTION_OPTIN_DELIVERY !== "approved-live")
      throw new Error("Delivery approval required");
    if (!(await activation(ctx)))
      await ctx.db.insert("settings", {
        key: ACTIVATION,
        value: String(Date.now()),
      });
  },
});
async function pair(ctx: MutationCtx, s: Doc<"suggestionOptins">) {
  const m = await ctx.db.get(s.matchId);
  if (
    !m ||
    m.interestId ||
    m.interestType !== "admin_suggested" ||
    m.testResetAt !== undefined ||
    m.matchmakerWithdrawnAt !== undefined ||
    ["closed", "declined", "paused", "contact_shared"].includes(m.status) ||
    m.adminReleasedAt !== undefined ||
    m.contactGate === "contacts_released"
  )
    return null;
  try {
    const { male, female } = await assertParticipantsAvailable(
      ctx,
      m.maleRegistrationId,
      m.femaleRegistrationId,
      m._id,
    );
    for (const p of [male, female])
      if (
        isSecurityRetired(p) ||
        p.profileCompletionStatus !== "completed" ||
        (p.searchStatus ?? "active") !== "active" ||
        (p.lastRestoredArchivedAt !== undefined &&
          m.createdAt <= p.lastRestoredArchivedAt)
      )
        return null;
    for (const [from, to] of [
      [male._id, female._id],
      [female._id, male._id],
    ]) {
      const interests = await ctx.db
        .query("interests")
        .withIndex("by_fromRegistrationId_and_toRegistrationId", (q) =>
          q.eq("fromRegistrationId", from).eq("toRegistrationId", to),
        )
        .take(1001);
      if (
        interests.length > 1000 ||
        interests.some(
          (i) =>
            !i.testReset &&
            !["closed", "declined", "withdrawn"].includes(i.status),
        )
      )
        return null;
    }
    return [male, female];
  } catch {
    return null;
  }
}
async function queue(
  ctx: MutationCtx,
  s: Doc<"suggestionOptins">,
  p: Doc<"registrations">,
  kind: Doc<"suggestionDeliveries">["kind"],
) {
  const key = s._id + ":" + p._id + ":" + kind;
  if (
    await ctx.db
      .query("suggestionDeliveries")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique()
  )
    return;
  const at = await activation(ctx);
  await ctx.db.insert("suggestionDeliveries", {
    ...(at !== null && s.createdAt > at ? { activationAt: at } : {}),
    suggestionId: s._id,
    recipientId: p._id,
    key,
    kind,
    email: p.email,
    state: p.matchingEmailSuppressed ? "cancelled" : "pending",
    attempts: 0,
    nextAt: Date.now(),
  });
}
async function cancel(ctx: MutationCtx, s: Doc<"suggestionOptins">) {
  await ctx.db.patch(s._id, { state: "cancelled" });
  if (await ctx.db.get(s.matchId))
    await ctx.db.patch(s.matchId, { suggestionOptinAlertAt: undefined });
}
async function reconcile(ctx: MutationCtx, s: Doc<"suggestionOptins">) {
  if (s.state !== "waiting" || !enabled()) return;
  const people = await pair(ctx, s);
  if (
    !people ||
    people.some(
      (p) =>
        p.backgroundMatchmakingOptIn !== true &&
        (p.backgroundMatchmakingConsentUpdatedAt ?? 0) > s.createdAt,
    )
  ) {
    await cancel(ctx, s);
    return;
  }
  if (people.every((p) => p.backgroundMatchmakingOptIn === true)) {
    await presentMatch(ctx, { matchId: s.matchId, emailReady: false }); // this outbox owns review delivery, not the legacy sender
    await ctx.db.patch(s._id, { state: "advanced" });
    await ctx.db.patch(s.matchId, { suggestionOptinAlertAt: undefined });
    for (const p of people) await queue(ctx, s, p, "review");
    return;
  }
  const invites = await ctx.db
    .query("suggestionInvitations")
    .withIndex("by_suggestionId", (q) => q.eq("suggestionId", s._id))
    .take(3);
  let alert = false;
  for (const i of invites) {
    const p = people.find((p) => p._id === i.recipientId)!;
    if (p.backgroundMatchmakingOptIn || i.initialSentAt === undefined) continue;
    if (
      Date.now() >= i.initialSentAt + 3 * DAY &&
      i.reminderSentAt === undefined
    )
      await queue(ctx, s, p, "reminder");
    if (Date.now() >= i.initialSentAt + 7 * DAY) {
      alert = true;
      if (i.escalatedAt === undefined)
        await ctx.db.patch(i._id, { escalatedAt: Date.now() });
    }
  }
  await ctx.db.patch(s.matchId, {
    suggestionOptinAlertAt: alert
      ? ((await ctx.db.get(s.matchId))?.suggestionOptinAlertAt ?? Date.now())
      : undefined,
  });
}
export async function reconcileForPerson(
  ctx: MutationCtx,
  id: Id<"registrations">,
  withdrawn: boolean,
) {
  const rows = [
    ...(await ctx.db
      .query("matches")
      .withIndex("by_maleRegistrationId", (q) => q.eq("maleRegistrationId", id))
      .take(1001)),
    ...(await ctx.db
      .query("matches")
      .withIndex("by_femaleRegistrationId", (q) =>
        q.eq("femaleRegistrationId", id),
      )
      .take(1001)),
  ];
  // Consent withdrawal must never roll back due to history size. Send-time checks fence all rows.
  for (const m of rows) {
    const s = await ctx.db
      .query("suggestionOptins")
      .withIndex("by_matchId", (q) => q.eq("matchId", m._id))
      .unique();
    if (!s || s.state === "cancelled") continue;
    if (withdrawn) await cancel(ctx, s);
    else await reconcile(ctx, s);
  }
}
export const start = mutation({
  args: { adminSecret: v.optional(v.string()), matchId: v.id("matches") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    if (!enabled()) throw new Error("Suggestion invitations are not activated");
    const existing = await ctx.db
      .query("suggestionOptins")
      .withIndex("by_matchId", (q) => q.eq("matchId", args.matchId))
      .unique();
    if (existing) return existing._id;
    const m = await ctx.db.get(args.matchId);
    if (!m || m.matchmakerPresentedAt !== undefined)
      throw new Error("Private draft required");
    const id = await ctx.db.insert("suggestionOptins", {
      matchId: args.matchId,
      state: "waiting",
      createdAt: Date.now(),
    });
    const s = (await ctx.db.get(id))!;
    const people = await pair(ctx, s);
    if (!people) throw new Error("Applicants are not eligible");
    await ctx.db.patch(m._id, { suggestionOptinStartedAt: Date.now() });
    for (const p of people)
      if (p.backgroundMatchmakingOptIn !== true) {
        await ctx.db.insert("suggestionInvitations", {
          suggestionId: id,
          recipientId: p._id,
          email: p.email,
        });
        await queue(ctx, s, p, "invitation");
      }
    await reconcile(ctx, s);
    return id;
  },
});
// Bounded, cursor-based scan prevents starvation; only explicitly started suggestions.
export const tick = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("suggestionOptins")
      .withIndex("by_state", (q) => q.eq("state", "waiting"))
      .paginate({ numItems: 25, cursor: args.cursor ?? null });
    for (const s of page.page) await reconcile(ctx, s);
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.suggestionOptin.tick, {
        cursor: page.continueCursor,
      });
  },
});
export const claim = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!enabled()) return null;
    const now = Date.now();
    const cooldown = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", "suggestionOptinCooldownUntil"))
      .unique();
    if (Number(cooldown?.value) > now) return null;
    const row =
      (await ctx.db
        .query("suggestionDeliveries")
        .withIndex("by_state_and_nextAt", (q) =>
          q.eq("state", "sending").lte("nextAt", now),
        )
        .first()) ??
      (await ctx.db
        .query("suggestionDeliveries")
        .withIndex("by_state_and_nextAt", (q) =>
          q.eq("state", "pending").lte("nextAt", now),
        )
        .first());
    if (!row) return null;
    const s = await ctx.db.get(row.suggestionId);
    const people = s && s.state !== "cancelled" ? await pair(ctx, s) : null;
    const p = people?.find((p) => p._id === row.recipientId);
    const revoked = people?.some(
      (p) =>
        p.backgroundMatchmakingOptIn !== true &&
        (p.backgroundMatchmakingConsentUpdatedAt ?? 0) > s!.createdAt,
    );
    const valid =
      !revoked &&
      p &&
      !p.matchingEmailSuppressed &&
      p.email === row.email &&
      (row.kind === "review"
        ? s?.state === "advanced" &&
          people!.every((p) => p.backgroundMatchmakingOptIn === true)
        : s?.state === "waiting" && p.backgroundMatchmakingOptIn !== true);
    const at = await activation(ctx);
    if (at === null || row.activationAt !== at) {
      await ctx.db.patch(row._id, { state: "cancelled" });
      return null;
    }
    if (!valid) {
      await ctx.db.patch(row._id, {
        state: row.firstAttemptAt === undefined ? "cancelled" : "reconcile",
      });
      return null;
    }
    if (
      row.attempts >= 6 ||
      (row.firstAttemptAt !== undefined &&
        now - row.firstAttemptAt >= 23 * 3600000)
    ) {
      await ctx.db.patch(row._id, { state: "reconcile" });
      await ctx.db.patch(s!.matchId, { suggestionDeliveryAlertAt: now });
      return null;
    }
    await ctx.db.patch(row._id, {
      state: "sending",
      attempts: row.attempts + 1,
      firstAttemptAt: row.firstAttemptAt ?? now,
      nextAt: now + 120000,
    });
    return { ...row, attempts: row.attempts + 1 };
  },
});
export const finish = internalMutation({
  args: {
    id: v.id("suggestionDeliveries"),
    attempt: v.number(),
    providerId: v.optional(v.string()),
    permanent: v.optional(v.boolean()),
    retryAfterMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (args.retryAfterMs !== undefined) {
      const key = "suggestionOptinCooldownUntil";
      const row = await ctx.db
        .query("settings")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      const value = String(
        Math.max(
          Number(row?.value ?? 0),
          Date.now() + Math.max(60000, args.retryAfterMs),
        ),
      );
      if (row) await ctx.db.patch(row._id, { value });
      else await ctx.db.insert("settings", { key, value });
    }
    const d = await ctx.db.get(args.id);
    if (!d || d.state === "sent" || args.attempt !== d.attempts) return;
    if (args.providerId) {
      await ctx.db.patch(d._id, { state: "sent", providerId: args.providerId });
      if (d.kind !== "review") {
        const invites = await ctx.db
          .query("suggestionInvitations")
          .withIndex("by_suggestionId", (q) =>
            q.eq("suggestionId", d.suggestionId),
          )
          .take(3);
        const i = invites.find((i) => i.recipientId === d.recipientId);
        if (i)
          await ctx.db.patch(
            i._id,
            d.kind === "invitation"
              ? { initialSentAt: i.initialSentAt ?? Date.now() }
              : { reminderSentAt: Date.now() },
          );
      }
    } else {
      await ctx.db.patch(d._id, {
        state: args.permanent ? "reconcile" : "pending",
        nextAt: Date.now() + Math.max(60000, args.retryAfterMs ?? 120000),
      });
      if (args.permanent) {
        const s = await ctx.db.get(d.suggestionId);
        if (s)
          await ctx.db.patch(s.matchId, {
            suggestionDeliveryAlertAt: Date.now(),
          });
      }
    }
  },
});
export function emailCopy(
  kind: Doc<"suggestionDeliveries">["kind"],
  portal: string,
) {
  return {
    subject:
      kind === "review"
        ? "A matchmaker suggestion is ready for review"
        : kind === "reminder"
          ? "Reminder: a suggestion is waiting for your opt-in"
          : "A matchmaker has a suggestion for you",
    text:
      "Assalamu alaikum,\n\n" +
      (kind === "review"
        ? "A potential match is ready for your review. Sign in to review it and decide whether to proceed."
        : "Our matchmaking team has a potential suggestion for you. To see it, sign in and opt into background matchmaking. The suggestion will become available once both people have opted in and remain eligible.") +
      "\n\n" +
      portal +
      "\n\nOpting in is not acceptance of a match. Contact details remain private until both applicants explicitly approve this match and the team releases them. You can opt out or stop matching emails in your portal.",
  };
}
export const drain = internalAction({
  args: {},
  handler: async (ctx) => {
    // Deployment cannot activate production delivery. Preview uses no provider at all.
    if (
      !enabled() ||
      process.env.SUGGESTION_OPTIN_DELIVERY !== "approved-live" ||
      !process.env.SUGGESTION_OPTIN_RESEND_KEY ||
      process.env.CONVEX_CLOUD_URL !==
        "https://clever-meerkat-940.eu-west-1.convex.cloud"
    )
      return;
    const d: Doc<"suggestionDeliveries"> | null = await ctx.runMutation(
      internal.suggestionOptin.claim,
      {},
    );
    if (!d) return;
    try {
      const response = (await ctx.runMutation(internal.providerSendFence.reserveInternal, { payloadHash: providerPayloadHash({from: "1Plus1 Match <contact@1plus1match.com>", to: [d.email], ...emailCopy(d.kind, "https://www.1plus1match.com/me#matchmaker-matching")}), replaySafe: true, family: "suggestionOptin", key: d.key }), await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.SUGGESTION_OPTIN_RESEND_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": d.key,
        },
        body: JSON.stringify({
          from: "1Plus1 Match <contact@1plus1match.com>",
          to: [d.email],
          ...emailCopy(
            d.kind,
            "https://www.1plus1match.com/me#matchmaker-matching",
          ),
        }),
      }));
      const retry = response.headers.get("retry-after");
      const body = await response.json().catch(() => ({}));
      await ctx.runMutation(internal.suggestionOptin.finish, {
        id: d._id,
        attempt: d.attempts,
        ...(response.ok && typeof body.id === "string"
          ? { providerId: body.id }
          : {
              permanent:
                response.status >= 400 &&
                response.status < 500 &&
                response.status !== 429,
              retryAfterMs: retry
                ? Math.max(
                    60000,
                    Number(retry) * 1000 ||
                      Date.parse(retry) - Date.now() ||
                      60000,
                  )
                : 120000,
            }),
      });
    } catch {
      await ctx.runMutation(internal.suggestionOptin.finish, {
        id: d._id,
        attempt: d.attempts,
      });
    }
  },
});
