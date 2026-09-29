import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - icons/ (PWA icons)
     * - sw.js (service worker)
     * - monitoring (Sentry tunnel route)
     * - api/billing/webhook (webhook do AbacatePay: não tem cookie de sessão,
     *   e não deve pagar um getUser() por entrega)
     */
    "/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|monitoring|api/billing/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
