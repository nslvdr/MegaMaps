import type { Preferences } from "../preferences";

// Keeps the screen on while a map, scan or import wants it. The browser drops the lock whenever
// the page hides, so it's taken again each time the page comes back.

const wanted = new Set<unknown>();
let listening = false;
let lock: WakeLockSentinel | undefined, taking: Promise<void> | undefined;

/** Whether Keep screen on asks for the screen now. Scans and imports always do: they pause when it locks. */
export const screenWanted = (setting: Preferences["screen-awake"], tripRunning: boolean) =>
  setting === "map" || (setting === "trip" && tripRunning);

async function take() {
  if (!wanted.size || document.hidden || !("wakeLock" in navigator) || (lock && !lock.released)) return;
  try {
    const taken = await navigator.wakeLock.request("screen");
    if (wanted.size) lock = taken;
    else void taken.release().catch(() => {});
  } catch {
    // Refused, such as on low battery: the screen locks as usual.
  }
}

function retake() {
  if (wanted.size) taking ??= take().finally(() => (taking = undefined));
}

/** Asks for the screen to stay on, or lets it lock again once nobody else asks; repeated calls are cheap.
 * `who` tells an open map from each long task, so one ending doesn't let go for another. */
export function keepScreenOn(on: boolean, who: unknown = "map") {
  if (on === wanted.has(who)) return;
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", retake);
    // Safari only grants a first lock just after a tap, which choosing a file can outlast.
    document.addEventListener("click", retake, true);
  }
  if (on) {
    wanted.add(who);
    retake();
    return;
  }
  wanted.delete(who);
  if (wanted.size) return;
  void lock?.release().catch(() => {});
  lock = undefined;
}
