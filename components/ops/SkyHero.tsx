import type { ReactNode } from "react";
import { Moon, Sun, Sunrise, Sunset } from "lucide-react";

/** Today's header card: the sky follows the shelter clock (dawn, day, dusk, night), like Surfdesk's home. */
export default function SkyHero({ minutes, eyebrow, title, sub, children }: { minutes: number; eyebrow: string; title: string; sub?: ReactNode; children?: ReactNode }) {
  const sky = minutes < 330 ? "night" : minutes < 480 ? "dawn" : minutes < 1020 ? "day" : minutes < 1170 ? "dusk" : "night";
  const Icon = sky === "night" ? Moon : sky === "dawn" ? Sunrise : sky === "dusk" ? Sunset : Sun;
  return (
    <section className={`sky sky-${sky}`}>
      <span className="sky-orb" aria-hidden="true" />
      <span className="sky-cloud c1" aria-hidden="true" /><span className="sky-cloud c2" aria-hidden="true" />
      <div className="sky-in">
        <div className="sky-eyebrow"><Icon size={14} aria-hidden="true" /> {eyebrow}</div>
        <h1 className="sky-title">{title}</h1>
        {sub && <div className="sky-sub">{sub}</div>}
        {children && <div className="sky-stats">{children}</div>}
      </div>
    </section>
  );
}
