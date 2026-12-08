import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@mtool/ui/components/tooltip";
import { Link } from "react-router";

/** A button of the Actions column in the overviews, with its tooltip; a disabled one says why in `reason`. */
export function ActionButton({ icon, tooltip, onClick, to, reason }: { icon: string; tooltip: string; onClick?: () => void; to?: string; reason?: string }) {
  const inner = <Icon icon={icon} className="size-6" />;
  if (reason) {
    // aria-disabled instead of disabled, so the button keeps its tooltip with the reason and stays reachable by keyboard.
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-14 cursor-not-allowed rounded-none opacity-50 first:rounded-l-md last:rounded-r-md"
            aria-label={tooltip}
            aria-disabled="true"
            aria-description={reason}
          >
            {inner}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-80">
          {reason}
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {to ? (
          <Button variant="outline" className="w-14 rounded-none first:rounded-l-md last:rounded-r-md" aria-label={tooltip} asChild>
            <Link to={to}>{inner}</Link>
          </Button>
        ) : (
          <Button type="button" variant="outline" className="w-14 rounded-none first:rounded-l-md last:rounded-r-md" aria-label={tooltip} onClick={onClick}>
            {inner}
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent side="top">{tooltip}</TooltipContent>
    </Tooltip>
  );
}
