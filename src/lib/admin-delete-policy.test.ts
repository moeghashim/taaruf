import { expect, test } from 'vitest';
import { isArchivedDeleteRejection } from './admin-delete-policy';
const reason = 'Archived profile history cannot be deleted through this action';
const nl = String.fromCharCode(10);
test('recognizes exact legacy error and known Convex HTTP wrapper',()=>{
 expect(isArchivedDeleteRejection(new Error(reason))).toBe(true);
 expect(isArchivedDeleteRejection(new Error(['[Request ID: abc123] Server Error','Uncaught Error: '+reason,'    at handler (registrations.ts:898:47)',''].join(nl)))).toBe(true);
});
test.each(['Unauthorized','Security retired profile', 'ArgumentValidationError'+nl+reason, 'prefix '+reason, '[Request ID: abc123] Server Error'+nl+'Uncaught Error: '+reason+nl+'validator credentials'])('rejects unrelated diagnostics %s',message=>{
 expect(isArchivedDeleteRejection(new Error(message))).toBe(false);
});
