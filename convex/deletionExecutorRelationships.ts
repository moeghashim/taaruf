/** Bounded local neighborhoods; the separate dependency pass checks every row. */
import type { MutationCtx } from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { planRelationshipDeletion, type RelationshipInventory } from "./deletionRelationships";
export const relationshipTables = new Set(["interests","matches","interestFlows","profileShares","interestFlowEvents"]);
export async function relationshipOperation(ctx: MutationCtx, target: Id<"registrations">, table: string, row: { _id: string }, now: number) {
 const inventory: RelationshipInventory = {interests:[],matches:[],interestFlows:[],profileShares:[],interestFlowEvents:[]};
 const mutable = inventory as { [K in keyof RelationshipInventory]: Doc<K>[] };
 const add = async (table: "interests"|"matches"|"interestFlows", id: string | undefined) => {
  if (!id || mutable[table].some(r=>r._id===id)) return;
  const normalized=ctx.db.normalizeId(table,id); if(!normalized) return;
  const found=await ctx.db.get(normalized); if(found) (mutable[table] as Array<typeof found>).push(found);
 };
 (mutable[table as keyof RelationshipInventory] as unknown as Array<typeof row>).push(row);
 // At most three typed hops; no population query or collect. The planner
 // rejects outward/cross-pair links, so this never propagates erasure.
 for(let pass=0;pass<3;pass++) {
  for(const r of [...mutable.interests]) {await add("matches",r.matchId);await add("interests",r.canonicalInterestId);}
  for(const r of [...mutable.matches]) await add("interests",r.interestId);
  for(const r of [...mutable.interestFlows]) await add("interests",r.interestId);
  for(const r of [...mutable.profileShares]) {await add("interests",r.interestId);await add("matches",r.matchId);}
  for(const r of [...mutable.interestFlowEvents]) {await add("interests",r.interestId);await add("interestFlows",r.interestFlowId);}
  if(Object.values(mutable).reduce((sum,rows)=>sum+rows.length,0)>16) return {blocker:"Relationship neighborhood requires reconciliation"};
 }
 const plan=planRelationshipDeletion(target,inventory,now);
 if(plan.blockers.length) return {blocker:plan.blockers[0]};
 const patch=plan.patches.find(p=>p.id===row._id);
 return {patch:patch?.fields, remove:plan.deletes.some(p=>p.id===row._id)};
}
