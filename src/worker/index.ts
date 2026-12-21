import { dbFor, syncRequest } from "./db.ts";
import { LIMITS, cleanSyncRequest } from "../shared/validate.ts";
import { dateInZone } from "../shared/dates.ts";

export type Env = {
  ASSETS?: { fetch: (req: Request) => Promise<Response> };
  TURSO_URL?: string;
  TURSO_TOKEN?: string;
  APP_TOKEN_HASH?: string;
};

const HEADERS_BASE: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS_BASE, ...extra } });
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Best-effort per-isolate throttle for failed key attempts. */
const failures = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILURES = 30;

function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip") ?? "unknown";
}

function throttled(ip: string, now: number): boolean {
  if (failures.size > 5000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
    if (failures.size > 5000) failures.clear();
  }
  const entry = failures.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function noteFailure(ip: string, now: number): void {
  const entry = failures.get(ip);
  if (!entry || entry.resetAt <= now) failures.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}

async function authorized(req: Request, env: Env, now: number): Promise<{ ok: boolean; status: number }> {
  const ip = clientIp(req);
  const locked = throttled(ip, now);
  const refuse = (): { ok: boolean; status: number } => {
    if (!locked) noteFailure(ip, now);
    return { ok: false, status: locked ? 429 : 401 };
  };
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_\-+/=]{16,200})$/.exec(header);
  const expected = (env.APP_TOKEN_HASH ?? "").toLowerCase();
  if (!match || !/^[0-9a-f]{64}$/.test(expected)) return refuse();
  const actual = await sha256Hex(match[1]);
  if (!constantTimeEqual(actual, expected)) return refuse();
  // The owner's own key keeps working even while the address is locked out (an attacker cannot
  // present it), and a good key clears that address's failure count.
  failures.delete(ip);
  return { ok: true, status: 200 };
}

export async function handle(req: Request, env: Env, now: number = Date.now()): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (!path.startsWith("/api/")) {
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return json({ error: "not_found" }, 404);
  }

  if (path === "/api/health") {
    if (req.method === "HEAD") return new Response(null, { status: 200, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
    return json({ ok: true, app: "banked", time: now });
  }

  if (path !== "/api/auth" && path !== "/api/sync") return json({ error: "not_found" }, 404);
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, { allow: "POST" });

  const auth = await authorized(req, env, now);
  if (!auth.ok) return json({ error: auth.status === 429 ? "too_many_attempts" : "unauthorized" }, auth.status);

  if (path === "/api/auth") return json({ ok: true });

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > LIMITS.bodyBytes) return json({ error: "too_large" }, 413);
  let text: string;
  try {
    const body = await req.arrayBuffer();
    if (body.byteLength > LIMITS.bodyBytes) return json({ error: "too_large" }, 413);
    text = new TextDecoder().decode(body);
  } catch {
    return json({ error: "unreadable" }, 400);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  // A rain check may not excuse a day that has not started yet for the owner (Asia/Manila).
  const parsed = cleanSyncRequest(raw, dateInZone(now, "Asia/Manila"));
  if (!parsed) return json({ error: "invalid_body" }, 400);

  const db = dbFor(env);
  if (!db) return json({ error: "db_unconfigured" }, 503);

  try {
    const out = await syncRequest(db, parsed, now);
    return json(out, 200);
  } catch (err) {
    console.error("sync_failed", err instanceof Error ? err.message : "unknown");
    return json({ error: "db_error" }, 502);
  }
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return handle(req, env);
  },
};
