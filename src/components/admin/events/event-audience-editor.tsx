"use client";

import { useId, useRef, useState } from "react";
import { useAdminQuery } from "@/components/admin/hooks/use-admin-transport";
import type { Id } from "../../../../convex/_generated/dataModel";

export type EventAudience = { visibility: "default" | "selected"; selectedApplicantIds: Id<"registrations">[] };
export type AudienceApplicant = { _id: Id<"registrations">; name: string; publicApplicantNumber?: number };
export const defaultAudience = (): EventAudience => ({ visibility: "default", selectedApplicantIds: [] });

export function matchesAudienceSearch(applicant: AudienceApplicant, search: string) {
  const query = search.trim().toLowerCase();
  return applicant.name.toLowerCase().includes(query) || applicant._id.toLowerCase().includes(query) ||
    (applicant.publicApplicantNumber !== undefined && String(applicant.publicApplicantNumber).includes(query.replace(/^#/, "")));
}

export function audiencePayload(audience: EventAudience): EventAudience {
  return { visibility: audience.visibility, selectedApplicantIds: audience.visibility === "selected" ? [...new Set(audience.selectedApplicantIds)] : [] };
}

function applicantLabel(applicant: AudienceApplicant) {
  return (applicant.publicApplicantNumber === undefined ? "Applicant number unavailable" : "#" + applicant.publicApplicantNumber) + " · " + applicant.name;
}

/** Pure fields are also used by synthetic UI fixtures; all real data comes through the admin bridge. */
export function EventAudienceFields({ value, onChange, applicants, disabled = false }: {
  value: EventAudience;
  onChange: (value: EventAudience) => void;
  applicants?: readonly AudienceApplicant[];
  disabled?: boolean;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const selected = new Set(value.selectedApplicantIds);
  const byId = new Map(applicants?.map(applicant => [applicant._id, applicant]));
  const matches = (applicants ?? []).filter(applicant => !selected.has(applicant._id) && matchesAudienceSearch(applicant, search));
  return <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "grid", gap: 12 }} aria-describedby={id + "-help"}>
    <legend style={{ fontWeight: 600, marginBottom: 8 }}>Event audience</legend>
    <label className="field"><span>Who can access this event?</span>
      <select value={value.visibility} onChange={event => onChange({ ...value, visibility: event.target.value as EventAudience["visibility"] })}>
        <option value="default">Default audience</option><option value="selected">Selected applicants only</option>
      </select>
    </label>
    <p id={id + "-help"} style={{ margin: 0 }}>Default keeps the existing event access rules. Selected limits applicant access to this list. Admins retain access. Saving does not send invitations.</p>
    {value.visibility === "selected" && <>
      <p role="status" style={{ margin: 0 }}><strong>{selected.size} selected</strong>{selected.size === 0 ? " — No applicants can access this event. Admins still can." : " — Other event eligibility rules still apply."}</p>
      {selected.size > 0 && <ul aria-label="Selected applicants" style={{ listStyle: "none", padding: 0, margin: 0, maxHeight: 280, overflowY: "auto" }}>
        {[...selected].map(applicantId => {
          const applicant = byId.get(applicantId);
          const label = applicant ? applicantLabel(applicant) : "Applicant ID: " + applicantId;
          return <li key={applicantId} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", paddingBlock: 6, borderBottom: "1px solid var(--line)" }}>
            <span style={{ minWidth: 0, overflowWrap: "anywhere", flex: "1 1 160px" }}>{label}</span>
            <button className="btn" type="button" aria-label={"Remove " + label} onClick={() => onChange({ ...value, selectedApplicantIds: value.selectedApplicantIds.filter(item => item !== applicantId) })}>Remove</button>
          </li>;
        })}
      </ul>}
      <label className="field"><span>Find applicants</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, applicant #, or profile ID" aria-describedby={id + "-results"} /></label>
      <p id={id + "-results"} role="status" style={{ margin: 0 }}>{applicants === undefined ? "Loading applicants…" : matches.length === 0 ? "No unselected applicants match. Try another name or number." : matches.length > 30 ? "Showing 30 of " + matches.length + " matches. Refine your search to find an applicant." : matches.length + " applicants available"}</p>
      <ul aria-label="Available applicants" style={{ listStyle: "none", padding: 0, margin: 0, maxHeight: 280, overflowY: "auto" }}>
        {matches.slice(0, 30).map(applicant => <li key={applicant._id} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", paddingBlock: 6, borderBottom: "1px solid var(--line)" }}>
          <span style={{ minWidth: 0, overflowWrap: "anywhere", flex: "1 1 160px" }}>{applicantLabel(applicant)}</span>
          <button className="btn" type="button" aria-label={"Add " + applicantLabel(applicant)} onClick={() => onChange({ ...value, selectedApplicantIds: [...new Set([...value.selectedApplicantIds, applicant._id])] })}>Add</button>
        </li>)}
      </ul>
    </>}
  </fieldset>;
}

export function EventAudienceSelector(props: Omit<Parameters<typeof EventAudienceFields>[0], "applicants">) {
  const applicants = useAdminQuery("registrations.getAll", props.value.visibility === "selected" ? {} : "skip");
  return <EventAudienceFields {...props} applicants={applicants} />;
}

export function EventAudienceEditor({ event, onSave }: {
  event: { _id: Id<"events">; visibility?: "default" | "selected"; selectedApplicantIds?: Id<"registrations">[] };
  onSave: (args: Record<string, unknown>) => Promise<unknown>;
}) {
  const [value, setValue] = useState<EventAudience>({ visibility: event.visibility ?? "default", selectedApplicantIds: event.selectedApplicantIds ?? [] });
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const changed = JSON.stringify(audiencePayload(value)) !== JSON.stringify(audiencePayload({ visibility: event.visibility ?? "default", selectedApplicantIds: event.selectedApplicantIds ?? [] }));
  return <form className="admin-form" style={{ marginBottom: 24, display: "grid", gap: 12 }} onSubmit={async eventSubmit => {
    eventSubmit.preventDefault();
    if (submitting.current || !changed) return;
    submitting.current = true; setSaving(true); setFeedback(""); setError("");
    try {
      await onSave({ eventId: event._id, ...audiencePayload(value) });
      setFeedback("Audience saved. No invitations were sent.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save audience. Try again.");
    } finally { submitting.current = false; setSaving(false); }
  }}>
    <EventAudienceSelector value={value} onChange={next => { setValue(next); setFeedback(""); setError(""); }} disabled={saving} />
    <p style={{ margin: 0 }}>You can remove access for existing participants. Their registration and payment records are kept. After removal, their event history and future receipts identify the event only by its reference number, without its name or details. Previously delivered emails are unchanged. This editor does not cancel enrollment, issue refunds, or delete registrations, payments, or waitlist entries.</p>
    {error && <p role="alert">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
    <div><button type="submit" className="btn" disabled={saving || !changed}>{saving ? "Saving…" : "Save audience"}</button></div>
  </form>;
}
