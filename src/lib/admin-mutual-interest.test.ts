import { expect, test, vi } from "vitest";
import { scopedWorkbenchRecords } from "./workbench-event-filter";
import { workbenchMatchActions } from "./workbench-match-actions";
import type { Doc } from "../../convex/_generated/dataModel";
import { adminMutualInterests } from "./admin-mutual-interest";
import type { ConvexHttpClient } from "convex/browser";
const people = [{_id:"a"},{_id:"b"}];
const m = {_id:"m",interestId:"i",maleRegistrationId:"a",femaleRegistrationId:"b",status:"closed"};
const row = (reverse=false) => ({_id:reverse?"r":"i",fromRegistrationId:reverse?"b":"a",toRegistrationId:reverse?"a":"b",eventId:"e",event:{_id:"e",status:"completed"},fromRegistration:people[reverse?1:0],toRegistration:people[reverse?0:1],match:m,matchId:"m",status:"closed",createdAt:1,source:reverse?"whatsapp":"email"});
const page=(rows: unknown[])=>({page:rows,isDone:true,continueCursor:""});
test.each(["closed","paused"])("legacy timestamp-only %s history needs validated directed flow", async status=>{
 const query=vi.fn().mockResolvedValueOnce(page([row(),{...row(true),match:{...m,status}}])).mockResolvedValueOnce(page([{interestId:"i",fromRegistrationId:"a",toRegistrationId:"b",contactSharedAt:2}]));
 const result=await adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test");
 expect(result.map(i=>i.mutual?.state)).toEqual(["completed","completed"]);
 expect(query).toHaveBeenCalledTimes(2);
});
test("mismatched legacy flow never invents completion",async()=>{
 const query=vi.fn().mockResolvedValueOnce(page([row(),row(true)])).mockResolvedValueOnce(page([{interestId:"i",fromRegistrationId:"x",toRegistrationId:"b",contactSharedAt:2}]));
 const result = await adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test");
 expect(result.every(i=>i.mutual===null)).toBe(true);
 expect(result.every(i=>!i.legacyContactsReleased)).toBe(true);
});
test("aborted request does not start another page",async()=>{
 const controller=new AbortController();controller.abort();const query=vi.fn();
 await expect(adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test",controller.signal)).rejects.toThrow();expect(query).not.toHaveBeenCalled();
});
test("1006 duplicate interests serialize bounded two-direction evidence per row",async()=>{
 const rows=Array.from({length:1005},(_,n)=>({...row(),_id:String(n),status:"new",match:null,matchId:undefined}));rows.push({...row(true),status:"new",match:null,matchId:undefined});
 const query=vi.fn().mockResolvedValueOnce(page(rows)).mockResolvedValueOnce(page([]));
 const result=await adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test");
 expect(result.every(i=>i.mutual?.submissions.length===2)).toBe(true);expect(JSON.stringify(result).length).toBeLessThan(1000000);
});

test("complete cross-page aggregation hides alias actions but retains expression evidence",async()=>{
 const alias={...row(),canonicalInterestId:"r",status:"new",match:null,matchId:undefined};const canonical={...row(true),status:"new",match:null,matchId:undefined};
 const query=vi.fn().mockResolvedValueOnce({page:[alias],isDone:false,continueCursor:"next"}).mockResolvedValueOnce(page([canonical])).mockResolvedValueOnce(page([]));
 const result=await adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test");
 expect(result).toHaveLength(1);expect(result[0]._id).toBe("r");expect(result[0].expressionAudit).toHaveLength(1);expect(result[0].mutual?.submissions).toHaveLength(2);
});

test("before explicit share both independent directional rows remain actionable",async()=>{
 const rows=[row(),row(true)].map(r=>({...r,status:"new",match:null,matchId:undefined}));
 const query=vi.fn().mockResolvedValueOnce(page(rows)).mockResolvedValueOnce(page([]));
 const result=await adminMutualInterests({consistentQuery:query} as unknown as ConvexHttpClient,"test");
 expect(result.map(r=>r._id)).toEqual(["i","r"]);expect(result.every(r=>r.expressionAudit.length===0)).toBe(true);
});

for (const reverse of [false, true]) test.each(["contact_shared", "paused"])(`legacy disclosure keeps post-release actions, reverse=${reverse}, status=%s`, async status => {
 const linked = { ...m, status };
 const rows = [row(), row(true)].map(i => ({ ...i, match: linked, status: "converted_to_match" }));
 const directed = rows[reverse ? 1 : 0];
 const query = vi.fn().mockResolvedValueOnce(page(rows)).mockResolvedValueOnce(page([{ interestId: directed._id, fromRegistrationId: directed.fromRegistrationId, toRegistrationId: directed.toRegistrationId, contactSharedAt: 2 }]));
 const interests = await adminMutualInterests({ consistentQuery: query } as unknown as ConvexHttpClient, "test");
 const result = scopedWorkbenchRecords(interests, [{ ...linked, interest: rows[0] }], "all");
 expect(result.matches).toHaveLength(1);
 expect(workbenchMatchActions(result.matches[0] as unknown as Doc<"matches">)).toEqual(status === "paused" ? ["closed"] : ["paused", "closed"]);
});
