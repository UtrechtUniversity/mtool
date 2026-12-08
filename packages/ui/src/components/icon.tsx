import * as React from "react"
import { cn } from "../lib/utils"

// Material Symbols as per-icon SVGs (import from "@material-symbols/svg-400/outlined/<name>.svg"),
// so icons stay recognisable from the original tool without shipping the whole icon font.
// Rendered as a mask so the icon takes the current text colour.
// The -webkit- form is needed for Chromium < 120 (e.g. the browser on HarmonyOS tablets).
function Icon({ icon, className, style, ...props }: React.ComponentProps<"span"> & { icon: string }) {
  const mask = `url("${icon}") center / contain no-repeat`
  return (
    <span
      data-slot="icon"
      aria-hidden="true"
      className={cn("inline-block size-[1.25em] shrink-0 bg-current", className)}
      style={{ WebkitMask: mask, mask, ...style }}
      {...props}
    />
  )
}

export { Icon }
