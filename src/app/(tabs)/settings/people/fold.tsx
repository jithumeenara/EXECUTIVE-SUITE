import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

/** A part that is opened when it is needed. */
export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="people-fold">
      <summary>
        {title}
        <Icon name="next" />
      </summary>
      {children}
    </details>
  );
}
