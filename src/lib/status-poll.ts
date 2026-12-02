/** Bounded, non-overlapping read refresh; hidden tabs pause and failures back off. */
export function startStatusPoll(read: (signal: AbortSignal) => Promise<boolean>, visible = () => !document.hidden, interval = 10000) {
  let stopped = false, delay = interval;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  async function tick() {
    if (stopped) return;
    if (visible()) {
      try { delay = await read(controller.signal) ? interval : Math.min(delay * 2, 60000); }
      catch { delay = Math.min(delay * 2, 60000); }
    }
    if (!stopped) timer = setTimeout(tick, delay);
  }
  timer = setTimeout(tick, interval);
  return () => { stopped = true; controller.abort(); clearTimeout(timer); };
}
