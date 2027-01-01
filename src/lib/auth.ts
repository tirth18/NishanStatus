import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "nishan_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type SessionPayload = {
  email: string;
  role: "admin";
  iat?: number;
  exp?: number;
};

export function checkAuthEnvConfigured(): {
  ok: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!process.env.ADMIN_EMAIL?.trim()) missing.push("ADMIN_EMAIL");
  if (!process.env.ADMIN_PASSWORD?.trim()) missing.push("ADMIN_PASSWORD");
  if (!process.env.SESSION_SECRET?.trim() || process.env.SESSION_SECRET.trim().length < 16) {
    missing.push("SESSION_SECRET (min 16 chars)");
  }
  return { ok: missing.length === 0, missing };
}

function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "SESSION_SECRET is missing or too short (minimum 16 characters required)."
    );
  }
  return new TextEncoder().encode(secret.trim());
}

export async function createSessionToken(email: string): Promise<string> {
  const key = getSecretKey();
  return new SignJWT({ email, role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const key = getSecretKey();
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });
    if (typeof payload.email !== "string" || payload.role !== "admin") {
      return null;
    }
    return {
      email: payload.email,
      role: "admin",
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}
