/** Private resumable erasure. Exclusive fence spans inventory, execution and postchecks. */
import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { hash } from "fast-sha256";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import schema from "./schema";
import { permanentDeletionReleaseBlockers } from "./permanentDeletionReleaseGate";
import { relationshipTables, relationshipOperation } from "./deletionExecutorRelationships";
const technical = new Set(["deletionMaintenance", "deletionJobs", "deletionManifest", "deletionKeys"]);
const reviewed = new Set("outboundExecutions webhookReceipts privateDecisionNotes adminApplicantLabels adminNameChangeAudits profileContentCopyAudits registrationMergeAudits interestReopenAudits deliveryCancellationAudits registrationBirthdays profileRejectionNotices approvalWelcomeNotices photoUploads checkoutLinks receiptDeliveries suggestionOptins suggestionInvitations suggestionDeliveries registrations retiredDeliveryResults contactReleaseEmails femaleWorkflowDeliveries interestLookups eventInterestWithdrawals interests events eventAttendees eventRegistrations eventWaitlistEntries eventRegistrationEmails adminEmailChangeAudits adminPairRemovalAudits pairTestResetAudits matchmakerNotifications matches profileShares applicantLoginTokens applicantSessions interestFlows interestFlowEvents settings deletedApplicants outboundSendReservations".split(" "));
const owned = new Set([ "registrationBirthdays", "applicantLoginTokens", "applicantSessions", "adminApplicantLabels", "adminNameChangeAudits", "adminEmailChangeAudits", "interestLookups", "eventInterestWithdrawals", "photoUploads"]);
const tables = () => Object.keys(schema.tables).filter(t => !technical.has(t)).sort() as TableNames[];
const schemaDigest = () => digest(schema.tables);
const digest = (value: unknown) => Array.from(hash(new TextEncoder().encode(JSON.stringify(value)))).map(x => x.toString(16).padStart(2,"0")).join("");
const pageSize = 32;
function permitsClosedGateCleanup(job: Doc<"deletionJobs">, phase = job.phase) {
 return phase === "cleanup" && (job.cleanupTarget === "done" || (job.cleanupTarget === "cancelled" && !job.destructiveStarted && job.applied === 0));
}
async function key(ctx: MutationCtx, jobId: Id<"deletionJobs">, value: string, kind: "identity" | "photo" | "dependency") {
 if (!value) return;
 const normalized = value.toLowerCase();
 const existing = await ctx.db.query("deletionKeys").withIndex("by_jobId_and_value", q=>q.eq("jobId",jobId).eq("value",normalized)).unique();
 if (!existing) await ctx.db.insert("deletionKeys",{jobId,value:normalized,kind});
}
async function fence(ctx: MutationCtx, jobId: Id<"deletionJobs">) {
 const lock = await ctx.db.query("deletionMaintenance").withIndex("by_key",q=>q.eq("key","global")).unique();
 if (!lock || lock.activeJobId !== jobId) throw new Error("Exclusive deletion fence lost");
 return lock;
}
async function watermark(ctx: MutationCtx, person: Doc<"registrations">) {
 for (const [name,number] of [["publicApplicantNumberHighWaterMark",person.publicApplicantNumber],["applicantNumberHighWaterMark",person.applicantNumber]] as const) {
  if (number === undefined) continue;
  const hwm=await ctx.db.query("settings").withIndex("by_key",q=>q.eq("key",name)).unique();
  if (!Number.isSafeInteger(number)||number<1||!hwm||! /^[0-9]+$/.test(hwm.value)||!Number.isSafeInteger(Number(hwm.value))||Number(hwm.value)<number) throw new Error("Applicant number retirement watermark requires reconciliation");
 }
}
export async function beginJob(ctx: MutationCtx,args:{id:Id<"registrations">;confirmation:string}) {
 if (permanentDeletionReleaseBlockers().length) throw new Error("Deletion release blocked pending independent review");
 if (tables().some(t=>!reviewed.has(t))) throw new Error("Unreviewed schema table");
 const lock=await ctx.db.query("deletionMaintenance").withIndex("by_key",q=>q.eq("key","global")).unique();
 if(lock?.activeJobId !== undefined) throw new Error("Deletion maintenance already active");
 const person=await ctx.db.get(args.id);
 if(!person) throw new Error("Historical deletion requires verified provenance");
 if(args.confirmation!=="DELETE "+(person.publicApplicantNumber??"UNKNOWN")) throw new Error("Incorrect confirmation");
 if(person.securityRetiredAt!==undefined||person.mergedIntoRegistrationId||person.stripeSessionId) throw new Error("Provider/merged identity requires reconciliation");
 await watermark(ctx,person);
 const jobId=await ctx.db.insert("deletionJobs",{registrationId:args.id,applicantNumber:person.publicApplicantNumber,confirmation:args.confirmation,phase:"keys",tableIndex:0,cursor:null,keyCursor:null,scanned:0,applied:0,fingerprint:digest(person),schemaFingerprint:schemaDigest(),createdAt:Date.now()});
 if(lock) await ctx.db.patch(lock._id,{activeJobId:jobId}); else await ctx.db.insert("deletionMaintenance",{key:"global",activeJobId:jobId});
 await key(ctx,jobId,args.id,"identity"); await key(ctx,jobId,person.email.trim(),"identity");
 // Bound target-document fanout as well as population scans.
 if ((person.imageStorageIds?.length ?? 0) > 32) throw new Error("Photo fanout requires reconciliation");
 for(const photo of person.imageStorageIds??[]) await key(ctx,jobId,photo,"photo");
 await startRunner(ctx,{jobId});
 return jobId;
}
export const begin = internalMutation({args:{id:v.id("registrations"),confirmation:v.string()},handler:beginJob});
/** One bounded page per call. No caller-supplied cursor or manifest authority. */
export async function stepJob(ctx: MutationCtx,{jobId}:{jobId:Id<"deletionJobs">}) {
 const job=await ctx.db.get(jobId); if(!job) throw new Error("Unknown deletion job");
 if(["done","cancelled","blocked","ready"].includes(job.phase)) return job.phase;
 await fence(ctx,jobId);
 if(schemaDigest()!==job.schemaFingerprint||tables().some(t=>!reviewed.has(t))) throw new Error("Schema changed; fence retained");
 if(permanentDeletionReleaseBlockers().length && !permitsClosedGateCleanup(job)) throw new Error("Deletion release blocked; fence retained");
 if(job.phase==="keys") {
  const table=(["adminEmailChangeAudits","photoUploads"] as const)[job.tableIndex];
  const page=await ctx.db.query(table).withIndex("by_registrationId",q=>q.eq("registrationId",job.registrationId)).paginate({cursor:job.cursor,numItems:pageSize,maximumBytesRead:256000});
  for(const row of page.page) {
   if("oldEmail" in row) {await key(ctx,jobId,row.oldEmail.trim(),"identity");await key(ctx,jobId,row.newEmail.trim(),"identity");}
   if("storageId" in row) await key(ctx,jobId,row.storageId,"photo");
  }
  await ctx.db.patch(jobId,{tableIndex:page.isDone?job.tableIndex+1:job.tableIndex,cursor:page.isDone?null:page.continueCursor});
  if(page.isDone&&job.tableIndex===1) await ctx.db.patch(jobId,{phase:"dependencies",tableIndex:0,cursor:null});
  return "keys";
 }
 if(job.phase==="cleanup") {
  const rows=job.tableIndex===0?await ctx.db.query("deletionKeys").withIndex("by_jobId_and_value",q=>q.eq("jobId",jobId)).take(pageSize):await ctx.db.query("deletionManifest").withIndex("by_jobId",q=>q.eq("jobId",jobId)).take(pageSize);
  for(const row of rows) await ctx.db.delete(row._id);
  if(rows.length===0) {
   if(job.tableIndex===0) await ctx.db.patch(jobId,{tableIndex:1});
   else {const phase=job.cleanupTarget!;await ctx.db.patch(jobId,{phase,blocker:undefined,cursor:null,keyCursor:null});const lock=await fence(ctx,jobId);await ctx.db.patch(lock._id,{activeJobId:undefined});return phase;}
  } return "cleanup";
 }
 if(job.phase==="dependencies") {
  const table=([...relationshipTables] as TableNames[])[job.tableIndex];
  if(!table) {await ctx.db.patch(jobId,{phase:"scan",tableIndex:0,cursor:null});return "scan";}
  const page=await ctx.db.query(table).paginate({cursor:job.cursor,numItems:pageSize,maximumBytesRead:256000});
  for(const row of page.page) {
   const op=await relationshipOperation(ctx,job.registrationId,table,row,job.createdAt);
   if(op.blocker) {await ctx.db.patch(jobId,{phase:"blocked",blockedPhase:job.phase,blocker:op.blocker});return "blocked";}
   if(op.patch||op.remove) await key(ctx,jobId,row._id,"dependency");
  }
  await ctx.db.patch(jobId,{tableIndex:page.isDone?job.tableIndex+1:job.tableIndex,cursor:page.isDone?null:page.continueCursor});return "dependencies";
 }
 if(job.phase==="scan"||job.phase==="verify") {
  const table=tables()[job.tableIndex];
  if(!table) {
   if(job.phase==="scan") {await ctx.db.patch(jobId,{phase:"ready",cursor:null,keyCursor:null});return "ready";}
   if(await ctx.db.get(job.registrationId)) throw new Error("Postcheck profile remains");
   await ctx.db.insert("deletedApplicants",{registrationId:job.registrationId,applicantNumber:job.applicantNumber,feeStatus:"unknown",fingerprint:job.fingerprint,confirmation:job.confirmation});
   await ctx.db.patch(jobId,{phase:"cleanup",cleanupTarget:"done",tableIndex:0,cursor:null,keyCursor:null});
   return "cleanup";
  }
  // Cross-product permits unbounded aliases/photos without an unbounded array.
  const page=await ctx.db.query(table).paginate({cursor:job.cursor,numItems:pageSize,maximumBytesRead:256000});
  const keys=await ctx.db.query("deletionKeys").withIndex("by_jobId_and_value",q=>q.eq("jobId",jobId)).paginate({cursor:job.keyCursor,numItems:pageSize,maximumBytesRead:256000});
  let blocker: string|undefined;
  for(const row of page.page) {
   if(table==="outboundExecutions"&&"registrationIds" in row&&(!row.registrationIds?.length||row.registrationIds.includes(job.registrationId))) blocker="outboundExecutions: unresolved recipient/counterpart or unowned execution requires reconciliation";
   if(table==="outboundExecutions"&&!("registrationIds" in row)) blocker="outboundExecutions: legacy unowned execution requires reconciliation";
   // Legacy prepared copy actions may already hold bytes outside a transaction.
   // No new reservation ledger can retrospectively prove those actions drained.
   if(table==="profileContentCopyAudits"&&"state" in row&&row.state==="prepared") blocker="profileContentCopyAudits: prepared storage copy must be reconciled before erasure";
   const direct="registrationId" in row&&row.registrationId===job.registrationId;
   const authored=table==="privateDecisionNotes"&&"authorRegistrationId" in row&&row.authorRegistrationId===job.registrationId;
   const eligible=row._id===job.registrationId||(owned.has(table)&&direct)||authored;
   const relation=relationshipTables.has(table)?await relationshipOperation(ctx,job.registrationId,table,row,job.createdAt):undefined;
   if(relation?.blocker) blocker=relation.blocker;
   const planned=!!(relation?.patch||relation?.remove);
   const raw=JSON.stringify(row).toLowerCase();
   const residual=planned?JSON.stringify(Object.fromEntries(Object.entries({...row,...relation?.patch}).filter(([field])=>!["_id","fromRegistrationId","toRegistrationId","maleRegistrationId","femaleRegistrationId","ownerRegistrationId","recipientRegistrationId","interestId","matchId","canonicalInterestId","interestFlowId","actorRegistrationId","photoRequestedByRegistrationId"].includes(field)))).toLowerCase():raw;
   if(!eligible&&keys.page.some(k=>residual.includes(k.value))) blocker=table+": linked/shared identity or photo requires reconciliation";
   if(job.phase==="verify"&&planned) {const entry=await ctx.db.query("deletionManifest").withIndex("by_jobId_and_rowId",q=>q.eq("jobId",jobId).eq("rowId",row._id)).unique();if(!entry?.postFingerprint||entry.postFingerprint!==digest(row)) blocker="Postcheck relationship changed";}
   if(table==="registrations"&&row._id!==job.registrationId&&"interestSubmissionNumbers" in row&&job.applicantNumber!==undefined&&row.interestSubmissionNumbers?.includes(job.applicantNumber)) blocker="Numeric interest reference requires reconciliation";
   // Mixed relationships, provider/send/audit snapshots fail closed, never guessed.
   if(eligible&&job.phase==="verify") blocker="Postcheck owned row remains";
   if((eligible||planned)&&job.phase==="scan"&&job.keyCursor===null) {
 const prior=await ctx.db.query("deletionManifest").withIndex("by_jobId_and_rowId",q=>q.eq("jobId",jobId).eq("rowId",row._id)).unique();
 if(prior && prior.fingerprint!==digest(row)) throw new Error("Inventory changed; cancel and rebuild required");
 if(!prior) await ctx.db.insert("deletionManifest",{jobId,table,rowId:row._id,fingerprint:digest(row),...(relation?.patch?{operation:"relationship" as const}:{})});
 }
  }
  if(blocker) {await ctx.db.patch(jobId,{phase:"blocked",blockedPhase:job.phase,blocker});return "blocked";}
  if(!keys.isDone) {await ctx.db.patch(jobId,{keyCursor:keys.continueCursor});return job.phase;}
  await ctx.db.patch(jobId,{keyCursor:null,cursor:page.isDone?null:page.continueCursor,tableIndex:page.isDone?job.tableIndex+1:job.tableIndex,scanned:job.scanned+page.page.length,...(job.phase==="scan"?{fingerprint:digest([job.fingerprint,table,page.page])}:{})});
  return job.phase;
 }
 if(job.phase==="photos") {
  const page=await ctx.db.query("deletionKeys").withIndex("by_jobId_and_value",q=>q.eq("jobId",jobId)).paginate({cursor:job.cursor,numItems:pageSize,maximumBytesRead:256000});
  for(const k of page.page) if(k.kind==="photo") {
   const storageId=k.value as Id<"_storage">; // Only schema-validated storage IDs enter photo keys.
   if(await ctx.storage.getUrl(storageId)) await ctx.storage.delete(storageId);
   if(await ctx.storage.getUrl(storageId)) throw new Error("Storage postcheck failed; fence retained");
  }
  await ctx.db.patch(jobId,{cursor:page.isDone?null:page.continueCursor,...(page.isDone?{phase:"verify" as const,tableIndex:0,keyCursor:null}:{})});return "photos";
 }
 if(job.phase==="execute") {
  const page=await ctx.db.query("deletionManifest").withIndex("by_jobId",q=>q.eq("jobId",jobId)).paginate({cursor:job.cursor,numItems:pageSize,maximumBytesRead:256000});
  for(const entry of page.page) {
   const id=ctx.db.normalizeId(entry.table as TableNames,entry.rowId);if(!id) throw new Error("Invalid manifest id");
   const row=await ctx.db.get(id);if(!row||digest(row)!==entry.fingerprint) throw new Error("Manifest changed; fence retained");
   if(entry.operation==="relationship") {
    const op=await relationshipOperation(ctx,job.registrationId,entry.table,row,job.createdAt);
    if(op.blocker||!op.patch) throw new Error("Relationship plan changed; fence retained");
    await ctx.db.patch(id,op.patch);await ctx.db.patch(entry._id,{postFingerprint:digest(await ctx.db.get(id))});
   } else await ctx.db.delete(id);
  }
  await ctx.db.patch(jobId,{cursor:page.isDone?null:page.continueCursor,applied:job.applied+page.page.length,...(page.isDone?{phase:"photos" as const}:{})});return "execute";
 }
 throw new Error("Unknown executor phase");
}
export const step = internalMutation({args:{jobId:v.id("deletionJobs")},handler:stepJob});
export async function executeJob(ctx: MutationCtx,args:{jobId:Id<"deletionJobs">;fingerprint:string}) {
 const job=await ctx.db.get(args.jobId);if(!job||job.phase!=="ready"||job.fingerprint!==args.fingerprint) throw new Error("Manifest not ready or fingerprint mismatch");
 await fence(ctx,job._id);
 if(schemaDigest()!==job.schemaFingerprint||tables().some(t=>!reviewed.has(t))) throw new Error("Schema changed; fence retained");
 if(permanentDeletionReleaseBlockers().length) throw new Error("Deletion release blocked");
 const person=await ctx.db.get(job.registrationId);if(!person) throw new Error("Profile missing");await watermark(ctx,person);
 await ctx.db.patch(job._id,{phase:"execute",destructiveStarted:true,cursor:null});await startRunner(ctx,{jobId:job._id});return null;
}
export const execute = internalMutation({args:{jobId:v.id("deletionJobs"),fingerprint:v.string()},handler:executeJob});
export async function cancelJob(ctx: MutationCtx,{jobId}:{jobId:Id<"deletionJobs">}) {
 const job=await ctx.db.get(jobId);if(!job||!["keys","dependencies","scan","ready","blocked"].includes(job.phase)||job.applied!==0||job.destructiveStarted) throw new Error("Execution cannot be cancelled; resume under fence");
 await fence(ctx,jobId);await ctx.db.patch(jobId,{phase:"cleanup",cleanupTarget:"cancelled",tableIndex:0,cursor:null,keyCursor:null,runnerState:"paused"});await startRunner(ctx,{jobId});return null;
}
export const cancel = internalMutation({args:{jobId:v.id("deletionJobs")},handler:cancelJob});

