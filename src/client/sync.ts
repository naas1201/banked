import { applyServerResponse, collectChanges, hasPendingChanges } from "../shared/sync.ts";
import { pushPull, ApiError } from "./api.ts";
import { getAuthKey, type Store } from "./store.ts";

export type SyncStatus = {
  phase: "idle" | "syncing" | "offline" | "error" | "unauthorized";
  lastAt: number;
  pending: number;
};

/** Retry schedule for a phone that keeps losing signal: 2s, 4s, 8s, 16s, 32s, then every minute. */
export function backoffMs(attempt: number): number {
  return Math.min(60000, 2000 * Math.pow(2, Math.min(Math.max(attempt, 0), 5)));
}

function signature(store: Store): string {
  const d = store.state.dirty;
  return [d.runs.join(","), d.places.join(","), d.rain.join(","), d.settings.join(",")].join("|");
}

/** Pushes dirty rows, pulls remote ones, retries with backoff while the app is open. */
export class SyncEngine {
  status: SyncStatus = { phase: "idle", lastAt: 0, pending: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private attempts = 0;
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
      pending: d.runs.length + d.places.length + d.rain.length + d.settings.length,
    };
    for (const fn of this.subs) fn(this.status);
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
    const before = signature(this.store);
    this.publish("syncing");
    try {
      const response = await pushPull({ since: this.store.state.since, changes: collectChanges(this.store.state) });
      const next = applyServerResponse(this.store.state, response);
      next.lastSyncAt = Date.now();
      this.store.replace(next);
      this.attempts = 0;
      this.status = { ...this.status, lastAt: Date.now() };
      this.publish("idle");
      const after = signature(this.store);
      if (after !== before && hasPendingChanges(this.store.state)) this.request(600);
    } catch (err) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const unauthorized = err instanceof ApiError && err.status === 401;
      this.publish(unauthorized ? "unauthorized" : offline ? "offline" : "error");
      if (!unauthorized) {
        this.attempts += 1;
        // While runs are waiting, keep trying for as long as the app is on screen:
        // signal comes and goes, and the queue drains on its own.
        const waiting = hasPendingChanges(this.store.state);
        const visible = typeof document === "undefined" || document.visibilityState === "visible";
        if (waiting || (visible && this.attempts < 5)) this.request(backoffMs(this.attempts - 1));
      }
    } finally {
      this.inFlight = false;
    }
  }
}
