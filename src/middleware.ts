import { NextResponse } from "next/server";

/**
 * Direct-access mode: no login wall, no database, no required environment variables.
 * All billing data is stored locally in the user's browser with PDF reading import
 * and JSON/Excel backup & restore.
 */
export function middleware() {
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
