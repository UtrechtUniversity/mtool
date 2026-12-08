import closeIcon from "@material-symbols/svg-400/outlined/close.svg";
import { Button } from "@mtool/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@mtool/ui/components/dialog";
import { Icon } from "@mtool/ui/components/icon";
import { cn } from "@mtool/ui/lib/utils";
import type { ReactNode } from "react";

/** The modal card of Study overview in the reference version. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  danger,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  danger?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} showCloseButton={false} className="grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-160">
        <DialogHeader className={cn("flex-row items-center justify-between border-b px-5 py-5", danger ? "bg-destructive text-white" : "bg-secondary")}>
          <DialogTitle className={cn("text-2xl font-normal", !danger && "text-heading")}>{title}</DialogTitle>
          {/* Lower case, as in the reference version, so it differs from a footer button "Close". */}
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="close"
              className="rounded-full bg-black/20 text-white hover:bg-black/30 hover:text-white"
            >
              <Icon icon={closeIcon} />
            </Button>
          </DialogClose>
        </DialogHeader>
        {/* The body scrolls, so the title and the footer buttons stay on a short screen. */}
        <div className="space-y-2 overflow-y-auto px-5 py-5">{children}</div>
        <DialogFooter className="border-t bg-secondary px-5 py-5 sm:justify-between">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
