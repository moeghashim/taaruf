"use client";
import { useState } from "react";
import { EventAudienceFields, type EventAudience, type AudienceApplicant } from "@/components/admin/events/event-audience-editor";
export default function CountValidation() {
  const [count, setCount] = useState(382);
  const [audience, setAudience] = useState<EventAudience>({ visibility: "selected", selectedApplicantIds: [] });
  const applicants = Array.from({ length: count }, (_, i) => ({ _id: `synthetic-${i}`, name: i < 2 ? `Amina Example ${i}` : `Omar Example ${i}`, publicApplicantNumber: 9000 + i })) as AudienceApplicant[];
  return <main style={{ maxWidth: 760, margin: "32px auto", padding: 24 }}>
    <h1>Applicant picker · isolated synthetic data</h1>
    <label>Synthetic applicant count <select aria-label="Synthetic applicant count" value={count} onChange={e => { setCount(Number(e.target.value)); setAudience({visibility: "selected", selectedApplicantIds: []}); }}>
      {[0, 1, 2, 30, 31, 382].map(n => <option key={n} value={n}>{n}</option>)}
    </select></label>
    <hr />
    <EventAudienceFields key={count} value={audience} onChange={setAudience} applicants={applicants} />
  </main>;
}
