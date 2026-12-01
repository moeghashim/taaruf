"use client";

import { useAdminMutation as useMutation, useAdminQuery as useQuery } from "@/components/admin/hooks/use-admin-transport";
import { isPendingReview, matchesAdminLabelFilter } from "@/lib/admin-label-filters";
import { usePendingInformationLabels } from "./use-pending-information-labels";
import { useNonResponsiveLabels } from "./use-non-responsive-labels";
import { useMemo } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";

import { isArchivedProfile, matchesProfileListStatus, type ProfileListStatus } from "@/lib/profile-archive-filter";

export type RegistrationDoc = NonNullable<ReturnType<typeof useAllRegistrations>>[number];
export type FilterStatus = ProfileListStatus;
export type FilterGender = "all" | "male" | "female";
export type FilterProfileCompletionStatus = "all" | "completed" | "in_progress" | "not_started";

function useAllRegistrations() {
  return useQuery("registrations.getAll");
}

/**
 * Single source of truth for the admin Profiles surface — wraps the
 * Convex queries + mutations plus the derived state (event waitlist ids,
 * registration numbers, counts, filter helpers) so each page can stay
 * focused on rendering.
 */
export function useRegistrations() {
  const labels = useNonResponsiveLabels();
  const informationLabels = usePendingInformationLabels();
  const registrationsRaw = useAllRegistrations();


  const updateStatusMutation = useMutation("registrations.updateStatus");

  const updateNotesMutation = useMutation("registrations.updateAdminNotes");

  const registrations = useMemo(() => registrationsRaw ?? [], [registrationsRaw]);
  const isLoading =
    registrationsRaw === undefined;

  const sortedRegistrations = useMemo(
    () => [...registrations].sort((a, b) => a._creationTime - b._creationTime),
    [registrations]
  );

  const registrationNumbers = useMemo(
    () =>
      new Map(
        sortedRegistrations.map((r, i) => [
          r._id,
          typeof r.publicApplicantNumber === "number" &&
          Number.isInteger(r.publicApplicantNumber) &&
          r.publicApplicantNumber > 0
            ? r.publicApplicantNumber
            : i + 1,
        ])
      ),
    [sortedRegistrations]
  );

  const counts = useMemo(
    () => ({
      total: registrations.length,
      archived: registrations.filter(isArchivedProfile).length,
      approved: registrations.filter((r) => r.status === "approved").length,
      pending: registrations.filter((r) => isPendingReview(r, labels.ids)).length,
      rejected: registrations.filter((r) => r.status === "rejected").length,
      male: registrations.filter((r) => r.gender === "male").length,
      female: registrations.filter((r) => r.gender === "female").length,
    }),
    [registrations, labels.ids]
  );

  const filterRegistrations = (
    status: FilterStatus,
    gender: FilterGender,
    search: string,
    profileCompletionStatus: FilterProfileCompletionStatus = "all",
    nonResponsiveOnly = false
  ) =>
    registrations.filter((reg) => {
      if ((nonResponsiveOnly || status === "pending") && (labels.loading || labels.error)) return false;
      if (!matchesAdminLabelFilter(reg, labels.ids, status, nonResponsiveOnly)) return false;
      if (!matchesProfileListStatus(reg, status)) {
        return false;
      }
      if (gender !== "all" && reg.gender !== gender) return false;
      if (
        profileCompletionStatus !== "all" &&
        (reg.profileCompletionStatus ?? "not_started") !== profileCompletionStatus
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const applicantNumber = registrationNumbers.get(reg._id);
        return (
          reg.name.toLowerCase().includes(q) ||
          reg.email.toLowerCase().includes(q) ||
          (reg.phone && reg.phone.includes(q)) ||
          (applicantNumber !== undefined && String(applicantNumber).includes(q))
        );
      }
      return true;
    });

  const updateStatus = (id: string, status: "approved" | "rejected") =>
    updateStatusMutation({ id: id as Id<"registrations">, status });

  const deleteRegistration = async (id: string) => {
    const request = async (kind: string, name: string, args: unknown) => {
      const response = await fetch("/api/admin/bridge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, name, args }) });
      if (!response.ok) throw new Error("Unable to complete permanent deletion. Refresh and preview again.");
      return (await response.json()).result;
    };
    const preview = await request("query", "permanentDeletion.preview", { id });
    if (preview.blockers.length) throw new Error("Deletion blocked: " + preview.blockers.join("; "));
    const confirmation = window.prompt("Permanently erase this profile and " + preview.photos + " photos? This cannot be undone. External receipts/backups are not erased. Type " + preview.confirmation);
    if (confirmation === null) throw new Error("Deletion cancelled.");
    if (confirmation !== preview.confirmation) throw new Error("Confirmation did not match.");
    await request("mutation", "permanentDeletion.erase", { id, fingerprint: preview.fingerprint, confirmation });
    window.dispatchEvent(new Event("admin-data-refresh"));
  };

  const updateAdminNotes = (id: string, adminNotes: string) =>
    updateNotesMutation({ id: id as Id<"registrations">, adminNotes });

  return {
    labels,
    informationLabels,
    isLoading,
    registrations,
    sortedRegistrations,
    registrationNumbers,
    counts,
    filterRegistrations,
    actions: {
      updateStatus,
      deleteRegistration,
      updateAdminNotes,
    },
  };
}
