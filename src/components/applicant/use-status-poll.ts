"use client";
import { useEffect, useRef } from "react";
import { startStatusPoll } from "@/lib/status-poll";
export function useStatusPoll(read: (signal: AbortSignal) => Promise<boolean>) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => startStatusPoll(signal => latest.current(signal)), []);
}
