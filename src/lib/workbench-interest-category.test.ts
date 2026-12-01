import {expect,test} from "vitest";
import {workbenchInterestCategory} from "./workbench-interest-category";
import {workbenchInterestLabel} from "./workbench-interest-label";
for(const status of ["new","queued","active","deferred","converted_to_match"])test("exclusive presentation category "+status,()=>{
 const row={status,workbenchReview:{label:"Admin check — Linked flow missing; explicit consent required",blockedByActiveMatch:true}};
 expect(workbenchInterestCategory(row)).toBe("blocked_by_active_match");
 expect(workbenchInterestLabel(row)).toContain("Blocked by active match | Review stage: Admin check — Linked flow missing");
 expect(row.status).toBe(status);
 row.workbenchReview.blockedByActiveMatch=false;expect(workbenchInterestCategory(row)).toBe(status);
});
for(const status of ["closed","declined","withdrawn"])test("terminal category "+status,()=>expect(workbenchInterestCategory({status,workbenchReview:{label:"Closed",blockedByActiveMatch:true}})).toBe(status));
test("legacy label is not authority",()=>expect(workbenchInterestCategory({status:"queued",workbenchReview:{label:"brother has another active match"}})).toBe("queued"));
