import { expect, test } from "vitest";
import { decisionNoteInput, needsPrivateDecisionNote } from "./private-decision-note";

for (const body of [
 {action:"withdraw",matchId:"suggestion"},
 {action:"respond",decision:"decline"},
 {action:"brother_final",approved:false},
 {action:"confirm",confirmed:false},
 {action:"final_approval",approved:false},
 ...["pause","pause_connection","close_connection"].map(action => ({action})),
 {action:"followup",status:"not_proceeding"},
]) test("required reason scope: " + JSON.stringify(body), () => {
 expect(needsPrivateDecisionNote(body)).toBe(true);
 for (const decisionNote of [undefined,""," \n\t "]) expect(() => decisionNoteInput({...body,decisionNote})).toThrow("A private reason is required");
 expect(decisionNoteInput({...body,decisionNote:"  A private reason  "})).toEqual({decisionNote:"A private reason"});
});

for (const body of [
 {action:"withdraw"},
 {action:"withdraw",interestId:"interest"},
 {action:"withdraw",eventRegistrationId:"event"},
 {action:"withdraw",approved:false,decision:"decline"},
 {action:"respond",decision:"accept"},
 {action:"respond",decision:"keep_open"},
 {action:"brother_final",approved:true},
 {action:"confirm",confirmed:true},
 {action:"final_approval",approved:true},
 {action:"resume"},
 {action:"resume_connection"},
 ...["contact_made","getting_to_know","engaged"].map(status => ({action:"followup",status})),
]) test("reason excluded: " + JSON.stringify(body), () => expect(needsPrivateDecisionNote(body)).toBe(false));

test("reason boundary limits and retry identity", () => {
 expect(decisionNoteInput({decisionNote:"a".repeat(2000),decisionRequestId:"synthetic-request-123"})).toEqual({decisionNote:"a".repeat(2000),decisionRequestId:"synthetic-request-123"});
 for (const decisionNote of ["a".repeat(2001),42,{},null]) expect(() => decisionNoteInput({decisionNote})).toThrow("Invalid private note");
 expect(() => decisionNoteInput({decisionNote:"Private text",decisionRequestId:"bad"})).toThrow("Invalid decision request");
});
