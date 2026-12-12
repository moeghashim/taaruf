"use client";
import { useStatusPoll } from "@/components/applicant/use-status-poll";
import { useFinalApprovalConfirmation, HeldConnection } from "@/components/applicant/final-approval-confirmation";
import { usePrivateDecisionPrompt } from "@/components/applicant/private-decision-prompt";
import type { ApplicantApprovalNote, ConnectionNotice } from "../../../convex/contactGate";
import { ACTIVE_MATCH_CONFLICT_MESSAGE } from "@/lib/applicant-match-conflict";
import { ContactGuidance } from "@/components/applicant/contact-guidance";
import { applicantLoginHref } from "@/lib/applicant-destination";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ProfileRequirements } from "./profile-requirements";
import { ReviewDecision } from "./review-decision";
import { ReviewNextSteps } from "./review-next-steps";
import { formatEducation } from "@/lib/education";
import { FactList } from "@/components/admin/primitives/fact-list";

type Review = { holdStatus?: "held" | "reopen_available" | null; canCloseCommitment?: boolean; connectionNotice?: ConnectionNotice | null; approvalNote?: ApplicantApprovalNote; mutualInterest?: boolean; paused?: boolean; interestId: string; state: string; role: string; ownDecision?: string; ownAction?: "review" | null; ownActionStage?: "initial" | "final" | null; reviewExpired?: boolean; canView?: boolean; canPause?: boolean };
type Profile = { requirementsVisible?: boolean; name?: string; label?: string; applicantNumber?: number; publicApplicantNumber?: number; age?: number; shareableBio?: string; education?: string; job?: string; ethnicity?: string; imageUrls?: string[]; email?: string; phone?: string; spouseRequirement1?: string; spouseRequirement2?: string; spouseRequirement3?: string };
type Access = { holdStatus?: "held" | "reopen_available" | null; canCloseCommitment?: boolean; connectionNotice?: ConnectionNotice | null; approvalNote?: ApplicantApprovalNote; paused?: boolean; canPause?: boolean; ownAction?: "review" | null; ownActionStage?: "initial" | "final" | null; ownDecision?: string; state: string; role: string; profile?: Profile; counterparty?: Profile };
// List status is not authorization: only the existing detail GET supplies contacts.
const contactsReady = (value: Access | null) => {
  const profile = value?.profile || value?.counterparty;
  return !value?.holdStatus && value?.state === "contacts_released" && !value.paused && !!(profile?.email?.trim() || profile?.phone?.trim());
};
const stateCopy: Record<string, string> = {
  in_review: "Check your decision and current connection status below. Contact details are not shared by your approval alone.",
  closed: "This connection is no longer available. No further response is needed.",
};
const stateLabels: Record<string, string> = {
  in_review: "Connection review", closed: "Connection closed",
};
const reviewExpired = (item: Review) => item.reviewExpired === true;
const needsBrotherReview = (item: Review) => item.role === "brother" && item.ownAction === "review" && !item.holdStatus && !item.paused && !item.reviewExpired && !["closed", "revoked", "expired"].includes(item.state);
const needsSisterConfirmation = (item: Review) => item.role === "sister" && item.ownAction === "review" && !item.holdStatus && !item.paused && !item.reviewExpired && !["closed", "revoked", "expired"].includes(item.state);
/** An embedded interestId selects a review, never authorizes it: detail GET remains authoritative. */
export function FemaleReviews({ inline = false, active = true, interestId, focusOnSelect = false }: { inline?: boolean; active?: boolean; interestId?: string; focusOnSelect?: boolean }) {
  const privateDecision = usePrivateDecisionPrompt();
  const [loginHref, setLoginHref] = useState("/login");
  const [rows, setRows] = useState<Review[]>([]);
  const [selected, setSelected] = useState<string | null>(interestId ?? null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const finalConfirmation = useFinalApprovalConfirmation(active ? selected : null);
  const [token, setToken] = useState<string | undefined>();
  const [access, setAccess] = useState<Access | null>(null);
  const [readyIds, setReadyIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const listRequest = useRef(0);
  const [accessVersion, setAccessVersion] = useState(0);
  const [listError, setListError] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [matchConflict, setMatchConflict] = useState(false);
  const loadedPages = useRef(1);
  const load = useCallback(async (next: string | null = null, signal?: AbortSignal, background = false) => {
    const requestId = ++listRequest.current;
    if (!background) { setLoading(true); setListError(""); setReadyIds([]); }
    try {
      let current = next;
      let payload: {page: Review[]; continueCursor: string; isDone: boolean};
      const refreshed: Review[] = [];
      const pageCount = background ? loadedPages.current : 1;
      for (let page = 0; page < pageCount; page++) {
        const response = await fetch("/api/applicant/female-review" + (current ? "?cursor=" + encodeURIComponent(current) : ""), { cache: "no-store", signal });
        payload = await response.json();
        if (!response.ok) throw new Error((payload as {error?: string}).error || "Unable to load reviews.");
        if (signal?.aborted || requestId !== listRequest.current) return false;
        refreshed.push(...payload.page);
        current = payload.continueCursor;
        if (payload.isDone) break;
      }
      payload = { ...payload!, page: refreshed };
      if (signal?.aborted || requestId !== listRequest.current) return false;
      const visible: Review[] = payload.page;
      setRows(previous => next ? [...previous, ...visible.filter(item => !previous.some(row => row.interestId === item.interestId))] : visible);
      if (!background) loadedPages.current = next ? loadedPages.current + 1 : 1;
      setListError(""); setCursor(payload.continueCursor); setDone(payload.isDone);
      return true;
    } catch (error) {
      if (!signal?.aborted && requestId === listRequest.current) {
        if (!background) setRows([]);
        setListError(error instanceof Error ? error.message : "Unable to load reviews.");
      }
      return false;
    }
    // The newest read owns completion even when it superseded a foreground load.
    finally { if (!signal?.aborted && requestId === listRequest.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const sync = () => {
      setLoginHref(applicantLoginHref(window.location.pathname + window.location.search));
      const params = new URLSearchParams(window.location.search);
      const nextSelected = interestId ?? params.get("femaleReview");
      if (selectedRef.current !== nextSelected) {
        // Invalidate in-flight reads synchronously before navigation can render.
        ++accessRequest.current;
        selectedRef.current = nextSelected;
        setAccess(null); setReviewLoading(false);
      }
      setSelected(nextSelected);
      setToken(inline ? undefined : params.get("reviewToken") || undefined);
      setError(""); setMessage(""); setMatchConflict(false);
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    void load();
    const refresh = () => { void load(null, undefined, true); setAccessVersion(value => value + 1); };
    window.addEventListener("focus", refresh);
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("popstate", sync); window.removeEventListener("hashchange", sync); document.removeEventListener("visibilitychange", visible); };
  }, [load, inline, interestId]);
  const row = rows.find(item => item.interestId === selected);
  // Clear private details while a focus/navigation read reauthorizes access.
  const accessSelection = useRef<string | null>(null);
  const accessRequest = useRef(0);
  useEffect(() => {
    const requestId = ++accessRequest.current;
    setAccess(null);
    accessSelection.current = selected;
    if (!selected) return;
    let stopped = false;
    setReviewLoading(true);
    const params = new URLSearchParams({ interestId: selected });
    if (token) params.set("reviewToken", token);
    void fetch("/api/applicant/female-review?" + params, { cache: "no-store" }).then(async response => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Review unavailable.");
      if (!stopped && requestId === accessRequest.current) { setAccess(payload); setError(""); }
    }).catch(error => { if (!stopped && requestId === accessRequest.current) { setAccess(null); setError(error.message); } }).finally(() => { if (!stopped && requestId === accessRequest.current) setReviewLoading(false); });
    return () => { stopped = true; };
  }, [selected, token, row?.role, row?.state, row?.ownAction, row?.ownActionStage, row?.paused, row?.holdStatus, accessVersion]);
  useStatusPoll(async signal => {
    if (!active || actionInFlight.current || loading || reviewLoading) return true;
    if (!selected) return Boolean(await load(null, signal, true));
    const requestId = ++accessRequest.current;
    const params = new URLSearchParams({ interestId: selected });
    if (token) params.set("reviewToken", token);
    try {
      const response = await fetch("/api/applicant/female-review?" + params, { cache: "no-store", signal });
      const payload = await response.json();
      if (signal.aborted || requestId !== accessRequest.current || selectedRef.current !== selected) return true;
      if (!response.ok) { setAccess(null); setError(payload.error || "Review unavailable. Refresh your portal."); return false; }
      setAccess(payload); setError("");
      setRows(previous => previous.map(item => item.interestId === selected ? { ...item, state: payload.state, holdStatus: payload.holdStatus, canCloseCommitment: payload.canCloseCommitment, paused: payload.paused, ownAction: payload.ownAction, ownActionStage: payload.ownActionStage, ownDecision: payload.ownDecision, approvalNote: payload.approvalNote, connectionNotice: payload.connectionNotice } : item));
      return true;
    } catch { if (!signal.aborted && requestId === accessRequest.current) { setAccess(null); setError("Unable to refresh current status. Refresh your portal."); } return false; }
  });
  useEffect(() => {
    if (loading || listError || selected) { setReadyIds([]); return; }
    const controller = new AbortController();
    // Serial reads bound load; notification state never retains contact values.
    void (async () => {
      const verified: string[] = [];
      for (const item of rows.filter(item => item.state === "contacts_released" && !item.holdStatus && !item.paused && !item.reviewExpired)) {
        try {
          const response = await fetch("/api/applicant/female-review?" + new URLSearchParams({ interestId: item.interestId }), { cache: "no-store", signal: controller.signal });
          if (!response.ok) continue;
          const payload: Access = await response.json();
          if (!controller.signal.aborted && contactsReady(payload)) verified.push(item.interestId);
        } catch { /* Fail closed. Refresh retries unavailable contact checks. */ }
      }
      if (!controller.signal.aborted) setReadyIds(verified);
    })();
    return () => controller.abort();
  }, [rows, loading, listError, selected, accessVersion]);
  const contactFocusKey = useRef<string | null>(null);
  useEffect(() => {
    const key = selected + window.location.hash;
    if (active && !interestId && contactsReady(access) && !reviewLoading && window.location.hash === "#contact-details" && contactFocusKey.current !== key) {
      contactFocusKey.current = key;
      document.getElementById("contact-details")?.focus();
    }
  }, [access, active, interestId, selected, reviewLoading]);
  const focusedSelection = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !selected || (interestId && !focusOnSelect)) { focusedSelection.current = null; return; }
    // Automatically embedded panels must not steal focus or scroll on page load.
    if ((interestId && !focusOnSelect) || !inline || (!access && !error) || reviewLoading || focusedSelection.current === selected) return;
    const panel = document.getElementById(interestId ? "inline-review-" + interestId : "inline-selected-review");
    if (panel) { panel.focus({ preventScroll: true }); panel.scrollIntoView({ block: "start" }); focusedSelection.current = selected; }
  }, [inline, active, selected, access, error, reviewLoading, interestId, focusOnSelect]);
  function returnToPortal() {
    // Leave the obsolete link, not the account. Never infer revocation from an
    // empty/partial list or a generic 409 (which can also wrap backend failures).
    const url = new URL(window.location.href);
    url.pathname = "/me";
    url.searchParams.delete("femaleReview");
    url.searchParams.delete("reviewToken");
    if (!inline) url.hash = "inbound-interests";
    if (!inline) { window.location.replace(url.pathname + url.search + url.hash); return; }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    window.dispatchEvent(new PopStateEvent("popstate"));
    void load();
  }
  const reviewHref = (id: string, contacts = false) => inline
    ? "/me?femaleReview=" + encodeURIComponent(id) + (rows.some(item => item.interestId === id && item.role === "sister" && !item.mutualInterest) ? "#outbound-interests" : "#inbound-interests")
    : "/dashboard?femaleReview=" + encodeURIComponent(id) + (contacts ? "#contact-details" : "");
  async function act(body: Record<string, unknown>) {
    if (actionInFlight.current) return;
    const confirmed = await finalConfirmation.request(body);
    if (!confirmed) return;
    const decision = await privateDecision.request(confirmed);
    if (!decision || actionInFlight.current) return;
    body = decision;
    actionInFlight.current = true;
    const actionSelection = selected;
    ++accessRequest.current;
    setBusy(true); setError(""); setMessage(""); setMatchConflict(false);
    try {
      const response = await fetch(["pause", "resume", "close_connection", "reopen_connection"].includes(String(body.action)) ? "/api/applicant/interests" : "/api/applicant/female-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(["pause", "resume", "close_connection", "reopen_connection"].includes(String(body.action)) ? { ...body, action: body.action === "pause" ? "pause_connection" : body.action === "resume" ? "resume_connection" : body.action } : body) });
      const payload = await response.json();
      // Availability is a business rule, not an authentication or load failure.
      // Preserve the authorized review and require an explicit retry.
      if (response.status === 409 && payload.error === ACTIVE_MATCH_CONFLICT_MESSAGE) {
        if (selectedRef.current === actionSelection) { setReviewLoading(false); setMatchConflict(true); }
        return;
      }
      if (!response.ok) throw new Error(payload.error || "Unable to record your decision.");
      window.dispatchEvent(new Event("applicant-interest-updated"));
      if (selectedRef.current !== actionSelection) { await load(); return; }
      setMessage(body.action === "pause" ? "Connection paused." : body.action === "resume" ? "Connection resumed. New contact disclosure still requires final admin approval." : body.action === "respond" && body.decision === "accept" ? "Initial acceptance recorded. Review the bio, then choose Approve or Decline. No final approval or contact sharing has occurred." : "Your decision is recorded. The current connection status is shown below.");
      setAccess(null);
      setAccessVersion(value => value + 1);
      privateDecision.completed();
      if (body.decision === "decline" || body.confirmed === false || body.approved === false) { setSelected(null); setToken(undefined); }
      await load();
    } catch (error) { if (selectedRef.current !== actionSelection) return; ++accessRequest.current; setReviewLoading(false); setAccess(null); setError(error instanceof Error ? error.message : "Unable to record your decision."); }
    finally { actionInFlight.current = false; setBusy(false); }
  }
  const canApprove = !access?.connectionNotice || access.connectionNotice === "unconfirmed";
  const held = access?.holdStatus || row?.holdStatus;
  const actionable = !held && access?.ownAction === "review" && !access.paused && !["closed", "revoked", "expired"].includes(access.state);
  // Explicit stages are required: never infer final approval from legacy responses.
  const brotherInitial = actionable && access?.role === "brother" && access.ownActionStage === "initial";
  const brotherFinal = actionable && access?.role === "brother" && access.ownActionStage === "final";
  const sisterFinal = actionable && access?.role === "sister" && access.ownActionStage === "final";
  const profile = held || ["closed", "revoked", "expired"].includes(access?.state ?? "") ? undefined : access?.profile || access?.counterparty;
  const invitations = rows.filter(needsBrotherReview);
  const confirmations = rows.filter(needsSisterConfirmation);
  const history = rows.filter(item => !needsBrotherReview(item) && !needsSisterConfirmation(item));
  return <section id={interestId ? "review-notifications-" + interestId : "review-notifications"} aria-label="Interest notifications" className="applicant-section" onClick={event => {
    if (!inline || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a");
    if (!link || !link.getAttribute("href")?.startsWith("/me")) return;
    event.preventDefault();
    window.history.pushState(null, "", link.href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }}>
    {privateDecision.dialog}
    {finalConfirmation.warning}
    {/* Inline mode uses the portal’s unified top ribbon; keep these banners for standalone reviews only. */}
    {!inline && !!readyIds.length && !selected && !loading && !listError && <section className="interest-invitation contacts-ready" aria-labelledby="contacts-ready-heading">
      <div className="interest-invitation-copy">
        <h2 id="contacts-ready-heading">Contacts are ready</h2>
        <p>The team has approved sharing contact details. Open your review to see the contact details available to you.</p>
      </div>
      <ul className="interest-invitation-actions">
        {readyIds.map((id, index) => <li key={id}>
          {readyIds.length > 1 && <span>Connection {index + 1}</span>}
          <a className="btn btn-primary" aria-label={readyIds.length > 1 ? "View contact details for connection " + (index + 1) : undefined} href={reviewHref(id, true)}>View contact details</a>
        </li>)}
      </ul>
    </section>}
    {!inline && !!invitations.length && !selected && !listError && <section className="interest-invitation" aria-labelledby="interest-invitation-heading">
      <div className="interest-invitation-copy">
        <h2 id="interest-invitation-heading">You Have Received An Interest</h2>
        <p>{invitations.length === 1 ? "This connection is awaiting your review." : "You have multiple profiles to review. Take a look and respond to each invitation."}</p>
        <p className="interest-invitation-privacy">Initial acceptance only unlocks the bio. Review it before giving your separate final approval. Contact details remain private.</p>
      </div>
      <ul className="interest-invitation-actions">
        {invitations.map((item, index) => <li key={item.interestId}>
          {invitations.length > 1 && <span>Invitation {index + 1}</span>}
          <a className="btn btn-primary" aria-label={invitations.length > 1 ? "Review profile for invitation " + (index + 1) : undefined} href={reviewHref(item.interestId)}>Review profile</a>
        </li>)}
      </ul>
    </section>}
    {!inline && !!confirmations.length && !selected && !listError && <section className="interest-invitation sister-confirmation" aria-labelledby="sister-confirmation-heading">
      <div className="interest-invitation-copy">
        <h2 id="sister-confirmation-heading">Your review is needed</h2>
        <p>This connection is awaiting your review.</p>
        <p className="interest-invitation-privacy">You can approve or decline after reviewing. Contact details stay private until final admin approval.</p>
      </div>
      <ul className="interest-invitation-actions">
        {confirmations.map((item, index) => <li key={item.interestId}>
          {confirmations.length > 1 && <span>Review {index + 1}</span>}
          <a className="btn btn-primary" aria-label={confirmations.length > 1 ? "Review profile and respond for review " + (index + 1) : undefined} href={reviewHref(item.interestId)}>Review profile and respond</a>
        </li>)}
      </ul>
    </section>}
    {!inline && !selected && !loading && !listError && history.filter(item => !readyIds.includes(item.interestId)).map((item, index) => <section key={item.interestId} className="interest-invitation" aria-label={"Connection update " + (index + 1)}>
      <div className="interest-invitation-copy">
        {!item.holdStatus && item.state !== "contacts_released" && <><h2>{reviewExpired(item) ? "Review invitation expired" : item.paused ? "Connection paused" : stateLabels[item.state] || "Profile review update"}</h2>
        <p>{reviewExpired(item) ? "Please contact the matchmaking team to request a new review invitation." : stateCopy[item.state]}</p></>}
        {item.holdStatus ? <HeldConnection status={item.holdStatus} busy={busy} onReopen={() => void act({action: "reopen_connection", interestId: item.interestId})} /> : <ReviewDecision decision={item.ownDecision} approvalNote={item.approvalNote} connectionNotice={item.connectionNotice} />}
      </div>
      {item.holdStatus && item.canCloseCommitment && <button type="button" className="btn" disabled={busy} onClick={() => void act({action: "close_connection", interestId: item.interestId})}>Close connection</button>}
      {!item.holdStatus && !reviewExpired(item) && !["closed", "revoked", "expired"].includes(item.state) && item.canView && <a className="btn btn-primary" aria-label={history.length > 1 ? "View review for connection " + (index + 1) : undefined} href={reviewHref(item.interestId)}>View review</a>}
    </section>)}
    {!inline && selected && <a className="btn" href="/me#applicant-interests">Back to applicant interests</a>}
    <div style={{ padding: inline ? 0 : 16, display: "grid", gap: 16 }}>
      {error && <p className="notice error" role="alert">{error} {selected && <button type="button" className="btn" disabled={busy} onClick={returnToPortal}>Return to portal</button>} <a href={loginHref}>Sign in</a> or <button type="button" className="btn" disabled={busy || reviewLoading} onClick={() => setAccessVersion(value => value + 1)}>Retry loading review</button>.</p>}
      {busy && <p role="status">Recording your decision…</p>}
      {message && <p className="notice success" role="status">{message}</p>}
      {listError && <p className="notice error" role="alert">{listError} <a href={loginHref}>Sign in</a> or <button type="button" className="btn" disabled={busy || loading} onClick={() => { void load(); setAccessVersion(value => value + 1); }}>Retry loading reviews</button>.</p>}
      {!rows.length && (!done || loading || selected) && (loading ? <p role="status">Loading reviews…</p> : <p>{done ? "No profile reviews right now." : "No available reviews in the history checked so far. Load more to continue checking."}</p>)}
      {rows.filter(item => item.interestId === selected).map(item => <div key={item.interestId}>
        {item.paused && <p>Paused</p>}
        {/* Closed reviews have no profile payload, but retain the viewer-owned receipt. */}
        {item.state === "closed" && !profile && <ReviewDecision decision={item.ownDecision} />}
        {/* The embedded profile already sits under its interest direction; standalone routes retain their review header. */}
        {!item.holdStatus && item.state !== "contacts_released" && (!inline || reviewExpired(item) || item.state !== "in_review") && <><h4>{reviewExpired(item) ? "Review invitation expired" : stateLabels[item.state] || "Profile review update"}</h4><p>{reviewExpired(item) ? "Please contact the matchmaking team to request a new review invitation." : item.ownAction === "review" ? "This connection is awaiting your review." : stateCopy[item.state]}</p></>}



      </div>)}
      {!interestId && !done && <button type="button" className="btn" disabled={busy || loading} onClick={() => void load(cursor)}>Load more reviews</button>}
      {selected && <section id={inline ? (interestId ? "inline-review-" + interestId : "inline-selected-review") : undefined} tabIndex={-1} aria-label="Selected profile review" className={inline ? "interest-detail-panel" : "selected-profile-review"}>
        {held && <HeldConnection status={held} busy={busy} onReopen={() => void act({action: "reopen_connection", interestId: selected})} />}
        {(row?.canCloseCommitment || access?.canCloseCommitment) && <button type="button" className="btn" disabled={busy} onClick={() => void act({action: "close_connection", interestId: selected})}>Close connection</button>}
        {!held && access?.canPause && <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: access.paused ? "resume" : "pause", interestId: selected })}>{access.paused ? "Resume" : "Pause"}</button>}
        {reviewLoading && !access && <p role="status">Loading profile…</p>}
        {profile && inline && <div className="inline-review-content" style={{ visibility: reviewLoading ? "hidden" : undefined }} aria-hidden={reviewLoading || undefined}>
          <div className="interest-detail-head"><div><h3>{profile.label || profile.name || "Applicant #" + (profile.publicApplicantNumber ?? profile.applicantNumber ?? "—")}</h3></div></div>
          <div className="profile-review-box">
            <h4>Profile details</h4>
            <FactList facts={[{ label: "Age", value: profile.age ?? "—" }, { label: "Education", value: formatEducation(profile.education) || "—" }, { label: "Job", value: profile.job || "—" }, { label: "Ethnicity", value: profile.ethnicity || "—" }]} />
          </div>
          <div className="profile-review-box">{profile.requirementsVisible && <ProfileRequirements profile={profile} />}</div>
          {!!profile.imageUrls?.length && <div className="profile-review-box">
            <h4>Photos</h4>
            <div className="photo-grid">{profile.imageUrls.map((url, index) => <div key={url} className="photo-card"><Image src={url} alt={"Profile photo " + (index + 1)} width={960} height={720} sizes="(max-width: 900px) 100vw, 1000px" unoptimized /></div>)}</div>
          </div>}
          {profile.shareableBio && <div className="bio-box"><h4>Bio</h4><p>{profile.shareableBio}</p></div>}
          {access && <ReviewDecision decision={access.ownDecision} approvalNote={access.approvalNote} connectionNotice={access.connectionNotice} />}
          {contactsReady(access) && <section id={interestId ? "contact-details-" + interestId : "contact-details"} tabIndex={-1} aria-label="Contact details" className="contact-box"><h4>Contact details</h4><ContactGuidance viewerGender={access?.role === "brother" ? "male" : access?.role === "sister" ? "female" : undefined} />{profile.email && <p>{profile.email}</p>}{profile.phone && <p>{profile.phone}</p>}</section>}
        </div>}
        {profile && !inline && <div style={{ visibility: reviewLoading ? "hidden" : undefined }} aria-hidden={reviewLoading || undefined}><h3>{profile.label || profile.name || "Applicant #" + (profile.publicApplicantNumber ?? profile.applicantNumber ?? "—")}</h3>
          <FactList facts={[{ label: "Age", value: profile.age ?? "—" }, { label: "Education", value: formatEducation(profile.education) || "—" }, { label: "Job", value: profile.job || "—" }, { label: "Ethnicity", value: profile.ethnicity || "—" }]} />
          {profile.shareableBio && <div className="bio-box"><h4>Bio</h4><p>{profile.shareableBio}</p></div>}
          {access && <ReviewDecision decision={access.ownDecision} approvalNote={access.approvalNote} connectionNotice={access.connectionNotice} />}
          {profile.requirementsVisible && <ProfileRequirements profile={profile} />}
          {!!profile.imageUrls?.length && <div className="profile-review-photos">{profile.imageUrls.map((url, index) => <Image key={url} src={url} alt={"Profile photo " + (index + 1)} width={960} height={720} sizes="(max-width: 700px) 100vw, 680px" unoptimized />)}</div>}
          {contactsReady(access) && <section id={interestId ? "contact-details-" + interestId : "contact-details"} tabIndex={-1} aria-label="Contact details" className="contact-box"><h4>Contact details</h4><ContactGuidance viewerGender={access?.role === "brother" ? "male" : access?.role === "sister" ? "female" : undefined} />{profile.email && <p>{profile.email}</p>}{profile.phone && <p>{profile.phone}</p>}</section>}
        </div>}
        {canApprove && (brotherInitial || brotherFinal || sisterFinal) && <ReviewNextSteps stage={brotherInitial ? "workflow-initial" : "final"} recipientGender={access?.role === "brother" ? "male" : "female"} />}
        {actionable && access?.role === "brother" && !brotherInitial && !brotherFinal && <p role="status">This review needs to be refreshed before you can respond. Return to your portal and refresh.</p>}
        {matchConflict && <p className="notice error" role="alert">{ACTIVE_MATCH_CONFLICT_MESSAGE}</p>}
        {sisterFinal && <div className="action-row">
          {canApprove && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ action: "confirm", interestId: selected, confirmed: true })}>Approve</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: "confirm", interestId: selected, confirmed: false })}>Decline</button>
        </div>}
        {brotherInitial && <>{canApprove && <p>Initial review: accept to unlock the bio. You will give your final decision separately.</p>}<div className="action-row">
          {canApprove && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ action: "respond", interestId: selected, decision: "accept", ...(token ? { reviewToken: token } : {}) })}>Accept</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: "respond", interestId: selected, decision: "decline", ...(token ? { reviewToken: token } : {}) })}>Decline</button>
        </div></>}
        {brotherFinal && <>{canApprove && <p>Final review: read the bio, then approve or decline this connection.</p>}<div className="action-row">
          {canApprove && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ action: "brother_final", interestId: selected, approved: true, ...(token ? { reviewToken: token } : {}) })}>Approve</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: "brother_final", interestId: selected, approved: false, ...(token ? { reviewToken: token } : {}) })}>Decline</button>
        </div></>}
      </section>}
    </div>
  </section>;
}
