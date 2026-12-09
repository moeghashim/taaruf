"use client";

import { canReceiveEventMessages } from "../../../../convex/eventMessagingEligibility";
import { refreshAdminData } from "@/components/admin/hooks/use-admin-transport";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAdminQuery as useQuery } from "@/components/admin/hooks/use-admin-transport";
import type { Id } from "../../../../convex/_generated/dataModel";
import { PageHead } from "@/components/admin/layout/page-head";
import { Ico } from "@/components/admin/primitives/icons";
import { EventParticipantProfile } from "./event-participant-profile";
import { Pill } from "@/components/admin/primitives/status-pill";

import { RegistrationClosedIndicator, registrationIsClosed } from "./registration-closed-indicator";
import { InterestSubmissionsToggle } from "./interest-submissions-toggle";
import { EventAudienceEditor, EventAudienceSelector, audiencePayload, defaultAudience } from "./event-audience-editor";

const eventStatuses = ["draft", "scheduled", "completed", "cancelled"] as const;
const registrationDropdownStatuses = ["pending", "approved", "rejected", "withdrawn"] as const;
const registrationFilterStatuses = ["waitlisted", "pending", "approved", "rejected", "withdrawn"] as const;
const confirmationStatuses = ["confirmed", "not_confirmed", "cancelled"] as const;
const registrationSortOptions = ["registered_desc", "registered_asc", "applicant_number_asc", "name_asc"] as const;
const profileApprovalStatuses = ["pending", "approved", "rejected"] as const;
const genderFilterOptions = ["male", "female"] as const;
const attendanceStatuses = ["not_checked_in", "attended", "no_show"] as const;
const emailKinds = ["approved", "waitlisted", "confirmation_request", "cancelled", "reminder"] as const;
const carryoverStatuses = ["waitlisted", "pending", "approved"] as const;

