import type { IconLabel } from "@mtool/mapping";
import { Tooltip, TooltipContent, TooltipTrigger } from "@mtool/ui/components/tooltip";
import { useState } from "react";

/**
 * The researcher's label of each icon as a tooltip. The icons are drawn on the canvas, so an element
 * over each icon gives it keyboard focus; clicks and touches pass through it to the canvas.
 * The start and end icon carry a badge above them (#36).
 */
export function IconLabels({ labels }: { labels: IconLabel[] }) {
  const [focused, setFocused] = useState<number | null>(null);
  return labels.map((l, i) => (
    <span key={i}>
      {l.badge && (
        <span className="icon-badge" data-badge={l.badge} style={{ left: l.x, top: l.y - l.h / 2 }}>
          {l.badge}
        </span>
      )}
      {l.label && (
        <Tooltip open={l.hovered || focused === i} onOpenChange={(open) => setFocused((f) => (open ? i : f === i ? null : f))}>
          <TooltipTrigger asChild>
            <span
              role="img"
              aria-label={l.label}
              tabIndex={0}
              className="pointer-events-none fixed rounded-md outline-ring focus-visible:outline-2"
              style={{ left: l.x - l.w / 2, top: l.y - l.h / 2, width: l.w, height: l.h }}
            />
          </TooltipTrigger>
          <TooltipContent collisionPadding={8} className="max-w-[min(20rem,calc(100vw-1rem))] break-words">
            {l.label}
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  ));
}
