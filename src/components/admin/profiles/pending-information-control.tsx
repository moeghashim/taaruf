"use client";
import { useState } from "react";

export function PendingInformationControl({ id, flagged, unavailable, onSet }: {
  id: string; flagged: boolean; unavailable: boolean;
  onSet: (id: string, value: boolean) => Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <div onClick={event => event.stopPropagation()}>
    <button type="button" role="switch" className="btn" aria-label="Pending more information" aria-checked={flagged} disabled={unavailable || saving}
      onClick={async () => {
        setSaving(true); setError(null);
        try { await onSet(id, !flagged); }
        catch { setError("Unable to save flag. Please retry."); }
        finally { setSaving(false); }
      }}>{saving ? "Saving…" : `Pending more information: ${flagged ? "On" : "Off"}`}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
