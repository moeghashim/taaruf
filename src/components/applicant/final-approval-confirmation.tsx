"use client";
import { useEffect, useId, useRef, useState } from "react";
type Body = Record<string, unknown>;
export function isPositiveFinal(body: Body) {
  return (["final_approval", "brother_final"].includes(String(body.action)) && body.approved === true)
    || (body.action === "confirm" && body.confirmed === true) || body.action === "approve";
}
/** A first click only opens this inline warning. Only its explicit confirmation resolves a write. */
export function useFinalApprovalConfirmation() {
  const [pending, setPending] = useState<Body | null>(null);
  const resolve = useRef<((body: Body | null) => void) | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const ribbon = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useEffect(() => { if (pending) ribbon.current?.focus(); }, [pending]);
  useEffect(() => () => { resolve.current?.(null); resolve.current = null; }, []);
  function finish(confirmed: boolean) {
    const done = resolve.current; resolve.current = null;
    done?.(confirmed && pending ? { ...pending, confirmationAcknowledged: true } : null);
    setPending(null);
    trigger.current?.focus();
  }
  function request(body: Body): Promise<Body | null> {
    if (!isPositiveFinal(body)) return Promise.resolve(body);
    if (resolve.current) return Promise.resolve(null);
    trigger.current = document.activeElement as HTMLElement;
    setPending(body);
    return new Promise(done => { resolve.current = done; });
  }
  const warning = pending && <div ref={ribbon} tabIndex={-1} role="region" aria-labelledby={id} className="notice warning" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); finish(false); } }}>
    <h4 id={id}>Before you give final approval</h4>
    <p>Confirming puts your other bio-review connections on hold. You won’t be able to review their bios or photos or accept other interests. Your interests stay visible; none are removed. Contact details still require final admin approval.</p>
    <div className="action-row"><button type="button" className="btn btn-primary" onClick={() => finish(true)}>Confirm final approval</button><button type="button" className="btn" onClick={() => finish(false)}>Cancel</button></div>
  </div>;
  return { request, warning, cancel: () => finish(false) };
}
export function HeldConnection({ status, busy, onReopen }: { status: "held" | "reopen_available"; busy?: boolean; onReopen: () => void }) {
  return <div className="notice" role="status"><h4>Currently unavailable</h4><p>No response is needed. You can explore other connections. Bio review, photos and approval are unavailable for this connection.</p>{status === "reopen_available" && <><p>This connection is available to reopen. Reopening starts a new review; previous final approvals will not carry over.</p><button type="button" className="btn" disabled={busy} onClick={onReopen}>Reopen connection</button></>}</div>;
}
