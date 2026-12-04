import { expect, test } from "vitest";
import { permanentDeletionReleaseBlockers } from "./permanentDeletionReleaseGate";
test("release cannot erase until untracked outbound send races are fenced", () => {
 expect(permanentDeletionReleaseBlockers()).toEqual(["Release blocked: legacy email send fencing is incomplete"]);
});
