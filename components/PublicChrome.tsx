"use client";

import { usePathname } from "next/navigation";

/**
 * Renders the public site's header/footer/call bar everywhere except the
 * private driver tools (/driver/*), which have their own phone-first UI.
 */
export function PublicChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (pathname === "/driver" || pathname.startsWith("/driver/")) return null;
  return <>{children}</>;
}
