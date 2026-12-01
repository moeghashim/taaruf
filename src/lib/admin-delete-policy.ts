// Fixed public-safe copy; never render arbitrary backend exception text.
export const ARCHIVED_PROFILE_DELETE_CODE = 'ARCHIVED_PROFILE_DELETE_BLOCKED';
export const ARCHIVED_PROFILE_DELETE_MESSAGE = 'Archived profiles cannot be deleted with this action because their history and payment receipts are retained. A permanent deletion request needs separate team review. Do not restore availability just to delete the profile.';
const rejection = 'Archived profile history cannot be deleted through this action';
export function isArchivedDeleteRejection(error: unknown): boolean {
 if (!(error instanceof Error)) return false;
 if (error.message === rejection) return true;
 const lines = error.message.trimEnd().split(String.fromCharCode(10));
 return /^\[Request ID: [a-zA-Z0-9]+\] Server Error$/.test(lines[0]) &&
  lines[1] === 'Uncaught Error: ' + rejection &&
  lines.slice(2).every(line => /^\s+at /.test(line));
}
