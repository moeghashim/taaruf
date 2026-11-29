"use client";
import { useState } from "react";

export function PendingInformationControl({ id, flagged, unavailable, onSet }: {
  id: string; flagged: boolean; unavailable: boolean;
  onSet: (id: string, value: boolean) => Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <div onClick={event => event.stopPropagation()}>
    <button type="button" className="btn" aria-pressed={flagged} disabled={unavailable || saving}
      onClick={async () => {
        setSaving(true); setError(null);
        try { await onSet(id, !flagged); }
        catch { setError("Unable to save flag. Please retry."); }
        finally { setSaving(false); }
      }}>{saving ? "Saving flag…" : flagged ? "Clear information flag" : "Flag: Pending more information"}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
