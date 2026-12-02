"use client";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAdminQuery } from "../hooks/use-admin-transport";
export function PrivateDecisionHistory({interestId, matchId}: {interestId?: Id<"interests">; matchId?: Id<"matches">}) {
 const notes = useAdminQuery("privateDecisionNotes.forSelection", interestId || matchId ? {interestId, matchId} : "skip");
 return <section aria-label="Private participant reasons" className="space-y-3">
  <h3>Private participant reasons</h3><p>Admin-only. Never shared with the other participant.</p>
  {notes === undefined ? <p role="status">Loading private reasons…</p> : notes.length === 0 ? <p>No reasons shared for this connection.</p> : <ul className="space-y-4">{notes.map(note => <li key={note.id}>
   <p><strong>{note.authorName}</strong> · {note.action.replaceAll("_", " ")} · {note.stage.replaceAll("_", " ")} · <time dateTime={new Date(note.createdAt).toISOString()}>{new Date(note.createdAt).toLocaleString()}</time></p>
   <p className="whitespace-pre-wrap break-words">{note.note}</p>
  </li>)}</ul>}
 </section>;
}
