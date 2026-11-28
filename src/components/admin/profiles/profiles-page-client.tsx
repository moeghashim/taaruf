"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHead } from "@/components/admin/layout/page-head";
import { DetailPane } from "@/components/admin/layout/detail-pane";
import { Pill, StatusPill } from "@/components/admin/primitives/status-pill";
import { WhoCell } from "@/components/admin/primitives/who-cell";
import { Ico } from "@/components/admin/primitives/icons";
import { ProfileDetail } from "./profile-detail";
import {
  useRegistrations,
  type FilterGender,
  type FilterProfileCompletionStatus,
  type FilterStatus,
} from "@/components/admin/hooks/use-registrations";

type Props = {
  /** "all" lets the tabs choose; "pending" locks the surface to pending review. */
  initialStatus?: FilterStatus;
  /** Hide the status tabs entirely (used by the Pending review surface). */
  lockStatus?: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
};

function formatDate(timestamp?: number) {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const TAB_DEFS: Array<{ id: FilterStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "approved", label: "Approved" },
  { id: "pending", label: "Pending" },
  { id: "rejected", label: "Rejected" },
  { id: "waitlisted", label: "Event waitlist" },
];

const PROFILE_STATUS_DEFS: Array<{ id: FilterProfileCompletionStatus; label: string }> = [
  { id: "all", label: "All profiles" },
  { id: "completed", label: "Completed" },
  { id: "in_progress", label: "In progress" },
  { id: "not_started", label: "Not started" },
];

export function ProfilesPageClient(props: Props) {
  return <Suspense fallback={<p>Loading profiles…</p>}><ProfilesContent {...props} /></Suspense>;
}

