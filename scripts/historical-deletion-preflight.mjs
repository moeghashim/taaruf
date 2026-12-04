/** Offline only. Never imports deployment configuration or opens a connection. */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
export function validateHistoricalManifest(manifest) {
 if (!manifest || manifest.version !== 1 || manifest.approval !== 'approved_intentional_deletion' || !Array.isArray(manifest.entries) || manifest.entries.length === 0) throw new Error('No approved intentional-deletion manifest; execution blocked');
 const seen = new Set();
 for (const entry of manifest.entries) {
  if (!entry || typeof entry.registrationId !== 'string' || !entry.registrationId || seen.has(entry.registrationId)) throw new Error('Missing or duplicate identity');
  seen.add(entry.registrationId);
  if (entry.classification !== 'verified_intentional_deletion' || typeof entry.authorityReceipt !== 'string' || !entry.authorityReceipt.trim() || typeof entry.deletionReceipt !== 'string' || !entry.deletionReceipt.trim()) throw new Error('Every identity needs intentional-deletion authority and deletion receipt');
 }
 // Local strings are not independently verified receipts. This validator never
 // upgrades an operator assertion into execution authority.
 return { candidates: seen.size, executionAuthorized: false, blocker: 'Receipt authenticity and exclusive resumable execution require independent verification' };
}
export async function main(args) {
 if (args.length !== 1) throw new Error('Usage: node scripts/historical-deletion-preflight.mjs APPROVED_MANIFEST.json (offline, no execution)');
 const manifest = JSON.parse(await readFile(args[0], 'utf8'));
 return validateHistoricalManifest(manifest);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 try { console.log(JSON.stringify(await main(process.argv.slice(2)))); process.exitCode = 2; }
 catch (error) { console.error(error.message); process.exitCode = 2; }
}
