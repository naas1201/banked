import type { SyncRequest, SyncResponse } from "../shared/types.ts";
import { getAuthKey } from "./store.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A flaky connection can hang on headers or on the body; the whole exchange gets one deadline. */
export const REQUEST_TIMEOUT_MS = 12000;

async function withDeadline<T>(url: string, init: RequestInit, consume: (res: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return await consume(res);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new ApiError(0, "request timed out");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkKey(key: string): Promise<boolean> {
  return withDeadline(
    "/api/auth",
    { method: "POST", headers: { authorization: `Bearer ${key}` }, cache: "no-store" },
    async (res) => {
      await res.body?.cancel().catch(() => undefined);
      return res.status === 200;
    },
  );
}

export async function pushPull(req: SyncRequest): Promise<SyncResponse> {
  const key = getAuthKey();
  if (!key) throw new ApiError(401, "missing key");
  return withDeadline(
    "/api/sync",
    {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(req),
      cache: "no-store",
    },
    async (res) => {
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new ApiError(res.status, `sync failed with ${res.status}`);
      }
      return (await res.json()) as SyncResponse;
    },
  );
}
