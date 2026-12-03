import { expect, test, vi } from 'vitest';
import { startStatusPoll } from './status-poll';
test('hidden pause, failure backoff, recovery, cleanup and no overlap', async()=>{
 vi.useFakeTimers(); let visible=false; let calls=0; let finish: (v:boolean)=>void=()=>{};
 const stop=startStatusPoll(()=>{calls++;return new Promise<boolean>(r=>finish=r);},()=>visible,100);
 await vi.advanceTimersByTimeAsync(300); expect(calls).toBe(0); visible=true;
 await vi.advanceTimersByTimeAsync(100); expect(calls).toBe(1);
 await vi.advanceTimersByTimeAsync(1000); expect(calls).toBe(1); finish(false);
 await vi.advanceTimersByTimeAsync(199);expect(calls).toBe(1);await vi.advanceTimersByTimeAsync(1);expect(calls).toBe(2);
 finish(true);await vi.advanceTimersByTimeAsync(100);expect(calls).toBe(3);stop();finish(true);await vi.advanceTimersByTimeAsync(1000);expect(calls).toBe(3);vi.useRealTimers();
});
test('cleanup aborts the active read',async()=>{vi.useFakeTimers();let signal:AbortSignal|undefined;const stop=startStatusPoll(s=>{signal=s;return new Promise<boolean>(()=>{});},()=>true,100);await vi.advanceTimersByTimeAsync(100);expect(signal?.aborted).toBe(false);stop();expect(signal?.aborted).toBe(true);vi.useRealTimers();});
