import { mutation as rawMutation, internalMutation as rawInternalMutation, type MutationCtx } from './_generated/server';
export { query, internalQuery, action, internalAction, httpAction } from './_generated/server';
export type { MutationCtx, QueryCtx, ActionCtx } from './_generated/server';

/** Transactional global fence, including legacy writers and scheduler jobs.
 * Unique lookup fails closed on corrupt duplicate singleton rows. The index
 * range read also conflicts with a concurrent first lock insertion. */
export async function assertGlobalWritesAllowed(ctx: MutationCtx) {
  const lock = await ctx.db.query('deletionMaintenance').withIndex('by_key', q => q.eq('key', 'global')).unique();
  if (lock?.activeJobId !== undefined) throw new Error('Deletion maintenance: writes are fenced');
}

// Preserve Convex's generic validator inference and registration metadata.
// The implementation adapter alone erases argument types; callers retain the
// exact framework builder signature (including function-form registrations).
function guarded<T>(builder: T): T {
  const register = builder as (definition: unknown) => unknown;
  return ((definition: unknown) => {
    type Handler = (ctx: MutationCtx, args: unknown) => unknown;
    const object = (typeof definition === 'function' ? { handler: definition } : definition) as {handler: Handler};
    return register({ ...object, handler: async (ctx: MutationCtx, args: unknown) => {
      await assertGlobalWritesAllowed(ctx);
      return object.handler(ctx, args);
    }});
  }) as T;
}
export const mutation: typeof rawMutation = guarded(rawMutation);
export const internalMutation: typeof rawInternalMutation = guarded(rawInternalMutation);
