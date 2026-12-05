"use client";
import { useEffect, useState } from "react";
export type AvailableEvent = { _id: string; title: string; startsAt: number; location: string };
export function EventAvailabilityBanner({ applicantId, events, busy, onRegister }: { applicantId: string; events: AvailableEvent[]; busy: boolean; onRegister: (id: string) => void }) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [loadedFor, setLoadedFor] = useState("");
  const key = "event-notices/v1/" + applicantId;
  useEffect(() => {
    let ids: string[] = [];
    try { const stored: unknown = JSON.parse(localStorage.getItem(key) || "[]"); if (Array.isArray(stored)) ids = stored.filter((id): id is string => typeof id === "string"); } catch { /* Storage may be unavailable; dismissal still works for this visit. */ }
    setDismissed(ids); setLoadedFor(applicantId);
  }, [applicantId, key]);
  const visible = loadedFor === applicantId ? events.filter(event => !dismissed.includes(event._id)) : [];
  if (!visible.length) return null;
  function dismiss(id: string) {
    const next = [...dismissed, id]; setDismissed(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep visit-scoped dismissal. */ }
  }
  return <section className="notice success" aria-label="Available events" style={{ marginBottom: 24 }}>
    <h2 style={{ margin: "0 0 12px" }}>{visible.length === 1 ? "An event is open for registration" : visible.length + " events are open for registration"}</h2>
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 20 }}>
      {visible.map(event => <li key={event._id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <div style={{ flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere" }}><strong>{event.title}</strong><p style={{ margin: "4px 0 0" }}>{new Date(event.startsAt).toLocaleString()} · {event.location}</p></div>
        <a className="btn" href="#events">View event</a><button className="btn btn-primary" type="button" disabled={busy} onClick={() => onRegister(event._id)}>Register</button>
        <button className="btn" type="button" aria-label={"Dismiss notice for " + event.title} onClick={() => dismiss(event._id)}>Dismiss</button>
      </li>)}
    </ul>
    <p style={{ margin: "12px 0 0" }}>Registration is subject to availability and review; a full event may place you on its waitlist. Dismissed events remain in Events.</p>
  </section>;
}
