import type { SyncRequest, SyncResponse } from "../shared/types.ts";
import { getAuthKey } from "./store.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A flaky connection can hang forever; every request gets a deadline. */
export const REQUEST_TIMEOUT_MS = 12000;

async function fetchWithDeadline(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new ApiError(0, "request timed out");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkKey(key: string): Promise<boolean> {
  const res = await fetchWithDeadline("/api/auth", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  return res.status === 200;
}

export async function pushPull(req: SyncRequest): Promise<SyncResponse> {
  const key = getAuthKey();
  if (!key) throw new ApiError(401, "missing key");
  const res = await fetchWithDeadline("/api/sync", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(req),
    cache: "no-store",
  });
  if (!res.ok) throw new ApiError(res.status, `sync failed with ${res.status}`);
  return (await res.json()) as SyncResponse;
}
