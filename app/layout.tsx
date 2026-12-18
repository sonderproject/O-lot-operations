import "@fontsource-variable/inter";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
import type { Metadata, Viewport } from "next";

// viewportFit cover: lets the page know the iPhone home-bar space, so the bottom tabs sit above it.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };
export const metadata: Metadata = { title: "O-lot Ops", description: "Forms, notices and resources for operations.", robots: { index: false, follow: false } };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      {/* Apply the saved Light / Dark choice before the page paints. */}
      <head><script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("olot-theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}` }} /></head>
      <body>{children}</body>
    </html>
  );
}
