import keyboardArrowDownIcon from "@material-symbols/svg-400/outlined/keyboard_arrow_down.svg";
import { Button } from "@mtool/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@mtool/ui/components/dropdown-menu";
import { Icon } from "@mtool/ui/components/icon";
import type { ReactNode } from "react";

export interface DropdownItem {
  key: string;
  label: ReactNode;
  onSelect?: () => void;
  /** Opens a submenu, e.g. the files in a media folder. */
  items?: DropdownItem[];
}

function Items({ items }: { items: DropdownItem[] }) {
  return items.map((item) =>
    item.items ? (
      <DropdownMenuSub key={item.key}>
        <DropdownMenuSubTrigger>{item.label}</DropdownMenuSubTrigger>
        {/* In a portal, so the scrolling menu around it does not clip it. */}
        <DropdownMenuPortal>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            <Items items={item.items} />
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
    ) : (
      <DropdownMenuItem key={item.key} onSelect={item.onSelect}>
        {item.label}
      </DropdownMenuItem>
    ),
  );
}

/** The dropdown of the reference version (lf.components.dropdown). */
export function Dropdown({ label, items, ariaLabel, right, size }: { label: ReactNode; items: DropdownItem[]; ariaLabel?: string; right?: boolean; size?: "sm" | "icon-sm" }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        {size === "icon-sm" ? (
          <Button type="button" variant="ghost" size="icon-sm" aria-label={ariaLabel}>
            {label}
          </Button>
        ) : (
          <Button type="button" variant="outline" size={size} aria-label={ariaLabel} className={size ? undefined : "text-heading"}>
            <span>{label}</span>
            <Icon icon={keyboardArrowDownIcon} />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent portal={false} align={right ? "end" : "start"} className="max-h-80">
        <Items items={items} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
