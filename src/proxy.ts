import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// Quick gate in front of every page: no valid login cookie means the visitor is sent to /login.
// This is only the first check. The app layout and every server action verify the session again.
export async function proxy(request: NextRequest) {
  // A receipt link sent to a customer: no login. The route checks the link's own signature.
  if (request.nextUrl.pathname.startsWith("/r/")) return NextResponse.next();

  const signedIn = Boolean(await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value));
  const onLoginPage = request.nextUrl.pathname === "/login";

  // A button press (server action) from a page left open after the login expired: let it through. The
  // action checks the session itself and sends the person to /login cleanly; a plain redirect here makes
  // the browser show "An unexpected response was received from the server".
  const isServerAction = request.method === "POST" && request.headers.has("next-action");

  if (!signedIn && !onLoginPage && !isServerAction) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (signedIn && onLoginPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next.js internals and static files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
