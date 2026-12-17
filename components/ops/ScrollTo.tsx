"use client";
import { useEffect } from "react";

/** After a form saves and the page reloads, bring the row you were on back into view. */
export default function ScrollTo({ id }: { id?: string }) {
  useEffect(() => {
    if (id && (id === "add" || /^[tm]-[0-9a-f-]{36}$/.test(id))) document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [id]);
  return null;
}
