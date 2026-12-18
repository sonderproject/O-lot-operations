import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Section heading with a tinted line icon (Sonder style: every section has an icon). */
export default function SectionHead({ icon: Icon, tone = "teal", title, children }: { icon: LucideIcon; tone?: "teal" | "forest" | "orange" | "warn" | "new"; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="shead">
      <span className={`sico ${tone}`} aria-hidden="true"><Icon size={18} strokeWidth={2} /></span>
      <h2 className="section-title grow">{title}</h2>
      {children}
    </div>
  );
}
