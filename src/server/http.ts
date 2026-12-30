import { getSessionUserFromRequest, hasRole, type Role, type SessionUser } from "@/server/session";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function ok<T>(data: T, init?: ResponseInit): Response {
  return Response.json({ ok: true, data }, init);
}

export function fail(status: number, code: string, message: string, details?: unknown): Response {
  return Response.json({ ok: false, error: { code, message, details } }, { status });
}

/** Uniform error envelope for every /api/v1 handler. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) {
      return fail(error.status, error.code, error.message, error.details);
    }
    console.error("[api] unhandled error", error);
    const message = error instanceof Error ? error.message : "internal_error";
    return fail(500, "internal_error", message);
  }
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const user = await getSessionUserFromRequest(req);
  if (!user) throw new ApiError(401, "unauthorized", "Требуется авторизация");
  if (user.status === "blocked") {
    throw new ApiError(403, "account_blocked", user.statusReason ?? "Аккаунт заблокирован");
  }
  return user;
}

export async function requireRole(req: Request, ...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser(req);
  if (!hasRole(user, ...roles)) {
    throw new ApiError(403, "forbidden", "Недостаточно прав для этого действия");
  }
  return user;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "invalid_json", "Некорректное тело запроса");
  }
}

export function pagination(url: URL, defaultLimit = 20, maxLimit = 100) {
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const limitRaw = Number(url.searchParams.get("limit") ?? defaultLimit) || defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, limitRaw));
  return { page, limit, offset: (page - 1) * limit };
}

/* --------------------------------------------------------- rate limiting */

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    }
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    throw new ApiError(429, "rate_limited", "Слишком много запросов, попробуйте позже");
  }
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}
