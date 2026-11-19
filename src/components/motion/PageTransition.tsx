import type { ReactNode } from "react";

/** A 6px settle on arrival (220ms). CSS, not JS, so it stays smooth while the route's data is loading. */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
