import type { Metadata } from "next";

// Private driver tools: never indexed (also disallowed in robots.ts).
export const metadata: Metadata = {
  title: "Driver",
  robots: { index: false, follow: false },
};

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return children;
}
