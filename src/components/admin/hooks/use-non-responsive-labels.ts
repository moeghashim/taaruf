"use client";

import { useCallback, useEffect, useState } from "react";

export function useNonResponsiveLabels() {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/non-responsive", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load admin labels. Please retry.");
      const data: { ids: string[] } = await response.json();
      setIds(new Set(data.ids));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load labels.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const setLabel = async (id: string, nonResponsive: boolean) => {
    const response = await fetch("/api/admin/non-responsive", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, nonResponsive }),
    });
    if (!response.ok) throw new Error("Unable to save label. Please retry.");
    setIds(current => {
      const next = new Set(current);
      if (nonResponsive) next.add(id); else next.delete(id);
      return next;
    });
  };
  return { ids, loading, error, reload, setLabel };
}
