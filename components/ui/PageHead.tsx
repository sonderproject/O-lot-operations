import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Page title block: area icon, eyebrow, title, one plain line on what the page is for, actions. */
export default function PageHead({ icon: Icon, area, eyebrow, title, sub, children }: { icon: LucideIcon; area: "daily" | "shelter" | "clients" | "staff" | "admin"; eyebrow?: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className={`phead area-${area}`}>
      <span className="phead-ico" aria-hidden="true"><Icon size={22} strokeWidth={1.8} /></span>
      <div className="grow">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="phead-sub">{sub}</p>}
      </div>
      {children && <div className="phead-act">{children}</div>}
    </div>
  );
}