function ProfilesContent({
  initialStatus = "all",
  lockStatus = false,
  title,
  subtitle,
}: Props) {
  const data = useRegistrations();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const [tab, setTab] = useState<FilterStatus>(initialStatus);
  const [gender, setGender] = useState<FilterGender>("all");
  const [profileStatus, setProfileStatus] = useState<FilterProfileCompletionStatus>("all");
  const [nonResponsiveOnly, setNonResponsiveOnly] = useState(false);
  const [search, setSearch] = useState(query);
  const [openProfileId, setOpenProfileId] = useState<string | null>(null);

  const effectiveTab = lockStatus ? initialStatus : tab;
  const filtered = useMemo(
    () => data.filterRegistrations(effectiveTab, gender, search, profileStatus, nonResponsiveOnly),
    [data, effectiveTab, gender, profileStatus, search, nonResponsiveOnly]
  );

  useEffect(() => {
    setSearch(query);
    const requestedStatus = params.get("status");
    setTab(TAB_DEFS.find(item => item.id === requestedStatus)?.id ?? initialStatus);
    setGender("all");
    setProfileStatus("all");
    setNonResponsiveOnly(false);
    setOpenProfileId(params.get("profile"));
  }, [params, query, initialStatus]);

  const openProfile = openProfileId ? data.registrations.find((r) => r._id === openProfileId) : null;

  const exportCsv = () => {
    const headers = [
      "Applicant Number",
      "Name",
      "Age",
      "Gender",
      "Status",
      "Marital Status",
      "Education",
      "Job",
      "Email",
      "Phone",
      "Describe Yourself",
      "Looking For",
      "Payment Status",
      "Date",
    ];
    const rows = filtered.map((r) => [
      data.registrationNumbers.get(r._id) ?? "",
      r.name,
      r.age,
      r.gender,
      r.status,
      r.maritalStatus,
      r.education,
      r.job,
      r.email,
      r.phone,
      (r.describeYourself ?? "").replace(/"/g, '""'),
      (r.lookingFor ?? "").replace(/"/g, '""'),
      r.paymentStatus ?? "",
      r._creationTime ? new Date(r._creationTime).toLocaleDateString() : "",
    ]);
    const csv = [
      headers.join(","),
      ...rows.map((row) => row.map((val) => `"${val}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `registrations-${effectiveTab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHead
        title={title}
        subtitle={subtitle ?? `${data.counts.total} total · ${data.counts.approved} approved · ${data.labels.error || data.labels.loading ? "—" : data.counts.pending} pending review`}
        actions={
          <>
            <button className="btn" onClick={exportCsv}>Export CSV</button>
          </>
        }
      />

      <div className="panel">
        {!lockStatus && (
          <div className="tabs">
            {TAB_DEFS.map(({ id, label }) => {
              const c = id === "all" ? data.counts.total : data.counts[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`tab ${tab === id ? "active" : ""}`}
                  onClick={() => setTab(id)}
                >
                  {label} <span className="cnt">{id === "pending" && (data.labels.error || data.labels.loading) ? "—" : c}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="filters">
          <div className="search-inline">
            <span className="glass">{Ico.search}</span>
            <input
              type="text"
              placeholder="Search by name, email, or phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={`filt ${gender === "all" ? "active" : ""}`}
            onClick={() => setGender("all")}
          >
            All members
          </button>
          <button
            type="button"
            className={`filt ${gender === "female" ? "active" : ""}`}
            onClick={() => setGender("female")}
          >
            Sisters
          </button>
          <button
            type="button"
            className={`filt ${gender === "male" ? "active" : ""}`}
            onClick={() => setGender("male")}
          >
            Brothers
          </button>
          {PROFILE_STATUS_DEFS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={`filt ${profileStatus === id ? "active" : ""}`}
              onClick={() => setProfileStatus(id)}
            >
              {label}
            </button>
          ))}
          <button type="button" className={`filt ${nonResponsiveOnly ? "active" : ""}`}
            aria-pressed={nonResponsiveOnly} disabled={data.labels.loading || !!data.labels.error}
            onClick={() => setNonResponsiveOnly(value => !value)}>Non responsive</button>
          <div style={{ marginLeft: "auto", fontSize: 11, color: "var(--mute)" }} className="mono">
            {filtered.length} shown
          </div>
        </div>

        {data.labels.error && <p role="alert">{data.labels.error} <button className="btn" onClick={() => void data.labels.reload()}>Retry labels</button></p>}
        {data.isLoading || (nonResponsiveOnly && data.labels.loading) ? (
          <div className="coming-soon" style={{ padding: "60px 20px" }}>
            <p>Loading…</p>
          </div>
        ) : data.labels.error && (effectiveTab === "pending" || nonResponsiveOnly) ? (
          <p>Retry admin labels to view this queue.</p>
        ) : filtered.length === 0 ? (
          <div className="coming-soon" style={{ padding: "60px 20px" }}>
            <div className="lede">No matches.</div>
            <p>Adjust the filters or search to broaden the view.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Applicant #</th>
                <th>Member</th>
                <th>Age</th>
                <th>Background</th>
                <th>Status</th>
                <th>Payment</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r._id} className="row-click" onClick={() => setOpenProfileId(r._id)}>
                  <td className="mono" style={{ color: "var(--mute)" }}>
                    {data.registrationNumbers.get(r._id)}
                  </td>
                  <td>
                    <WhoCell
                      name={r.name}
                      gender={r.gender}
                      applicantNumber={data.registrationNumbers.get(r._id)}
                      sub={r.email}
                      imageUrl={r.imageUrls?.[0]}
                    />
                  </td>
                  <td>{r.age}</td>
                  <td style={{ fontSize: 12 }}>
                    <div>{r.maritalStatus || "—"}</div>
                    <div className="sub" style={{ color: "var(--mute)" }}>
                      {r.job || r.education || ""}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <StatusPill status={r.status} />
                      {data.labels.ids.has(r._id) && <Pill tone="plain">Non responsive</Pill>}
                      {data.waitlistIds.has(r._id) && <Pill tone="gold">Waitlisted</Pill>}
                    </div>
                  </td>
                  <td>
                    {r.paymentStatus ? (
                      <StatusPill status={r.paymentStatus} />
                    ) : (
                      <Pill tone="plain">—</Pill>
                    )}
                  </td>
                  <td className="mono" style={{ color: "var(--mute)" }}>
                    {formatDate(r._creationTime)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <DetailPane
        open={!!openProfile}
        onClose={() => setOpenProfileId(null)}
        header={
          openProfile ? (
            <>
              <WhoCell
                name={openProfile.name}
                gender={openProfile.gender}
                applicantNumber={data.registrationNumbers.get(openProfile._id)}
                sub={`${openProfile.age} · ${openProfile.gender === "female" ? "Sister" : "Brother"}`}
                imageUrl={openProfile.imageUrls?.[0]}
              />
            </>
          ) : null
        }
      >
        {openProfile && (
          <ProfileDetail
            key={openProfile._id}
            profile={openProfile}
            nonResponsive={data.labels.ids.has(openProfile._id)}
            labelsUnavailable={data.labels.loading || !!data.labels.error}
            onSetNonResponsive={data.labels.setLabel}
            registrationNumber={data.registrationNumbers.get(openProfile._id)}
            isWaitlisted={data.waitlistIds.has(openProfile._id)}
            onUpdateNotes={data.actions.updateAdminNotes}
            onUpdateStatus={data.actions.updateStatus}
            onDelete={data.actions.deleteRegistration}
            onClose={() => setOpenProfileId(null)}
          />
        )}
      </DetailPane>
    </>
  );
}
