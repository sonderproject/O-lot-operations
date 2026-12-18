import "@fontsource-variable/inter";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
import type { Metadata } from "next";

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
