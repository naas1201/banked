import { applyServerResponse, collectChanges, hasPendingChanges } from "../shared/sync.ts";
import { pushPull, ApiError } from "./api.ts";
import { getAuthKey, type Store } from "./store.ts";

export type SyncStatus = {
  phase: "idle" | "syncing" | "offline" | "error" | "unauthorized" | "rejected";
  lastAt: number;
  pending: number;
};

/** Retry schedule for a phone that keeps losing signal: 2s, 4s, 8s, 16s, 32s, then every minute. */
export function backoffMs(attempt: number): number {
  return Math.min(60000, 2000 * Math.pow(2, Math.min(Math.max(attempt, 0), 5)));
}

function signature(store: Store): string {
  const d = store.state.dirty;
  return [d.runs.join(","), d.places.join(","), d.sites.join(","), d.rain.join(","), d.settings.join(",")].join("|");
}

/** Pushes dirty rows, pulls remote ones, retries with backoff while the app is open. */
export class SyncEngine {
  status: SyncStatus = { phase: "idle", lastAt: 0, pending: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private attempts = 0;
  private epoch = 0;
  private subs = new Set<(s: SyncStatus) => void>();

  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  private publish(phase: SyncStatus["phase"]): void {
    const d = this.store.state.dirty;
    this.status = {
      phase,
      lastAt: this.status.lastAt,
      pending: d.runs.length + d.places.length + d.sites.length + d.rain.length + d.settings.length,
    };
    for (const fn of this.subs) fn(this.status);
  }

  /** Abandon any in-flight exchange and every queued retry (used when the phone's copy is erased). */
  reset(): void {
    this.epoch += 1;
    this.attempts = 0;
    this.inFlight = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.publish("idle");
  }

  request(delay = 350): void {
    if (!getAuthKey()) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delay);
  }

  async run(): Promise<void> {
    if (this.inFlight || !getAuthKey()) return;
    this.inFlight = true;
    const epoch = this.epoch;
    const before = signature(this.store);
    this.publish("syncing");
    try {
      const response = await pushPull({ since: this.store.state.since, changes: collectChanges(this.store.state) });
      if (epoch !== this.epoch) return; // erased while the response was in flight: drop it
      const next = applyServerResponse(this.store.state, response);
      next.lastSyncAt = Date.now();
      this.store.replace(next);
      this.attempts = 0;
      this.status = { ...this.status, lastAt: Date.now() };
      this.publish("idle");
      const after = signature(this.store);
      if (after !== before && hasPendingChanges(this.store.state)) this.request(600);
    } catch (err) {
      if (epoch !== this.epoch) return;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const status = err instanceof ApiError ? err.status : 0;
      const unauthorized = status === 401;
      // A permanent refusal (bad body, too large) will not fix itself by retrying; wait for the
      // next change or trigger instead of hammering every minute.
      // 408 is a server-side timeout and will pass; 400/413/422 are permanent refusals.
      const permanent = status >= 400 && status < 500 && status !== 401 && status !== 429 && status !== 408;
      this.publish(unauthorized ? "unauthorized" : offline ? "offline" : permanent ? "rejected" : "error");
      if (!unauthorized && !permanent) {
        this.attempts += 1;
        // Retry only while the app is on screen (or on the next online / visibility trigger):
        // signal comes and goes, and the queue drains on its own.
        const waiting = hasPendingChanges(this.store.state);
        const visible = typeof document === "undefined" || document.visibilityState === "visible";
        if (visible && (waiting || this.attempts < 5)) this.request(backoffMs(this.attempts - 1));
      }
    } finally {
      if (epoch === this.epoch) this.inFlight = false;
    }
  }
}
