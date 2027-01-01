import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  checkAuthEnvConfigured,
  verifySessionToken,
  type SessionPayload,
} from "./auth";

export async function getServerSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireApiAuth(): Promise<
  | { session: SessionPayload; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const envCheck = checkAuthEnvConfigured();
  if (!envCheck.ok) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        {
          error: "Application environment variables are not fully configured.",
          missing: envCheck.missing,
        },
        { status: 503 }
      ),
    };
  }

  const session = await getServerSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 }
      ),
    };
  }

  return { session, errorResponse: null };
}
