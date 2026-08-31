import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const READING_PROGRESS_SESSION_COOKIE = "reading-progress-session";
export const READING_PROGRESS_SESSION_LIFETIME_SECONDS = 12 * 60 * 60;

type SessionPayload = {
  version: 1;
  expiresAt: number;
};

export class ReadingProgressAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReadingProgressAuthConfigurationError";
  }
}

function requireEnvironment(name: "READING_PROGRESS_PASSWORD" | "READING_PROGRESS_SESSION_SECRET"): string {
  const value = process.env[name];
  if (!value) {
    throw new ReadingProgressAuthConfigurationError(`Falta la variable de servidor ${name}.`);
  }
  return value;
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left, "utf8").digest();
  const rightDigest = createHash("sha256").update(right, "utf8").digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

function signature(payload: string): string {
  return createHmac("sha256", requireEnvironment("READING_PROGRESS_SESSION_SECRET"))
    .update(payload, "utf8")
    .digest("base64url");
}

function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const entry of cookieHeader.split(";")) {
    const separator = entry.indexOf("=");
    if (separator === -1) continue;
    if (entry.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(entry.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function verifyReadingProgressPassword(submittedPassword: string): boolean {
  return constantTimeEqual(submittedPassword.trim(), requireEnvironment("READING_PROGRESS_PASSWORD"));
}

export function createReadingProgressSession(now = new Date()): string {
  const payload: SessionPayload = {
    version: 1,
    expiresAt: Math.floor(now.getTime() / 1000) + READING_PROGRESS_SESSION_LIFETIME_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${signature(encoded)}`;
}

export function verifyReadingProgressSession(token: string | null, now = new Date()): boolean {
  // Load the secret even when the cookie is absent so missing configuration always fails closed.
  requireEnvironment("READING_PROGRESS_SESSION_SECRET");
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, suppliedSignature] = parts;
  if (!encoded || !suppliedSignature || !constantTimeEqual(suppliedSignature, signature(encoded))) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<SessionPayload>;
    const nowSeconds = Math.floor(now.getTime() / 1000);
    return payload.version === 1
      && Number.isSafeInteger(payload.expiresAt)
      && Number(payload.expiresAt) > nowSeconds
      && Number(payload.expiresAt) <= nowSeconds + READING_PROGRESS_SESSION_LIFETIME_SECONDS;
  } catch {
    return false;
  }
}

export function requestHasValidReadingProgressSession(request: Request, now = new Date()): boolean {
  return verifyReadingProgressSession(
    cookieValue(request.headers.get("cookie"), READING_PROGRESS_SESSION_COOKIE),
    now,
  );
}

export function readingProgressSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: READING_PROGRESS_SESSION_LIFETIME_SECONDS,
  };
}

export function readingProgressSessionClearCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  };
}
