"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function usePendingInformationLabels() {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef(0);
  const reload = useCallback(async (background = false) => {
    const requestRevision = ++revision.current;
    if (!background) { setLoading(true); setError(null); }
    try {
      const response = await fetch("/api/admin/pending-information", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load admin labels. Please retry.");
      const data: { ids: string[] } = await response.json();
      if (requestRevision !== revision.current) return;
      setIds(new Set(data.ids));
      setError(null);
    } catch (error) {
      if (requestRevision !== revision.current) return;
      setError(error instanceof Error ? error.message : "Unable to load labels.");
    } finally { if (requestRevision === revision.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void reload();
    const refresh = () => { if (document.visibilityState === "visible") void reload(true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 30_000);
    return () => {
      ++revision.current;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload]);

  const setLabel = async (id: string, pendingMoreInformation: boolean) => {
    const response = await fetch("/api/admin/pending-information", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, pendingMoreInformation }),
    });
    if (!response.ok) throw new Error("Unable to save label. Please retry.");
    // Ignore reads started before this successful write (including other-session revalidation).
    ++revision.current;
    setLoading(false);
    setIds(current => {
      const next = new Set(current);
      if (pendingMoreInformation) next.add(id); else next.delete(id);
      return next;
    });
  };
  return { ids, loading, error, reload, setLabel };
}
