import createMiddleware from "next-intl/middleware";
import { NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return intlMiddleware(request);
  }
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-gridly-pathname", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const enrichedRequest = new NextRequest(request, { headers: requestHeaders });
  return intlMiddleware(enrichedRequest);
}

export const config = {
  // Match only internationalized pathnames
  matcher: ["/", "/(es|en)/:path*", "/((?!api|_next|_vercel|.*\\..*).*)"],
};
