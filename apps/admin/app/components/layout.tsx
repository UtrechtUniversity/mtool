import { cn } from "@mtool/ui/lib/utils";
import type { ReactNode } from "react";

/** Bulma's `.section`, `.container` and `.title.is-4` of the reference version. */
export function Section({ className, children }: { className?: string; children?: ReactNode }) {
  return <section className={cn("px-6 py-12 lg:px-12", className)}>{children}</section>;
}

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl", className)}>{children}</div>;
}

export function Title({ className, children }: { className?: string; children: ReactNode }) {
  return <h3 className={cn("mb-6 text-2xl leading-tight font-semibold text-heading", className)}>{children}</h3>;
}

/** Bulma's `.notification.is-info`. */
export function InfoBox({ children }: { children: ReactNode }) {
  return <div className="mb-6 rounded-md bg-info px-6 py-5 text-info-foreground">{children}</div>;
}
