import assert from 'node:assert/strict';
export async function snapshot(cfg){
 const response=await fetch(cfg.url+'/api/run_test_function',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({adminKey:cfg.adminKey,args:{},bundle:{path:'testQuery.js',source:`import { query } from "convex:/_system/repl/wrappers.js"; export default query({handler:async(ctx)=>{const result={};for(const table of ['contactReleaseEmails','eventInterestWithdrawals','eventRegistrations','femaleWorkflowDeliveries','interestFlowEvents','interestFlows','interests','matches','profileShares','registrations'])result[table]=await ctx.db.query(table).collect();return result;}});`},format:'json'})});
 assert.equal(response.status,200);const data=await response.json();assert.equal(data.status,'success');return data.value;
}
