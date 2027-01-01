import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  checkAuthEnvConfigured,
  createSessionToken,
  getSessionCookieOptions,
  timingSafeEqualString,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  const envCheck = checkAuthEnvConfigured();
  if (!envCheck.ok) {
    return NextResponse.json(
      {
        error: "Server authentication environment variables are not configured.",
        missing: envCheck.missing,
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid email and password." },
      { status: 400 }
    );
  }

  const adminEmail = process.env.ADMIN_EMAIL!.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD!.trim();

  const emailMatches = timingSafeEqualString(
    parsed.data.email.trim().toLowerCase(),
    adminEmail
  );
  const passwordMatches = timingSafeEqualString(
    parsed.data.password,
    adminPassword
  );

  if (!emailMatches || !passwordMatches) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  const token = await createSessionToken(adminEmail);
  const response = NextResponse.json({ ok: true, email: adminEmail });
  response.cookies.set({
    ...getSessionCookieOptions(),
    value: token,
  });
  return response;
}
