"use client";
import { useAdminQuery } from "@/components/admin/hooks/use-admin-transport";
export default function DeletedApplicantsPage() {
 const rows = useAdminQuery("permanentDeletion.register");
 return <main style={{ padding: 24, maxWidth: 720 }}>
  <h1>Deleted applicants</h1>
  <p>Original applicant number and verified $10 application fee status only. Unknown does not mean unpaid. Event payments do not establish the application fee.</p>
  {!rows ? <p role="status">Loading…</p> : !rows.length ? <p>No permanent deletions recorded.</p> : <ul>{rows.map((row, index) => <li key={index} style={{ padding: "12px 0" }}>Applicant #{row.applicantNumber ?? "Unknown"} — $10 fee: {row.feeStatus}</li>)}</ul>}
  <a href="/admin/profiles">Back to profiles</a>
 </main>;
}
