import { expect, test } from "vitest";
import { validateHistoricalManifest } from "../scripts/historical-deletion-preflight.mjs";
test("orphan inventory cannot authorize historical erasure", () => {
 for (const manifest of [undefined, {}, {version:1,approval:"approved_intentional_deletion",entries:[]}, {version:1,approval:"approved_intentional_deletion",entries:[{registrationId:"orphan",classification:"uncertain"}]}]) expect(() => validateHistoricalManifest(manifest)).toThrow();
});
test("even receipt assertions remain non-executable until independently verified", () => {
 const entry={registrationId:"synthetic-id",classification:"verified_intentional_deletion",authorityReceipt:"synthetic-authority",deletionReceipt:"synthetic-receipt"};
 expect(validateHistoricalManifest({version:1,approval:"approved_intentional_deletion",entries:[entry]})).toMatchObject({candidates:1,executionAuthorized:false});
 expect(() => validateHistoricalManifest({version:1,approval:"approved_intentional_deletion",entries:[entry,entry]})).toThrow("duplicate");
});
