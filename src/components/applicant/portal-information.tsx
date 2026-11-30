import { MaleInformationDraft } from "./male-information-draft";
import { FemaleInformationDraft } from "./female-information-draft";

/** Local wording drafts only; no matching policy changes. */
export function PortalInformation({ gender }: { gender: "male" | "female" }) {
  return gender === "male" ? <MaleInformationDraft /> : <FemaleInformationDraft />;
}
