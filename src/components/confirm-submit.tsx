"use client";

import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui";

/** Submit button that asks for confirmation first (used for deletes). */
export function ConfirmSubmit({ message, children, variant = "danger" }: { message: string; children: ReactNode; variant?: "danger" | "secondary" }) {
  return (
    <button
      type="submit"
      className={buttonClass(variant, "sm")}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
