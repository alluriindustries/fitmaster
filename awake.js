// Keep the screen on during workouts and routines.
// Uses the Wake Lock API where it works, plus a tiny silent looping video: iOS keeps the screen awake while an
// inline video plays, which covers Home Screen apps on iOS versions where Wake Lock is missing or unreliable.
const holders = new Set();
let lock = null;
const video = () => document.getElementById('keepAwake');

async function engage() {
  try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null; }); } } catch { lock = null; }
  const v = video();
  if (v && v.paused) { try { v.muted = true; await v.play(); } catch {} }
}
function disengage() {
  try { lock?.release(); } catch {}
  lock = null;
  video()?.pause();
}
/** Keep the screen awake while `who` holds it. Call from a tap so iOS allows the video to start. */
export function keepAwake(who) { holders.add(who); engage(); }
export function allowSleep(who) { holders.delete(who); if (!holders.size) disengage(); }

// iOS drops the lock and pauses media when the app is backgrounded; take it again on return.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && holders.size) { lock = null; engage(); } });
