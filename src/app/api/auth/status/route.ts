import { NextResponse } from "next/server";
import { checkAuthEnvConfigured } from "@/lib/auth";
import { getServerSession } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const envCheck = checkAuthEnvConfigured();
  const session = envCheck.ok ? await getServerSession() : null;
  return NextResponse.json({
    configured: envCheck.ok,
    missing: envCheck.missing,
    authenticated: Boolean(session),
    email: session?.email ?? null,
  });
}
