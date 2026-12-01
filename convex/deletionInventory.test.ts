import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { expect, test } from "vitest";
import schema from "./schema";
import { modules } from "./test.setup";
const pageRef = makeFunctionReference<"query">("deletionInventory:inventoryPage");
process.env.ATTENDANCE_ADMIN_SECRET = "synthetic-inventory-admin";
const adminSecret = "synthetic-inventory-admin";
test("bounded pages enumerate 12,461 rows without treating a page as erasure authority", async () => {
 const t = convexTest(schema, modules);
 const id = await t.run(async ctx => {
  const id = await ctx.db.insert("registrations", {name:"Synthetic",email:"target@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"bachelor",job:"synthetic",status:"pending",createdAt:1});
  for (let n=0;n<12461;n++) await ctx.db.insert("settings", {key:"synthetic-"+n,value:n===12460?String(id):"unrelated"});
  return id;
 });
 let cursor: string | null = null;
 let scanned = 0;
 const references: string[] = [];
 for (let n=0;n<126;n++) {
  const page: {scanned:number;executionAuthorized:boolean;references:string[];isDone:boolean;continueCursor:string} = await t.query(pageRef,{adminSecret,id,table:"settings",paginationOpts:{numItems:100,cursor}});
  expect(page.scanned).toBeLessThanOrEqual(100);
  expect(page.executionAuthorized).toBe(false);
  scanned += page.scanned; references.push(...page.references);
  if(page.isDone) break;
  cursor=page.continueCursor;
 }
 expect(scanned).toBe(12461);
 expect(references).toHaveLength(1);
 await expect(t.query(pageRef,{adminSecret:"wrong",id,table:"settings",paginationOpts:{numItems:100,cursor:null}})).rejects.toThrow("Unauthorized");
 await expect(t.query(pageRef,{adminSecret,id,table:"settings",paginationOpts:{numItems:101,cursor:null}})).rejects.toThrow("1–100");
 await expect(t.query(pageRef,{adminSecret,id,table:"__proto__",paginationOpts:{numItems:100,cursor:null}})).rejects.toThrow("Unknown");
}, 30000);
