import expandIcon from "@material-symbols/svg-400/outlined/keyboard_arrow_down.svg";
import type { FaqItem } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@mtool/ui/components/dialog";
import { RichText } from "./rich-text";

/**
 * The questions and answers of a Mapping screen (#29), over the canvas so it keeps its size. Each
 * answer is collapsed until its question is opened.
 */
export function FaqDialog({ faq, open, onOpenChange, buttonClass }: { faq: FaqItem[]; open: boolean; onOpenChange: (open: boolean) => void; buttonClass: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* At the top instead of centred, so opening an answer doesn't move the questions away from the pointer. */}
      <DialogContent aria-describedby={undefined} showCloseButton={false} data-testid="faq" className="top-[10vh] translate-y-0">
        <DialogHeader>
          <DialogTitle>Frequently asked questions</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] divide-y overflow-y-auto border-y">
          {faq.map((f, i) => (
            <details key={i} className="group py-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
                {f.question}
                <Icon icon={expandIcon} className="size-6 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <RichText className="pt-2" html={f.answer} />
            </details>
          ))}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" className={buttonClass}>
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
