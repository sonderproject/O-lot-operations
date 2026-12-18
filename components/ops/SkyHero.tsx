import type { ReactNode } from "react";
import { Moon, Sun, Sunrise, Sunset } from "lucide-react";

/** Today's header band: greeting, shift and four live counts. Plain and professional (owner, 2026-12-18); the icon follows the clock. */
export default function SkyHero({ minutes, eyebrow, title, sub, children }: { minutes: number; eyebrow: string; title: string; sub?: ReactNode; children?: ReactNode }) {
  const sky = minutes < 330 ? "night" : minutes < 480 ? "dawn" : minutes < 1020 ? "day" : minutes < 1170 ? "dusk" : "night";
  const Icon = sky === "night" ? Moon : sky === "dawn" ? Sunrise : sky === "dusk" ? Sunset : Sun;
  return (
    <section className={`sky sky-${sky}`}>
      <div className="sky-in">
        <div className="sky-eyebrow"><Icon size={14} aria-hidden="true" /> {eyebrow}</div>
        <h1 className="sky-title">{title}</h1>
        {sub && <div className="sky-sub">{sub}</div>}
        {children && <div className="sky-stats">{children}</div>}
      </div>
    </section>
  );
}
