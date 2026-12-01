import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { query } from "./_generated/server";
import { requireAdmin } from "./adminAuthorization";
import schema from "./schema";
import type { TableNames } from "./_generated/dataModel";
import { hash } from "fast-sha256";

/** Read-only, population-independent preflight. A cursor is NOT deletion authority.
 * Each page is a different snapshot. Execution must still revalidate atomically
 * or use a reviewed write-fenced manifest protocol; never trust these receipts
 * as proof that a later page did not race an earlier one.
 */
export const inventoryPage = query({
 args: { adminSecret: v.string(), id: v.id("registrations"), table: v.string(), paginationOpts: paginationOptsValidator },
 handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  if (!Object.hasOwn(schema.tables, args.table)) throw new Error("Unknown inventory table");
  if (!Number.isInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 100) throw new Error("Inventory pages must contain 1–100 rows");
  const person = await ctx.db.get(args.id);
  if (!person) throw new Error("Historical inventory requires approved intentional-deletion provenance");
  // Alias fanout is per identity, not population. Refuse incomplete aliases.
  const audits = await ctx.db.query("adminEmailChangeAudits").withIndex("by_registrationId", q => q.eq("registrationId", args.id)).take(501);
  if (audits.length > 500) throw new Error("Alias inventory requires reconciliation");
  const aliases = [person.email, ...audits.flatMap(row => [row.oldEmail, row.newEmail])].map(x => x.trim().toLowerCase()).filter(Boolean);
  const page = await ctx.db.query(args.table as TableNames).paginate({ ...args.paginationOpts, maximumBytesRead: 512_000 });
  const references: string[] = [];
  for (const row of page.page) {
   if (row._id === args.id) continue;
   const raw = JSON.stringify(row).toLowerCase();
   if (raw.includes(args.id.toLowerCase()) || aliases.some(alias => raw.includes(alias)) || (person.imageStorageIds ?? []).some(photo => raw.includes(photo.toLowerCase())) || (args.table === "registrations" && "interestSubmissionNumbers" in row && person.publicApplicantNumber !== undefined && row.interestSubmissionNumbers?.includes(person.publicApplicantNumber))) references.push(row._id);
  }
  const fingerprint = Array.from(hash(new TextEncoder().encode(JSON.stringify({person, audits, table: args.table, cursor: args.paginationOpts.cursor, rows: page.page})))).map(x => x.toString(16).padStart(2,"0")).join("");
  return { table: args.table, scanned: page.page.length, references, fingerprint, isDone: page.isDone, continueCursor: page.continueCursor, executionAuthorized: false as const };
 },
});
export const tables = query({args: {adminSecret: v.string()}, handler: async (_ctx, args) => {
 requireAdmin(args.adminSecret);
 return Object.keys(schema.tables).sort();
}});
