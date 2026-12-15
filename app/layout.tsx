import "@fontsource-variable/inter";
import "@fontsource-variable/outfit";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "O-lot Ops", description: "Forms, notices and resources for operations.", robots: { index: false, follow: false } };

export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
