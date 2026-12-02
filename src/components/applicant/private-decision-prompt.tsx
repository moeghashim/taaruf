"use client";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { needsPrivateDecisionNote, PRIVATE_DECISION_COPY } from "@/lib/private-decision-note";
type Body = Record<string, unknown>;
/** No persistence, analytics, or logging of private text. Cancel does not submit an action. */
export function usePrivateDecisionPrompt() {
 const [pending, setPending] = useState<Body | null>(null);
 const [note, setNote] = useState("");
 const lastAttempt = useRef<{ key: string; note: string; requestId: string } | null>(null);
 const resolve = useRef<((body: Body | null) => void) | null>(null);
 useEffect(() => () => { resolve.current?.(null); resolve.current = null; }, []);
 function finish(include: boolean | null) {
  const done = resolve.current; resolve.current = null;
  let result: Body | null = null;
  if (include !== null && pending) {
   const text = include ? note.trim() : "", key = JSON.stringify(pending);
   const requestId = lastAttempt.current?.key === key && lastAttempt.current.note === text ? lastAttempt.current.requestId : crypto.randomUUID();
   lastAttempt.current = {key, note: text, requestId};
   result = {...pending, decisionNote: text, decisionRequestId: requestId};
  }
  done?.(result);
  setPending(null); setNote("");
 }
 function request(body: Body): Promise<Body | null> {
  if (!needsPrivateDecisionNote(body)) return Promise.resolve(body);
  if (resolve.current) return Promise.resolve(null);
  setNote(""); setPending(body);
  return new Promise(done => { resolve.current = done; });
 }
 const verb = pending?.action === "pause" || pending?.action === "pause_connection" ? "pause" : pending?.action === "close_connection" ? "close" : pending?.action === "withdraw" ? "withdraw" : pending?.status === "not_proceeding" ? "stop proceeding" : "decline";
 const dialog = <Dialog open={!!pending} onOpenChange={open => { if (!open) finish(null); }}>
  <DialogContent>
   <DialogTitle>Before you {verb}</DialogTitle>
   <DialogDescription>{PRIVATE_DECISION_COPY}</DialogDescription>
   <label htmlFor="private-decision-note">Reason (optional)</label>
   <textarea id="private-decision-note" value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={4} autoComplete="off" className="w-full rounded-md border border-border bg-background p-3" aria-describedby="private-note-limit" />
   <p id="private-note-limit" className="text-sm">{note.length}/2000 characters. You can continue without sharing a reason.</p>
   <div className="flex flex-wrap gap-3">
    <button type="button" className="btn btn-primary" onClick={() => finish(true)}>Continue with reason</button>
    <button type="button" className="btn" onClick={() => finish(false)}>Skip reason and continue</button>
    <button type="button" className="btn" onClick={() => finish(null)}>Cancel</button>
   </div>
  </DialogContent>
 </Dialog>;
 return { request, dialog, completed: () => { lastAttempt.current = null; } };
}
