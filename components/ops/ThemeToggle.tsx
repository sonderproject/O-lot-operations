"use client";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/ui/theme";

/** Light / Dark button in the top bar. */
export default function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const dark = theme === "dark";
  return (
    <button type="button" className="iconbtn" onClick={toggle} aria-pressed={dark} aria-label={dark ? "Light mode" : "Dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
