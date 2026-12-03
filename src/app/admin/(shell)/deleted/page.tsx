"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAdminMutation, useAdminQuery, refreshAdminData } from "@/components/admin/hooks/use-admin-transport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Id } from "../../../../../convex/_generated/dataModel";

function Controller() {
 const params = useSearchParams();
 const router = useRouter();
 const profile = params.get("profile") as Id<"registrations"> | null;
 const jobId = params.get("job") as Id<"deletionJobs"> | null;
 const currentJob = useAdminQuery("permanentDeletion.currentJob", jobId ? "skip" : {});
 const [beginUncertain, setBeginUncertain] = useState(false);
 const preview = useAdminQuery("permanentDeletion.preview", profile && !jobId ? { id: profile } : "skip");
 const status = useAdminQuery("permanentDeletion.status", jobId ? { jobId } : "skip");
 const begin = useAdminMutation("permanentDeletion.begin");
 const resume = useAdminMutation("permanentDeletion.resume");
 const pause = useAdminMutation("permanentDeletion.pause");
 const retry = useAdminMutation("permanentDeletion.retry");
 const reconcile = useAdminMutation("permanentDeletion.reconcile");
 const execute = useAdminMutation("permanentDeletion.execute");
 const cancel = useAdminMutation("permanentDeletion.cancel");
 const [confirmation, setConfirmation] = useState("");
 const [busy, setBusy] = useState(false);
 const locked = useRef(false);
 const [error, setError] = useState<string | null>(null);
 async function run(action: () => Promise<unknown>) {
  if (locked.current) return;
  locked.current = true; setBusy(true); setError(null);
  try { await action(); setConfirmation(""); }
  catch { setError("The request could not be confirmed. Refresh status before trying again; do not start a second job. If the release gate is active, deletion remains blocked."); }
  finally { refreshAdminData(); locked.current = false; setBusy(false); }
 }
 const ready = status?.phase === "ready" && !!status.fingerprint;
 return <section aria-labelledby="deletion-status" style={{ display: "grid", gap: 16, margin: "32px 0" }}>
  <h2 id="deletion-status" className="text-xl font-semibold">Permanent deletion status</h2>
  <p>Permanent deletion cannot be undone. Archiving is reversible and does not erase a profile. External receipts and backups are not erased by this operation.</p>
  {error && <p role="alert">{error}</p>}
  {busy && <p role="status">Saving runner instruction…</p>}
  {!profile && !jobId && <p>Select Delete profile on an active or archived profile to review its safety preview. Any interrupted job is discovered here automatically; no browser history is needed.</p>}
  {!jobId && currentJob === undefined && <p role="status">Checking for an interrupted job…</p>}
  {!jobId && currentJob && <div><p>An unfinished deletion job is holding the application write pause. Recover it before starting another scan.</p><Button className="btn" onClick={() => { setConfirmation(""); router.replace("/admin/deleted?job=" + encodeURIComponent(currentJob.jobId)); }}>Recover interrupted job</Button></div>}
  {!jobId && beginUncertain && !currentJob && <p role="status">Checking whether the scan was saved. Starting another scan is disabled; refresh this page to review status again.</p>}
  {profile && !jobId && currentJob === null && !beginUncertain && (!preview ? <p role="status">Loading safety preview…</p> : <>
   <h3 className="font-semibold">Safety preview — Applicant #{preview.applicantNumber ?? "Unknown"}</h3>
   <p>{preview.photos} photos identified. Application fee status: {preview.feeStatus}. A complete bounded scan is required before final confirmation.</p>
   {!!preview.blockers.length && <div role="alert"><p className="font-semibold">Deletion blocked</p><ul className="list-disc pl-5">{preview.blockers.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
   <p>Starting the scan pauses application writes for everyone. The server processes bounded batches automatically, even after this tab closes, and waits for final confirmation before erasing. You can cancel only before the irreversible transition; cleanup must finish before writes resume. Automation does not guarantee a maximum outage duration.</p>
   <label htmlFor="begin-confirm" className="block">Type {preview.confirmation} to start the safety scan</label>
   <Input style={{ fontSize: 16 }} id="begin-confirm" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" disabled={busy || !!preview.blockers.length} />
   <Button className="btn" disabled={busy || !!preview.blockers.length || confirmation !== preview.confirmation} onClick={() => run(async () => { setBeginUncertain(true); const id = await begin({ id: profile, confirmation }); router.replace("/admin/deleted?job=" + encodeURIComponent(id)); })}>Start safety scan</Button>
  </>)}
  {jobId && (!status ? <p role="status">Loading saved deletion status…</p> : <>
   <p role="status">Saved phase: {status.phase}. Rows scanned: {status.scanned}. Operations applied: {status.applied}.</p>
   {status.blocker && <p role="alert">Deletion blocked: {status.blocker}</p>}
   {status.phase === "done" ? <p>Deletion completed and verified. See the register below.</p> : status.phase === "cancelled" ? <p>Scan cancelled and cleanup completed. The profile was not deleted.</p> : <p>Progress is saved on the server. Closing this tab does not stop a running job. Pausing, retrying, or reaching a run budget does not release the application-wide write pause. There is no guaranteed maximum outage duration.</p>}
   {!["done", "cancelled"].includes(status.phase) && <div className="grid gap-2" aria-label="Automatic runner status">
    <p role="status">Runner: {status.runnerState ?? "unknown"}. Batches in this run: {status.runnerSteps ?? 0}. Retries: {status.retryCount ?? 0}.</p>
    {status.runnerNextAt && <p>Next scheduled attempt: {new Date(status.runnerNextAt).toLocaleString()}.</p>}
    {status.runnerDeadlineAt && <p>Current run budget ends: {new Date(status.runnerDeadlineAt).toLocaleString()}. This is not a deadline for restoring writes.</p>}
    {status.runnerError && <p role="alert">Runner stopped: {status.runnerError}</p>}
    {status.runnerState === "paused" && <p>Resume continues the saved checkpoint. Retry requests another bounded attempt after a transient failure or exhausted budget; neither skips safety checks.</p>}
    {(status.runnerState === "blocked" || status.phase === "blocked") && <p>Evidence needs operator review. After the cause is resolved, reverify checks it again; it does not repair evidence or release maintenance. Missing evidence will block again.</p>}
    {status.phase === "cleanup" && <p>Cleanup is still holding the write pause. Wait for a verified terminal status before treating maintenance as finished.</p>}
    {!status.canCancel && status.phase !== "cleanup" && !ready && <p>Cancellation is unavailable for this saved state. After irreversible execution begins, previously applied operations cannot be undone.</p>}
   </div>}
   {ready && <>
    <h3 className="font-semibold">Final irreversible confirmation</h3>
    <p>The scan is ready. Confirm only this reviewed scan; any changed fingerprint is rejected by the server.</p>
    <label htmlFor="final-confirm" className="block">Type {status.confirmation} to permanently erase</label>
    <Input style={{ fontSize: 16 }} id="final-confirm" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" disabled={busy} />
    <Button className="btn" style={{ background: "var(--rose)", color: "white", whiteSpace: "normal", minHeight: 44 }} variant="destructive" disabled={busy || confirmation !== status.confirmation} onClick={() => run(() => execute({ jobId, fingerprint: status.fingerprint!, confirmation }))}>Confirm permanent deletion</Button>
   </>}
   <div className="flex flex-wrap gap-3">
    {status.runnerState === "running" && <Button className="btn" variant="outline" disabled={busy} onClick={() => run(() => pause({ jobId }))}>Pause runner</Button>}
    {status.runnerState === "paused" && !["ready", "done", "cancelled", "blocked"].includes(status.phase) && <>
     <Button className="btn" disabled={busy} onClick={() => run(() => resume({ jobId }))}>Resume runner</Button>
     <Button className="btn" variant="outline" disabled={busy} onClick={() => run(() => retry({ jobId }))}>Retry saved checkpoint</Button>
    </>}
    {status.canReconcile && <Button className="btn" variant="outline" disabled={busy} onClick={() => run(() => reconcile({ jobId }))}>Reverify evidence</Button>}
    {status.canCancel && <Button className="btn" variant="outline" disabled={busy} onClick={() => run(() => cancel({ jobId }))}>Cancel scan</Button>}
    <Button className="btn" variant="outline" disabled={busy} onClick={() => { setConfirmation(""); refreshAdminData(); }}>Refresh status</Button>
   </div>
  </>)}
 </section>;
}
type LedgerRow = { applicantNumber: number | null; feeStatus: string };
function Register() {
 const [cursor, setCursor] = useState<string | null>(null);
 const [generation, setGeneration] = useState(0);
 const [saved, setSaved] = useState<LedgerRow[]>([]);
 const [error, setError] = useState(false);
 const [page, setPage] = useState<{ page: LedgerRow[]; isDone: boolean; continueCursor: string }>();
 useEffect(() => {
  const controller = new AbortController();
  let active = true;
  setPage(undefined); setError(false);
  void fetch("/api/admin/bridge", { method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
   headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "query", name: "permanentDeletion.registerPage", args: { paginationOpts: { cursor, numItems: 100 } } })
  }).then(async response => { if (!response.ok) throw new Error("Register unavailable"); return response.json(); })
   .then(body => { if (active) setPage(body.result); })
   .catch(() => { if (active) setError(true); });
  return () => { active = false; controller.abort(); };
 }, [cursor, generation]);
 const rows = [...saved, ...(page?.page ?? [])];
 return <>
  {!rows.length && !page && !error && <p role="status">Loading register…</p>}
  {error && <p role="alert">The register could not be loaded. Restart the register to try again.</p>}
  {page && !rows.length && <p>No permanent deletions recorded.</p>}
  <ul aria-label="Completed deletion register">{rows.map((row, index) => <li key={index} className="py-3">Applicant #{row.applicantNumber ?? "Unknown"} — $10 fee: {row.feeStatus}</li>)}</ul>
  <div className="flex flex-wrap gap-3">
   {(!page?.isDone || !page) && <Button className="btn" disabled={!page || error} onClick={() => { if (!page) return; setSaved(rows); setPage(undefined); setCursor(page.continueCursor); }}>Load more</Button>}
   <Button className="btn" variant="outline" onClick={() => { setSaved([]); setPage(undefined); setCursor(null); setGeneration(n => n + 1); }}>Restart register</Button>
  </div>
 </>;
}
export default function DeletedApplicantsPage() {
 return <main className="max-w-3xl p-6" style={{ overflowWrap: "anywhere", fontSize: 16, display: "grid", gap: 16 }}>
  <h1 className="text-3xl font-semibold">Deleted applicants</h1>
  <Suspense fallback={<p role="status">Loading deletion controls…</p>}><Controller /></Suspense>
  <h2 className="text-xl font-semibold">Completed deletion register</h2>
  <p>The eight historical missing profiles are excluded: absence alone is not verified deletion.</p>
  <p>Original applicant number and verified $10 application fee status only. Unknown does not mean unpaid. Event payments do not establish the application fee.</p>
  <Register />
  <a href="/admin/profiles" style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>Back to profiles</a>
 </main>;
}
