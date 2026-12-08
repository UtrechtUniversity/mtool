import type { ButtonLabel } from "@mtool/mapping";
import { Tooltip, TooltipContent, TooltipTrigger } from "@mtool/ui/components/tooltip";
import { useState, type ReactElement } from "react";

/** The left edge and width of the right panel, in CSS pixels. */
export type Panel = { left: number; width: number };

/**
 * A label on hover in the style of the icon labels (#63). With `panel` it stays inside the right panel,
 * so it never covers the canvas (#244).
 */
export function PanelTooltip({
  label,
  panel,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  panel?: Panel;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactElement;
}) {
  return (
    <Tooltip open={open} onOpenChange={onOpenChange} disableHoverableContent>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        collisionPadding={panel ? { left: panel.left + 4, right: 4, top: 4, bottom: 4 } : 8}
        className="panel-tooltip break-words"
        style={{ maxWidth: panel ? panel.width - 8 : "min(20rem, calc(100vw - 1rem))" }}
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The labels of the right panel buttons drawn on the canvas. As for the icons (#63), an element over each
 * button gives it keyboard focus and an accessible name; clicks and touches pass through it to the canvas.
 */
export function ButtonLabels({ labels, panel, onPress }: { labels: ButtonLabel[]; panel: Panel; onPress: (key: string) => void }) {
  const [focused, setFocused] = useState<string | null>(null);
  // A close request (Escape) on a hovered label keeps it closed until the pointer leaves the button.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const hovered = labels.find((l) => l.hovered)?.key ?? null;
  // Reset while rendering, not in an effect, when the pointer moves to another button or leaves the panel.
  const [lastHovered, setLastHovered] = useState(hovered);
  if (hovered !== lastHovered) {
    setLastHovered(hovered);
    if (dismissed !== null && dismissed !== hovered) setDismissed(null);
  }
  return labels.map((l) => (
    <PanelTooltip
      key={l.key}
      label={l.label}
      panel={panel}
      open={(l.hovered && dismissed !== l.key) || focused === l.key}
      onOpenChange={(open) => {
        setFocused((f) => (open ? l.key : f === l.key ? null : f));
        if (!open && l.hovered) setDismissed(l.key);
      }}
    >
      <button
        type="button"
        aria-label={l.label}
        data-button={l.key}
        className="pointer-events-none fixed rounded-md outline-ring focus-visible:outline-2"
        style={{ left: l.left, top: l.top, width: l.w, height: l.h }}
        onClick={() => onPress(l.key)}
      />
    </PanelTooltip>
  ));
}