function titleize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDateTime(timestamp?: number) {
  if (!timestamp) return "-";
  return new Date(timestamp).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function monthCodeFromDate(value: string) {
  if (!value) return "";
  const date = new Date(value);
  return date.toLocaleString("en-US", { month: "short" }).toLowerCase() + String(date.getFullYear()).slice(-2);
}

function eventMonthFromDate(value: string) {
  if (!value) return "";
  return value.slice(0, 7);
}

function defaultEmailKind(status: string): (typeof emailKinds)[number] {
  if (status === "approved") return "approved";
  if (status === "waitlisted") return "waitlisted";
  if (status === "withdrawn" || status === "cancelled" || status === "rejected") return "cancelled";
  return "reminder";
}

function confirmationTone(status?: string) {
  if (status === "confirmed") return "green" as const;
  if (status === "cancelled") return "rose" as const;
  return "amber" as const;
}

function profileApprovalTone(status?: string) {
  if (status === "approved") return "green" as const;
  if (status === "rejected") return "rose" as const;
  return "amber" as const;
}

function registrationSortLabel(value: (typeof registrationSortOptions)[number]) {
  if (value === "registered_asc") return "Registered oldest first";
  if (value === "applicant_number_asc") return "Applicant #";
  if (value === "name_asc") return "Name";
  return "Registered newest first";
}

async function eventAdmin(action: string, args: Record<string, unknown>) {
  const response = await fetch("/api/admin/event-registration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...args }) });
  const result = await response.json();
      if (response.ok) refreshAdminData();
  if (!response.ok) throw new Error(result.error || "Unable to update event");
  return result.result;
}
function EventCapacityEditor({ event, onSave }: {
  event: { _id: Id<"events">; maleCapacity: number; femaleCapacity: number };
  onSave: (args: Record<string, unknown>) => Promise<unknown>;
}) {
  const [male, setMale] = useState(String(event.maleCapacity));
  const [female, setFemale] = useState(String(event.femaleCapacity));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  return (
    <form className="admin-form" style={{ marginBottom: 16 }} onSubmit={async (e) => {
      e.preventDefault();
      if (saving) return;
      setSaving(true); setFeedback("");
      try {
        await onSave({ eventId: event._id, maleCapacity: Number(male), femaleCapacity: Number(female) });
        setFeedback("Capacity saved. Existing registrations are preserved.");
      } catch (error) { setFeedback(error instanceof Error ? error.message : "Unable to save capacity"); }
      finally { setSaving(false); }
    }}>
      <h4 style={{ marginBottom: 8 }}>Event capacity</h4>
      <p style={{ marginBottom: 12 }}>Lowering capacity keeps everyone already registered. New applicants stay waitlisted and automatic promotion pauses while reserved places meet or exceed the limit. Increasing capacity can promote the waitlist. When lowering either limit, this save preserves all rows; save any increase separately to promote that waitlist immediately.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end" }}>
        <label className="field"><span>Male capacity</span><input type="number" min="1" step="1" required value={male} disabled={saving} onChange={e => setMale(e.target.value)} /></label>
        <label className="field"><span>Female capacity</span><input type="number" min="1" step="1" required value={female} disabled={saving} onChange={e => setFemale(e.target.value)} /></label>
        <button type="submit" className="btn" disabled={saving || (Number(male) === event.maleCapacity && Number(female) === event.femaleCapacity)}>{saving ? "Saving…" : "Save capacity"}</button>
      </div>
      <p role="status">{feedback}</p>
    </form>
  );
}

export function EventsPageClient() {
  const [profileId, setProfileId] = useState<string | null>(null);
  const events = useQuery("events.getAll");
  const createEvent = (args: Record<string, unknown>) => eventAdmin("create", args);
  const updateEvent = (args: Record<string, unknown>) => eventAdmin("update", args);
  const deleteEvent = (args: Record<string, unknown>) => eventAdmin("deleteEvent", args);
  const updateRegistrationStatus = (args: Record<string, unknown>) => eventAdmin("updateRegistrationStatus", args);
  const updateRegistrationConfirmation = (args: Record<string, unknown>) => eventAdmin("updateRegistrationConfirmation", args);
  async function updateAttendanceStatus(args: { eventRegistrationId: Id<"eventRegistrations">; attendanceStatus: (typeof attendanceStatuses)[number] }) {
    try {
      const response = await fetch("/api/admin/event-check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) });
      const result = await response.json();
      if (response.ok) refreshAdminData();
      if (!response.ok) throw new Error(result.error || "Unable to update attendance");
      setMessage("Attendance updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to update attendance"); }
  }
  const requestConfirmation = (args: Record<string, unknown>) => eventAdmin("requestConfirmation", args);
  const carryOverRegistrations = (args: Record<string, unknown>) => eventAdmin("carryOverRegistrations", args);

  const createRef = useRef<HTMLElement | null>(null);
  const detailRef = useRef<HTMLElement | null>(null);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const detail = useQuery(
    "events.getDetail",
    selectedEventId ? { eventId: selectedEventId as Id<"events"> } : "skip"
  );
  const [message, setMessage] = useState<string | null>(null);
  const [forcingId, setForcingId] = useState<string | null>(null);
  const [emailKindByRegistration, setEmailKindByRegistration] = useState<Record<string, (typeof emailKinds)[number]>>({});
  const [broadcastEmailKind, setBroadcastEmailKind] = useState<(typeof emailKinds)[number]>("reminder");
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [registrationStatusFilter, setRegistrationStatusFilter] = useState<"all" | (typeof registrationFilterStatuses)[number]>("all");
  const [confirmationStatusFilter, setConfirmationStatusFilter] = useState<"all" | (typeof confirmationStatuses)[number]>("all");
  const [profileApprovalFilter, setProfileApprovalFilter] = useState<"all" | (typeof profileApprovalStatuses)[number]>("all");
  const [registrationGenderFilter, setRegistrationGenderFilter] = useState<"all" | (typeof genderFilterOptions)[number]>("all");
  const [registrationSort, setRegistrationSort] = useState<(typeof registrationSortOptions)[number]>("registered_desc");
  const [registrationSearch, setRegistrationSearch] = useState("");
  const [addProfileId, setAddProfileId] = useState("");
  const [carryoverSourceEventId, setCarryoverSourceEventId] = useState<string>("");
  const [selectedCarryoverStatuses, setSelectedCarryoverStatuses] = useState<Array<(typeof carryoverStatuses)[number]>>([
    "waitlisted",
  ]);
  const [audience, setAudience] = useState(defaultAudience);
  const [creating, setCreating] = useState(false);
  const createSubmitting = useRef(false);
  const [createError, setCreateError] = useState("");
  const [form, setForm] = useState({
    startsAt: "",
    endsAt: "",
    title: "",
    eventCode: "",
    eventMonth: "",
    location: "",
    maleCapacity: "60",
    femaleCapacity: "60",
  });

  const sortedEvents = useMemo(() => events || [], [events]);
  const waitlistEntryCount = detail?.waitlistEntries.length ?? 0;
  const detailStats = useMemo(() => {
    const registrations = detail?.registrations ?? [];
    const waitlistEntries = detail?.waitlistEntries ?? [];
    return {
      total: registrations.length + waitlistEntries.length,
      approved: registrations.filter((row) => row.registrationStatus === "approved").length,
      pending: registrations.filter((row) => row.registrationStatus === "pending").length,
      rejected: registrations.filter((row) => row.registrationStatus === "rejected").length,
      withdrawn: registrations.filter((row) => row.registrationStatus === "withdrawn").length,
      waitlisted: registrations.filter(row => row.registrationStatus === "waitlisted").length,
      confirmed: registrations.filter((row) => row.confirmationStatus === "confirmed").length,
      notConfirmed: registrations.filter((row) => row.confirmationStatus === "not_confirmed").length,
      confirmationCancelled: registrations.filter((row) => row.confirmationStatus === "cancelled").length,
      profileApproved: registrations.filter((row) => row.registration?.status === "approved").length,
      profilePending: registrations.filter((row) => row.registration?.status === "pending").length,
      profileRejected: registrations.filter((row) => row.registration?.status === "rejected").length,
      male: registrations.filter((row) => row.gender === "male").length +
        waitlistEntries.filter((row) => row.gender === "male").length,
      female: registrations.filter((row) => row.gender === "female").length +
        waitlistEntries.filter((row) => row.gender === "female").length,
    };
  }, [detail?.registrations, detail?.waitlistEntries]);
  const filteredRegistrations = useMemo(() => {
    const normalizedSearch = registrationSearch.trim().toLowerCase();
    const rows = (detail?.registrations ?? []).filter((row) => {
      const statusMatches =
        registrationStatusFilter === "all" ||
        row.registrationStatus === registrationStatusFilter;
      if (!statusMatches) return false;
      const confirmationMatches =
        confirmationStatusFilter === "all" ||
        row.confirmationStatus === confirmationStatusFilter;
      if (!confirmationMatches) return false;
      const profileStatusMatches =
        profileApprovalFilter === "all" || row.registration?.status === profileApprovalFilter;
      if (!profileStatusMatches) return false;
      if (registrationGenderFilter !== "all" && row.gender !== registrationGenderFilter) return false;
      if (!normalizedSearch) return true;

      const applicantNumber = row.registration?.publicApplicantNumber;
      const applicantNumberText = applicantNumber === undefined ? "" : String(applicantNumber);
      const name = row.registration?.name?.toLowerCase() ?? "";
      const profileStatus = row.registration?.status?.toLowerCase() ?? "";
      return (
        name.includes(normalizedSearch) ||
        applicantNumberText.includes(normalizedSearch) ||
        profileStatus.includes(normalizedSearch)
      );
    });

    return [...rows].sort((a, b) => {
      if (registrationSort === "registered_asc") return a.createdAt - b.createdAt;
      if (registrationSort === "applicant_number_asc") {
        return (a.registration?.publicApplicantNumber ?? Number.MAX_SAFE_INTEGER) -
          (b.registration?.publicApplicantNumber ?? Number.MAX_SAFE_INTEGER);
      }
      if (registrationSort === "name_asc") {
        return (a.registration?.name ?? "").localeCompare(b.registration?.name ?? "");
      }
      return b.createdAt - a.createdAt;
    });
  }, [confirmationStatusFilter, detail?.registrations, profileApprovalFilter, registrationGenderFilter, registrationSearch, registrationSort, registrationStatusFilter]);

  useEffect(() => {
    if (!detail?._id || detail._id !== selectedEventId) return;
    detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [detail?._id, selectedEventId]);

  async function handleCreateEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createSubmitting.current) return;
    createSubmitting.current = true;
    setCreating(true);
    setCreateError("");
    try {
    const startsAt = new Date(form.startsAt).getTime();
    const endsAt = new Date(form.endsAt).getTime();
    const eventCode = form.eventCode.trim() || monthCodeFromDate(form.startsAt);
    const eventMonth = form.eventMonth.trim() || eventMonthFromDate(form.startsAt);
    const title = form.title.trim() || `1Plus1 Match Event - ${eventCode.charAt(0).toUpperCase()}${eventCode.slice(1)}`;

    const result = await createEvent({
      title,
      eventCode,
      eventMonth,
      series: "1plus1_match",
      location: form.location.trim(),
      startsAt,
      endsAt,
      status: "draft",
      maleCapacity: Number(form.maleCapacity),
      femaleCapacity: Number(form.femaleCapacity),
      carryOverWaitlist: false,
      ...audiencePayload(audience),
    });
    setAudience(defaultAudience());
    setSelectedEventId(result.eventId);
    setMessage(
      `Draft event created. Publish it when you're ready for applicants to see it.`
    );
    setForm({
      startsAt: "",
      endsAt: "",
      title: "",
      eventCode: "",
      eventMonth: "",
      location: "",
      maleCapacity: "60",
      femaleCapacity: "60",
    });
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Unable to create event. Please try again.");
    } finally { createSubmitting.current = false; setCreating(false); }
  }

  async function sendEventEmail(eventRegistrationId: string, kind: (typeof emailKinds)[number]) {
    try {
      const response = await fetch("/api/admin/event-registration-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventRegistrationId, kind, force: true }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to send email");
      setMessage("Email sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleRequestConfirmation(eventRegistrationId: Id<"eventRegistrations">) {
    try {
      await requestConfirmation({ eventRegistrationId });
      const response = await fetch("/api/admin/event-registration-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventRegistrationId, kind: "confirmation_request", force: true }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to send confirmation request email");
      setMessage(
        "Confirmation requested and applicant notified."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleForceRegister(row: NonNullable<typeof detail>["registrations"][number]) {
    if (forcingId || !detail) return;
    const cap = row.gender === "female" ? detail.femaleCapacity : detail.maleCapacity;
    if (!window.confirm(
      `Force-register ${row.registration?.name ?? "this applicant"} for ${detail.title}? This moves only this waitlisted person to Pending, bypassing the queue and the ${row.gender} capacity of ${cap}, even if full or over capacity. Existing registrations stay unchanged. This does not approve or confirm attendance and sends no email.`
    )) return;
    setForcingId(row._id);
    try {
      await eventAdmin("forceRegisterWaitlisted", { eventRegistrationId: row._id, confirmCapacityOverride: true });
      setMessage("Moved to Pending with a reserved place. Approval and confirmation are unchanged; no email was sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally { setForcingId(null); }
  }

  async function handleRegistrationStatusChange(
    row: NonNullable<typeof detail>["registrations"][number],
    value: (typeof registrationDropdownStatuses)[number]
  ) {
    try {
      await updateRegistrationStatus({
        eventRegistrationId: row._id,
        registrationStatus: value,
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleConfirmationStatusChange(
    eventRegistrationId: Id<"eventRegistrations">,
    confirmationStatus: (typeof confirmationStatuses)[number]
  ) {
    try {
      await updateRegistrationConfirmation({ eventRegistrationId, confirmationStatus });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleCarryover() {
    if (!detail?._id || !carryoverSourceEventId) return;
    const result = await carryOverRegistrations({
      sourceEventId: carryoverSourceEventId as Id<"events">,
      targetEventId: detail._id,
      sourceStatuses: selectedCarryoverStatuses,
    });
    setMessage(
      `Backfill complete. Copied ${result.copied}, already existed ${result.alreadyExists}, skipped for capacity ${result.skippedCapacity}.`
    );
  }


  const eligibleEmailRecipients = detail?.registrations.filter(row => canReceiveEventMessages(row.registration)) ?? [];

  async function handleBroadcastEmail() {
    if (!detail?._id || eligibleEmailRecipients.length === 0 || isBroadcasting) return;
    if (
      !window.confirm(
        `Broadcast ${titleize(broadcastEmailKind)} email to ${eligibleEmailRecipients.length} eligible applicant(s) on ${detail.title}?`
      )
    ) {
      return;
    }

    setIsBroadcasting(true);
    let sent = 0;
    let alreadySent = 0;
    let failed = 0;

    for (const row of eligibleEmailRecipients) {
      try {
        const response = await fetch("/api/admin/event-registration-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventRegistrationId: row._id, kind: broadcastEmailKind }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Failed to send email");
        if (payload.alreadySent) {
          alreadySent += 1;
        } else {
          sent += 1;
        }
      } catch {
        failed += 1;
      }
    }

    setIsBroadcasting(false);
    setMessage(`Broadcast complete. Sent ${sent}, already sent ${alreadySent}, failed ${failed}.`);
  }

  async function handleDeleteEvent() {
    if (!detail?._id) return;
    if (!window.confirm(`Delete ${detail.title}? This cannot be undone.`)) return;

    try {
      await deleteEvent({ eventId: detail._id });
      setSelectedEventId(null);
      setCarryoverSourceEventId("");
      setMessage("Event deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function clearRegistrationFilters() {
    setRegistrationStatusFilter("all");
    setConfirmationStatusFilter("all");
    setProfileApprovalFilter("all");
    setRegistrationGenderFilter("all");
    setRegistrationSearch("");
  }

  function registrationLinkFor(eventCode: string) {
    if (typeof window === "undefined") return `/register/${encodeURIComponent(eventCode)}`;
    return `${window.location.origin}/register/${encodeURIComponent(eventCode)}`;
  }

  async function copyRegistrationLink(eventCode: string) {
    const link = registrationLinkFor(eventCode);
    await navigator.clipboard.writeText(link);
    setMessage(`Registration link copied: ${link}`);
  }

  return (
    <>
      <PageHead
        title={<><em>Events</em></>}
        subtitle="Create events, manage registration, and check attendees in."
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              createRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              window.setTimeout(() => {
                createRef.current?.querySelector<HTMLInputElement>("input")?.focus();
              }, 250);
            }}
          >
            {Ico.plus}
            <span>New event</span>
          </button>
        }
      />

      {message && <div className="panel" style={{ padding: 12, marginBottom: 16 }}>{message}</div>}

      <div className="admin-events-grid" style={{ display: "grid", gridTemplateColumns: "minmax(300px, 360px) minmax(0, 1fr)", gap: 16 }}>
        <section ref={createRef} className="panel admin-events-create" style={{ padding: 16 }}>
          <h3 style={{ marginBottom: 12 }}>Create Event</h3>
          <form onSubmit={handleCreateEvent} style={{ display: "grid", gap: 10 }}>
            <label className="field">
              <span>Starts</span>
              <input type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} required />
            </label>
            <label className="field">
              <span>Ends</span>
              <input type="datetime-local" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} required />
            </label>
            <label className="field">
              <span>Title</span>
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="1Plus1 Match Event - May26" />
            </label>
            <label className="field">
              <span>Location</span>
              <input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} required />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label className="field">
                <span>Event code</span>
                <input value={form.eventCode} onChange={(event) => setForm({ ...form, eventCode: event.target.value })} placeholder="may26" />
              </label>
              <label className="field">
                <span>Event month</span>
                <input value={form.eventMonth} onChange={(event) => setForm({ ...form, eventMonth: event.target.value })} placeholder="2026-05" />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label className="field">
                <span>Male cap</span>
                <input type="number" min="1" value={form.maleCapacity} onChange={(event) => setForm({ ...form, maleCapacity: event.target.value })} />
              </label>
              <label className="field">
                <span>Female cap</span>
                <input type="number" min="1" value={form.femaleCapacity} onChange={(event) => setForm({ ...form, femaleCapacity: event.target.value })} />
              </label>
            </div>
            <EventAudienceSelector value={audience} onChange={setAudience} disabled={creating} />
            {createError && <p role="alert">{createError}</p>}
            <button className="btn btn-primary" type="submit" disabled={creating}>{creating ? "Creating…" : "Create"}</button>
          </form>


        </section>

        <section className="panel" style={{ padding: 16 }}>
          <h3 style={{ marginBottom: 12 }}>Events</h3>
          <div className="interest-list">
            {sortedEvents.map((event) => (
              <button
                key={event._id}
                type="button"
                className={`interest-row ${selectedEventId === event._id ? "selected" : ""}`}
                onClick={() => setSelectedEventId(event._id)}
              >
                <div className="interest-row-main">
                  <h4>{event.title}</h4>
                  <p>{formatDateTime(event.startsAt)} · {event.location}</p>
                </div>
                <div className="interest-row-meta">
                  <Pill tone={event.status === "draft" ? "amber" : "plain"}>{titleize(event.status)}</Pill>
                  <RegistrationClosedIndicator closesAt={event.registrationClosesAt} />
                  {event.status === "scheduled" && event.startsAt >= Date.now() && !registrationIsClosed(event.registrationClosesAt) && <Pill tone="green">Homepage</Pill>}
                  <span className="mono">
                    M {event.counts.malePending + event.counts.maleApproved}/{event.maleCapacity} · F {event.counts.femalePending + event.counts.femaleApproved}/{event.femaleCapacity}
                  </span>
                  {event.counts.maleWaitlisted + event.counts.femaleWaitlisted > 0 && (
                    <span className="mono">WL {event.counts.maleWaitlisted + event.counts.femaleWaitlisted}</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {detail && (
        <section ref={detailRef} className="panel" style={{ padding: 16, marginTop: 16, scrollMarginTop: 96 }}>
          <div className="panel-head">
            <div>
              <h3>{detail.title}</h3>
              <p>{formatDateTime(detail.startsAt)} · {detail.location}</p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
              <RegistrationClosedIndicator closesAt={detail.registrationClosesAt} />
              {(detail.status === "draft" || detail.status === "scheduled") && (
                <button
                  type="button"
                  className={detail.status === "draft" ? "btn btn-primary" : "btn"}
                  onClick={() =>
                    updateEvent({
                      eventId: detail._id,
                      status: detail.status === "draft" ? "scheduled" : "draft",
                    })
                  }
                  title={
                    detail.status === "draft"
                      ? "Make this event visible to applicants"
                      : "Hide this event from applicants"
                  }
                >
                  {detail.status === "draft" ? "Publish" : "Unpublish"}
                </button>
              )}
              <select
                value={detail.status}
                onChange={(event) =>
                  updateEvent({ eventId: detail._id, status: event.target.value as (typeof eventStatuses)[number] })
                }
              >
                {eventStatuses.map((status) => <option key={status} value={status}>{titleize(status)}</option>)}
              </select>
              <button
                type="button"
                className="btn"
                disabled={!detail.canDelete}
                title={detail.deleteBlockedReason ?? "Delete event"}
                style={detail.canDelete ? { color: "var(--color-destructive)", borderColor: "var(--color-destructive)" } : undefined}
                onClick={handleDeleteEvent}
              >
                Delete
              </button>
            </div>
          </div>
          <EventAudienceEditor key={detail._id} event={detail} onSave={args => eventAdmin("confirmAudience", args)} />
          <EventCapacityEditor key={detail._id} event={detail} onSave={updateEvent} />
          {detail.series === "1plus1_match" && detail.eventCode !== "manual-admin" && (
            <InterestSubmissionsToggle key={detail._id} eventId={detail._id} enabled={detail.interestSubmissionsEnabled === true} />
          )}
          <div
            style={{
              border: "1px solid var(--line)",
              background: "var(--paper)",
              borderRadius: 6,
              padding: "10px 12px",
              color: "var(--ink-2)",
              fontSize: 12,
              marginBottom: 12,
              display: "flex",
              gap: 10,
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
            }}
          >
            <span className="mono">{registrationLinkFor(detail.eventCode)}</span>
            <button type="button" className="btn btn-sm" onClick={() => copyRegistrationLink(detail.eventCode)}>
              Copy registration link
            </button>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
              gap: 8,
              marginBottom: 12,
            }}
          >
            {[
              ["Total", detailStats.total],
              ["Approved", detailStats.approved],
              ["Pending", detailStats.pending],
              ["Rejected", detailStats.rejected],
              ["Withdrawn", detailStats.withdrawn],
              ["Waitlisted", detailStats.waitlisted],
              ["Confirmed", detailStats.confirmed],
              ["Not confirmed", detailStats.notConfirmed],
              ["Confirmation cancelled", detailStats.confirmationCancelled],
              ["Profiles approved", detailStats.profileApproved],
              ["Profiles pending", detailStats.profilePending],
              ["Profiles rejected", detailStats.profileRejected],
              ["Male", detailStats.male],
              ["Female", detailStats.female],
            ].map(([label, value]) => (
              <div
                key={label}
                style={{
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  borderRadius: 6,
                  padding: "10px 12px",
                  minHeight: 62,
                }}
              >
                <div style={{ color: "var(--ink-2)", fontSize: 11, textTransform: "uppercase" }}>{label}</div>
                <div className="mono" style={{ fontSize: 22, marginTop: 4 }}>{value}</div>
              </div>
            ))}
          </div>
          {!detail.canDelete && detail.deleteBlockedReason && (
            <div
              style={{
                border: "1px solid var(--line)",
                background: "var(--bg-tint)",
                borderRadius: 6,
                padding: "10px 12px",
                color: "var(--ink-2)",
                fontSize: 12,
                marginBottom: 12,
              }}
            >
              {detail.deleteBlockedReason}
            </div>
          )}
          {(detail.status === "completed" || detail.status === "cancelled") && (
            <div
              style={{
                border: "1px solid var(--line)",
                background: "var(--bg-tint)",
                borderRadius: 6,
                padding: "10px 12px",
                color: "var(--ink-2)",
                fontSize: 12,
                marginBottom: 12,
              }}
            >
              Notification actions are hidden for {detail.status} events.
            </div>
          )}
          {detail.status !== "completed" && detail.status !== "cancelled" && (
            <div
              style={{
                border: "1px solid var(--line)",
                background: "var(--paper)",
                borderRadius: 6,
                padding: 12,
                marginBottom: 12,
                display: "grid",
                gap: 10,
              }}
            >
              <div>
                <h4 style={{ marginBottom: 4 }}>Event list actions</h4>
                <p style={{ color: "var(--ink-2)", fontSize: 12 }}>
                  Broadcast an event email to applicants on this event.
                </p>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
                <label className="field" style={{ minWidth: 220 }}>
                  <span>Broadcast email</span>
                  <select
                    value={broadcastEmailKind}
                    onChange={(event) => setBroadcastEmailKind(event.target.value as (typeof emailKinds)[number])}
                  >
                    {emailKinds.map((kind) => <option key={kind} value={kind}>{titleize(kind)}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={isBroadcasting || eligibleEmailRecipients.length === 0}
                  onClick={handleBroadcastEmail}
                >
                  {isBroadcasting ? "Broadcasting..." : `Broadcast to Eligible (${eligibleEmailRecipients.length})`}
                </button>
              </div>
            </div>
          )}
          {detail.status !== "completed" && detail.status !== "cancelled" && (
            <div
              style={{
                border: "1px solid var(--line)",
                background: "var(--paper)",
                borderRadius: 6,
                padding: 12,
                marginBottom: 12,
                display: "grid",
                gap: 10,
              }}
            >
              <div>
                <h4 style={{ marginBottom: 4 }}>Explicitly add applicants from another event</h4>
                <p style={{ color: "var(--ink-2)", fontSize: 12 }}>
                  Create independent registrations in this event: Pending if space is available, otherwise Waitlisted. No approval is copied.
                </p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 1fr) auto", gap: 10, alignItems: "end" }}>
                <label className="field">
                  <span>Source event</span>
                  <select
                    value={carryoverSourceEventId}
                    onChange={(event) => setCarryoverSourceEventId(event.target.value)}
                  >
                    <option value="">Select event</option>
                    {sortedEvents
                      .filter((event) => event._id !== detail._id)
                      .map((event) => (
                        <option key={event._id} value={event._id}>
                          {event.title} · {formatDateTime(event.startsAt)}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={!carryoverSourceEventId || selectedCarryoverStatuses.length === 0}
                  onClick={handleCarryover}
                >
                  Add to This Event
                </button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {carryoverStatuses.map((status) => (
                  <label key={status} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={selectedCarryoverStatuses.includes(status)}
                      onChange={(event) =>
                        setSelectedCarryoverStatuses((current) =>
                          event.target.checked
                            ? [...new Set([...current, status])]
                            : current.filter((value) => value !== status)
                        )
                      }
                    />
                    <span>{titleize(status)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {waitlistEntryCount > 0 && (
            <div
              style={{
                border: "1px solid var(--line)",
                background: "var(--paper)",
                borderRadius: 6,
                padding: 12,
                marginBottom: 12,
                display: "grid",
                gap: 10,
              }}
            >
              <div>
                <h4 style={{ marginBottom: 4 }}>Existing waitlist records — retirement decision pending ({waitlistEntryCount})</h4>
                <p style={{ color: "var(--ink-2)", fontSize: 12 }}>
                  Read-only existing records. Profiles are unchanged. These entries are not automatically copied, promoted, or removed; the orphan decision is pending.
                </p>
              </div>
              <div className="interest-list">
                {detail.waitlistEntries.map((entry) => (
                  <div key={entry._id} className="interest-row">
                    <div className="interest-row-main">
                      <h4>{entry.registration ? <button type="button" className="btn btn-sm" onClick={() => setProfileId(entry.registration!._id)}>{entry.registration.name} · View profile</button> : "Orphan — linked profile missing (decision pending)"}</h4>
                      <p>
                        {entry.registration?.publicApplicantNumber ? `#${entry.registration.publicApplicantNumber} · ` : ""}
                        {titleize(entry.gender)} · Added {formatDateTime(entry.createdAt)} · Record {entry._id} · Profile {entry.registrationId}
                      </p>
                    </div>
                    <div className="interest-row-meta">
                      {entry.registration?.publicApplicantNumber && (
                        <span className="mono">#{entry.registration.publicApplicantNumber}</span>
                      )}
                      <Pill tone="gold">Existing waitlist record</Pill>
                      {entry.sourceEvent && <span>{entry.sourceEvent.title}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 10,
              alignItems: "end",
              marginBottom: 12,
            }}
          >
            <label className="field">
              <span>Registration status</span>
              <select
                value={registrationStatusFilter}
                onChange={(event) =>
                  setRegistrationStatusFilter(event.target.value as typeof registrationStatusFilter)
                }
              >
                <option value="all">All statuses</option>
                {registrationFilterStatuses.map((status) => (
                  <option key={status} value={status}>{titleize(status)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Confirmation status</span>
              <select
                value={confirmationStatusFilter}
                onChange={(event) =>
                  setConfirmationStatusFilter(event.target.value as typeof confirmationStatusFilter)
                }
              >
                <option value="all">All confirmations</option>
                {confirmationStatuses.map((status) => (
                  <option key={status} value={status}>{titleize(status)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Profile approval</span>
              <select
                value={profileApprovalFilter}
                onChange={(event) =>
                  setProfileApprovalFilter(event.target.value as typeof profileApprovalFilter)
                }
              >
                <option value="all">All approvals</option>
                {profileApprovalStatuses.map((status) => (
                  <option key={status} value={status}>{titleize(status)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Gender</span>
              <select
                value={registrationGenderFilter}
                onChange={(event) =>
                  setRegistrationGenderFilter(event.target.value as typeof registrationGenderFilter)
                }
              >
                <option value="all">All genders</option>
                {genderFilterOptions.map((gender) => (
                  <option key={gender} value={gender}>{titleize(gender)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Name or applicant #</span>
              <input
                value={registrationSearch}
                onChange={(event) => setRegistrationSearch(event.target.value)}
                placeholder="Search name or number"
              />
            </label>
            <label className="field">
              <span>Sort</span>
              <select
                value={registrationSort}
                onChange={(event) =>
                  setRegistrationSort(event.target.value as (typeof registrationSortOptions)[number])
                }
              >
                {registrationSortOptions.map((option) => (
                  <option key={option} value={option}>{registrationSortLabel(option)}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn"
              disabled={
                registrationStatusFilter === "all" &&
                confirmationStatusFilter === "all" &&
                profileApprovalFilter === "all" &&
                registrationGenderFilter === "all" &&
                registrationSearch.trim() === ""
              }
              onClick={clearRegistrationFilters}
            >
              Clear
            </button>
          </div>
          <div style={{ color: "var(--ink-2)", fontSize: 12, marginBottom: 8 }}>
            Showing {filteredRegistrations.length} of {detail.registrations.length} registration(s).
          </div>
          <form onSubmit={async event => {
            event.preventDefault();
            try {
              const result = await eventAdmin("addRegistration", { eventId: detail._id, registrationId: addProfileId.trim() });
              setMessage("Applicant added: " + titleize(result.registrationStatus) + ". Approval is a separate admin action.");
              setAddProfileId("");
            } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to add applicant"); }
          }} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <input aria-label="Profile record ID to add" placeholder="Profile record ID" value={addProfileId} onChange={event => setAddProfileId(event.target.value)} required />
            <button className="btn" type="submit">Add applicant to this event</button>
          </form>
          <div className="interest-list">
            {filteredRegistrations.map((row) => (
              <div key={row._id} className="interest-row">
                <div className="interest-row-main">
                  <h4>
                    {row.registration?.publicApplicantNumber ? (
                      <span className="mono">#{row.registration.publicApplicantNumber} · </span>
                    ) : null}
                    {row.registration ? <button type="button" className="btn btn-sm" onClick={() => setProfileId(row.registration!._id)} aria-label={`View profile for ${row.registration.name}`}>{row.registration.name} · View profile</button> : "Profile unavailable"}
                  </h4>
                  <p>
                    {titleize(row.gender)} · Registered {formatDateTime(row.createdAt)} · {row.registration?.email ?? "-"}
                  </p>
                </div>
                <div className="interest-row-meta">
                  {row.registration?.publicApplicantNumber && (
                    <Pill tone="blue">Applicant #{row.registration.publicApplicantNumber}</Pill>
                  )}
                  <Pill tone={profileApprovalTone(row.registration?.status)}>
                    Profile {titleize(row.registration?.status ?? "pending")}
                  </Pill>
                  <Pill tone={confirmationTone(row.confirmationStatus)}>
                    {titleize(row.confirmationStatus)}
                    {row.confirmationStatus === "confirmed" && row.confirmedAt ? " " + formatDateTime(row.confirmedAt) : ""}
                  </Pill>
                  <select
                    aria-label="Event registration status"
                    title="Event registration status"
                    value={row.registrationStatus}
                    onChange={(event) =>
                      handleRegistrationStatusChange(
                        row,
                        event.target.value as (typeof registrationDropdownStatuses)[number]
                      )
                    }
                  >
                    {row.registrationStatus === "waitlisted" && <option value="waitlisted" disabled>Waitlisted</option>}
                    {registrationDropdownStatuses.map((status) => <option key={status} value={status} disabled={status === "approved" && row.registrationStatus !== "pending" && row.registrationStatus !== "approved"}>{titleize(status)}</option>)}
                  </select>
                  {row.registrationStatus === "waitlisted" && detail.status !== "completed" && detail.status !== "cancelled" && (
                    <button type="button" className="btn" disabled={forcingId !== null} onClick={() => handleForceRegister(row)}>
                      {forcingId === row._id ? "Registering…" : "Force-register…"}
                    </button>
                  )}
                  <select
                    aria-label="Confirmation status"
                    title="Confirmation status"
                    value={row.confirmationStatus}
                    onChange={(event) =>
                      handleConfirmationStatusChange(
                        row._id,
                        event.target.value as (typeof confirmationStatuses)[number]
                      )
                    }
                  >
                    {confirmationStatuses.map((status) => <option key={status} value={status} disabled={status === "confirmed" && !canReceiveEventMessages(row.registration)}>{titleize(status)}</option>)}
                  </select>
                  <select
                    aria-label="Event attendance status"
                    title="Event attendance status"
                    value={row.attendanceStatus}
                    onChange={(event) =>
                      updateAttendanceStatus({
                        eventRegistrationId: row._id,
                        attendanceStatus: event.target.value as (typeof attendanceStatuses)[number],
                      })
                    }
                  >
                    {attendanceStatuses.map((status) => <option key={status} value={status}>{titleize(status)}</option>)}
                  </select>
                  {canReceiveEventMessages(row.registration) && detail.status !== "completed" && detail.status !== "cancelled" && (
                    <>
                      <button type="button" className="btn" onClick={() => handleRequestConfirmation(row._id)}>
                        Request Confirm
                      </button>
                      <select
                        value={emailKindByRegistration[row._id] ?? defaultEmailKind(row.registrationStatus)}
                        onChange={(event) =>
                          setEmailKindByRegistration((current) => ({
                            ...current,
                            [row._id]: event.target.value as (typeof emailKinds)[number],
                          }))
                        }
                      >
                        {emailKinds.map((kind) => <option key={kind} value={kind}>{titleize(kind)}</option>)}
                      </select>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => sendEventEmail(row._id, emailKindByRegistration[row._id] ?? defaultEmailKind(row.registrationStatus))}
                      >
                        Send Email
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {profileId && <EventParticipantProfile registrationId={profileId} eventTitle={detail?.title ?? "Event"} onClose={() => setProfileId(null)} />}
    </>
  );
}
