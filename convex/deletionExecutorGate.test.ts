import { test, expect } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import schema from "./schema";
import { modules } from "./test.setup";
test("real executor gate refuses even internal start before taking maintenance",async()=>{
 const t=convexTest(schema,modules);const id=await t.run(ctx=>ctx.db.insert("registrations",{name:"Synthetic",email:"gate@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"bachelor",job:"test",status:"pending",createdAt:1}));
 await expect(t.mutation(makeFunctionReference<"mutation">("deletionExecutor:begin"),{id,confirmation:"DELETE UNKNOWN"})).rejects.toThrow("release blocked");
 expect(await t.run(ctx=>ctx.db.query("deletionMaintenance").first())).toBeNull();expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