// A tick owns exactly one epoch. Chaining scheduling in the same transaction as
// its checkpoint makes lost responses/restarts harmless. No lease ever unlocks.
const tickRef=makeFunctionReference<"mutation",{jobId:Id<"deletionJobs">;epoch:number},null>("deletionExecutor:tick");
const pageRef=makeFunctionReference<"mutation",{jobId:Id<"deletionJobs">},string>("deletionExecutor:step");
export async function startRunner(ctx:MutationCtx,{jobId}:{jobId:Id<"deletionJobs">}) {
 const job=await ctx.db.get(jobId);if(!job)throw new Error("Unknown deletion job");
 await fence(ctx,jobId);
 if(job.phase==="blocked"||job.runnerState==="blocked")throw new Error("Evidence blocked; use reconciliation");
 if(["done","cancelled","ready"].includes(job.phase))throw new Error("Job is not runnable");
 const epoch=(job.runnerEpoch??0)+1;
 await ctx.db.patch(jobId,{runnerEpoch:epoch,runnerState:"running",runnerSteps:0,runnerDeadlineAt:Date.now()+30*60*1000,runnerNextAt:Date.now()+100,retryCount:0,runnerError:undefined});
 await ctx.scheduler.runAfter(100,tickRef,{jobId,epoch});return null;
}
export async function pauseRunner(ctx:MutationCtx,{jobId}:{jobId:Id<"deletionJobs">}) {
 const job=await ctx.db.get(jobId);if(!job)throw new Error("Unknown deletion job");await fence(ctx,jobId);
 await ctx.db.patch(jobId,{runnerEpoch:(job.runnerEpoch??0)+1,runnerState:job.runnerState==="blocked"?"blocked":"paused",runnerNextAt:undefined});return null;
}
export async function reconcileJob(ctx:MutationCtx,{jobId}:{jobId:Id<"deletionJobs">}) {
 const job=await ctx.db.get(jobId);if(!job)throw new Error("Unknown deletion job");await fence(ctx,jobId);
 if(job.phase!=="blocked"&&job.runnerState!=="blocked")throw new Error("Job is not evidence blocked");
 if(schemaDigest()!==job.schemaFingerprint||tables().some(t=>!reviewed.has(t)))throw new Error("Schema changed; compatible reviewed code required");
 const phase=job.phase==="blocked"?job.blockedPhase:job.phase;
 if(permanentDeletionReleaseBlockers().length && !permitsClosedGateCleanup(job,phase))throw new Error("Deletion release blocked");
 if(!phase||!["keys","dependencies","scan","execute","photos","verify","cleanup"].includes(phase))throw new Error("No authenticated recovery checkpoint");
 // Never invent a fresh execution cursor or accept a replacement fingerprint.
 // Verification repeats all photos and all tables, rather than skipping a failed page.
 await ctx.db.patch(jobId,{phase:phase as Doc<"deletionJobs">["phase"],runnerState:"paused",blocker:undefined,blockedPhase:undefined,...(phase==="verify"?{phase:"photos",cursor:null,keyCursor:null,tableIndex:0}:{})});
 return startRunner(ctx,{jobId});
}
export const tick=internalMutation({args:{jobId:v.id("deletionJobs"),epoch:v.number()},handler:async(ctx,{jobId,epoch})=>{
 const job=await ctx.db.get(jobId);
 if(!job||job.runnerEpoch!==epoch||job.runnerState!=="running")return null;
 const lock=await ctx.db.query("deletionMaintenance").withIndex("by_key",q=>q.eq("key","global")).unique();
 if(lock?.activeJobId!==jobId) {
  // Never alter a foreign fence. Surface the stopped chain instead of advertising progress.
  await ctx.db.patch(jobId,{runnerEpoch:epoch+1,runnerState:"blocked",runnerError:"Exclusive ownership lost; reconciliation required",runnerNextAt:undefined});
  return null;
 }
 if(["done","cancelled","ready","blocked"].includes(job.phase)){
  await ctx.db.patch(jobId,{runnerState:job.phase==="blocked"?"blocked":"idle",runnerNextAt:undefined});return null;
 }
 if((job.runnerSteps??0)>=10000||Date.now()>=(job.runnerDeadlineAt??0)){
  if(!job.destructiveStarted&&job.applied===0&&job.phase!=="cleanup") {await cancelJob(ctx,{jobId});return null;}
  await ctx.db.patch(jobId,{runnerState:"paused",runnerError:"Run budget exhausted; fence retained",runnerNextAt:undefined});return null;
 }
 try {
  // Nested mutation is a savepoint: a thrown page rolls back ALL page writes,
  // while this transaction can durably record failure/backoff safely.
  await ctx.runMutation(pageRef,{jobId});
 } catch(error) {
  const message=error instanceof Error?error.message:String(error);
  const transient=/^(?:.*: )?(?:Read\/write conflict|Optimistic concurrency|Service temporarily unavailable|Transient storage failure)/.test(message);
  const retries=(job.retryCount??0)+1;
  const retry=transient&&retries<=3;
  const delay=1000*2**Math.min(retries,3);
  await ctx.db.patch(jobId,{runnerEpoch:epoch+1,runnerState:retry?"running":transient?"paused":"blocked",runnerError:transient?"Transient backend failure":"Safety check failed; reconciliation required",retryCount:retries,runnerSteps:(job.runnerSteps??0)+1,runnerNextAt:retry?Date.now()+delay:undefined});
  if(retry)await ctx.scheduler.runAfter(delay,tickRef,{jobId,epoch:epoch+1});return null;
 }
 const next=await ctx.db.get(jobId);if(!next)return null;
 const stopped=["ready","blocked","done","cancelled"].includes(next.phase);
 // Consume epoch even on successful pages so duplicate deliveries cannot advance twice.
 const nextEpoch=epoch+1;
 await ctx.db.patch(jobId,{runnerEpoch:nextEpoch,runnerSteps:(job.runnerSteps??0)+1,runnerState:stopped?(next.phase==="blocked"?"blocked":"idle"):"running",runnerNextAt:stopped?undefined:Date.now()+100,runnerError:undefined,retryCount:0});
 if(!stopped)await ctx.scheduler.runAfter(100,tickRef,{jobId,epoch:nextEpoch});return null;
}});
