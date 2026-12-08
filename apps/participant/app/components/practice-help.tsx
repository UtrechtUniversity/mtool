import zoomInIcon from "@material-symbols/svg-400/outlined/zoom_in.svg";
import { canvasSettings } from "@mtool/mapping";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@mtool/ui/components/dialog";
import { useEffect, useState } from "react";

// Width to height of the help image (`practiceHelpSvg`): the drawing area of a 1280 by 720 window.
const ASPECT = canvasSettings(1280, 720).availableWidth / 720;

/**
 * The help image of a Practice task the researcher composed (#26), at the top right of the drawing
 * area like the image of the default task. It is at least 300 px wide. Like that image it lets
 * clicks through to the canvas, so icons can be placed under it; its corner button enlarges it.
 */
export function PracticeHelpImage({ svg, buttonClass }: { svg: string; buttonClass: string }) {
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const resize = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const cs = canvasSettings(win.w, win.h);
  const width = Math.min(cs.availableWidth, Math.max(300, cs.availableWidth * 0.4));
  const height = width / ASPECT;
  return (
    <>
      <div className="practice-help" style={{ left: cs.w - cs.rightSideWidth - cs.practiceImageMargin - width, top: cs.practiceImageMargin, width, height }}>
        <div className="practice-help-image" data-testid="practice-help-image" dangerouslySetInnerHTML={{ __html: svg }} />
        <button type="button" className="practice-help-enlarge" aria-label="Enlarge the help image" onClick={() => setOpen(true)}>
          <Icon icon={zoomInIcon} className="size-full" />
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} showCloseButton={false} className="sm:max-w-[90vw]">
          <DialogTitle className="sr-only">Help image</DialogTitle>
          <div className="practice-help-large" data-testid="practice-help-large" dangerouslySetInnerHTML={{ __html: svg }} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className={buttonClass}>
                Close
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
