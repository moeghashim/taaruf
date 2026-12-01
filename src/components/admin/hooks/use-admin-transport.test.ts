import { afterEach, expect, test, vi } from 'vitest';
vi.mock('react',()=>({useCallback:(fn:unknown)=>fn,useEffect:vi.fn(),useState:vi.fn()}));
import { useAdminMutation } from './use-admin-transport';
import { ARCHIVED_PROFILE_DELETE_CODE, ARCHIVED_PROFILE_DELETE_MESSAGE } from '@/lib/admin-delete-policy';
afterEach(()=>vi.unstubAllGlobals());
test('stale archived delete shows fixed policy message',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({code:ARCHIVED_PROFILE_DELETE_CODE,error:'secret detail'}),{status:409})));
 await expect(useAdminMutation('registrations.deleteRegistration')({id:'synthetic' as never})).rejects.toThrow(ARCHIVED_PROFILE_DELETE_MESSAGE);
});
test('unknown code stays generic',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({code:'UNKNOWN',error:'secret detail'}),{status:409})));
 await expect(useAdminMutation('registrations.deleteRegistration')({id:'synthetic' as never})).rejects.toThrow('Admin request failed. Refresh and try again.');
});
